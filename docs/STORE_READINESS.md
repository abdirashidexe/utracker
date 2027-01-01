# Ayna – Store readiness

This file is the Phase 7 checklist for Play Console and App Store Connect.
Fill in the live demo join code after you seed the review server.

Bundle ID / package: `com.kasrah.ayna` (REVIEW: permanent after the first store upload).

---

## Google Play

### Precise location

Ayna requests **precise** location (`ACCESS_FINE_LOCATION`) because the roster
and map show last-known position and accuracy. Approximate location is not
enough to tell whether someone is still in the Haram crowd or has moved.

Declare in Play Console → App content → Location permissions:

- The app collects precise location.
- Location is shared with the user's group, not sold, and not used for ads.
- Collection happens while the trip is active, including in the background
  through a **foreground service** with a visible notification.
- `ACCESS_BACKGROUND_LOCATION` is **not** requested. Background updates on
  Android use the location foreground service only.

### Foreground service (location)

Android shows a persistent notification: "Ayna" / "Sharing your location with
your group." The service starts after the disclosure screen and location
permission. It stops when the user leaves, pauses is local (uploads stop),
or the trip ends.

Declare `FOREGROUND_SERVICE_LOCATION` and explain:

- The service is required so a locked phone still reports a last-known
  position to the group.
- Users see a notification the whole time sharing is on.

### Data safety

Suggested answers (adjust if the privacy policy wording changes):

- Location: collected, shared with other users in the group, not sold.
- Phone number and name: collected to identify members and to allow calling.
- No ads, no analytics SDK.
- Data deleted when the user leaves. Trip data is deleted 7 days after the
  trip end date. Backups may retain a snapshot for up to 7 days.

Privacy policy URL: `https://kasrahlabs.com/privacy`

---

## Privacy policy additions

The live page should state, in plain language:

1. Ayna is a group location app for Umrah families and tours.
2. What is stored: name, phone number, latest position, battery, paused flag,
   lost-alert flag, push token.
3. Who sees it: Family — everyone; Tour — leaders see everyone, members see
   leaders only.
4. When it stops: leave, pause, or trip end. Leave deletes the member row
   immediately. Groups are purged 7 days after `trip_ends_at`.
5. Backups: snapshots kept 7 days (REVIEW decision).
6. No sale of data, no ads.
7. Contact for deletion requests if the in-app Leave path is unavailable.
8. Children: some members have no phone; a leader adds a name only.

The app links to this URL from Welcome and the location disclosure screen.

---

## App Review notes (Apple)

**What the app does**  
Ayna helps a small group on Umrah see whether everyone has been seen recently
and where they were last. There is no chat, payments, or public map.

**Demo account**  
No password. Reviewers join with an 8-character code.

1. Deploy the Phase 7 server (HTTPS).
2. On the server: `cd apps/server && npm run seed -- --family --code REVIEW23`
   (`REVIEW23` uses the Crockford alphabet: `23456789ABCDEFGHJKMNPQRSTVWXYZ`.
   Do not use 0, 1, I, L, or O.)
3. Paste the printed join code here after seeding. Codes expire when the
   seeded trip ends (7 days). Re-seed before review if needed.
4. Give reviewers: API is live; join code: ________ ; group type Family so
   every member sees every pin.

**Location**  
The disclosure screen appears before any OS dialog. iOS asks While Using,
then Always. Background location is used only to keep the group roster
current during the trip.

**I'm lost**  
Hold the red button. The help card works offline and shows an Arabic sentence
for a guard.

**Account deletion**  
Leave group deletes the member's name, phone, and last location on the server.

---

## Before first upload

- [ ] Privacy page live at `https://kasrahlabs.com/privacy`
- [ ] Phase 7 server deployed
- [ ] Demo join code seeded and pasted into App Review notes
- [ ] Play precise-location form submitted
- [ ] Play foreground-service declaration submitted
- [ ] EAS production build with native `en`/`ar` permission strings
- [ ] Arabic strings in [ARABIC.md](ARABIC.md) reviewed by a native speaker
