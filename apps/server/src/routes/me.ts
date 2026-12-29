/**
 * Self-management routes (all require a valid Bearer token):
 *   PATCH  /me           – update paused / background_allowed
 *   PUT    /me/position  – submit a location fix
 *   DELETE /me           – leave the group
 */
import { Router } from "express";
import { PositionPayloadSchema, UpdateMeSchema } from "@ayna/shared";
import { requireMember } from "../auth";
import { buildMemberView, Db, GroupRow, MemberRow, MemberWithPositionRow } from "../db";

export function makeMeRouter(db: Db, now: () => number): Router {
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
      db.prepare(`UPDATE members SET ${updates.join(", ")} WHERE id = ?`).run(
        ...params
      );
    }

    const memberRow = db
      .prepare(
        `SELECT m.*, p.lat, p.lng, p.accuracy, p.altitude, p.battery_level, p.fix_time, p.received_at
         FROM members m LEFT JOIN positions p ON p.member_id = m.id
         WHERE m.id = ?`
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
         WHERE excluded.fix_time > positions.fix_time`
      )
      .run(
        memberId,
        body.lat,
        body.lng,
        body.accuracy ?? null,
        body.altitude ?? null,
        body.battery_level ?? null,
        fixTime,
        ts
      );

    if (result.changes === 0) {
      // Stale fix – we already have a newer one; acknowledge without storing
      res.json({ ok: true, ignored: true });
      return;
    }

    res.status(204).end();
  });

  // -------------------------------------------------------------------------
  // DELETE /me – leave the group
  // -------------------------------------------------------------------------
  router.delete("/", auth, (req, res) => {
    const { memberId, groupId } = req.auth!;

    const me = db
      .prepare("SELECT role FROM members WHERE id = ?")
      .get(memberId) as Pick<MemberRow, "role"> | undefined;
    if (!me) {
      res.status(404).json({ error: "Member not found" });
      return;
    }

    if (me.role === "leader") {
      // Try oldest co-leader first
      const nextLeader = db
        .prepare(
          `SELECT id FROM members
           WHERE group_id = ? AND id != ? AND role = 'co_leader'
           ORDER BY joined_at ASC LIMIT 1`
        )
        .get(groupId, memberId) as { id: number } | undefined;

      if (nextLeader) {
        db.prepare("UPDATE members SET role = 'leader' WHERE id = ?").run(
          nextLeader.id
        );
      } else {
        const otherCount = (
          db
            .prepare(
              "SELECT COUNT(*) AS c FROM members WHERE group_id = ? AND id != ?"
            )
            .get(groupId, memberId) as { c: number }
        ).c;

        if (otherCount === 0) {
          // Last member – delete the whole group (cascade removes self)
          db.prepare("DELETE FROM groups WHERE id = ?").run(groupId);
          res.status(204).end();
          return;
        }

        const group = db
          .prepare("SELECT type FROM groups WHERE id = ?")
          .get(groupId) as GroupRow;

        if (group.type === "tour") {
          res.status(409).json({
            error:
              "Cannot leave: no co-leader to take over. Promote a co-leader first.",
          });
          return;
        }

        // Family with no co-leader: oldest remaining member becomes leader
        const oldest = db
          .prepare(
            `SELECT id FROM members
             WHERE group_id = ? AND id != ?
             ORDER BY joined_at ASC LIMIT 1`
          )
          .get(groupId, memberId) as { id: number };
        db.prepare("UPDATE members SET role = 'leader' WHERE id = ?").run(
          oldest.id
        );
      }
    }

    db.prepare("DELETE FROM members WHERE id = ?").run(memberId);
    res.status(204).end();
  });

  return router;
}
