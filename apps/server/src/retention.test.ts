import { describe, it, expect } from "vitest";
import { openDb } from "./db";
import { purgeExpired } from "./retention";
import { generateToken, hashToken } from "./auth";
import { generateJoinCode } from "./joinCode";

function makeDb() {
  return openDb(":memory:");
}

function insertGroup(
  db: ReturnType<typeof openDb>,
  tripEndsAt: number,
  now: number
) {
  const code = generateJoinCode(db);
  const gid = db
    .prepare(
      `INSERT INTO groups (name, type, join_code, trip_ends_at, created_at)
       VALUES ('G', 'tour', ?, ?, ?)`
    )
    .run(code, tripEndsAt, now).lastInsertRowid as number;
  const hash = hashToken(generateToken());
  db.prepare(
    `INSERT INTO members (group_id, name, phone, role, token_hash, joined_at)
     VALUES (?, 'L', '+1', 'leader', ?, ?)`
  ).run(gid, hash, now);
  return gid;
}

describe("purgeExpired", () => {
  it("deletes groups 7 days after trip_ends_at", () => {
    const db = makeDb();
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const expiredEnd = now - sevenDaysMs - 1;   // just past the cutoff
    const activeEnd = now - sevenDaysMs + 60_000; // still inside the grace period

    insertGroup(db, expiredEnd, now - sevenDaysMs - 10_000);
    const activeId = insertGroup(db, activeEnd, now - sevenDaysMs + 50_000);

    const { deletedGroups } = purgeExpired(db, now);

    expect(deletedGroups).toBe(1);
    const remaining = db
      .prepare("SELECT id FROM groups")
      .all() as { id: number }[];
    expect(remaining.map((r) => r.id)).toContain(activeId);
    expect(remaining).toHaveLength(1);
  });

  it("cascades to delete members and positions", () => {
    const db = makeDb();
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const expiredEnd = now - sevenDaysMs - 1;
    const gid = insertGroup(db, expiredEnd, now - sevenDaysMs - 10_000);

    // Add a position for the member
    const memberId = (
      db.prepare("SELECT id FROM members WHERE group_id = ?").get(gid) as {
        id: number;
      }
    ).id;
    db.prepare(
      `INSERT INTO positions (member_id, lat, lng, accuracy, fix_time, received_at)
       VALUES (?, 21.4, 39.8, 10, ?, ?)`
    ).run(memberId, now - 1000, now);

    purgeExpired(db, now);

    const members = db.prepare("SELECT id FROM members").all();
    const positions = db.prepare("SELECT member_id FROM positions").all();
    expect(members).toHaveLength(0);
    expect(positions).toHaveLength(0);
  });

  it("does not delete active groups", () => {
    const db = makeDb();
    const now = Date.now();
    insertGroup(db, now + 86400000, now);

    const { deletedGroups } = purgeExpired(db, now);
    expect(deletedGroups).toBe(0);
  });

  it("returns 0 when nothing to purge", () => {
    const db = makeDb();
    const { deletedGroups } = purgeExpired(db, Date.now());
    expect(deletedGroups).toBe(0);
  });
});
