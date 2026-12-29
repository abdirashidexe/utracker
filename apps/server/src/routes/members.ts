/**
 * Leader-only member-management routes:
 *   PATCH  /members/:id  – promote to co-leader or demote to member
 *   DELETE /members/:id  – remove a member from the group
 */
import { Router } from "express";
import { UpdateMemberSchema } from "@ayna/shared";
import { requireMember } from "../auth";
import { Db, MemberRow } from "../db";

export function makeMembersRouter(db: Db): Router {
  const router = Router();
  const auth = requireMember(db);

  // Helper: load a member that belongs to the authenticated user's group
  function getTargetMember(
    groupId: number,
    targetId: number
  ): MemberRow | undefined {
    return db
      .prepare("SELECT * FROM members WHERE id = ? AND group_id = ?")
      .get(targetId, groupId) as MemberRow | undefined;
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
      res
        .status(400)
        .json({ error: "Cannot demote the group leader via this endpoint" });
      return;
    }

    const body = UpdateMemberSchema.parse(req.body);
    db.prepare("UPDATE members SET role = ? WHERE id = ?").run(
      body.role,
      targetId
    );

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
      res
        .status(400)
        .json({ error: "Use DELETE /me to leave the group" });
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

  return router;
}
