import { z } from "zod";

// ---------------------------------------------------------------------------
// Group
// ---------------------------------------------------------------------------

export const GroupTypeSchema = z.enum(["family", "tour"]);
export type GroupType = z.infer<typeof GroupTypeSchema>;

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

export const RoleSchema = z.enum(["leader", "co_leader", "member"]);
export type Role = z.infer<typeof RoleSchema>;

// ---------------------------------------------------------------------------
// Member status
// Ordered worst-first so sorts naturally put problems at the top of the roster.
// ---------------------------------------------------------------------------

export const MemberStatusSchema = z.enum([
  "lost", // triggered I'm Lost
  "stale", // last seen > 15 min ago
  "aging", // last seen 5–15 min ago
  "fresh", // last seen < 5 min ago
  "paused", // sharing paused by the member
  "no_location", // connected, but has never shared a position
  "no_phone", // manually added member with no smartphone
]);
export type MemberStatus = z.infer<typeof MemberStatusSchema>;

export const STALE_THRESHOLD_MS = 15 * 60 * 1000; // 15 min
export const AGING_THRESHOLD_MS = 5 * 60 * 1000; // 5 min

// ---------------------------------------------------------------------------
// Join code
// 8 characters from Crockford Base32 (excludes 0/O/I/L to avoid ambiguity).
// ---------------------------------------------------------------------------

export const JOIN_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

const joinCodeRegex = new RegExp(`^[${JOIN_CODE_ALPHABET}]{8}$`);

export const JoinCodeSchema = z
  .string()
  .length(8)
  .regex(joinCodeRegex, "Join code must be 8 characters from the unambiguous alphabet");

export type JoinCode = z.infer<typeof JoinCodeSchema>;

// ---------------------------------------------------------------------------
// Position payload
// The app sends `recorded_at` (device clock when the fix was taken) and
// `sent_at` (device clock when the HTTP request was made). The server stores
//   fix_time = server_now - (sent_at - recorded_at)
// so a device with a wrong clock can't make a stale dot look fresh.
// ---------------------------------------------------------------------------

export const PositionPayloadSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** Horizontal accuracy in metres; null if unavailable. */
  accuracy: z.number().nonnegative().nullable(),
  /** Altitude in metres; optional. */
  altitude: z.number().nullable().optional(),
  /** Battery level 0–1; optional. */
  battery_level: z.number().min(0).max(1).nullable().optional(),
  /** Unix milliseconds: when the GPS fix was recorded on the device. */
  recorded_at: z.number().int().positive(),
  /** Unix milliseconds: when this payload was sent over the network. */
  sent_at: z.number().int().positive(),
});

export type PositionPayload = z.infer<typeof PositionPayloadSchema>;
