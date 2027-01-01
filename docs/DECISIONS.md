# Ayna – Architecture Decisions

Entries are newest-first. Hard-to-undo decisions are tagged **REVIEW**.

---

## Phase 7 – Harden

### Display clock advances cached server_time

**What:** Roster and map ages use `server_time + (now - sampled_at)`, where
`sampled_at` is the last successful poll or the persisted `cached_at`. A
cache with no `cached_at` uses `max(server_time, now)`.
**Why:** A frozen cached `server_time` kept members Fresh and could label
hours-old data “Just now” after a relaunch.
**How to undo:** Pass `data.server_time` into `computeStatus` again.

---

### Leave is delete-my-data

**What:** Leave still calls `DELETE /me`. The confirm copy says the name,
phone, and last location are deleted now, and that backups can keep a copy
for up to 7 days.
**Why:** Phase 7 asks for delete-my-data. The server already deletes on leave.
**How to undo:** Restore the old confirm string.

---

### Pause stops uploads; lost still sends a fix

**What:** While paused, the client skips routine uploads and the server
ignores `PUT /me/position` unless `lost_at` is set. I'm lost still uploads.
Find while paused does not update the stored position.
**Why:** Pausing must not make someone look Fresh. A lost person still needs
a last-known pin.
**How to undo:** Remove the paused check in `me.ts` and `queue.ts`.

---

### Language picker and restart for RTL

**What:** Welcome offers English / العربية. The choice is stored in
AsyncStorage. If `I18nManager.isRTL` does not match, the app asks the user
to close and reopen. No `expo-updates` dependency.
**Why:** Many pilgrims use English-locale phones. `forceRTL` applies on the
next native reload.
**How to undo:** Remove the picker and follow the device language only.

---

### Brand name stays Ayna in Arabic

**What:** Arabic UI and the store listing use **Ayna**, not أين.
**Why:** The product name is Ayna. Translating it hides the store listing.
**How to undo:** Change `app_name` and `welcome.title` in `ar.json`.

---

### Dark theme and 18 pt labels deferred

**What:** Phase 7 does not add a theme file or raise every label to 18 pt.
**Why:** Those are Phase 4 design leftovers. Harden focused on honesty,
failure states, RTL, and store docs.
**How to undo:** Add a theme pass in a later change.

---

## Phase 6 – Groups

### Leaders and co-leaders run headcount; members only mark themselves

**What:** Leaders and co-leaders start/end a headcount, add/remove no-phone
members, and mark anyone present. Phone-holding members can only POST
`/me/headcount` for themselves.
**Why:** Spec: "A leader starts one" and "leaders can mark anyone". Co-leaders
already act as leaders for meeting point and group updates.
**How to undo:** Allow family members to start a headcount, or restrict
start/end to the leader role only.

---

### One active headcount stored on the group and members

**What:** `groups.headcount_started_at` and `members.checked_in_at`. Starting
clears old check-ins; ending clears them again. A second start returns 409.
**Why:** Spec needs a live count and who is missing. One active headcount is
enough; history is not in the MVP.
**How to undo:** Add a `headcounts` table if past sessions must be kept.

---

### No push when a headcount starts

**What:** Starting a headcount updates the group only. Members see **I'm here**
on the next poll.
**Why:** The spec does not ask for a notification. Same pattern as meeting-point
changes.
**How to undo:** Send a push from `POST /group/headcount`.

---

### No-phone members get a discarded token hash

**What:** `POST /members` inserts `has_phone = 0`, `phone = ''`, and a hash of
random bytes that is never returned. They cannot authenticate.
**Why:** `token_hash` stays `NOT NULL UNIQUE` without rebuilding the table.
**How to undo:** Make `token_hash` nullable and skip issuing a hash.

---

### Tour visibility is unchanged during a headcount

**What:** A tour member's `GET /group` still returns only leaders plus self.
They see `headcount.active` and their own `checked_in`.
**Why:** Spec: visibility is enforced by server queries. Headcount does not
let members see each other.
**How to undo:** Widen the `GET /group` query during an active headcount.

---

### Roster GPS total includes no-phone members

**What:** `rosterSummary` counts no-phone members in `total` and never as
`seen`.
**Why:** The roster question is still "N of M seen". They are in the group
and cannot share a location.
**How to undo:** Exclude `has_phone = 0` from `total`.

---

### Lost-alert recipients skip no-phone members

**What:** `countLostRecipients` and push targets ignore `has_phone = 0`.
**Why:** They cannot receive an alert. Counting them would say people were
notified when they were not.
**How to undo:** Count every other member row again.

---

### Last phone-holding member leaving deletes leftover no-phone rows

**What:** If no phone-holding member remains, `DELETE /me` deletes the group.
Leader-leave promotion skips no-phone members. No-phone members cannot be
promoted.
**Why:** No-phone members cannot use the app. A group with only those rows
has nobody who can lead it.
**How to undo:** Keep the group and block leave until a phone-holding leader
exists.

---

### I'm here is idempotent; leaders can unmark

**What:** A second `POST /me/headcount` is a no-op. Leaders can
`DELETE /members/:id/headcount`. Members cannot uncheck themselves.
**Why:** Retries after a dropped reply must not fail. Leaders need to fix a
mis-tap.
**How to undo:** Return 409 on a second check-in, or add `DELETE /me/headcount`.

---

## Phase 5 – Alerts

### Alert is saved and the help card opens before the GPS fix

**What:** `startLost()` writes a pending alert, POSTs `/me/lost` without
waiting, then starts a high-accuracy fix. The help card opens as soon as
the local alert exists.
**Why:** A high-accuracy fix can take a long time indoors. The alert must
go out first (plan flow).
**How to undo:** Await `sendFreshFix()` before `syncLost()` in
`GroupContext.startLost`.

---

### `lost_alert_id` is kept after resolve

**What:** `DELETE /me/lost` and `DELETE /members/:id/lost` clear `lost_at`
and leave `lost_alert_id` in place. A later `POST /me/lost` with the same
`alert_id` is a no-op even if the alert was already resolved.
**Why:** A phone retrying after a dropped reply must not re-raise a closed
alert.
**How to undo:** Clear `lost_alert_id` on resolve.

---

### Recipient count is intended people, not token holders

**What:** `POST /me/lost` returns `recipients` as the number of other
leaders (Tour) or other members (Family). Pushes are sent only to those
who currently have a `push_token`.
**Why:** The help card must say "Nobody else can receive this alert" when
there is no one to notify, not when phones have not registered yet.
**How to undo:** Count `pushTargets.length` instead.

---

### Find throttle stored as `last_find_at`

**What:** `members.last_find_at` records the last Find request for that
target. A second Find within 60 s returns `{ result: "unavailable" }`.
Find waits up to 5 s for the push send and returns `sent` or
`unavailable`. A missing token also returns `unavailable`.
**Why:** The spec asks for once per target per 60 s. Persisting the
timestamp survives a server restart. The 5 s wait lets the roster suggest
calling when the push did not go.
**How to undo:** Drop the column and keep an in-memory map; or return 429
on throttle.

---

### No push when the meeting point changes

**What:** `PUT` and `DELETE /group/meeting-point` update the group only.
No notification is sent.
**Why:** The spec does not ask for one. Members see the new pin on the
next poll.
**How to undo:** Send a silent or visible push from those two routes.

---

### Help card shows Arabic hotel names first

**What:** `lost.tsx` calls `hotelLines(info, true)` so Arabic hotel fields
are preferred even when the UI language is English.
**Why:** The card is shown to a guard or volunteer. Arabic names and
addresses are the ones they are most likely to recognise.
**How to undo:** Pass `i18n.language.startsWith('ar')` instead of `true`.

---

### Call another leader, not yourself

**What:** `pickHelpContact` skips the signed-in member. A lost leader is
offered a co-leader, then their own number only if nobody else is listed.
**Why:** "Call leader" is useless if it dials the person holding the phone.
**How to undo:** Include `data.me` in the leader search.

---

### Notification icon is the existing monochrome image

**What:** `app.config.ts` sets the `expo-notifications` plugin icon to
`./assets/images/android-icon-monochrome.png`.
**Why:** Android notification icons must be a white-on-transparent
silhouette. That asset already exists. It appears only after the next EAS
build; the rest of Phase 5 runs on the current dev client.
**How to undo:** Point the plugin at a dedicated notification PNG.

---

### Google Maps URLs on both platforms

**What:** SMS location links use
`https://www.google.com/maps/search/?api=1&query=…`. Walking directions
use `https://www.google.com/maps/dir/?api=1&destination=…&travelmode=walking`.
**Why:** Google documents these URLs and they open in SMS on iOS and
Android without extra URL schemes.
**How to undo:** Switch iOS to Apple Maps `maps.apple.com` links.

---

## Phase 4 – Real UI

### GroupContext owns all data-fetching; both tabs consume it

**What:** `GroupProvider` (rendered in `group/_layout.tsx`) owns the polling
loop, offline-cache, foreground heartbeat and reconnect flush. Both the
Roster and Map tabs consume the same data via `useGroupContext()`.
**Why:** Avoids two independent `GET /group` calls (one per tab) which would
double API load and produce inconsistent member lists between tabs.
**How to undo:** Move the polling logic back into each screen and remove
`GroupContext.tsx`.

---

### Tab routing via Expo Router directory `group/`

**What:** `apps/mobile/src/app/group.tsx` is deleted and replaced with a
`group/` directory containing `_layout.tsx` (Tabs), `index.tsx` (Roster),
and `map.tsx` (Map). The existing `/group` redirect in `disclosure.tsx` and
`index.tsx` is unchanged.
**Why:** Expo Router resolves `/group` → `group/index.tsx` when a `group/`
directory exists, so no routing changes are needed elsewhere.
**How to undo:** Delete the `group/` directory, restore `group.tsx` and
flatten all the logic back into a single screen.

---

### Map markers are custom colored circles, not pin images

**What:** Each member marker on the map is a small `View` with a status color
as `backgroundColor`, not the default map pin or a custom image asset.
**Why:** Status color is the only strong color (SPEC §7). Colored circles
communicate status at a glance with no extra assets. The default map pin
carries no status information.
**How to undo:** Replace the custom `View` with `<Marker image={...}>` or
`pinColor` prop and a separate legend.

---

### Tour-member "I'm Lost" button shown disabled in Phase 4

**What:** The simplified Tour-member home shows a disabled "I'm lost" button
as a placeholder. Phase 5 wires up the actual alert flow.
**Why:** Hiding the button entirely in Phase 4 would mean adding it from
scratch in Phase 5 and testing its positioning alongside the rest of the UI.
Showing it disabled now locks in the layout and lets Phase 5 just enable it.
**How to undo:** Remove the disabled button from `group/index.tsx`.

---

### Hotel fields added to create form

**What:** The four hotel fields (`hotel_name`, `hotel_name_ar`,
`hotel_address`, `hotel_address_ar`) are now visible in `create.tsx`.
**Why:** Deferred from Phase 3 (see Phase 3 decision "Hotel fields deferred
to Phase 4") – the schema and server already support them; Phase 4 is the
first phase that displays hotel data (roster header, tour-member home).
**How to undo:** Remove the four TextField components and reset all four
fields to `null` in the API call.

---

### Status utilities extracted to `src/utils/member.ts`

**What:** `computeStatus`, `sortMembers`, `rosterSummary`, `STATUS_COLORS`
and `STATUS_ICONS` live in a file with no React imports.
**Why:** Enables pure-function Jest tests (no renderer needed). The Phase 3
inline helpers in `group.tsx` were not tested; the extracted utilities are
fully covered by `member.test.ts`.
**How to undo:** Inline the helpers back into each screen component.

---

## Phase 3 – Prove location

### Custom entry point for background task registration

**What:** `apps/mobile/index.ts` replaces `expo-router/entry` as `main` in
`package.json`. It imports `./src/location/task` before
`expo-router/entry` so the task executor is registered at module load time.
**Why:** The headless JS runtime (used for background wakes) does not mount
any React components. `TaskManager.defineTask` must be called before the
runtime tries to look up the task by name. Expo's docs recommend this
pattern.
**How to undo:** Remove `index.ts` and restore `"main": "expo-router/entry"`
in `package.json`. Move the task import into a component that mounts early.

---

### metro.config.js added in Phase 3

**What:** A `metro.config.js` was added that sets `watchFolders` to the
workspace root and adds the workspace root's `node_modules` to
`resolver.nodeModulesPaths`.
**Why:** Metro, by default, only watches the project folder. Without this
config, Metro does not detect changes in `packages/shared` during development,
and may fail to resolve `@ayna/shared` in certain environments.
**How to undo:** Delete `metro.config.js`; Metro falls back to its defaults.
CNG builds and EAS builds use Expo's internal Metro config which does handle
workspaces, so this only matters for the local dev server.

---

### Android heartbeat via JavaScript, not OS-level filter

**What:** `startLocationUpdatesAsync` uses `distanceInterval: 0` and
`timeInterval: 60_000` on Android. The 25 m / 4 min filter is applied in
`shouldSend()` in JavaScript, not by the OS.
**Why:** Setting a non-zero `distanceInterval` on Android would prevent the
OS from waking the task for a stationary user, making them appear Stale even
if their phone is on and connected. The JS filter runs only when the OS
wakes the task (every 60 s), so battery cost is low.
**How to undo:** Set `distanceInterval: DISTANCE_FILTER_M` and remove the
`shouldSend` call in `task.ts`.

---

### No iOS background heartbeat when stationary

**What:** iOS does not wake the background location task when the user is
completely still (even with `distanceInterval: 0`). No workaround is
implemented.
**Why:** A proper iOS background heartbeat requires `setInterval` in a
background fetch task, which is a separate Expo module and adds complexity.
The foreground heartbeat in `startForegroundHeartbeat()` covers the app-open
case. If the user locks their phone without moving, their dot will age; this
is acceptable until Phase 5 adds push-triggered re-pings.
**How to undo:** Add `expo-background-fetch` and schedule a periodic task.

---

### Trip length entered in days (no date-picker dependency)

**What:** The create-group form uses +/- stepper buttons for days (1–90).
**Why:** A date-picker would add a dependency and complicate RTL handling.
Days is what the user actually wants to specify. The server-side `trip_ends_at`
is computed as `Date.now() + days * 86400000`.
**How to undo:** Replace the stepper with a `DateTimePicker` component in
Phase 4.

---

### Hotel fields deferred to Phase 4

**What:** The create-group form does not include hotel name/address fields.
They are sent as `null` to the server.
**Why:** Phase 3 is a minimal proof; hotel display requires the roster UI
(Phase 4). The schema already supports these fields.
**How to undo:** Add four text fields to `create.tsx`.

---

### HTTPS-only for preview builds; dev builds still use localhost

**What:** The development EAS profile points at `http://localhost:3000`.
The preview profile reads `EXPO_PUBLIC_API_URL` from an EAS environment
variable (must be HTTPS).
**Why:** Android and iOS block plain-HTTP requests to non-localhost addresses
(`cleartext` traffic policy). The dev server runs on the same machine as
Metro, so `localhost` is fine. Walking tests require a real phone on mobile
data, so they must use the HTTPS VPS.
**How to undo:** Add an `android.usesCleartextTraffic: true` manifest flag
(not recommended).

---

### No Android 13+ notification permission prompt until Phase 5

**What:** `expo-notifications` permission is not requested in Phase 3.
**Why:** No push notifications are sent yet. Requesting permission before
the feature exists is confusing and wastes the one-time prompt.
**How to undo:** Call `requestPermissionsAsync()` from `expo-notifications`
in Phase 5's setup flow.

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
join attempts. 10 failures per 15 min per IP trigger a 429. Only failures
count; successful joins do not. State resets on restart.
**Why:** Avoids adding `express-rate-limit` as a dependency. The injectable
clock makes it fully testable. In-memory is acceptable: a brief restart
doesn't help an attacker (8-char Crockford codes have ~656 billion combos).
**How to undo:** Replace with `express-rate-limit` + a Redis store for
multi-process or multi-server deployments.

---

### Group requires a display name

**What:** `CreateGroupSchema` requires a `name` field (1–60 chars).
**Why:** The spec implies groups need a human-readable label (shown in the
roster header). The spec doesn't explicitly name the field; "name" is the
obvious choice.
**How to undo:** Remove the field from the schema and DB.

---

### Rejoining with the same phone creates a new member row

**What:** `POST /groups/join` always inserts a new member regardless of
whether the phone number already exists in that group.
**Why:** No upsert logic avoids accidental privilege escalation (a re-joining
attempt can't take over a co-leader's token). Leaders can remove the ghost.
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
  **Why:** Someone must always be responsible for a Tour group. Family groups
  are more informal; the eldest member takes over automatically.
  **How to undo:** Change the 409 to allow group-leader-less tours and add a
  "headless" group state.

---

### trip_ends_at: milliseconds, future-only, capped at 90 days

**What:** Trip end dates are Unix milliseconds, must be in the future at
creation, may only be extended (not shortened) in PATCH /group, and are
capped at 90 days from now.
**Why:** Milliseconds match JS `Date.now()`. Future-only and 90-day cap
prevent accidentally creating long-lived groups that waste retention.
**How to undo:** Remove the cap or allow shortening in `routes/group.ts`.

---

### REVIEW – Backups outlive "leave deletes at once"

**What:** `npm run backup` keeps 7 days of database snapshots. A member's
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
**How to undo:** Change `BUNDLE_ID` in `app.config.ts` _before_ the first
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
