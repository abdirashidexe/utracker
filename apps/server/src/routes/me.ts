/**
 * Self-management routes (all require a valid Bearer token):
 *   PATCH  /me              – update paused / background_allowed
 *   PUT    /me/position     – submit a location fix
 *   PUT    /me/push-token   – register / update push notification token
 *   POST   /me/lost         – raise an I'm-lost alert
 *   DELETE /me/lost         – resolve own I'm-lost alert
 *   POST   /me/headcount    – mark self present in an active headcount
 *   DELETE /me              – leave the group
 */
import { Router } from "express";
import {
  LostBodySchema,
  PositionPayloadSchema,
  PushTokenBodySchema,
  UpdateMeSchema,
} from "@ayna/shared";
import { requireMember } from "../auth";
import {
  buildMemberView,
  Db,
  GroupRow,
  MemberPushRow,
  MemberRow,
  MemberWithPositionRow,
} from "../db";
import type { PushMessage, PushSender } from "../push";

function countLostRecipients(db: Db, groupId: number, memberId: number): number {
  const group = db.prepare("SELECT type FROM groups WHERE id = ?").get(groupId) as { type: string };
  const row = db
    .prepare(
      group.type === "family"
        ? `SELECT COUNT(*) AS c FROM members WHERE group_id = ? AND id != ? AND has_phone = 1`
        : `SELECT COUNT(*) AS c FROM members WHERE group_id = ? AND id != ?
             AND role IN ('leader','co_leader') AND has_phone = 1`,
    )
    .get(groupId, memberId) as { c: number };
  return row.c;
}

export function makeMeRouter(db: Db, now: () => number, pushSender: PushSender): Router {
  const router = Router();
  const auth = requireMember(db);

  // -------------------------------------------------------------------------
  // PATCH /me
  // -------------------------------------------------------------------------
  router.patch("/", auth, (req, res) => {
    const { memberId } = req.auth!;
    const body = UpdateMeSchema.parse(req.body);

    const updates: string[] = [];
    const params: unknown[] = [];

    if (body.paused !== undefined) {
      updates.push("paused = ?");
      params.push(body.paused ? 1 : 0);
    }
    if (body.background_allowed !== undefined) {
      updates.push("background_allowed = ?");
      params.push(body.background_allowed ? 1 : 0);
    }

    if (updates.length > 0) {
      params.push(memberId);
      db.prepare(`UPDATE members SET ${updates.join(", ")} WHERE id = ?`).run(...params);
    }

    const memberRow = db
      .prepare(
        `SELECT m.*, p.lat, p.lng, p.accuracy, p.altitude, p.battery_level, p.fix_time, p.received_at
         FROM members m LEFT JOIN positions p ON p.member_id = m.id
         WHERE m.id = ?`,
      )
      .get(memberId) as MemberWithPositionRow;

    res.json({ member: buildMemberView(memberRow) });
  });

  // -------------------------------------------------------------------------
  // PUT /me/position  – clock rule: fix_time = now - max(0, sent_at - recorded_at)
  // -------------------------------------------------------------------------
  router.put("/position", auth, (req, res) => {
    const { memberId, tripEndsAt } = req.auth!;
    const ts = now();

    if (tripEndsAt < ts) {
      res.status(410).json({ error: "Trip has ended" });
      return;
    }

    const pausedRow = db
      .prepare("SELECT paused, lost_at FROM members WHERE id = ?")
      .get(memberId) as { paused: number; lost_at: number | null } | undefined;
    if (pausedRow?.paused && pausedRow.lost_at == null) {
      // Acknowledge so a late flush does not retry, but keep the last position.
      res.json({ ok: true, ignored: true });
      return;
    }

    const body = PositionPayloadSchema.parse(req.body);

    // Server-corrected fix time (clamped to [0, now])
    const transit = Math.max(0, body.sent_at - body.recorded_at);
    const fixTime = Math.min(ts, ts - transit);

    const result = db
      .prepare(
        `INSERT INTO positions
           (member_id, lat, lng, accuracy, altitude, battery_level, fix_time, received_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(member_id) DO UPDATE SET
           lat          = excluded.lat,
           lng          = excluded.lng,
           accuracy     = excluded.accuracy,
           altitude     = excluded.altitude,
           battery_level = excluded.battery_level,
           fix_time     = excluded.fix_time,
           received_at  = excluded.received_at
         WHERE excluded.fix_time > positions.fix_time`,
      )
      .run(
        memberId,
        body.lat,
        body.lng,
        body.accuracy ?? null,
        body.altitude ?? null,
        body.battery_level ?? null,
        fixTime,
        ts,
      );

    if (result.changes === 0) {
      // Stale fix – we already have a newer one; acknowledge without storing
      res.json({ ok: true, ignored: true });
      return;
    }

    res.status(204).end();
  });

  // -------------------------------------------------------------------------
  // PUT /me/push-token – register / update Expo push token
  // -------------------------------------------------------------------------
  router.put("/push-token", auth, (req, res) => {
    const { memberId } = req.auth!;
    const body = PushTokenBodySchema.parse(req.body);

    // Clear the same token from any other member row (device reused / reinstall)
    db.prepare("UPDATE members SET push_token = NULL WHERE push_token = ?").run(body.token);

    db.prepare("UPDATE members SET push_token = ?, push_locale = ? WHERE id = ?").run(
      body.token,
      body.locale,
      memberId,
    );

    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // POST /me/lost – raise I'm-lost alert
  // -------------------------------------------------------------------------
  router.post("/lost", auth, (req, res) => {
    const { memberId, groupId, tripEndsAt } = req.auth!;
    const ts = now();

    if (tripEndsAt < ts) {
      res.status(410).json({ error: "Trip has ended" });
      return;
    }

    const body = LostBodySchema.parse(req.body);

    // Idempotency: same alert_id already processed → return current state
    const me = db
      .prepare("SELECT lost_alert_id, lost_at FROM members WHERE id = ?")
      .get(memberId) as { lost_alert_id: string | null; lost_at: number | null };

    // Idempotent retry: same alert_id, even after resolve, changes nothing.
    if (me.lost_alert_id === body.alert_id) {
      const recipients = countLostRecipients(db, groupId, memberId);
      res.json({ lost_at: me.lost_at, recipients });
      return;
    }

    // Clock rule (same as position fix_time)
    const transit = Math.max(0, body.sent_at - body.recorded_at);
    const lostAt = Math.min(ts, ts - transit);

    db.prepare("UPDATE members SET lost_at = ?, lost_alert_id = ? WHERE id = ?").run(
      lostAt,
      body.alert_id,
      memberId,
    );

    const group = db.prepare("SELECT type FROM groups WHERE id = ?").get(groupId) as {
      type: string;
    };

    const intended = db
      .prepare(
        group.type === "family"
          ? `SELECT id, name, push_token, push_locale, role
             FROM members WHERE group_id = ? AND id != ? AND has_phone = 1`
          : `SELECT id, name, push_token, push_locale, role
             FROM members WHERE group_id = ? AND id != ?
               AND role IN ('leader','co_leader') AND has_phone = 1`,
      )
      .all(groupId, memberId) as MemberPushRow[];

    const meName = (
      db.prepare("SELECT name FROM members WHERE id = ?").get(memberId) as {
        name: string;
      }
    ).name;

    const pushTargets = intended.filter((t) => t.push_token);
    if (pushTargets.length > 0) {
      const messages: PushMessage[] = pushTargets.map((t) => ({
        to: t.push_token!,
        title: t.push_locale === "ar" ? "تنبيه: فقد أحد الأعضاء" : "Alert: Member lost",
        body: t.push_locale === "ar" ? `${meName} ضائع` : `${meName} is lost`,
        data: { type: "lost", memberId },
        channelId: "alerts",
        priority: "high" as const,
        sound: "default",
        ttl: 3600,
        _memberId: t.id,
      }));
      void pushSender.send(messages, { retries: 3 }).catch(console.error);
    }

    res.json({ lost_at: lostAt, recipients: intended.length });
  });

  // -------------------------------------------------------------------------
  // DELETE /me/lost – resolve own I'm-lost alert
  // -------------------------------------------------------------------------
  router.delete("/lost", auth, (req, res) => {
    const { memberId } = req.auth!;
    db.prepare("UPDATE members SET lost_at = NULL WHERE id = ?").run(memberId);
    res.status(204).end();
  });

  // -------------------------------------------------------------------------
  // POST /me/headcount – mark self present
  // -------------------------------------------------------------------------
  router.post("/headcount", auth, (req, res) => {
    const { memberId, groupId, tripEndsAt } = req.auth!;
    const ts = now();

    if (tripEndsAt < ts) {
      res.status(410).json({ error: "Trip has ended" });
      return;
    }

    const group = db
      .prepare("SELECT headcount_started_at FROM groups WHERE id = ?")
      .get(groupId) as { headcount_started_at: number | null };
    if (group.headcount_started_at == null) {
      res.status(400).json({ error: "No headcount is in progress" });
      return;
    }

    const me = db
      .prepare("SELECT checked_in_at FROM members WHERE id = ?")
      .get(memberId) as { checked_in_at: number | null };
    if (me.checked_in_at == null) {
      db.prepare("UPDATE members SET checked_in_at = ? WHERE id = ?").run(ts, memberId);
    }

    res.status(204).end();
  });

  // -------------------------------------------------------------------------
  // DELETE /me – leave the group
  // -------------------------------------------------------------------------
  router.delete("/", auth, (req, res) => {
    const { memberId, groupId } = req.auth!;

    const me = db.prepare("SELECT role FROM members WHERE id = ?").get(memberId) as
      Pick<MemberRow, "role"> | undefined;
    if (!me) {
      res.status(404).json({ error: "Member not found" });
      return;
    }

    const otherPhoneCount = (
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM members WHERE group_id = ? AND id != ? AND has_phone = 1",
        )
        .get(groupId, memberId) as { c: number }
    ).c;

    if (otherPhoneCount === 0) {
      // Last phone-holding member – leftover no-phone rows cannot use the group.
      db.prepare("DELETE FROM groups WHERE id = ?").run(groupId);
      res.status(204).end();
      return;
    }

    if (me.role === "leader") {
      // Try oldest co-leader who has a phone
      const nextLeader = db
        .prepare(
          `SELECT id FROM members
           WHERE group_id = ? AND id != ? AND role = 'co_leader' AND has_phone = 1
           ORDER BY joined_at ASC LIMIT 1`,
        )
        .get(groupId, memberId) as { id: number } | undefined;

      if (nextLeader) {
        db.prepare("UPDATE members SET role = 'leader' WHERE id = ?").run(nextLeader.id);
      } else {
        const group = db.prepare("SELECT type FROM groups WHERE id = ?").get(groupId) as GroupRow;

        if (group.type === "tour") {
          res.status(409).json({
            error: "Cannot leave: no co-leader to take over. Promote a co-leader first.",
          });
          return;
        }

        // Family with no co-leader: oldest remaining phone-holding member becomes leader
        const oldest = db
          .prepare(
            `SELECT id FROM members
             WHERE group_id = ? AND id != ? AND has_phone = 1
             ORDER BY joined_at ASC LIMIT 1`,
          )
          .get(groupId, memberId) as { id: number };
        db.prepare("UPDATE members SET role = 'leader' WHERE id = ?").run(oldest.id);
      }
    }

    db.prepare("DELETE FROM members WHERE id = ?").run(memberId);
    res.status(204).end();
  });

  return router;
}
