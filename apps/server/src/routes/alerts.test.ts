/**
 * Phase 5 alert route tests.
 *
 * Covers:
 *  - POST /me/lost: clock rule, idempotency (including after resolve), visibility, 410
 *  - DELETE /me/lost and DELETE /members/:id/lost permission rules
 *  - POST /members/:id/find: throttle, unavailable, permission rules
 *  - PUT /group/meeting-point and DELETE /group/meeting-point
 *  - PUT /me/push-token: deduplication, never in GET /group
 *  - Outsiders and removed tokens get nothing
 *  - Push failure does not fail POST /me/lost
 *  - Migration: a version-1 database keeps its data
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import Database from "better-sqlite3";
import fs from "fs";
import os from "os";
import path from "path";
import { createApp } from "../app";
import { openDb, Db } from "../db";
import { hashToken } from "../auth";
import type { CreateGroupResponse, JoinResponse } from "@ayna/shared";
import { NoopPushSender, PushMessage, PushSender, PushSendOptions } from "../push";

type App = ReturnType<typeof createApp>;

class SpyPushSender implements PushSender {
  readonly sent: PushMessage[][] = [];
  async send(messages: PushMessage[], _options?: PushSendOptions): Promise<void> {
    this.sent.push(messages);
  }
  get flat(): PushMessage[] {
    return this.sent.flat();
  }
  clear(): void {
    this.sent.length = 0;
  }
}

class FailingPushSender implements PushSender {
  async send(): Promise<void> {
    throw new Error("push service down");
  }
}

function makeApp(overrides?: { now?: () => number; db?: Db; pushSender?: PushSender }): App {
  const db = overrides?.db ?? openDb(":memory:");
  return createApp({
    db,
    now: overrides?.now,
    pushSender: overrides?.pushSender ?? new NoopPushSender(),
  });
}

const BASE_TOUR = {
  name: "Test Tour",
  type: "tour" as "tour" | "family",
  trip_ends_at: Date.now() + 7 * 24 * 60 * 60 * 1000,
  creator_name: "Leader",
  creator_phone: "+10000000001",
};

async function createGroup(
  app: App,
  overrides?: Partial<typeof BASE_TOUR>,
): Promise<CreateGroupResponse> {
  const res = await request(app)
    .post("/groups")
    .send({ ...BASE_TOUR, ...overrides });
  if (res.status !== 201) throw new Error(`createGroup: ${JSON.stringify(res.body)}`);
  return res.body as CreateGroupResponse;
}

async function joinGroup(
  app: App,
  code: string,
  overrides?: { name?: string; phone?: string },
): Promise<JoinResponse> {
  const res = await request(app)
    .post("/groups/join")
    .send({
      code,
      name: "Member",
      phone: "+20000000001",
      ...overrides,
    });
  if (res.status !== 201) throw new Error(`joinGroup: ${JSON.stringify(res.body)}`);
  return res.body as JoinResponse;
}

const BASE_LOST = {
  alert_id: "11111111-1111-4111-8111-111111111111",
  recorded_at: Date.now() - 2000,
  sent_at: Date.now(),
};

async function registerToken(app: App, token: string, push: string, locale: "en" | "ar" = "en") {
  const res = await request(app)
    .put("/me/push-token")
    .set("Authorization", `Bearer ${token}`)
    .send({ token: push, locale });
  expect(res.status).toBe(200);
}

async function waitFor(pred: () => boolean, ms = 500): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > ms) throw new Error("waitFor timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe("POST /me/lost", () => {
  let app: App;
  let spy: SpyPushSender;
  beforeEach(() => {
    spy = new SpyPushSender();
    app = makeApp({ pushSender: spy });
  });

  it("sets lost_at and returns the intended recipient count", async () => {
    const { token, group } = await createGroup(app);
    const { token: mToken } = await joinGroup(app, group.join_code!, { phone: "+2001" });
    await registerToken(app, token, "ExponentPushToken[leader]");

    const ts = Date.now();
    const res = await request(app)
      .post("/me/lost")
      .set("Authorization", `Bearer ${mToken}`)
      .send({ ...BASE_LOST, recorded_at: ts - 3000, sent_at: ts });

    expect(res.status).toBe(200);
    expect(res.body.lost_at).toBeGreaterThan(0);
    expect(res.body.recipients).toBe(1);
  });

  it("applies clock rule: lost_at = server_now - transit", async () => {
    const frozenNow = Date.now();
    const app2 = makeApp({ now: () => frozenNow });
    const { token } = await createGroup(app2);
    const delay = 5000;
    const res = await request(app2)
      .post("/me/lost")
      .set("Authorization", `Bearer ${token}`)
      .send({
        alert_id: "22222222-2222-4222-8222-222222222222",
        recorded_at: frozenNow - delay,
        sent_at: frozenNow,
      });
    expect(res.status).toBe(200);
    expect(res.body.lost_at).toBe(frozenNow - delay);
  });

  it("is idempotent: same alert_id does not re-raise or re-push", async () => {
    const { token, group } = await createGroup(app);
    await registerToken(app, token, "ExponentPushToken[leader]");
    const { token: mToken } = await joinGroup(app, group.join_code!, { phone: "+2001b" });

    await request(app).post("/me/lost").set("Authorization", `Bearer ${mToken}`).send(BASE_LOST);
    await waitFor(() => spy.flat.length > 0);
    spy.clear();

    const res = await request(app)
      .post("/me/lost")
      .set("Authorization", `Bearer ${mToken}`)
      .send(BASE_LOST);
    expect(res.status).toBe(200);
    expect(spy.flat).toHaveLength(0);
  });

  it("repeating an alert_id after resolve does not re-raise", async () => {
    const { token, group } = await createGroup(app);
    await registerToken(app, token, "ExponentPushToken[leader2]");
    const { token: mToken } = await joinGroup(app, group.join_code!, { phone: "+2001c" });

    await request(app).post("/me/lost").set("Authorization", `Bearer ${mToken}`).send(BASE_LOST);
    await request(app).delete("/me/lost").set("Authorization", `Bearer ${mToken}`);
    spy.clear();

    const res = await request(app)
      .post("/me/lost")
      .set("Authorization", `Bearer ${mToken}`)
      .send(BASE_LOST);
    expect(res.status).toBe(200);
    expect(res.body.lost_at).toBeNull();
    expect(spy.flat).toHaveLength(0);

    const groupRes = await request(app).get("/group").set("Authorization", `Bearer ${mToken}`);
    expect(groupRes.body.me.lost_at).toBeNull();
  });

  it("tour: only sends push to leaders, not regular members", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    await registerToken(app, leaderToken, "ExponentPushToken[leader3]");

    const { token: memberToken } = await joinGroup(app, group.join_code!, {
      name: "Member",
      phone: "+2002",
    });
    await registerToken(app, memberToken, "ExponentPushToken[member1]");

    const { token: coToken, member: coMember } = await joinGroup(app, group.join_code!, {
      name: "CoLeader",
      phone: "+2003",
    });
    await request(app)
      .patch(`/members/${coMember.id}`)
      .set("Authorization", `Bearer ${leaderToken}`)
      .send({ role: "co_leader" });
    await registerToken(app, coToken, "ExponentPushToken[coleader1]");

    spy.clear();
    const { token: lostToken } = await joinGroup(app, group.join_code!, {
      name: "Lost",
      phone: "+2004",
    });
    await request(app)
      .post("/me/lost")
      .set("Authorization", `Bearer ${lostToken}`)
      .send({
        alert_id: "33333333-3333-4333-8333-333333333333",
        recorded_at: Date.now() - 1000,
        sent_at: Date.now(),
      });

    await waitFor(() => spy.flat.length >= 2);
    const tokens = spy.flat.map((m) => m.to);
    expect(tokens).toContain("ExponentPushToken[leader3]");
    expect(tokens).toContain("ExponentPushToken[coleader1]");
    expect(tokens).not.toContain("ExponentPushToken[member1]");
  });

  it("family: sends push to all other members", async () => {
    const { token: leaderToken, group } = await createGroup(app, {
      type: "family",
    });
    const { token: mToken } = await joinGroup(app, group.join_code!, {
      phone: "+2005",
    });
    await registerToken(app, mToken, "ExponentPushToken[family1]");

    spy.clear();
    await request(app)
      .post("/me/lost")
      .set("Authorization", `Bearer ${leaderToken}`)
      .send({
        alert_id: "44444444-4444-4444-8444-444444444444",
        recorded_at: Date.now() - 1000,
        sent_at: Date.now(),
      });

    await waitFor(() => spy.flat.length > 0);
    expect(spy.flat.map((m) => m.to)).toContain("ExponentPushToken[family1]");
  });

  it("returns 410 when the trip has ended", async () => {
    let clockMs = Date.now();
    const tripEnd = clockMs + 5000;
    const app2 = makeApp({ now: () => clockMs });
    const { token } = await createGroup(app2, { trip_ends_at: tripEnd });
    clockMs = tripEnd + 1;
    const res = await request(app2)
      .post("/me/lost")
      .set("Authorization", `Bearer ${token}`)
      .send(BASE_LOST);
    expect(res.status).toBe(410);
  });

  it("lost_at is visible in GET /group for the requester", async () => {
    const { token } = await createGroup(app);
    await request(app).post("/me/lost").set("Authorization", `Bearer ${token}`).send(BASE_LOST);
    const res = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    expect(res.body.me.lost_at).toBeGreaterThan(0);
  });

  it("tour member cannot see another member's lost_at (Section 5)", async () => {
    const { group } = await createGroup(app);
    const { token: m1Token } = await joinGroup(app, group.join_code!, { phone: "+2006" });
    const { token: m2Token } = await joinGroup(app, group.join_code!, { phone: "+2007" });
    await request(app)
      .post("/me/lost")
      .set("Authorization", `Bearer ${m2Token}`)
      .send({
        alert_id: "77777777-7777-4777-8777-777777777777",
        recorded_at: Date.now() - 1000,
        sent_at: Date.now(),
      });

    const m2 = await request(app).get("/group").set("Authorization", `Bearer ${m2Token}`);
    const res = await request(app).get("/group").set("Authorization", `Bearer ${m1Token}`);
    const otherIds = (res.body.members as { id: number }[]).map((m) => m.id);
    expect(otherIds).not.toContain(m2.body.me.id);
    expect((res.body.members as { lost_at: number | null }[]).some((m) => m.lost_at != null)).toBe(
      false,
    );
  });

  it("push_token never appears in GET /group response", async () => {
    const { token } = await createGroup(app);
    await registerToken(app, token, "ExponentPushToken[secret]");
    const res = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain("ExponentPushToken[secret]");
    expect(text).not.toContain("push_token");
  });

  it("push failure does not fail the lost request", async () => {
    const failApp = makeApp({ pushSender: new FailingPushSender() });
    const { token, group } = await createGroup(failApp);
    await registerToken(failApp, token, "ExponentPushToken[leaderFail]");
    const { token: mToken } = await joinGroup(failApp, group.join_code!, { phone: "+2008" });
    const res = await request(failApp)
      .post("/me/lost")
      .set("Authorization", `Bearer ${mToken}`)
      .send({
        alert_id: "88888888-8888-4888-8888-888888888888",
        recorded_at: Date.now() - 1000,
        sent_at: Date.now(),
      });
    expect(res.status).toBe(200);
    expect(res.body.lost_at).toBeGreaterThan(0);
  });

  it("returns 401 without a token", async () => {
    const res = await request(app).post("/me/lost").send(BASE_LOST);
    expect(res.status).toBe(401);
  });

  it("removed token cannot raise lost", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken, member } = await joinGroup(app, group.join_code!, {
      phone: "+2009",
    });
    await request(app)
      .delete(`/members/${member.id}`)
      .set("Authorization", `Bearer ${leaderToken}`);
    const res = await request(app)
      .post("/me/lost")
      .set("Authorization", `Bearer ${memberToken}`)
      .send(BASE_LOST);
    expect(res.status).toBe(401);
  });
});

describe("DELETE /me/lost", () => {
  it("clears lost_at", async () => {
    const app = makeApp();
    const { token } = await createGroup(app);
    await request(app).post("/me/lost").set("Authorization", `Bearer ${token}`).send(BASE_LOST);
    await request(app).delete("/me/lost").set("Authorization", `Bearer ${token}`);
    const res = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    expect(res.body.me.lost_at).toBeNull();
  });
});

describe("DELETE /members/:id/lost", () => {
  let app: App;
  beforeEach(() => {
    app = makeApp();
  });

  async function setupLostMember(): Promise<{
    leaderToken: string;
    memberToken: string;
    memberId: number;
  }> {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken, member } = await joinGroup(app, group.join_code!, {
      phone: "+3001",
    });
    await request(app)
      .post("/me/lost")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({
        alert_id: "55555555-5555-4555-8555-555555555555",
        recorded_at: Date.now() - 1000,
        sent_at: Date.now(),
      });
    return { leaderToken, memberToken, memberId: member.id };
  }

  it("leader can resolve a member's lost alert", async () => {
    const { leaderToken, memberId } = await setupLostMember();
    const res = await request(app)
      .delete(`/members/${memberId}/lost`)
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(res.status).toBe(204);
  });

  it("tour member cannot resolve another member's lost alert", async () => {
    const { group } = await createGroup(app);
    const { token: m1Token } = await joinGroup(app, group.join_code!, { phone: "+3002" });
    const { member: m2 } = await joinGroup(app, group.join_code!, { phone: "+3003" });

    const res = await request(app)
      .delete(`/members/${m2.id}/lost`)
      .set("Authorization", `Bearer ${m1Token}`);
    expect(res.status).toBe(403);
  });

  it("family member can resolve another member's lost alert", async () => {
    const app2 = makeApp();
    const { group } = await createGroup(app2, { type: "family" });
    const { token: m1Token } = await joinGroup(app2, group.join_code!, { phone: "+3004" });
    const { token: m2Token, member: m2 } = await joinGroup(app2, group.join_code!, {
      phone: "+3005",
    });
    await request(app2)
      .post("/me/lost")
      .set("Authorization", `Bearer ${m2Token}`)
      .send({
        alert_id: "66666666-6666-4666-8666-666666666666",
        recorded_at: Date.now() - 1000,
        sent_at: Date.now(),
      });

    const res = await request(app2)
      .delete(`/members/${m2.id}/lost`)
      .set("Authorization", `Bearer ${m1Token}`);
    expect(res.status).toBe(204);
  });

  it("cannot resolve a member from another group (Section 5)", async () => {
    const { token: leaderA } = await createGroup(app);
    const { group: groupB } = await createGroup(app);
    const { member: memberB } = await joinGroup(app, groupB.join_code!, {
      phone: "+3006",
    });
    const res = await request(app)
      .delete(`/members/${memberB.id}/lost`)
      .set("Authorization", `Bearer ${leaderA}`);
    expect(res.status).toBe(404);
  });
});

describe("POST /members/:id/find", () => {
  let app: App;
  let spy: SpyPushSender;

  beforeEach(() => {
    spy = new SpyPushSender();
    app = makeApp({ pushSender: spy });
  });

  it("returns unavailable when target has no push token", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { member } = await joinGroup(app, group.join_code!, { phone: "+4001" });
    const res = await request(app)
      .post(`/members/${member.id}/find`)
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(res.status).toBe(200);
    expect(res.body.result).toBe("unavailable");
  });

  it("returns sent and sends push when target has a push token", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: mToken, member } = await joinGroup(app, group.join_code!, {
      phone: "+4002",
    });
    await registerToken(app, mToken, "ExponentPushToken[find1]");

    spy.clear();
    const res = await request(app)
      .post(`/members/${member.id}/find`)
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(res.status).toBe(200);
    expect(res.body.result).toBe("sent");
    expect(spy.flat[0].to).toBe("ExponentPushToken[find1]");
    expect(spy.flat[0].body).toContain("is looking for you");
  });

  it("throttles to once per 60 s per target", async () => {
    let tick = Date.now();
    const app2 = makeApp({ now: () => tick, pushSender: spy });
    const { token: leaderToken, group } = await createGroup(app2);
    const { token: mToken, member } = await joinGroup(app2, group.join_code!, {
      phone: "+4003",
    });
    await registerToken(app2, mToken, "ExponentPushToken[find2]");

    await request(app2)
      .post(`/members/${member.id}/find`)
      .set("Authorization", `Bearer ${leaderToken}`);

    const res = await request(app2)
      .post(`/members/${member.id}/find`)
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(res.body.result).toBe("unavailable");

    tick += 61_000;
    const res2 = await request(app2)
      .post(`/members/${member.id}/find`)
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(res2.body.result).toBe("sent");
  });

  it("tour member cannot use Find", async () => {
    const { group } = await createGroup(app);
    const { token: m1Token } = await joinGroup(app, group.join_code!, { phone: "+4004" });
    const { member: m2 } = await joinGroup(app, group.join_code!, { phone: "+4005" });
    const res = await request(app)
      .post(`/members/${m2.id}/find`)
      .set("Authorization", `Bearer ${m1Token}`);
    expect(res.status).toBe(403);
  });

  it("family member can use Find", async () => {
    const { group } = await createGroup(app, { type: "family" });
    const { token: m1Token } = await joinGroup(app, group.join_code!, { phone: "+4004f" });
    const { token: m2Token, member: m2 } = await joinGroup(app, group.join_code!, {
      phone: "+4005f",
    });
    await registerToken(app, m2Token, "ExponentPushToken[findFam]");
    const res = await request(app)
      .post(`/members/${m2.id}/find`)
      .set("Authorization", `Bearer ${m1Token}`);
    expect(res.status).toBe(200);
    expect(res.body.result).toBe("sent");
  });

  it("cannot Find a member from another group (Section 5)", async () => {
    const { token: leaderA } = await createGroup(app);
    const { group: groupB } = await createGroup(app);
    const { member: memberB } = await joinGroup(app, groupB.join_code!, {
      phone: "+4006",
    });
    const res = await request(app)
      .post(`/members/${memberB.id}/find`)
      .set("Authorization", `Bearer ${leaderA}`);
    expect(res.status).toBe(404);
  });

  it("removed token cannot use Find", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken, member } = await joinGroup(app, group.join_code!, {
      phone: "+4007",
    });
    await request(app)
      .delete(`/members/${member.id}`)
      .set("Authorization", `Bearer ${leaderToken}`);
    const res = await request(app)
      .post(`/members/${member.id}/find`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(401);
  });
});

describe("PUT /me/push-token", () => {
  it("saves the token and clears it from any other member", async () => {
    const db = openDb(":memory:");
    const app = makeApp({ db });
    const { token: t1, member: m1, group } = await createGroup(app);
    const { token: t2, member: m2 } = await joinGroup(app, group.join_code!, { phone: "+5001" });

    await registerToken(app, t1, "ExponentPushToken[dedup]");
    await registerToken(app, t2, "ExponentPushToken[dedup]", "ar");

    const row1 = db.prepare("SELECT push_token FROM members WHERE id = ?").get(m1.id) as {
      push_token: string | null;
    };
    const row2 = db
      .prepare("SELECT push_token, push_locale FROM members WHERE id = ?")
      .get(m2.id) as {
      push_token: string | null;
      push_locale: string;
    };
    expect(row1.push_token).toBeNull();
    expect(row2.push_token).toBe("ExponentPushToken[dedup]");
    expect(row2.push_locale).toBe("ar");
  });

  it("rejects extra keys (.strict)", async () => {
    const app = makeApp();
    const { token } = await createGroup(app);
    const res = await request(app)
      .put("/me/push-token")
      .set("Authorization", `Bearer ${token}`)
      .send({ token: "ExponentPushToken[x]", locale: "en", extra: true });
    expect(res.status).toBe(400);
  });

  it("returns 401 without a token", async () => {
    const app = makeApp();
    const res = await request(app)
      .put("/me/push-token")
      .send({ token: "ExponentPushToken[x]", locale: "en" });
    expect(res.status).toBe(401);
  });
});

describe("meeting point routes", () => {
  let app: App;
  beforeEach(() => {
    app = makeApp();
  });

  it("leader can set the meeting point", async () => {
    const { token } = await createGroup(app);
    const res = await request(app)
      .put("/group/meeting-point")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.4229, lng: 39.826, note: "Gate 79" });
    expect(res.status).toBe(200);
    expect(res.body.group.meeting_point.lat).toBeCloseTo(21.4229);
    expect(res.body.group.meeting_point.note).toBe("Gate 79");
    expect(res.body.group.meeting_point.set_at).toBeGreaterThan(0);
  });

  it("meeting point is visible in GET /group", async () => {
    const { token } = await createGroup(app);
    await request(app)
      .put("/group/meeting-point")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.4229, lng: 39.826, note: "Gate 79" });
    const res = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    expect(res.body.group.meeting_point).not.toBeNull();
    expect(res.body.group.meeting_point.note).toBe("Gate 79");
  });

  it("leader can clear the meeting point", async () => {
    const { token } = await createGroup(app);
    await request(app)
      .put("/group/meeting-point")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.4229, lng: 39.826, note: "Gate 79" });
    const del = await request(app)
      .delete("/group/meeting-point")
      .set("Authorization", `Bearer ${token}`);
    expect(del.status).toBe(204);
    const res = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    expect(res.body.group.meeting_point).toBeNull();
  });

  it("tour member cannot set the meeting point", async () => {
    const { group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!, { phone: "+6001" });
    const res = await request(app)
      .put("/group/meeting-point")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ lat: 21.4229, lng: 39.826, note: "Gate 79" });
    expect(res.status).toBe(403);
  });

  it("family member cannot set the meeting point", async () => {
    const { group } = await createGroup(app, { type: "family" });
    const { token: memberToken } = await joinGroup(app, group.join_code!, { phone: "+6002" });
    const res = await request(app)
      .put("/group/meeting-point")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ lat: 21.4229, lng: 39.826, note: "Gate 79" });
    expect(res.status).toBe(403);
  });

  it("note defaults to empty string if omitted", async () => {
    const { token } = await createGroup(app);
    const res = await request(app)
      .put("/group/meeting-point")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.4229, lng: 39.826 });
    expect(res.status).toBe(200);
    expect(res.body.group.meeting_point.note).toBe("");
  });
});

describe("migration v1 → v2 keeps data", () => {
  let dbPath: string;

  afterEach(() => {
    for (const suffix of ["", "-wal", "-shm"]) {
      const p = dbPath + suffix;
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  });

  it("existing members and positions survive the migration", async () => {
    dbPath = path.join(
      os.tmpdir(),
      `ayna-mig-${Date.now()}-${Math.random().toString(16).slice(2)}.db`,
    );
    const raw = new Database(dbPath);
    raw.exec(`
      CREATE TABLE groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('family','tour')),
        join_code TEXT NOT NULL UNIQUE,
        trip_ends_at INTEGER NOT NULL,
        hotel_name TEXT,
        hotel_name_ar TEXT,
        hotel_address TEXT,
        hotel_address_ar TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('leader','co_leader','member')),
        token_hash TEXT NOT NULL UNIQUE,
        paused INTEGER NOT NULL DEFAULT 0,
        background_allowed INTEGER NOT NULL DEFAULT 1,
        joined_at INTEGER NOT NULL
      );
      CREATE TABLE positions (
        member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        accuracy REAL,
        altitude REAL,
        battery_level REAL,
        fix_time INTEGER NOT NULL,
        received_at INTEGER NOT NULL
      );
    `);
    const now = Date.now();
    const token = "migration-token-abc";
    raw
      .prepare(
        `INSERT INTO groups (name, type, join_code, trip_ends_at, created_at)
       VALUES ('Keep Me', 'tour', 'ABCD2345', ?, ?)`,
      )
      .run(now + 86400000, now);
    raw
      .prepare(
        `INSERT INTO members (group_id, name, phone, role, token_hash, joined_at)
       VALUES (1, 'Leader', '+1', 'leader', ?, ?)`,
      )
      .run(hashToken(token), now);
    raw
      .prepare(
        `INSERT INTO positions (member_id, lat, lng, accuracy, fix_time, received_at)
       VALUES (1, 21.42, 39.83, 10, ?, ?)`,
      )
      .run(now - 1000, now);
    raw.pragma("user_version = 1");
    raw.close();

    const db = openDb(dbPath);
    expect(db.pragma("user_version", { simple: true })).toBe(3);

    const app = createApp({ db, pushSender: new NoopPushSender() });
    const check = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    expect(check.status).toBe(200);
    expect(check.body.group.name).toBe("Keep Me");
    expect(check.body.me.position.lat).toBeCloseTo(21.42);
    expect(check.body.group.meeting_point).toBeNull();
    expect(check.body.me.lost_at).toBeNull();
    expect(check.body.me.has_phone).toBe(true);
    expect(check.body.group.headcount.active).toBe(false);
    db.close();
  });
});
