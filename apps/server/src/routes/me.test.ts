import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { openDb, Db } from "../db";
import type { CreateGroupResponse, JoinResponse } from "@ayna/shared";

type App = ReturnType<typeof createApp>;

function makeApp(overrides?: { now?: () => number; db?: Db }): App {
  const db = overrides?.db ?? openDb(":memory:");
  return createApp({ db, now: overrides?.now });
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
  overrides?: Partial<typeof BASE_TOUR>
): Promise<CreateGroupResponse> {
  const res = await request(app)
    .post("/groups")
    .send({ ...BASE_TOUR, ...overrides });
  if (res.status !== 201)
    throw new Error(`createGroup failed: ${JSON.stringify(res.body)}`);
  return res.body as CreateGroupResponse;
}

async function joinGroup(app: App, code: string): Promise<JoinResponse> {
  const res = await request(app)
    .post("/groups/join")
    .send({ code, name: "Member", phone: "+20000000001" });
  if (res.status !== 201)
    throw new Error(`joinGroup failed: ${JSON.stringify(res.body)}`);
  return res.body as JoinResponse;
}

// ---------------------------------------------------------------------------
// PATCH /me
// ---------------------------------------------------------------------------

describe("PATCH /me", () => {
  let app: App;
  beforeEach(() => {
    app = makeApp();
  });

  it("can pause sharing", async () => {
    const { token } = await createGroup(app);
    const res = await request(app)
      .patch("/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ paused: true });
    expect(res.status).toBe(200);
    expect(res.body.member.paused).toBe(true);
  });

  it("can resume sharing", async () => {
    const { token } = await createGroup(app);
    await request(app)
      .patch("/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ paused: true });
    const res = await request(app)
      .patch("/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ paused: false });
    expect(res.status).toBe(200);
    expect(res.body.member.paused).toBe(false);
  });

  it("rejects extra keys (.strict)", async () => {
    const { token } = await createGroup(app);
    const res = await request(app)
      .patch("/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ paused: true, role: "leader" });
    expect(res.status).toBe(400);
  });

  it("returns 401 without a token", async () => {
    const res = await request(app).patch("/me").send({ paused: true });
    expect(res.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// PUT /me/position
// ---------------------------------------------------------------------------

describe("PUT /me/position", () => {
  it("stores a fresh position and returns 204", async () => {
    const app = makeApp();
    const { token } = await createGroup(app);
    const ts = Date.now();
    const res = await request(app)
      .put("/me/position")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.4225, lng: 39.8262, accuracy: 15, recorded_at: ts - 1000, sent_at: ts });
    expect(res.status).toBe(204);
  });

  it("applies clock rule: fix_time = now - (sent_at - recorded_at)", async () => {
    const frozenNow = Date.now();
    const app = makeApp({ now: () => frozenNow });
    const { token } = await createGroup(app);

    const delay = 10 * 60 * 1000; // 10 min
    await request(app)
      .put("/me/position")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.42, lng: 39.83, accuracy: 10, recorded_at: frozenNow - delay, sent_at: frozenNow });

    const getRes = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${token}`);
    expect(getRes.body.me.position.fix_time).toBe(frozenNow - delay);
  });

  it("fix_time is never later than now (fast phone clock clamped)", async () => {
    const frozenNow = Date.now();
    const app = makeApp({ now: () => frozenNow });
    const { token } = await createGroup(app);

    // recorded_at > sent_at ⟹ transit < 0 ⟹ clamp to 0 ⟹ fix_time = now
    await request(app)
      .put("/me/position")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.42, lng: 39.83, accuracy: 10, recorded_at: frozenNow + 5000, sent_at: frozenNow });

    const getRes = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${token}`);
    expect(getRes.body.me.position.fix_time).toBe(frozenNow);
  });

  it("an older fix does not overwrite a newer stored fix", async () => {
    let tick = Date.now();
    const app = makeApp({ now: () => tick });
    const { token } = await createGroup(app);

    // Store a "new" fix
    await request(app)
      .put("/me/position")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.4225, lng: 39.8262, accuracy: 10, recorded_at: tick - 1000, sent_at: tick });

    // Advance real clock slightly
    tick += 500;

    // Send a fix that is 20 min older (fix_time = tick - 20min < stored fix_time)
    const oldDelay = 20 * 60 * 1000;
    const staleRes = await request(app)
      .put("/me/position")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.4000, lng: 39.8000, accuracy: 50, recorded_at: tick - oldDelay, sent_at: tick });

    expect(staleRes.status).toBe(200);
    expect(staleRes.body.ignored).toBe(true);

    // Position unchanged
    const getRes = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${token}`);
    expect(getRes.body.me.position.lat).toBeCloseTo(21.4225);
  });

  it("ignores a position while the member is paused", async () => {
    const app = makeApp();
    const { token } = await createGroup(app);
    const ts = Date.now();
    await request(app)
      .put("/me/position")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.4225, lng: 39.8262, accuracy: 10, recorded_at: ts - 1000, sent_at: ts });

    await request(app)
      .patch("/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ paused: true });

    const pausedRes = await request(app)
      .put("/me/position")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.5, lng: 39.9, accuracy: 8, recorded_at: ts, sent_at: ts + 1000 });
    expect(pausedRes.status).toBe(200);
    expect(pausedRes.body.ignored).toBe(true);

    const getRes = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    expect(getRes.body.me.position.lat).toBeCloseTo(21.4225);
    expect(getRes.body.me.paused).toBe(true);
  });

  it("returns 410 when the trip has ended", async () => {
    let clockMs = Date.now();
    const tripEnd = clockMs + 5000;
    const app = makeApp({ now: () => clockMs });
    const { token } = await createGroup(app, { trip_ends_at: tripEnd });

    // Advance clock past trip end
    clockMs = tripEnd + 1000;

    const res = await request(app)
      .put("/me/position")
      .set("Authorization", `Bearer ${token}`)
      .send({ lat: 21.42, lng: 39.83, accuracy: 10, recorded_at: clockMs - 1000, sent_at: clockMs });
    expect(res.status).toBe(410);
  });

  it("returns 401 without a token", async () => {
    const app = makeApp();
    const ts = Date.now();
    const res = await request(app)
      .put("/me/position")
      .send({ lat: 21.42, lng: 39.83, accuracy: 10, recorded_at: ts - 1000, sent_at: ts });
    expect(res.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// DELETE /me – leave group
// ---------------------------------------------------------------------------

describe("DELETE /me", () => {
  let app: App;
  beforeEach(() => {
    app = makeApp();
  });

  it("member leaves; their token returns 401 afterward", async () => {
    const { group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);

    expect((await request(app).delete("/me").set("Authorization", `Bearer ${memberToken}`)).status).toBe(204);
    expect((await request(app).get("/group").set("Authorization", `Bearer ${memberToken}`)).status).toBe(401);
  });

  it("Tour leader cannot leave without a co-leader when others remain", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    await joinGroup(app, group.join_code!);

    const res = await request(app)
      .delete("/me")
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(res.status).toBe(409);
  });

  it("last member leaving deletes the group", async () => {
    const { token: leaderToken } = await createGroup(app);
    expect((await request(app).delete("/me").set("Authorization", `Bearer ${leaderToken}`)).status).toBe(204);
    expect((await request(app).get("/group").set("Authorization", `Bearer ${leaderToken}`)).status).toBe(401);
  });

  it("leader leaving promotes oldest co-leader to leader", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: coToken, member: coMember } = await joinGroup(app, group.join_code!);

    await request(app)
      .patch(`/members/${coMember.id}`)
      .set("Authorization", `Bearer ${leaderToken}`)
      .send({ role: "co_leader" });

    await request(app).delete("/me").set("Authorization", `Bearer ${leaderToken}`);

    const res = await request(app).get("/group").set("Authorization", `Bearer ${coToken}`);
    expect(res.status).toBe(200);
    expect(res.body.me.role).toBe("leader");
  });

  it("Family leader without co-leader promotes oldest member", async () => {
    const { token: leaderToken, group } = await createGroup(app, { type: "family" });
    const { token: memberToken } = await joinGroup(app, group.join_code!);

    await request(app).delete("/me").set("Authorization", `Bearer ${leaderToken}`);

    const res = await request(app).get("/group").set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(200);
    expect(res.body.me.role).toBe("leader");
  });
});
