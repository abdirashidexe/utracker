/**
 * Leader-only member-management routes:
 *   PATCH  /members/:id       – promote to co-leader or demote to member
 *   DELETE /members/:id       – remove a member from the group
 *   DELETE /members/:id/lost  – resolve a member's I'm-lost alert
 *   POST   /members/:id/find  – ping a member to share their location
 */
import { Router } from "express";
import { UpdateMemberSchema } from "@ayna/shared";
import { requireMember } from "../auth";
import { Db, MemberPushRow, MemberRow } from "../db";
import type { PushMessage, PushSender } from "../push";

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function makeMembersRouter(db: Db, now: () => number, pushSender: PushSender): Router {
  const router = Router();
  const auth = requireMember(db);

  // Helper: load a member that belongs to the authenticated user's group
  function getTargetMember(groupId: number, targetId: number): MemberRow | undefined {
    return db
      .prepare("SELECT * FROM members WHERE id = ? AND group_id = ?")
      .get(targetId, groupId) as MemberRow | undefined;
  }

  function groupType(groupId: number): "family" | "tour" {
    return (
      db.prepare("SELECT type FROM groups WHERE id = ?").get(groupId) as {
        type: string;
      }
    ).type as "family" | "tour";
  }

  // -------------------------------------------------------------------------
  // PATCH /members/:id  – promote / demote
  // -------------------------------------------------------------------------
  router.patch("/:id", auth, (req, res) => {
    const { memberId, groupId, role } = req.auth!;
    const targetId = Number(req.params.id);

    if (role !== "leader") {
      res.status(403).json({ error: "Only the leader can change member roles" });
      return;
    }

    if (targetId === memberId) {
      res.status(400).json({ error: "Cannot change your own role via this endpoint" });
      return;
    }

    const target = getTargetMember(groupId, targetId);
    if (!target) {
      res.status(404).json({ error: "Member not found" });
      return;
    }

    if (target.role === "leader") {
      res.status(400).json({ error: "Cannot demote the group leader via this endpoint" });
      return;
    }

    const body = UpdateMemberSchema.parse(req.body);
    db.prepare("UPDATE members SET role = ? WHERE id = ?").run(body.role, targetId);

    res.json({ id: targetId, role: body.role });
  });

  // -------------------------------------------------------------------------
  // DELETE /members/:id  – remove a member
  // -------------------------------------------------------------------------
  router.delete("/:id", auth, (req, res) => {
    const { memberId, groupId, role } = req.auth!;
    const targetId = Number(req.params.id);

    if (role !== "leader") {
      res.status(403).json({ error: "Only the leader can remove members" });
      return;
    }

    if (targetId === memberId) {
      res.status(400).json({ error: "Use DELETE /me to leave the group" });
      return;
    }

    const target = getTargetMember(groupId, targetId);
    if (!target) {
      res.status(404).json({ error: "Member not found" });
      return;
    }

    db.prepare("DELETE FROM members WHERE id = ?").run(targetId);
    res.status(204).end();
  });

  // -------------------------------------------------------------------------
  // DELETE /members/:id/lost  – resolve a member's I'm-lost alert
  // Leaders in Tour groups; anyone in Family groups.
  // -------------------------------------------------------------------------
  router.delete("/:id/lost", auth, (req, res) => {
    const { memberId, groupId, role } = req.auth!;
    const targetId = Number(req.params.id);

    // In a Tour, only leaders can resolve
    if (groupType(groupId) === "tour" && role === "member") {
      res.status(403).json({
        error: "Only leaders can resolve a lost alert in a tour group",
      });
      return;
    }

    if (targetId === memberId) {
      res.status(400).json({ error: "Use DELETE /me/lost to resolve your own alert" });
      return;
    }

    const target = getTargetMember(groupId, targetId);
    if (!target) {
      res.status(404).json({ error: "Member not found" });
      return;
    }

    db.prepare("UPDATE members SET lost_at = NULL WHERE id = ?").run(targetId);
    res.status(204).end();
  });

  // -------------------------------------------------------------------------
  // POST /members/:id/find  – ping a stale member
  // Leaders in Tour groups; anyone in Family groups.
  // Throttled to once per 60 s per target.
  // -------------------------------------------------------------------------
  router.post("/:id/find", auth, async (req, res) => {
    const { memberId, groupId, role } = req.auth!;
    const targetId = Number(req.params.id);
    const ts = now();

    // Tour: only leaders/co-leaders; Family: anyone
    if (groupType(groupId) === "tour" && role === "member") {
      res.status(403).json({ error: "Only leaders can use Find in a tour group" });
      return;
    }

    if (targetId === memberId) {
      res.status(400).json({ error: "Cannot use Find on yourself" });
      return;
    }

    const target = db
      .prepare(
        `SELECT id, name, push_token, push_locale, last_find_at, role
         FROM members WHERE id = ? AND group_id = ?`,
      )
      .get(targetId, groupId) as (MemberPushRow & { last_find_at: number | null }) | undefined;

    if (!target) {
      res.status(404).json({ error: "Member not found" });
      return;
    }

    // Throttle: once per 60 s per target (regardless of requester)
    if (target.last_find_at !== null && ts - target.last_find_at < 60_000) {
      res.json({ result: "unavailable" });
      return;
    }

    // Update throttle timestamp
    db.prepare("UPDATE members SET last_find_at = ? WHERE id = ?").run(ts, targetId);

    if (!target.push_token) {
      res.json({ result: "unavailable" });
      return;
    }

    const requesterName = (
      db.prepare("SELECT name FROM members WHERE id = ?").get(memberId) as {
        name: string;
      }
    ).name;

    const message: PushMessage = {
      to: target.push_token,
      title: target.push_locale === "ar" ? "يبحث عنك أحد" : "Someone is looking for you",
      body:
        target.push_locale === "ar"
          ? `${requesterName} يبحث عنك`
          : `${requesterName} is looking for you`,
      data: { type: "find" },
      channelId: "alerts",
      priority: "high",
      sound: "default",
      ttl: 900, // 15 minutes
      _memberId: target.id,
    };

    try {
      await withTimeout(pushSender.send([message], { retries: 1 }), 5_000);
      res.json({ result: "sent" });
    } catch {
      res.json({ result: "unavailable" });
    }
  });

  return router;
}
