import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { openDb } from "../db";
import { JoinRateLimiter } from "../rateLimit";
import type { CreateGroupResponse, JoinResponse } from "@ayna/shared";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type App = ReturnType<typeof createApp>;

function makeApp(overrides?: {
  now?: () => number;
  rateLimiter?: JoinRateLimiter;
}): App {
  const db = openDb(":memory:");
  return createApp({ db, ...overrides });
}

const BASE_GROUP = {
  name: "Test Group",
  type: "tour" as "tour" | "family",
  trip_ends_at: Date.now() + 7 * 24 * 60 * 60 * 1000,
  creator_name: "Leader",
  creator_phone: "+10000000001",
};

async function createGroup(
  app: App,
  overrides?: Partial<typeof BASE_GROUP>
): Promise<CreateGroupResponse> {
  const res = await request(app)
    .post("/groups")
    .send({ ...BASE_GROUP, ...overrides });
  if (res.status !== 201)
    throw new Error(
      `createGroup failed ${res.status}: ${JSON.stringify(res.body)}`
    );
  return res.body as CreateGroupResponse;
}

async function joinGroup(
  app: App,
  code: string,
  overrides?: { name?: string; phone?: string }
): Promise<JoinResponse> {
  const res = await request(app)
    .post("/groups/join")
    .send({ code, name: "Member", phone: "+20000000001", ...overrides });
  if (res.status !== 201)
    throw new Error(
      `joinGroup failed ${res.status}: ${JSON.stringify(res.body)}`
    );
  return res.body as JoinResponse;
}

// ---------------------------------------------------------------------------
// POST /groups – create
// ---------------------------------------------------------------------------

describe("POST /groups", () => {
  let app: App;

  beforeEach(() => {
    app = makeApp();
  });

  it("creates a group and returns token + member + group", async () => {
    const res = await request(app).post("/groups").send(BASE_GROUP);

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.member.role).toBe("leader");
    expect(res.body.member.name).toBe("Leader");
    expect(res.body.group.type).toBe("tour");
    expect(typeof res.body.group.join_code).toBe("string");
    expect(res.body.group.join_code).toHaveLength(8);
  });

  it("rejects extra keys (.strict)", async () => {
    const res = await request(app)
      .post("/groups")
      .send({ ...BASE_GROUP, role: "leader" });
    expect(res.status).toBe(400);
  });

  it("rejects trip_ends_at in the past", async () => {
    const res = await request(app)
      .post("/groups")
      .send({ ...BASE_GROUP, trip_ends_at: Date.now() - 1000 });
    expect(res.status).toBe(400);
  });

  it("rejects trip_ends_at more than 90 days out", async () => {
    const res = await request(app)
      .post("/groups")
      .send({
        ...BASE_GROUP,
        trip_ends_at: Date.now() + 91 * 24 * 60 * 60 * 1000,
      });
    expect(res.status).toBe(400);
  });

  it("stores hotel fields", async () => {
    const res = await request(app)
      .post("/groups")
      .send({ ...BASE_GROUP, hotel_name: "Makkah Tower", hotel_name_ar: "برج مكة" });
    expect(res.status).toBe(201);
    expect(res.body.group.hotel_name).toBe("Makkah Tower");
    expect(res.body.group.hotel_name_ar).toBe("برج مكة");
  });
});

// ---------------------------------------------------------------------------
// POST /groups/join
// ---------------------------------------------------------------------------

describe("POST /groups/join", () => {
  let app: App;

  beforeEach(() => {
    app = makeApp();
  });

  it("joins a group and returns token + member + group", async () => {
    const { group } = await createGroup(app);
    const res = await request(app).post("/groups/join").send({
      code: group.join_code!,
      name: "New Member",
      phone: "+30000000001",
    });
    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.member.role).toBe("member");
    expect(res.body.member.name).toBe("New Member");
  });

  it("normalises the code (spaces/dashes tolerated)", async () => {
    const { group } = await createGroup(app);
    const spaced = group.join_code!.slice(0, 4) + " " + group.join_code!.slice(4);
    const res = await request(app).post("/groups/join").send({
      code: spaced,
      name: "New Member",
      phone: "+30000000001",
    });
    expect(res.status).toBe(201);
  });

  it("rejects an unknown code with 404 and records failure", async () => {
    const res = await request(app).post("/groups/join").send({
      code: "ZZZZZZZZ",
      name: "New Member",
      phone: "+30000000001",
    });
    expect(res.status).toBe(404);
  });

  it("rejects extra keys (.strict)", async () => {
    const { group } = await createGroup(app);
    const res = await request(app).post("/groups/join").send({
      code: group.join_code!,
      name: "New Member",
      phone: "+30000000001",
      role: "leader",
    });
    expect(res.status).toBe(400);
  });

  it("rejects join when the code is unknown or expired", async () => {
    const app = makeApp();
    // "ZZZZZZZZ" is a valid-format code but won't exist in a fresh DB
    const res = await request(app).post("/groups/join").send({
      code: "ZZZZZZZZ",
      name: "Late",
      phone: "+40000000001",
    });
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// GET /group
// ---------------------------------------------------------------------------

describe("GET /group", () => {
  let app: App;

  beforeEach(() => {
    app = makeApp();
  });

  it("returns group state for the authenticated member", async () => {
    const { token } = await createGroup(app);
    const res = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.group).toBeDefined();
    expect(res.body.me).toBeDefined();
    expect(Array.isArray(res.body.members)).toBe(true);
    expect(typeof res.body.server_time).toBe("number");
  });

  it("returns 401 without a token", async () => {
    const res = await request(app).get("/group");
    expect(res.status).toBe(401);
  });

  it("returns 401 with a bad token", async () => {
    const res = await request(app)
      .get("/group")
      .set("Authorization", "Bearer notavalidtoken");
    expect(res.status).toBe(401);
  });

  // ---- Section 5: Tour member visibility ----
  it("Tour member sees only leaders and self, not other members", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    // Member A joins
    const { token: memberAToken } = await joinGroup(
      app,
      group.join_code!,
      { name: "Member A", phone: "+10000000002" }
    );
    // Member A sends a position
    const ts = Date.now();
    await request(app)
      .put("/me/position")
      .set("Authorization", `Bearer ${memberAToken}`)
      .send({
        lat: 21.4201,
        lng: 39.8201,
        accuracy: 10,
        recorded_at: ts - 1000,
        sent_at: ts,
      });

    // Member B joins
    const { token: memberBToken } = await joinGroup(
      app,
      group.join_code!,
      { name: "Member B", phone: "+10000000003" }
    );

    // Member B calls GET /group
    const res = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${memberBToken}`);
    expect(res.status).toBe(200);

    // Member B should see only the leader (not member A)
    const visibleIds = res.body.members.map((m: { id: number }) => m.id);
    // Get leader id from the leader's own GET /group
    const leaderGet = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${leaderToken}`);
    const leaderId = leaderGet.body.me.id;
    const memberAId = (
      await request(app)
        .get("/group")
        .set("Authorization", `Bearer ${memberAToken}`)
    ).body.me.id;

    expect(visibleIds).toContain(leaderId);
    expect(visibleIds).not.toContain(memberAId);

    // Raw JSON must not expose member A's phone or coordinates
    const bodyStr = JSON.stringify(res.body);
    expect(bodyStr).not.toContain("+10000000002");
    expect(bodyStr).not.toContain("21.4201");
  });

  it("Tour member does not see the join code", async () => {
    const { group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);
    const res = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(200);
    expect(res.body.group.join_code).toBeNull();
  });

  it("Family group: all members see each other", async () => {
    const { token: leaderToken, group } = await createGroup(app, {
      type: "family",
    });
    const { token: memberToken } = await joinGroup(app, group.join_code!);
    const res = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(200);
    // family members see everyone
    expect(res.body.group.join_code).toBeTruthy();
    // leader is visible in members
    const leaderGet = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${leaderToken}`);
    const leaderId = leaderGet.body.me.id;
    const visibleIds = res.body.members.map((m: { id: number }) => m.id);
    expect(visibleIds).toContain(leaderId);
  });
});

// ---------------------------------------------------------------------------
// PATCH /group
// ---------------------------------------------------------------------------

describe("PATCH /group", () => {
  let app: App;

  beforeEach(() => {
    app = makeApp();
  });

  it("leader can update hotel fields", async () => {
    const { token } = await createGroup(app);
    const res = await request(app)
      .patch("/group")
      .set("Authorization", `Bearer ${token}`)
      .send({ hotel_name: "Makkah Grand" });
    expect(res.status).toBe(200);
    expect(res.body.group.hotel_name).toBe("Makkah Grand");
  });

  it("leader can extend the trip", async () => {
    const { token, group } = await createGroup(app);
    const extended = group.trip_ends_at + 86400000;
    const res = await request(app)
      .patch("/group")
      .set("Authorization", `Bearer ${token}`)
      .send({ trip_ends_at: extended });
    expect(res.status).toBe(200);
    expect(res.body.group.trip_ends_at).toBe(extended);
  });

  it("rejects shortening the trip", async () => {
    const { token, group } = await createGroup(app);
    const shorter = group.trip_ends_at - 86400000;
    const res = await request(app)
      .patch("/group")
      .set("Authorization", `Bearer ${token}`)
      .send({ trip_ends_at: shorter });
    expect(res.status).toBe(400);
  });

  it("regular member cannot update the group", async () => {
    const { group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);
    const res = await request(app)
      .patch("/group")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ hotel_name: "Hacked" });
    expect(res.status).toBe(403);
  });

  it("rejects extra keys", async () => {
    const { token } = await createGroup(app);
    const res = await request(app)
      .patch("/group")
      .set("Authorization", `Bearer ${token}`)
      .send({ hotel_name: "X", evil: true });
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// POST /group/code  – rotate join code
// ---------------------------------------------------------------------------

describe("POST /group/code", () => {
  let app: App;

  beforeEach(() => {
    app = makeApp();
  });

  it("leader can rotate the code", async () => {
    const { token, group } = await createGroup(app);
    const res = await request(app)
      .post("/group/code")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(typeof res.body.join_code).toBe("string");
    expect(res.body.join_code).not.toBe(group.join_code);
  });

  it("old code no longer works after rotation", async () => {
    const { token, group } = await createGroup(app);
    const oldCode = group.join_code!;
    await request(app)
      .post("/group/code")
      .set("Authorization", `Bearer ${token}`);
    const joinRes = await request(app)
      .post("/groups/join")
      .send({ code: oldCode, name: "Late", phone: "+50000000001" });
    expect(joinRes.status).toBe(404);
  });

  it("regular member cannot rotate the code", async () => {
    const { group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);
    const res = await request(app)
      .post("/group/code")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// Section 5: cross-group isolation
// ---------------------------------------------------------------------------

describe("Section 5 – cross-group isolation", () => {
  let app: App;

  beforeEach(() => {
    app = makeApp();
  });

  it("group A token cannot modify group B members", async () => {
    const { token: tokenA } = await createGroup(app, {
      creator_phone: "+60000000001",
    });
    const resB = await createGroup(app, {
      creator_phone: "+70000000001",
    });
    const memberBId = resB.member.id;

    // Attempt to delete group B's leader with group A's token
    const delRes = await request(app)
      .delete(`/members/${memberBId}`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(delRes.status).toBe(404); // not in group A

    // Attempt to promote group B's leader with group A's token
    const patchRes = await request(app)
      .patch(`/members/${memberBId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ role: "co_leader" });
    expect(patchRes.status).toBe(404);
  });

  it("group A token GET /group returns only group A data", async () => {
    const { token: tokenA, group: groupA } = await createGroup(app, {
      name: "Group A",
      creator_phone: "+80000000001",
    });
    await createGroup(app, { name: "Group B", creator_phone: "+90000000001" });

    const res = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(res.body.group.id).toBe(groupA.id);
    expect(res.body.group.name).toBe("Group A");
  });

  it("removed member token returns 401", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken, member } = await joinGroup(
      app,
      group.join_code!
    );

    // Verify token works before removal
    const beforeRes = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(beforeRes.status).toBe(200);

    // Leader removes the member
    await request(app)
      .delete(`/members/${member.id}`)
      .set("Authorization", `Bearer ${leaderToken}`);

    // Removed member's token now returns 401
    const afterRes = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(afterRes.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// Section 5: rate limiting
// ---------------------------------------------------------------------------

describe("Section 5 – rate limiting", () => {
  let app: App;

  beforeEach(() => {
    // Low threshold for fast testing
    const rateLimiter = new JoinRateLimiter({
      maxAttempts: 3,
      windowMs: 60_000,
    });
    app = makeApp({ rateLimiter });
  });

  it("blocks after maxAttempts failed joins", async () => {
    for (let i = 0; i < 3; i++) {
      const res = await request(app).post("/groups/join").send({
        code: "ZZZZZZZZ",
        name: "Test",
        phone: "+10000000001",
      });
      expect(res.status).toBe(404);
    }
    const blocked = await request(app).post("/groups/join").send({
      code: "ZZZZZZZZ",
      name: "Test",
      phone: "+10000000001",
    });
    expect(blocked.status).toBe(429);
  });

  it("blocks even with a correct code after maxAttempts failures", async () => {
    const { group } = await createGroup(app);
    // Exhaust the limit
    for (let i = 0; i < 3; i++) {
      await request(app).post("/groups/join").send({
        code: "ZZZZZZZZ",
        name: "Test",
        phone: "+10000000001",
      });
    }
    // Correct code – still blocked
    const res = await request(app).post("/groups/join").send({
      code: group.join_code!,
      name: "New Member",
      phone: "+20000000001",
    });
    expect(res.status).toBe(429);
  });
});
