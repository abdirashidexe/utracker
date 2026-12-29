import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { openDb } from "../db";
import type { CreateGroupResponse, JoinResponse } from "@ayna/shared";

type App = ReturnType<typeof createApp>;

function makeApp(): App {
  return createApp({ db: openDb(":memory:") });
}

const BASE_GROUP = {
  name: "Test Group",
  type: "tour" as const,
  trip_ends_at: Date.now() + 7 * 24 * 60 * 60 * 1000,
  creator_name: "Leader",
  creator_phone: "+10000000001",
};

async function createGroup(app: App): Promise<CreateGroupResponse> {
  const res = await request(app).post("/groups").send(BASE_GROUP);
  if (res.status !== 201) throw new Error(`createGroup failed: ${JSON.stringify(res.body)}`);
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
  if (res.status !== 201) throw new Error(`joinGroup failed: ${JSON.stringify(res.body)}`);
  return res.body as JoinResponse;
}

// ---------------------------------------------------------------------------
// PATCH /members/:id – promote / demote
// ---------------------------------------------------------------------------

describe("PATCH /members/:id", () => {
  let app: App;
  beforeEach(() => {
    app = makeApp();
  });

  it("leader can promote a member to co-leader", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { member } = await joinGroup(app, group.join_code!);

    const res = await request(app)
      .patch(`/members/${member.id}`)
      .set("Authorization", `Bearer ${leaderToken}`)
      .send({ role: "co_leader" });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("co_leader");
  });

  it("leader can demote co-leader back to member", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { member } = await joinGroup(app, group.join_code!);

    await request(app)
      .patch(`/members/${member.id}`)
      .set("Authorization", `Bearer ${leaderToken}`)
      .send({ role: "co_leader" });

    const res = await request(app)
      .patch(`/members/${member.id}`)
      .set("Authorization", `Bearer ${leaderToken}`)
      .send({ role: "member" });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("member");
  });

  it("only the leader can promote (co-leader cannot)", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { member: member1, token: coToken } = await joinGroup(app, group.join_code!, {
      name: "CoLeader",
      phone: "+20000000001",
    });
    const { member: member2 } = await joinGroup(app, group.join_code!, {
      name: "Member2",
      phone: "+30000000001",
    });

    // Promote member1 to co-leader
    await request(app)
      .patch(`/members/${member1.id}`)
      .set("Authorization", `Bearer ${leaderToken}`)
      .send({ role: "co_leader" });

    // co-leader tries to promote member2 → 403
    const res = await request(app)
      .patch(`/members/${member2.id}`)
      .set("Authorization", `Bearer ${coToken}`)
      .send({ role: "co_leader" });
    expect(res.status).toBe(403);
  });

  it("cannot promote a member from another group (Section 5)", async () => {
    const { token: leaderA } = await createGroup(app);
    const resB = await createGroup(app);
    const memberBId = resB.member.id;

    const res = await request(app)
      .patch(`/members/${memberBId}`)
      .set("Authorization", `Bearer ${leaderA}`)
      .send({ role: "co_leader" });
    expect(res.status).toBe(404);
  });

  it("rejects extra keys (.strict)", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { member } = await joinGroup(app, group.join_code!);

    const res = await request(app)
      .patch(`/members/${member.id}`)
      .set("Authorization", `Bearer ${leaderToken}`)
      .send({ role: "co_leader", admin: true });
    expect(res.status).toBe(400);
  });

  it("returns 401 without token", async () => {
    const res = await request(app).patch("/members/1").send({ role: "co_leader" });
    expect(res.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// DELETE /members/:id – remove
// ---------------------------------------------------------------------------

describe("DELETE /members/:id", () => {
  let app: App;
  beforeEach(() => {
    app = makeApp();
  });

  it("leader can remove a regular member", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken, member } = await joinGroup(app, group.join_code!);

    const res = await request(app)
      .delete(`/members/${member.id}`)
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(res.status).toBe(204);

    // Removed member's token is now invalid
    const afterRes = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(afterRes.status).toBe(401);
  });

  it("cannot remove a member from another group (Section 5)", async () => {
    const { token: leaderA } = await createGroup(app);
    const resB = await createGroup(app);
    const memberBId = resB.member.id;

    const res = await request(app)
      .delete(`/members/${memberBId}`)
      .set("Authorization", `Bearer ${leaderA}`);
    expect(res.status).toBe(404);
  });

  it("cannot remove self via this endpoint", async () => {
    const { token: leaderToken, member } = await createGroup(app);

    const res = await request(app)
      .delete(`/members/${member.id}`)
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(res.status).toBe(400);
  });

  it("regular member cannot remove others", async () => {
    const { group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!, {
      phone: "+20000000001",
    });
    const { member: other } = await joinGroup(app, group.join_code!, {
      name: "Other",
      phone: "+30000000001",
    });

    const res = await request(app)
      .delete(`/members/${other.id}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(403);
  });

  it("returns 401 without token", async () => {
    const res = await request(app).delete("/members/1");
    expect(res.status).toBe(401);
  });
});
