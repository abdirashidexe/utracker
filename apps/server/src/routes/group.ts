/**
 * Authenticated group-state routes (all require a valid Bearer token):
 *   GET    /group                – polling endpoint; returns full group state
 *   PATCH  /group                – update hotel fields or extend trip
 *   POST   /group/code           – rotate the join code
 *   PUT    /group/meeting-point  – set or update the meeting point (leaders only)
 *   DELETE /group/meeting-point  – clear the meeting point (leaders only)
 *   POST   /group/headcount      – start a headcount (leaders only)
 *   DELETE /group/headcount      – end the headcount and clear check-ins
 */
import { Router } from "express";
import { MeetingPointBodySchema, UpdateGroupSchema } from "@ayna/shared";
import { requireMember } from "../auth";
import { buildGroupView, buildMemberView, Db, GroupRow, MemberWithPositionRow } from "../db";
import { generateJoinCode } from "../joinCode";

const MAX_TRIP_DAYS = 90;

export function makeGroupRouter(db: Db, now: () => number): Router {
  const router = Router();
  const auth = requireMember(db);

  // -------------------------------------------------------------------------
  // GET /group – main polling endpoint
  // -------------------------------------------------------------------------
  router.get("/", auth, (req, res) => {
    const { memberId, groupId, role } = req.auth!;
    const ts = now();

    const group = db.prepare("SELECT * FROM groups WHERE id = ?").get(groupId) as GroupRow;

    const seeAll = group.type === "family" || role === "leader" || role === "co_leader" ? 1 : 0;

    const rows = db
      .prepare(
        `SELECT m.id, m.name, m.phone, m.role, m.paused, m.background_allowed, m.joined_at,
                m.group_id, m.token_hash, m.lost_at, m.has_phone, m.checked_in_at,
                p.lat, p.lng, p.accuracy, p.altitude, p.battery_level, p.fix_time, p.received_at
         FROM members m
         LEFT JOIN positions p ON p.member_id = m.id
         WHERE m.group_id = ? AND (? = 1 OR m.role IN ('leader','co_leader') OR m.id = ?)
         ORDER BY m.joined_at`,
      )
      .all(groupId, seeAll, memberId) as MemberWithPositionRow[];

    const meRow = rows.find((r) => r.id === memberId)!;
    const others = rows.filter((r) => r.id !== memberId);

    res.json({
      group: buildGroupView(group, role),
      me: buildMemberView(meRow),
      members: others.map(buildMemberView),
      server_time: ts,
    });
  });

  // -------------------------------------------------------------------------
  // PATCH /group – update hotel fields or extend trip end
  // -------------------------------------------------------------------------
  router.patch("/", auth, (req, res) => {
    const { groupId, role } = req.auth!;

    if (role !== "leader" && role !== "co_leader") {
      res.status(403).json({ error: "Only leaders can update the group" });
      return;
    }

    const body = UpdateGroupSchema.parse(req.body);
    const ts = now();

    const group = db.prepare("SELECT * FROM groups WHERE id = ?").get(groupId) as GroupRow;

    if (body.trip_ends_at !== undefined) {
      if (body.trip_ends_at <= group.trip_ends_at) {
        res.status(400).json({ error: "trip_ends_at can only be extended, not shortened" });
        return;
      }
      if (body.trip_ends_at > ts + MAX_TRIP_DAYS * 24 * 60 * 60 * 1000) {
        res.status(400).json({
          error: `trip_ends_at cannot be more than ${MAX_TRIP_DAYS} days in the future`,
        });
        return;
      }
    }

    const updates: string[] = [];
    const params: unknown[] = [];

    if (body.trip_ends_at !== undefined) {
      updates.push("trip_ends_at = ?");
      params.push(body.trip_ends_at);
    }
    if (body.hotel_name !== undefined) {
      updates.push("hotel_name = ?");
      params.push(body.hotel_name);
    }
    if (body.hotel_name_ar !== undefined) {
      updates.push("hotel_name_ar = ?");
      params.push(body.hotel_name_ar);
    }
    if (body.hotel_address !== undefined) {
      updates.push("hotel_address = ?");
      params.push(body.hotel_address);
    }
    if (body.hotel_address_ar !== undefined) {
      updates.push("hotel_address_ar = ?");
      params.push(body.hotel_address_ar);
    }

    if (updates.length > 0) {
      params.push(groupId);
      db.prepare(`UPDATE groups SET ${updates.join(", ")} WHERE id = ?`).run(...params);
    }

    const updated = db.prepare("SELECT * FROM groups WHERE id = ?").get(groupId) as GroupRow;
    res.json({ group: buildGroupView(updated, role) });
  });

  // -------------------------------------------------------------------------
  // POST /group/code – rotate the join code
  // -------------------------------------------------------------------------
  router.post("/code", auth, (req, res) => {
    const { groupId, role } = req.auth!;

    if (role !== "leader" && role !== "co_leader") {
      res.status(403).json({ error: "Only leaders can rotate the join code" });
      return;
    }

    const newCode = generateJoinCode(db);
    db.prepare("UPDATE groups SET join_code = ? WHERE id = ?").run(newCode, groupId);

    res.json({ join_code: newCode });
  });

  // -------------------------------------------------------------------------
  // PUT /group/meeting-point – set or update the meeting point
  // -------------------------------------------------------------------------
  router.put("/meeting-point", auth, (req, res) => {
    const { groupId, role } = req.auth!;
    const ts = now();

    if (role !== "leader" && role !== "co_leader") {
      res.status(403).json({ error: "Only leaders can set the meeting point" });
      return;
    }

    const body = MeetingPointBodySchema.parse(req.body);

    db.prepare(
      `UPDATE groups
         SET meeting_lat = ?, meeting_lng = ?, meeting_note = ?, meeting_set_at = ?
       WHERE id = ?`,
    ).run(body.lat, body.lng, body.note, ts, groupId);

    const updated = db.prepare("SELECT * FROM groups WHERE id = ?").get(groupId) as GroupRow;

    res.json({ group: buildGroupView(updated, role) });
  });

  // -------------------------------------------------------------------------
  // DELETE /group/meeting-point – clear the meeting point
  // -------------------------------------------------------------------------
  router.delete("/meeting-point", auth, (req, res) => {
    const { groupId, role } = req.auth!;

    if (role !== "leader" && role !== "co_leader") {
      res.status(403).json({ error: "Only leaders can clear the meeting point" });
      return;
    }

    db.prepare(
      `UPDATE groups
         SET meeting_lat = NULL, meeting_lng = NULL, meeting_note = '', meeting_set_at = NULL
       WHERE id = ?`,
    ).run(groupId);

    res.status(204).end();
  });

  // -------------------------------------------------------------------------
  // POST /group/headcount – start a headcount
  // -------------------------------------------------------------------------
  router.post("/headcount", auth, (req, res) => {
    const { groupId, role, tripEndsAt } = req.auth!;
    const ts = now();

    if (tripEndsAt < ts) {
      res.status(410).json({ error: "Trip has ended" });
      return;
    }

    if (role !== "leader" && role !== "co_leader") {
      res.status(403).json({ error: "Only leaders can start a headcount" });
      return;
    }

    const group = db.prepare("SELECT * FROM groups WHERE id = ?").get(groupId) as GroupRow;
    if (group.headcount_started_at != null) {
      res.status(409).json({ error: "A headcount is already in progress" });
      return;
    }

    db.prepare("UPDATE members SET checked_in_at = NULL WHERE group_id = ?").run(groupId);
    db.prepare("UPDATE groups SET headcount_started_at = ? WHERE id = ?").run(ts, groupId);

    const updated = db.prepare("SELECT * FROM groups WHERE id = ?").get(groupId) as GroupRow;
    res.json({ group: buildGroupView(updated, role) });
  });

  // -------------------------------------------------------------------------
  // DELETE /group/headcount – end a headcount
  // -------------------------------------------------------------------------
  router.delete("/headcount", auth, (req, res) => {
    const { groupId, role } = req.auth!;

    if (role !== "leader" && role !== "co_leader") {
      res.status(403).json({ error: "Only leaders can end a headcount" });
      return;
    }

    const group = db.prepare("SELECT * FROM groups WHERE id = ?").get(groupId) as GroupRow;
    if (group.headcount_started_at == null) {
      res.status(400).json({ error: "No headcount is in progress" });
      return;
    }

    db.prepare("UPDATE members SET checked_in_at = NULL WHERE group_id = ?").run(groupId);
    db.prepare("UPDATE groups SET headcount_started_at = NULL WHERE id = ?").run(groupId);

    res.status(204).end();
  });

  return router;
}
