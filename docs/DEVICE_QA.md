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
test phone. Set `EXPO_PUBLIC_API_URL` to your HTTPS VPS address. Run the
seed script (`npm run seed` in `apps/server`) to populate a group, then join
from both phones using the printed join code.

### Checklist

- [ ] **Foreground updates**
      Open the app, watch the group screen on Phone A. Phone B's row on the
      roster refreshes and shows "Last seen < 1 min ago" while Phone B's group
      screen is open.

- [ ] **Background updates (screen on)**
      Put Phone B in background (home button). Phone A should still see Phone B
      refresh within 2 min on Android.

- [ ] **Background updates (screen locked)**
      Lock Phone B. On Android the foreground-service notification ("Ayna –
      Sharing your location…") must be visible in the notification shade.
      Phone A must see Phone B's row update within 2 min.

- [ ] **Stationary phone stays Fresh on Android**
      Set Phone B down without moving. After 5 min Phone A should still show
      Phone B as Fresh (< 5 min old), confirming the 4-min JavaScript heartbeat
      is working.

- [ ] **iOS "Always" permission path**
      On an iPhone, complete the create/join flow. After the foreground dialog,
      the iOS explanation screen should appear. Tapping "Enable background
      access" should show the iOS "Always Allow" system dialog.

- [ ] **iOS "foreground only" fallback**
      Tap "Only while app is open" on the explanation screen. The group screen
      must show "Updates only while the app is open" and the server's
      `background_allowed` flag for this member must be `false` (verify via
      `GET /group`).

- [ ] **Offline queue**
      While Phone B is active, enable airplane mode. Walk a little. Re-enable
      network. Phone A must see Phone B's position update within one poll cycle
      (≤ 12 s), confirming the queued fix was sent on reconnect.

- [ ] **Leave stops sharing**
      Tap "Leave group" on Phone B. The foreground-service notification must
      disappear (Android). Phone A must no longer see Phone B in the roster.

- [ ] **Trip end stops sharing**
      Advance the server clock past `trip_ends_at` (or create a group with a
      1-minute trip). The background task must stop and the app must navigate
      back to the welcome screen on the next poll.

---

## Phase 5 – Alerts

Redeploy the Phase 5 server and confirm the FCM V1 key is uploaded before
these checks. Push, brightness, SMS and locked-phone alerts are not
working until they pass on a physical phone.

- [ ] **Push while the app is in the foreground**
      Phone A holds I'm lost. Phone B (leader, app open) sees a banner
      "[Name] is lost" without leaving the roster.

- [ ] **Push while the app is in the background**
      Phone B is on the home screen. Phone A raises I'm lost. Phone B shows
      the lost notification. Opening it lands on the roster.

- [ ] **Push while the app is killed**
      Swipe Phone B away. Phone A raises I'm lost. Phone B still shows the
      notification. Opening it launches the app on the roster.

- [ ] **Locked-phone lost alert**
      Lock Phone A. Hold I'm lost (or complete the hold, then lock). Phone B
      still receives the alert. If Phone A had no network when the button was
      held, the alert goes out after unlock or the next background wake.

- [ ] **Airplane-mode lost, then reconnect**
      Enable airplane mode on Phone A, hold I'm lost, confirm the help card
      says "Not sent yet: call or text". Turn network back on. The card
      changes to "Alert sent" and Phone B receives the push.

- [ ] **Help card brightness restores**
      Open the help card. The screen stays on and at full brightness. Leave
      the card. Brightness returns to the previous level (iOS) or the system
      level (Android).

- [ ] **SMS with a maps link**
      On the help card, tap "Text my location". The SMS body includes a
      `https://www.google.com/maps/search/?api=1` link, the fix age and
      accuracy, or a clear "no location" sentence if there is no fix.

- [ ] **Find**
      On Phone B, tap Find on a stale member. That member's phone shows
      "[Name] is looking for you". Opening the push (or receiving it with
      the app open) uploads a fresh position. If the member has no push
      token, the roster suggests calling.

- [ ] **Walking directions to the meeting point**
      A leader sets a meeting point with a note. A member opens the meeting
      screen, sees the note and an approximate distance, and "Walking
      directions" opens the maps app with a walking route. The Map tab shows
      a black meeting-point marker.

---

## Phase 6 – Headcount and no-phone members

Redeploy the Phase 6 server before these checks.

- [ ] **Start headcount and I'm here**
      Phone A (leader) starts a headcount. Phone B (member) sees **I'm here**
      within one poll. Tapping it marks Phone B present. Phone A sees the live
      count increase.

- [ ] **Leader marks a missing member**
      During a headcount, Phone A taps **Mark here** on a member who has not
      checked in. That row changes to Here. **Not here** undoes a mis-tap.

- [ ] **Tour member still cannot see other members**
      On a tour, Phone B (member) starts a headcount from Phone A. Phone B
      still sees only leaders, plus **I'm here**. Other members' names do not
      appear.

- [ ] **No-phone member on roster and headcount**
      Phone A adds a person by name only. They appear on the roster as
      **No phone**, with no Call button. During a headcount Phone A can mark
      them here. A tour member's phone does not show that person.

---

## Phase 7 – Device QA scripts

_(Full scripts added during phase 7.)_

- [ ] Locked-phone walk (30 min, Balanced accuracy)
- [ ] Airplane mode toggle and reconnect
- [ ] App swiped away; relaunch; location resumes
- [ ] Android aggressive battery saver mode
- [ ] 4-hour battery drain at Balanced accuracy
- [ ] 4-hour battery drain at High accuracy
