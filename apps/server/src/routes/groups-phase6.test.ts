/**
 * Phase 6: headcount and no-phone members.
 *
 * Covers visibility, permission rules, token isolation, and lost-alert counts.
 */
import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { openDb } from "../db";
import type { CreateGroupResponse, JoinResponse } from "@ayna/shared";

type App = ReturnType<typeof createApp>;

function makeApp(): App {
  return createApp({ db: openDb(":memory:") });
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

async function addNoPhone(app: App, token: string, name: string) {
  const res = await request(app)
    .post("/members")
    .set("Authorization", `Bearer ${token}`)
    .send({ name });
  if (res.status !== 201) throw new Error(`addNoPhone: ${JSON.stringify(res.body)}`);
  return res.body.member as { id: number; name: string; has_phone: boolean; phone: string };
}

describe("POST /members – no-phone", () => {
  let app: App;
  beforeEach(() => {
    app = makeApp();
  });

  it("leader can add a no-phone member by name", async () => {
    const { token } = await createGroup(app);
    const res = await request(app)
      .post("/members")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Layla" });

    expect(res.status).toBe(201);
    expect(res.body.member.name).toBe("Layla");
    expect(res.body.member.has_phone).toBe(false);
    expect(res.body.member.phone).toBe("");
    expect(res.body.member.role).toBe("member");
    expect(res.body.token).toBeUndefined();
  });

  it("does not issue a usable token for a no-phone member", async () => {
    const { token, group } = await createGroup(app);
    const added = await addNoPhone(app, token, "Layla");

    const get = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    const ids = [get.body.me.id, ...get.body.members.map((m: { id: number }) => m.id)];
    expect(ids).toContain(added.id);
    expect(get.body.members.find((m: { id: number }) => m.id === added.id).has_phone).toBe(false);

    // Guessing tokens cannot authenticate as the no-phone row
    const guess = await request(app)
      .get("/group")
      .set("Authorization", "Bearer not-the-discarded-token");
    expect(guess.status).toBe(401);

    void group;
  });

  it("tour member cannot add a no-phone member", async () => {
    const { group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);
    const res = await request(app)
      .post("/members")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ name: "Layla" });
    expect(res.status).toBe(403);
  });

  it("returns 401 without a token", async () => {
    const res = await request(app).post("/members").send({ name: "Layla" });
    expect(res.status).toBe(401);
  });

  it("removed token cannot add a no-phone member", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);
    await request(app).delete("/me").set("Authorization", `Bearer ${memberToken}`);

    const res = await request(app)
      .post("/members")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ name: "Layla" });
    expect(res.status).toBe(401);
    void leaderToken;
  });

  it("cannot promote a no-phone member", async () => {
    const { token } = await createGroup(app);
    const added = await addNoPhone(app, token, "Layla");
    const res = await request(app)
      .patch(`/members/${added.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ role: "co_leader" });
    expect(res.status).toBe(400);
  });

  it("tour member GET /group does not include no-phone members", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    await addNoPhone(app, leaderToken, "SecretChild");
    const { token: memberToken } = await joinGroup(app, group.join_code!, {
      name: "Pilgrim",
      phone: "+2002",
    });

    const res = await request(app).get("/group").set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(200);
    const names = res.body.members.map((m: { name: string }) => m.name);
    expect(names).not.toContain("SecretChild");
    expect(JSON.stringify(res.body)).not.toContain("SecretChild");
  });

  it("family member GET /group includes no-phone members", async () => {
    const { token: leaderToken, group } = await createGroup(app, { type: "family" });
    await addNoPhone(app, leaderToken, "Layla");
    const { token: memberToken } = await joinGroup(app, group.join_code!);

    const res = await request(app).get("/group").set("Authorization", `Bearer ${memberToken}`);
    const names = res.body.members.map((m: { name: string }) => m.name);
    expect(names).toContain("Layla");
  });
});

describe("headcount", () => {
  let app: App;
  beforeEach(() => {
    app = makeApp();
  });

  it("leader can start a headcount; members see it on GET /group", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);

    const start = await request(app)
      .post("/group/headcount")
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(start.status).toBe(200);
    expect(start.body.group.headcount.active).toBe(true);

    const memberGet = await request(app)
      .get("/group")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(memberGet.body.group.headcount.active).toBe(true);
    expect(memberGet.body.me.checked_in).toBe(false);
  });

  it("starting twice returns 409", async () => {
    const { token } = await createGroup(app);
    await request(app).post("/group/headcount").set("Authorization", `Bearer ${token}`);
    const again = await request(app)
      .post("/group/headcount")
      .set("Authorization", `Bearer ${token}`);
    expect(again.status).toBe(409);
  });

  it("tour member cannot start or end a headcount", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);

    const start = await request(app)
      .post("/group/headcount")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(start.status).toBe(403);

    await request(app).post("/group/headcount").set("Authorization", `Bearer ${leaderToken}`);
    const end = await request(app)
      .delete("/group/headcount")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(end.status).toBe(403);
  });

  it("family member can check themselves in, cannot start a headcount", async () => {
    const { token: leaderToken, group } = await createGroup(app, { type: "family" });
    const { token: memberToken } = await joinGroup(app, group.join_code!);

    const startAsMember = await request(app)
      .post("/group/headcount")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(startAsMember.status).toBe(403);

    await request(app).post("/group/headcount").set("Authorization", `Bearer ${leaderToken}`);

    const checkIn = await request(app)
      .post("/me/headcount")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(checkIn.status).toBe(204);

    const again = await request(app)
      .post("/me/headcount")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(again.status).toBe(204);

    const get = await request(app).get("/group").set("Authorization", `Bearer ${memberToken}`);
    expect(get.body.me.checked_in).toBe(true);
  });

  it("tour member cannot mark another member present", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberAToken, member: memberA } = await joinGroup(app, group.join_code!, {
      name: "A",
      phone: "+2001",
    });
    await joinGroup(app, group.join_code!, { name: "B", phone: "+2002" });
    await request(app).post("/group/headcount").set("Authorization", `Bearer ${leaderToken}`);

    const res = await request(app)
      .post(`/members/${memberA.id}/headcount`)
      .set("Authorization", `Bearer ${memberAToken}`);
    expect(res.status).toBe(403);
  });

  it("leader can mark a no-phone member present", async () => {
    const { token } = await createGroup(app);
    const added = await addNoPhone(app, token, "Layla");
    await request(app).post("/group/headcount").set("Authorization", `Bearer ${token}`);

    const mark = await request(app)
      .post(`/members/${added.id}/headcount`)
      .set("Authorization", `Bearer ${token}`);
    expect(mark.status).toBe(204);

    const get = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    const layla = get.body.members.find((m: { id: number }) => m.id === added.id);
    expect(layla.checked_in).toBe(true);
    expect(layla.has_phone).toBe(false);
    // Leader + Layla
    const all = [get.body.me, ...get.body.members];
    expect(all).toHaveLength(2);
  });

  it("ending a headcount clears checked_in", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);
    await request(app).post("/group/headcount").set("Authorization", `Bearer ${leaderToken}`);
    await request(app).post("/me/headcount").set("Authorization", `Bearer ${memberToken}`);

    const end = await request(app)
      .delete("/group/headcount")
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(end.status).toBe(204);

    const get = await request(app).get("/group").set("Authorization", `Bearer ${memberToken}`);
    expect(get.body.group.headcount.active).toBe(false);
    expect(get.body.me.checked_in).toBe(false);
  });

  it("leader can unmark a mis-tap", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken, member } = await joinGroup(app, group.join_code!);
    await request(app).post("/group/headcount").set("Authorization", `Bearer ${leaderToken}`);
    await request(app).post("/me/headcount").set("Authorization", `Bearer ${memberToken}`);

    const unmark = await request(app)
      .delete(`/members/${member.id}/headcount`)
      .set("Authorization", `Bearer ${leaderToken}`);
    expect(unmark.status).toBe(204);

    const get = await request(app).get("/group").set("Authorization", `Bearer ${memberToken}`);
    expect(get.body.me.checked_in).toBe(false);
  });

  it("tour member GET /group during headcount still hides other members", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    await addNoPhone(app, leaderToken, "SecretChild");
    const { token: memberAToken } = await joinGroup(app, group.join_code!, {
      name: "MemberA",
      phone: "+2001",
    });
    await joinGroup(app, group.join_code!, { name: "MemberB", phone: "+2002" });
    await request(app).post("/group/headcount").set("Authorization", `Bearer ${leaderToken}`);

    const res = await request(app).get("/group").set("Authorization", `Bearer ${memberAToken}`);
    const names = res.body.members.map((m: { name: string }) => m.name);
    expect(names).not.toContain("MemberB");
    expect(names).not.toContain("SecretChild");
    expect(JSON.stringify(res.body)).not.toContain("MemberB");
    expect(JSON.stringify(res.body)).not.toContain("SecretChild");
    expect(res.body.group.headcount.active).toBe(true);
  });

  it("outsider cannot start a headcount or check in", async () => {
    const start = await request(app).post("/group/headcount");
    expect(start.status).toBe(401);
    const checkIn = await request(app).post("/me/headcount");
    expect(checkIn.status).toBe(401);
  });

  it("removed token cannot check in", async () => {
    const { token: leaderToken, group } = await createGroup(app);
    const { token: memberToken } = await joinGroup(app, group.join_code!);
    await request(app).post("/group/headcount").set("Authorization", `Bearer ${leaderToken}`);
    await request(app).delete("/me").set("Authorization", `Bearer ${memberToken}`);

    const res = await request(app)
      .post("/me/headcount")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(res.status).toBe(401);
  });

  it("check-in without an active headcount returns 400", async () => {
    const { token } = await createGroup(app);
    const res = await request(app).post("/me/headcount").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(400);
  });
});

describe("lost recipients skip no-phone members", () => {
  it("does not count no-phone members as lost-alert recipients", async () => {
    const app = makeApp();
    const { token: leaderToken, group } = await createGroup(app, { type: "family" });
    await addNoPhone(app, leaderToken, "Layla");
    const { token: memberToken } = await joinGroup(app, group.join_code!);

    const res = await request(app)
      .post("/me/lost")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({
        alert_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        recorded_at: Date.now() - 1000,
        sent_at: Date.now(),
      });

    expect(res.status).toBe(200);
    // Family: leader only (Layla has no phone)
    expect(res.body.recipients).toBe(1);
  });
});

describe("leave with no-phone members", () => {
  it("last phone-holding member leaving deletes leftover no-phone rows", async () => {
    const app = makeApp();
    const { token } = await createGroup(app);
    await addNoPhone(app, token, "Layla");

    const leave = await request(app).delete("/me").set("Authorization", `Bearer ${token}`);
    expect(leave.status).toBe(204);

    const after = await request(app).get("/group").set("Authorization", `Bearer ${token}`);
    expect(after.status).toBe(401);
  });
});
