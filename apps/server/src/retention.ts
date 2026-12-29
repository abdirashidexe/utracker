import type { Db } from "./db";

/** Groups are deleted 7 days after their trip_ends_at.
 *  CASCADE deletes all members and positions for those groups. */
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export function purgeExpired(
  db: Db,
  now: number
): { deletedGroups: number } {
  const cutoff = now - RETENTION_MS;
  const result = db
    .prepare("DELETE FROM groups WHERE trip_ends_at < ?")
    .run(cutoff);
  return { deletedGroups: result.changes };
}
