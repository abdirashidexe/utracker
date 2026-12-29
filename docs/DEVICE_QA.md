# Ayna – Device QA Checklist

Background location, push notifications and battery behaviour are never
"working" until tested on a physical device. This file tracks what must
be verified on hardware before each milestone.

---

## Phase 1 – Scaffold

- [ ] **Dev-build installs and launches**
  Build the development APK (`eas build --profile development --platform android`)
  and sideload it onto an Android device. The placeholder home screen ("Ayna")
  should appear without errors.

---

## Phase 3 – Location

**Gate: two locked phones on mobile data keep updating for 30 min before Phase 4 starts.**

Build a preview APK (`eas build --profile preview --platform android`) for each
test phone.  Set `EXPO_PUBLIC_API_URL` to your HTTPS VPS address.  Run the
seed script (`npm run seed` in `apps/server`) to populate a group, then join
from both phones using the printed join code.

### Checklist

- [ ] **Foreground updates**
  Open the app, watch the group screen on Phone A.  Phone B's row on the
  roster refreshes and shows "Last seen < 1 min ago" while Phone B's group
  screen is open.

- [ ] **Background updates (screen on)**
  Put Phone B in background (home button).  Phone A should still see Phone B
  refresh within 2 min on Android.

- [ ] **Background updates (screen locked)**
  Lock Phone B.  On Android the foreground-service notification ("Ayna –
  Sharing your location…") must be visible in the notification shade.
  Phone A must see Phone B's row update within 2 min.

- [ ] **Stationary phone stays Fresh on Android**
  Set Phone B down without moving.  After 5 min Phone A should still show
  Phone B as Fresh (< 5 min old), confirming the 4-min JavaScript heartbeat
  is working.

- [ ] **iOS "Always" permission path**
  On an iPhone, complete the create/join flow.  After the foreground dialog,
  the iOS explanation screen should appear.  Tapping "Enable background
  access" should show the iOS "Always Allow" system dialog.

- [ ] **iOS "foreground only" fallback**
  Tap "Only while app is open" on the explanation screen.  The group screen
  must show "Updates only while the app is open" and the server's
  `background_allowed` flag for this member must be `false` (verify via
  `GET /group`).

- [ ] **Offline queue**
  While Phone B is active, enable airplane mode.  Walk a little.  Re-enable
  network.  Phone A must see Phone B's position update within one poll cycle
  (≤ 12 s), confirming the queued fix was sent on reconnect.

- [ ] **Leave stops sharing**
  Tap "Leave group" on Phone B.  The foreground-service notification must
  disappear (Android).  Phone A must no longer see Phone B in the roster.

- [ ] **Trip end stops sharing**
  Advance the server clock past `trip_ends_at` (or create a group with a
  1-minute trip).  The background task must stop and the app must navigate
  back to the welcome screen on the next poll.

---

## Phase 5 – Push notifications (add items here)

*(To be filled in during phase 5.)*

- [ ] Push notification received while app is in foreground
- [ ] Push notification received while app is backgrounded
- [ ] Push notification received while app is killed

---

## Phase 7 – Device QA scripts

*(Full scripts added during phase 7.)*

- [ ] Locked-phone walk (30 min, Balanced accuracy)
- [ ] Airplane mode toggle and reconnect
- [ ] App swiped away; relaunch; location resumes
- [ ] Android aggressive battery saver mode
- [ ] 4-hour battery drain at Balanced accuracy
- [ ] 4-hour battery drain at High accuracy
