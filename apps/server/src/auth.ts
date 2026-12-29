import { createHash, randomBytes } from "crypto";
import { Request, Response, NextFunction } from "express";
import { Role } from "@ayna/shared";
import type { Db } from "./db";

// ---------------------------------------------------------------------------
// Global Express Request augmentation
// ---------------------------------------------------------------------------

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export interface AuthContext {
  memberId: number;
  groupId: number;
  role: Role;
  tripEndsAt: number;
}

// ---------------------------------------------------------------------------
// Token helpers
// ---------------------------------------------------------------------------

/** Generate a 32-byte random token (URL-safe base64, ~43 chars). */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** SHA-256 hash of the token for storage. 256-bit random tokens don't need
 *  a slow hash like bcrypt; SHA-256 is plenty here. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// ---------------------------------------------------------------------------
// requireMember middleware
// ---------------------------------------------------------------------------

export function requireMember(db: Db) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      res.status(401).json({ error: "Missing or invalid Authorization header" });
      return;
    }
    const token = header.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: "Missing token" });
      return;
    }

    const hash = hashToken(token);
    const row = db
      .prepare(
        `SELECT m.id, m.group_id, m.role, g.trip_ends_at
         FROM members m
         JOIN groups g ON g.id = m.group_id
         WHERE m.token_hash = ?`
      )
      .get(hash) as
      | { id: number; group_id: number; role: string; trip_ends_at: number }
      | undefined;

    if (!row) {
      res.status(401).json({ error: "Invalid token" });
      return;
    }

    req.auth = {
      memberId: row.id,
      groupId: row.group_id,
      role: row.role as Role,
      tripEndsAt: row.trip_ends_at,
    };
    next();
  };
}
