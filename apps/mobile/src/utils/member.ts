/**
 * Pure member-status utilities.
 *
 * No React imports – fully testable with plain Jest.
 *
 * SPEC §2: Statuses – Lost, Stale (>15 min), Aging (5-15 min), Fresh (<5 min),
 * Paused, No location yet, No phone.
 * 'no_phone' is Phase 6.
 */
import type { MemberView } from "@ayna/shared";
import { STALE_THRESHOLD_MS, AGING_THRESHOLD_MS } from "@ayna/shared";

// ---------------------------------------------------------------------------
// Status type
// ---------------------------------------------------------------------------

/**
 * Status keys for Phase 5.
 * 'no_phone' (Phase 6) is not returned yet.
 */
export type StatusKey = "lost" | "fresh" | "aging" | "stale" | "paused" | "no_location";

// ---------------------------------------------------------------------------
// computeStatus
// ---------------------------------------------------------------------------

/**
 * Derive a member's current status from their MemberView and the server's
 * current timestamp (both Unix milliseconds).
 */
export function computeStatus(member: MemberView, serverTime: number): StatusKey {
  if (member.lost_at != null) return "lost";
  if (!member.position) return "no_location";
  if (member.paused) return "paused";
  const age = serverTime - member.position.fix_time;
  // SPEC §2: "Stale (over 15 min)" → age > 15 min, but 15 min on the dot
  // is the first moment the member is no longer Aging → treat as Stale.
  // "Fresh (under 5 min)" → age < 5 min; exactly 5 min is Aging.
  if (age >= STALE_THRESHOLD_MS) return "stale";
  if (age >= AGING_THRESHOLD_MS) return "aging";
  return "fresh";
}

// ---------------------------------------------------------------------------
// Status display constants
// ---------------------------------------------------------------------------

/** Priority order for roster sorting – lower number = more urgent = sorts first. */
const STATUS_PRIORITY: Record<StatusKey, number> = {
  lost: 0,
  stale: 1,
  aging: 2,
  fresh: 3,
  paused: 4,
  no_location: 5,
};

/** SPEC §7: the only strong colors are status colors. */
export const STATUS_COLORS: Record<StatusKey, string> = {
  lost: "#CC0000",
  fresh: "#006A00",
  aging: "#E68A00",
  stale: "#CC0000",
  paused: "#888888",
  no_location: "#888888",
};

/** Short single-character icons shown alongside the status word. */
export const STATUS_ICONS: Record<StatusKey, string> = {
  lost: "‼",
  fresh: "✓",
  aging: "~",
  stale: "!",
  paused: "‖",
  no_location: "?",
};

// ---------------------------------------------------------------------------
// sortMembers
// ---------------------------------------------------------------------------

/**
 * Return a new array of members sorted by status severity (worst first), then
 * alphabetically by name.  The input array is not mutated.
 */
export function sortMembers(members: MemberView[], serverTime: number): MemberView[] {
  return [...members].sort((a, b) => {
    const pa = STATUS_PRIORITY[computeStatus(a, serverTime)];
    const pb = STATUS_PRIORITY[computeStatus(b, serverTime)];
    if (pa !== pb) return pa - pb;
    return a.name.localeCompare(b.name);
  });
}

// ---------------------------------------------------------------------------
// rosterSummary
// ---------------------------------------------------------------------------

/**
 * Count how many members have been seen recently (position fix < 5 min ago)
 * out of the total, and how many currently have an I'm-lost alert.
 *
 * SPEC §2: "The top line answers the question ('10 of 12 seen in the last 5 min')."
 */
export function rosterSummary(
  members: MemberView[],
  serverTime: number,
): { seen: number; total: number; lost: number } {
  const lost = members.filter((m) => m.lost_at != null).length;
  const seen = members.filter((m) => {
    if (m.lost_at != null) return false;
    if (!m.position || m.paused) return false;
    return serverTime - m.position.fix_time < AGING_THRESHOLD_MS;
  }).length;
  return { seen, total: members.length, lost };
}
