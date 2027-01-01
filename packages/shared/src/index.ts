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

// ---------------------------------------------------------------------------
// normalizeJoinCode – strip spaces / dashes / other non-alphanumeric chars
// and uppercase.  Lets users type "AB CD-12 34" and still get "ABCD1234".
// ---------------------------------------------------------------------------

export function normalizeJoinCode(code: string): string {
  return code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

// ---------------------------------------------------------------------------
// Name / phone primitives
// ---------------------------------------------------------------------------

export const NameSchema = z.string().min(1).max(60).trim();
export type Name = z.infer<typeof NameSchema>;

export const PhoneSchema = z.string().min(1).max(30).trim();
export type Phone = z.infer<typeof PhoneSchema>;

// ---------------------------------------------------------------------------
// Request body schemas  (all .strict() – extra keys cause a 400)
// ---------------------------------------------------------------------------

/** POST /groups */
export const CreateGroupSchema = z
  .object({
    /** Display name, e.g. "Al-Rashidi Family". */
    name: NameSchema,
    type: GroupTypeSchema,
    /** Unix ms; must be in the future, max 90 days out. Validated in route. */
    trip_ends_at: z.number().int().positive(),
    creator_name: NameSchema,
    creator_phone: PhoneSchema,
    hotel_name: z
      .string()
      .max(120)
      .trim()
      .nullish()
      .transform((v) => v || null),
    hotel_name_ar: z
      .string()
      .max(120)
      .trim()
      .nullish()
      .transform((v) => v || null),
    hotel_address: z
      .string()
      .max(255)
      .trim()
      .nullish()
      .transform((v) => v || null),
    hotel_address_ar: z
      .string()
      .max(255)
      .trim()
      .nullish()
      .transform((v) => v || null),
  })
  .strict();
export type CreateGroupBody = z.infer<typeof CreateGroupSchema>;

/** POST /groups/join */
export const JoinBodySchema = z
  .object({
    /** Raw join code; route handler normalises and validates it. */
    code: z.string().min(1).max(20),
    name: NameSchema,
    phone: PhoneSchema,
  })
  .strict();
export type JoinBody = z.infer<typeof JoinBodySchema>;

/** PATCH /group */
export const UpdateGroupSchema = z
  .object({
    /** Must be later than the current trip_ends_at. */
    trip_ends_at: z.number().int().positive().optional(),
    hotel_name: z.string().max(120).trim().nullable().optional(),
    hotel_name_ar: z.string().max(120).trim().nullable().optional(),
    hotel_address: z.string().max(255).trim().nullable().optional(),
    hotel_address_ar: z.string().max(255).trim().nullable().optional(),
  })
  .strict();
export type UpdateGroupBody = z.infer<typeof UpdateGroupSchema>;

/** PATCH /me */
export const UpdateMeSchema = z
  .object({
    paused: z.boolean().optional(),
    background_allowed: z.boolean().optional(),
  })
  .strict();
export type UpdateMeBody = z.infer<typeof UpdateMeSchema>;

/** PATCH /members/:id  – leader only */
export const UpdateMemberSchema = z
  .object({
    /** Promote to co-leader or demote back to member. */
    role: z.enum(["co_leader", "member"]),
  })
  .strict();
export type UpdateMemberBody = z.infer<typeof UpdateMemberSchema>;

/** POST /members – leader/co-leader adds a member with no smartphone */
export const AddNoPhoneSchema = z
  .object({
    name: NameSchema,
  })
  .strict();
export type AddNoPhoneBody = z.infer<typeof AddNoPhoneSchema>;

/** POST /me/lost */
export const LostBodySchema = z
  .object({
    /** UUID generated by the device; used for idempotent retries. */
    alert_id: z.string().uuid(),
    /** Unix ms: when the I'm-lost button was pressed (device clock). */
    recorded_at: z.number().int().positive(),
    /** Unix ms: when this HTTP request was sent (device clock). */
    sent_at: z.number().int().positive(),
  })
  .strict();
export type LostBody = z.infer<typeof LostBodySchema>;

/** PUT /group/meeting-point */
export const MeetingPointBodySchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    /** Short note, e.g. "First floor near gate 79". */
    note: z.string().max(120).trim().default(""),
  })
  .strict();
export type MeetingPointBody = z.infer<typeof MeetingPointBodySchema>;

/** PUT /me/push-token */
export const PushTokenBodySchema = z
  .object({
    /** Expo push token (ExponentPushToken[…] format). */
    token: z.string().min(1).max(300),
    /** Member's locale for localised push text. */
    locale: z.enum(["en", "ar"]),
  })
  .strict();
export type PushTokenBody = z.infer<typeof PushTokenBodySchema>;

// ---------------------------------------------------------------------------
// Response types  (shared between server and mobile)
// ---------------------------------------------------------------------------

export interface PositionView {
  lat: number;
  lng: number;
  accuracy: number | null;
  altitude: number | null;
  battery_level: number | null;
  /** Server-corrected fix time (Unix ms). */
  fix_time: number;
  /** When the server received this fix (Unix ms). */
  received_at: number;
}

export interface MemberView {
  id: number;
  name: string;
  phone: string;
  role: Role;
  paused: boolean;
  background_allowed: boolean;
  /** null = member has never shared a position. */
  position: PositionView | null;
  /** Unix ms: when I'm-lost was activated; null = not currently lost. */
  lost_at: number | null;
  /** false = manually added member with no smartphone. */
  has_phone: boolean;
  /** true = marked present in the currently active headcount. */
  checked_in: boolean;
}

export interface MeetingPointView {
  lat: number;
  lng: number;
  note: string;
  /** Unix ms: when the meeting point was last set. */
  set_at: number;
}

export interface HeadcountView {
  active: boolean;
  /** Unix ms: when the current headcount started; null if none is active. */
  started_at: number | null;
}

export interface GroupView {
  id: number;
  name: string;
  type: GroupType;
  /** null = this member cannot see the join code. */
  join_code: string | null;
  trip_ends_at: number;
  hotel_name: string | null;
  hotel_name_ar: string | null;
  hotel_address: string | null;
  hotel_address_ar: string | null;
  /** null = no meeting point is currently set. */
  meeting_point: MeetingPointView | null;
  headcount: HeadcountView;
}

export interface GetGroupResponse {
  group: GroupView;
  me: MemberView;
  members: MemberView[];
  /** Server's current time (Unix ms); use to compute position age. */
  server_time: number;
}

export interface CreateGroupResponse {
  token: string;
  member: MemberView;
  group: GroupView;
}

export type JoinResponse = CreateGroupResponse;
