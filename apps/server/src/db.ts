import Database from "better-sqlite3";
import {
  GroupType,
  GroupView,
  MeetingPointView,
  MemberView,
  PositionView,
  Role,
} from "@ayna/shared";

// ---------------------------------------------------------------------------
// Public re-export so callers can type a db reference without importing
// better-sqlite3 directly.
// ---------------------------------------------------------------------------
export type Db = Database.Database;

// ---------------------------------------------------------------------------
// Row shapes returned by SQLite queries
// ---------------------------------------------------------------------------

export interface GroupRow {
  id: number;
  name: string;
  type: "family" | "tour";
  join_code: string;
  trip_ends_at: number;
  hotel_name: string | null;
  hotel_name_ar: string | null;
  hotel_address: string | null;
  hotel_address_ar: string | null;
  created_at: number;
  // Phase 5 meeting-point columns
  meeting_lat: number | null;
  meeting_lng: number | null;
  meeting_note: string;
  meeting_set_at: number | null;
  // Phase 6
  headcount_started_at: number | null;
}

export interface MemberRow {
  id: number;
  group_id: number;
  name: string;
  phone: string;
  role: "leader" | "co_leader" | "member";
  token_hash: string;
  paused: 0 | 1;
  background_allowed: 0 | 1;
  joined_at: number;
  // Phase 5 columns
  push_token: string | null;
  push_locale: string;
  lost_at: number | null;
  lost_alert_id: string | null;
  last_find_at: number | null;
  // Phase 6
  has_phone: 0 | 1;
  checked_in_at: number | null;
}

export interface MemberWithPositionRow extends MemberRow {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  altitude: number | null;
  battery_level: number | null;
  fix_time: number | null;
  received_at: number | null;
}

/** Minimal row used by lost/find helpers that don't need position data. */
export interface MemberPushRow {
  id: number;
  name: string;
  push_token: string | null;
  push_locale: string;
  role: "leader" | "co_leader" | "member";
}

// ---------------------------------------------------------------------------
// Migrations
// Each entry runs exactly once and is guarded by PRAGMA user_version.
// ---------------------------------------------------------------------------

type Migration = (db: Db) => void;

const MIGRATIONS: Migration[] = [
  // 1 – initial schema
  (db) => {
    db.exec(`
      CREATE TABLE groups (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        name          TEXT    NOT NULL,
        type          TEXT    NOT NULL CHECK(type IN ('family','tour')),
        join_code     TEXT    NOT NULL UNIQUE,
        trip_ends_at  INTEGER NOT NULL,
        hotel_name    TEXT,
        hotel_name_ar TEXT,
        hotel_address     TEXT,
        hotel_address_ar  TEXT,
        created_at    INTEGER NOT NULL
      );

      CREATE TABLE members (
        id                 INTEGER PRIMARY KEY AUTOINCREMENT,
        group_id           INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        name               TEXT    NOT NULL,
        phone              TEXT    NOT NULL,
        role               TEXT    NOT NULL CHECK(role IN ('leader','co_leader','member')),
        token_hash         TEXT    NOT NULL UNIQUE,
        paused             INTEGER NOT NULL DEFAULT 0,
        background_allowed INTEGER NOT NULL DEFAULT 1,
        joined_at          INTEGER NOT NULL
      );

      CREATE TABLE positions (
        member_id    INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
        lat          REAL    NOT NULL,
        lng          REAL    NOT NULL,
        accuracy     REAL,
        altitude     REAL,
        battery_level REAL,
        fix_time     INTEGER NOT NULL,
        received_at  INTEGER NOT NULL
      );
    `);
  },

  // 2 – Phase 5: push tokens, lost-alert state, meeting point
  (db) => {
    db.exec(`
      ALTER TABLE members ADD COLUMN push_token    TEXT;
      ALTER TABLE members ADD COLUMN push_locale   TEXT NOT NULL DEFAULT 'en';
      ALTER TABLE members ADD COLUMN lost_at       INTEGER;
      ALTER TABLE members ADD COLUMN lost_alert_id TEXT;
      ALTER TABLE members ADD COLUMN last_find_at  INTEGER;

      ALTER TABLE groups ADD COLUMN meeting_lat    REAL;
      ALTER TABLE groups ADD COLUMN meeting_lng    REAL;
      ALTER TABLE groups ADD COLUMN meeting_note   TEXT NOT NULL DEFAULT '';
      ALTER TABLE groups ADD COLUMN meeting_set_at INTEGER;
    `);
  },

  // 3 – Phase 6: headcount and no-phone members
  (db) => {
    db.exec(`
      ALTER TABLE members ADD COLUMN has_phone INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE members ADD COLUMN checked_in_at INTEGER;
      ALTER TABLE groups ADD COLUMN headcount_started_at INTEGER;
    `);
  },
];

// ---------------------------------------------------------------------------
// openDb
// ---------------------------------------------------------------------------

export function openDb(dbPath: string): Db {
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  runMigrations(db);
  return db;
}

function runMigrations(db: Db): void {
  const version = db.pragma("user_version", { simple: true }) as number;
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      MIGRATIONS[i](db);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}

// ---------------------------------------------------------------------------
// View builders  (used by multiple route files)
// ---------------------------------------------------------------------------

export function buildGroupView(group: GroupRow, requesterRole: Role): GroupView {
  const isLeader = requesterRole === "leader" || requesterRole === "co_leader";
  const showCode = group.type === "family" || isLeader;

  const meeting_point: MeetingPointView | null =
    group.meeting_lat != null && group.meeting_lng != null && group.meeting_set_at != null
      ? {
          lat: group.meeting_lat,
          lng: group.meeting_lng,
          note: group.meeting_note ?? "",
          set_at: group.meeting_set_at,
        }
      : null;

  return {
    id: group.id,
    name: group.name,
    type: group.type as GroupType,
    join_code: showCode ? group.join_code : null,
    trip_ends_at: group.trip_ends_at,
    hotel_name: group.hotel_name,
    hotel_name_ar: group.hotel_name_ar,
    hotel_address: group.hotel_address,
    hotel_address_ar: group.hotel_address_ar,
    meeting_point,
    headcount: {
      active: group.headcount_started_at != null,
      started_at: group.headcount_started_at ?? null,
    },
  };
}

export function buildMemberView(row: MemberWithPositionRow): MemberView {
  const position: PositionView | null =
    row.fix_time != null
      ? {
          lat: row.lat!,
          lng: row.lng!,
          accuracy: row.accuracy ?? null,
          altitude: row.altitude ?? null,
          battery_level: row.battery_level ?? null,
          fix_time: row.fix_time,
          received_at: row.received_at!,
        }
      : null;

  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    role: row.role as Role,
    paused: Boolean(row.paused),
    background_allowed: Boolean(row.background_allowed),
    position,
    lost_at: row.lost_at ?? null,
    has_phone: row.has_phone !== 0,
    checked_in: row.checked_in_at != null,
  };
}
