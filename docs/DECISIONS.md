# Ayna – Architecture Decisions

Entries are newest-first. Hard-to-undo decisions are tagged **REVIEW**.

---

## Phase 2 – Server

### Production runtime: `tsx src/index.ts` (no compile step)
**What:** `tsx` is moved to `dependencies`; the `build` script is removed.
The `start` script runs `tsx src/index.ts` directly, and PM2 uses
`npm run start`.
**Why:** `tsc --build` can't load the TypeScript-source `@ayna/shared`
workspace package via the `paths` alias; keeping a dist/ folder would
require a build step in CI and on the VPS. `tsx` resolves workspaces and
runs TypeScript natively at negligible startup cost on a server process.
**How to undo:** Add back a `build` script that compiles `src/` to `dist/`
with `paths` replaced by real relative paths, and change `start` to
`node dist/index.js`.

---

### SHA-256 for token hashing
**What:** Device tokens are hashed with SHA-256 before storage.
**Why:** Tokens are 32 random bytes (256-bit entropy). A slow hash
(bcrypt, argon2) adds latency on every request with no meaningful security
benefit because an attacker who can read the DB already has everything.
SHA-256 is fast and correct here.
**How to undo:** Replace `hashToken` in `auth.ts` with a bcrypt hash and
update the lookup to compare with `bcrypt.compare`.

---

### In-house join rate limiter
**What:** `rateLimit.ts` implements a per-IP, in-memory counter of FAILED
join attempts.  10 failures per 15 min per IP trigger a 429.  Only failures
count; successful joins do not.  State resets on restart.
**Why:** Avoids adding `express-rate-limit` as a dependency.  The injectable
clock makes it fully testable.  In-memory is acceptable: a brief restart
doesn't help an attacker (8-char Crockford codes have ~656 billion combos).
**How to undo:** Replace with `express-rate-limit` + a Redis store for
multi-process or multi-server deployments.

---

### Group requires a display name
**What:** `CreateGroupSchema` requires a `name` field (1–60 chars).
**Why:** The spec implies groups need a human-readable label (shown in the
roster header).  The spec doesn't explicitly name the field; "name" is the
obvious choice.
**How to undo:** Remove the field from the schema and DB.

---

### Rejoining with the same phone creates a new member row
**What:** `POST /groups/join` always inserts a new member regardless of
whether the phone number already exists in that group.
**Why:** No upsert logic avoids accidental privilege escalation (a re-joining
attempt can't take over a co-leader's token).  Leaders can remove the ghost.
**How to undo:** Add a UNIQUE(group_id, phone) constraint and handle the
conflict in the join route.

---

### Leader-leaves promotion rules
**What:**
- Tour group, leader leaves with at least one co-leader → oldest co-leader
  becomes leader.
- Tour group, leader leaves with no co-leader and other members remain → 409
  (must add a co-leader first).
- Tour group, leader is the only member → group is deleted.
- Family group, no co-leader, other members remain → oldest member promoted.
**Why:** Someone must always be responsible for a Tour group.  Family groups
are more informal; the eldest member takes over automatically.
**How to undo:** Change the 409 to allow group-leader-less tours and add a
"headless" group state.

---

### trip_ends_at: milliseconds, future-only, capped at 90 days
**What:** Trip end dates are Unix milliseconds, must be in the future at
creation, may only be extended (not shortened) in PATCH /group, and are
capped at 90 days from now.
**Why:** Milliseconds match JS `Date.now()`.  Future-only and 90-day cap
prevent accidentally creating long-lived groups that waste retention.
**How to undo:** Remove the cap or allow shortening in `routes/group.ts`.

---

### REVIEW – Backups outlive "leave deletes at once"
**What:** `npm run backup` keeps 7 days of database snapshots.  A member's
data is in backups for up to 7 days after they delete it via `DELETE /me`.
**Why:** Backups are essential for server recovery and must cover the same
7-day post-trip retention window.
**How to undo:** Shorten `KEEP_DAYS` in `scripts/backup.ts` or implement
per-member data deletion in backups (complex).

---

### Four route files instead of three
**What:** `routes/group.ts` was added for the `/group` prefix alongside
`routes/groups.ts` for `/groups`.
**Why:** Each file maps to one URL prefix; mixing `/groups` (public) and
`/group` (authenticated, same-user) in one file would require exporting two
routers from one module.
**How to undo:** Merge the two files and export `{ groupsRouter, groupRouter }`
from one `routes/groups.ts`.

---

## Phase 1 – Scaffold

### REVIEW – Bundle ID: `com.kasrah.ayna`
**What:** iOS Bundle Identifier and Android package are both set to
`com.kasrah.ayna` in `apps/mobile/app.config.ts`.
**Why:** The spec names this explicitly.
**How to undo:** Change `BUNDLE_ID` in `app.config.ts` *before* the first
store upload. After submission, changing the ID requires creating a new
app listing.

---

### Expo SDK 58 (latest stable)
**What:** `create-expo-app@latest` used `default@sdk-58`, which pins
`expo@~58.1.5` and `react-native@0.88.2`.
**Why:** Latest stable SDK; TypeScript 6 support; improved Expo Router.
**How to undo:** Run `npx expo upgrade <target-sdk>` and re-pin deps.

---

### CNG – native folders not committed
**What:** `apps/mobile/android/` and `apps/mobile/ios/` are gitignored.
Expo's Continuous Native Generation (CNG) regenerates them at build time
from `app.config.ts`.
**Why:** Keeps the diff small; CNG is the recommended approach for
managed-workflow apps.
**How to undo:** Run `npx expo prebuild` to eject, then commit the native
folders and remove them from `.gitignore`.

---

### No `ACCESS_BACKGROUND_LOCATION` on Android
**What:** `expo-location` plugin is configured with
`isAndroidBackgroundLocationEnabled: false` and
`isAndroidForegroundServiceEnabled: true`.
**Why:** The SPEC says to use a foreground service if it covers our needs.
A foreground service (with a visible notification) gives continuous
background updates without requesting the more sensitive background-location
permission, which also triggers an extra Play Store review step.
**How to undo:** Set `isAndroidBackgroundLocationEnabled: true` and declare
`ACCESS_BACKGROUND_LOCATION` in `app.config.ts`. The Play Store policy
review will apply.

---

### iOS uses Apple Maps; Android uses Google Maps
**What:** No `react-native-maps` Google provider is configured for iOS.
**Why:** Apple Maps requires no key and is acceptable quality. Android
requires Google Maps (the default RN Maps provider on Android).
**How to undo:** Add an iOS Google Maps API key and set the provider to
`google` in the Maps component (phase 4).

---

### `react-native-qrcode-svg` as the QR renderer
**What:** `react-native-qrcode-svg` + `react-native-svg` chosen for QR
code generation (phase 3+).
**Why:** Most widely used, well-maintained, works with Expo managed workflow.
**How to undo:** Replace with `react-qr-code` (web-only) or another library.

---

### CommonJS for `packages/shared` and `apps/server`
**What:** Both packages use `"module": "CommonJS"` and
`"moduleResolution": "node"` in their tsconfigs.
**Why:** Keeps the Node.js toolchain simple. `tsx` runs the server directly;
vitest handles both CJS and ESM. Metro (mobile) transpiles the shared package
source directly via the workspace symlink.
**How to undo:** Switch to `"module": "NodeNext"` + `.js` import extensions,
or add a build step to compile shared to both CJS and ESM.

---

### npm workspaces with Node.js 22
**What:** Root `package.json` declares `"workspaces": ["apps/*", "packages/*"]`.
Node 22 LTS is pinned in `.nvmrc`.
**Why:** npm workspaces avoids a third-party monorepo tool. Node 22 is the
current LTS; TypeScript 6 (used by Expo SDK 58 template) requires Node 18+.
**How to undo:** Migrate to pnpm workspaces or Turborepo if build complexity grows.
