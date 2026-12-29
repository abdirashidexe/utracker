/**
 * Public routes (no auth required):
 *   POST /groups        – create a group
 *   POST /groups/join   – join a group
 */
import { Router } from "express";
import {
  CreateGroupSchema,
  JoinBodySchema,
  JoinCodeSchema,
  normalizeJoinCode,
} from "@ayna/shared";
import { generateToken, hashToken } from "../auth";
import { buildGroupView, buildMemberView, Db, GroupRow, MemberWithPositionRow } from "../db";
import { generateJoinCode } from "../joinCode";
import { JoinRateLimiter } from "../rateLimit";

const MAX_TRIP_DAYS = 90;

export function makeGroupsRouter(
  db: Db,
  now: () => number,
  rateLimiter: JoinRateLimiter
): Router {
  const router = Router();

  // -------------------------------------------------------------------------
  // POST /groups – create a new group, return token + member + group
  // -------------------------------------------------------------------------
  router.post("/", (req, res) => {
    const body = CreateGroupSchema.parse(req.body);
    const ts = now();

    if (body.trip_ends_at <= ts) {
      res.status(400).json({ error: "trip_ends_at must be in the future" });
      return;
    }
    if (body.trip_ends_at > ts + MAX_TRIP_DAYS * 24 * 60 * 60 * 1000) {
      res
        .status(400)
        .json({ error: `trip_ends_at cannot be more than ${MAX_TRIP_DAYS} days in the future` });
      return;
    }

    const token = generateToken();
    const tokenHash = hashToken(token);
    const joinCode = generateJoinCode(db);

    const groupId = db
      .prepare(
        `INSERT INTO groups
           (name, type, join_code, trip_ends_at,
            hotel_name, hotel_name_ar, hotel_address, hotel_address_ar, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        body.name,
        body.type,
        joinCode,
        body.trip_ends_at,
        body.hotel_name ?? null,
        body.hotel_name_ar ?? null,
        body.hotel_address ?? null,
        body.hotel_address_ar ?? null,
        ts
      ).lastInsertRowid as number;

    const memberId = db
      .prepare(
        `INSERT INTO members
           (group_id, name, phone, role, token_hash, paused, background_allowed, joined_at)
         VALUES (?, ?, ?, 'leader', ?, 0, 1, ?)`
      )
      .run(groupId, body.creator_name, body.creator_phone, tokenHash, ts)
      .lastInsertRowid as number;

    const group = db
      .prepare("SELECT * FROM groups WHERE id = ?")
      .get(groupId) as GroupRow;
    const memberRow = db
      .prepare(
        `SELECT m.*, p.lat, p.lng, p.accuracy, p.altitude, p.battery_level, p.fix_time, p.received_at
         FROM members m LEFT JOIN positions p ON p.member_id = m.id
         WHERE m.id = ?`
      )
      .get(memberId) as MemberWithPositionRow;

    res.status(201).json({
      token,
      member: buildMemberView(memberRow),
      group: buildGroupView(group, "leader"),
    });
  });

  // -------------------------------------------------------------------------
  // POST /groups/join – join an existing group
  // -------------------------------------------------------------------------
  router.post("/join", (req, res) => {
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";

    if (rateLimiter.isBlocked(ip)) {
      res
        .status(429)
        .json({ error: "Too many failed attempts. Please try again later." });
      return;
    }

    const body = JoinBodySchema.parse(req.body);
    const code = normalizeJoinCode(body.code);

    // Validate code format
    const codeResult = JoinCodeSchema.safeParse(code);
    if (!codeResult.success) {
      rateLimiter.recordFailure(ip);
      res.status(400).json({ error: "Invalid code format" });
      return;
    }

    const ts = now();
    const group = db
      .prepare(
        "SELECT * FROM groups WHERE join_code = ? AND trip_ends_at > ?"
      )
      .get(code, ts) as GroupRow | undefined;

    if (!group) {
      rateLimiter.recordFailure(ip);
      res.status(404).json({ error: "Invalid or expired code" });
      return;
    }

    const token = generateToken();
    const tokenHash = hashToken(token);

    const memberId = db
      .prepare(
        `INSERT INTO members
           (group_id, name, phone, role, token_hash, paused, background_allowed, joined_at)
         VALUES (?, ?, ?, 'member', ?, 0, 1, ?)`
      )
      .run(group.id, body.name, body.phone, tokenHash, ts)
      .lastInsertRowid as number;

    const memberRow = db
      .prepare(
        `SELECT m.*, p.lat, p.lng, p.accuracy, p.altitude, p.battery_level, p.fix_time, p.received_at
         FROM members m LEFT JOIN positions p ON p.member_id = m.id
         WHERE m.id = ?`
      )
      .get(memberId) as MemberWithPositionRow;

    res.status(201).json({
      token,
      member: buildMemberView(memberRow),
      group: buildGroupView(group, "member"),
    });
  });

  return router;
}
