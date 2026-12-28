# Ayna (working name): MVP build spec

You are building the MVP of a mobile app, starting from an empty folder. This file is the whole brief.

**Every chat:** read this file, then AGENTS.md, docs/TASKS.md and docs/DECISIONS.md if they exist. Do the next unfinished phase in TASKS.md (phase 1 if there is no TASKS.md), then stop.

## 1. Product

Pilgrims on Umrah get separated, especially in and around Masjid al-Haram. Ayna answers one question:

**Is everyone accounted for, and if not, where were they last?**

Users are families and friends (2–15 people) and tour groups (up to 60, with a few leaders). If a feature doesn't serve that question, don't build it.

Design for these conditions, and use them to settle judgment calls:

- GPS is poor indoors and among tall buildings, and can't reliably tell floors apart. Never show a position as more precise or more current than it is.
- Mobile data is patchy in crowds, and some people have none.
- Phones die. Battery life matters more than update frequency.
- Many pilgrims are elderly or not tech-savvy, and many don't speak Arabic.
- Some (young children, some elders) carry no smartphone.

## 2. How you work

- Don't ask me questions. Make the best call, log it in docs/DECISIONS.md (what, why, how to undo; tag hard-to-undo ones REVIEW) and continue.
- Stop only for something that needs my accounts, keys or money (stub it and list it under "Needs me" in TASKS.md), or before a destructive action.
- I'm on Windows with no Mac. Every script must run in PowerShell, iOS builds go through EAS cloud, and there is no iOS simulator. Don't require Docker.
- Check library APIs against the installed version (its docs or type definitions), not memory. Never make up URLs.
- Read a file before editing it. Touch only what the phase needs. No extra features, abstractions or dependencies without a logged reason.
- A phase is done only when typecheck, lint and tests have actually run and passed. Then commit, update TASKS.md, report in under 15 lines (done, unverified, needs me) and stop. Don't paste whole files into chat.
- Background location, push and battery behavior are never "working" until tested on a physical phone. Add each such check to docs/DEVICE_QA.md.

## 3. MVP features

1. **Create or join a group.** QR code, or an 8-character code that can be sent over any chat app. Joining asks only for name and phone number: no password, no account. The creator sets (and can extend) the trip end date, adds an optional hotel name and address (with Arabic versions) and can promote co-leaders. Group type is fixed at creation:
   - Family: everyone sees everyone.
   - Tour: leaders see everyone; members see only leaders.
2. **Roster** (home for leaders and Family groups). The top line answers the question ("10 of 12 seen in the last 5 min"). Problems sort first. Each row shows name, status, age of the fix, accuracy and battery, with tap to call. Statuses: Lost, Stale (over 15 min), Aging (5–15), Fresh (under 5), Paused, No location yet, No phone.
   Tour members get a simpler home: meeting point, their leader, I'm lost, and "I'm here" during a headcount.
3. **Map.** Second tab with last known positions, accuracy circles and age.
4. **I'm lost.** A big press-and-hold button. It takes a high-accuracy fix, alerts leaders (everyone, in Family groups) and opens a help card that works fully offline and keeps the screen awake and bright:
   - In Arabic, to show a guard or volunteer: لقد ضللت الطريق. من فضلك ساعدني في الاتصال بمشرف مجموعتي.
   - The same in the user's language, then their name, the leader's name and number, the hotel and the meeting point
   - "Call leader" and "Text my location" (SMS with a maps link, so it works without data)
   - A plain "Alert sent" or "Not sent yet: call or text". Either side can mark it resolved.
5. **Meeting point.** A leader drops a pin with a note for what GPS can't say ("first floor, near gate 79"). Members see the distance and can open walking directions.
6. **Find.** A leader (anyone, in Family groups) taps a stale member, who gets a push: "[Name] is looking for you." Opening it sends a fresh position.
7. **Headcount.** A leader starts one, for example before the bus leaves. Members tap "I'm here"; leaders can mark anyone and see a live count and who is missing.
8. **No-phone members.** A leader adds them by name; they appear in the roster and headcount.

**Not in the MVP:** chat, prayer times, duas, permits or booking, geofence alerts, indoor positioning or Bluetooth, location history, web dashboard, company accounts, payments, ads, analytics.

## 4. Stack (decided)

- Bundle ID and package: com.kasrah.ayna (REVIEW: permanent after the first store upload).
- npm workspaces: apps/mobile, apps/server, packages/shared (zod schemas and types used by both).
- Mobile: latest stable Expo SDK, TypeScript strict, Expo Router, development build (not Expo Go). expo-location, expo-task-manager, expo-notifications, expo-secure-store, expo-camera, expo-sms, expo-battery, expo-network, expo-keep-awake, expo-brightness, expo-haptics, expo-localization, i18next, react-native-maps, a QR renderer, AsyncStorage.
- Server: Express + SQLite (better-sqlite3). Runs on my PC in development and on a Linux VPS behind Caddy + PM2. Push goes through Expo's push service.
- Sync: HTTP polling every 10–15 s while a group screen is open. No WebSockets.
- Tests: jest-expo for the app, Vitest + Supertest for the server. CI runs typecheck, lint and tests.

## 5. Server rules

- A random token per device, issued at create or join, stored hashed.
- Visibility is enforced by the server's queries, never by hiding things in the app.
- Join codes are rate-limited, can be rotated and expire with the trip. Removing a member kills their token. Clients can't set their own role.
- Keep only each member's latest position. Leaving deletes your data at once; trip data is deleted 7 days after the end date.
- Clock rule: the app sends `recorded_at` and `sent_at`; the server stores the fix time as `server_now - (sent_at - recorded_at)`, so a wrong phone clock can't make an old dot look fresh.
- Tests must prove: outsiders get nothing; a Tour member can't get another member's position or phone number; a removed token fails; code guessing is throttled.

## 6. Location rules

- Before any OS permission dialog, show a plain screen: what is shared, who sees it, when it stops.
- iOS: ask for While Using, then explain and ask for Always.
- Android: a foreground service with a visible notification. If the installed expo-location can run it without ACCESS_BACKGROUND_LOCATION, don't request that permission.
- If background access is refused, keep working and label that member "Updates only while app is open".
- Define the background task at module top level. It must work with the screen locked: store the token with `keychainAccessible: AFTER_FIRST_UNLOCK`.
- Start with Balanced accuracy and a 25 m distance filter, each a single constant; use high accuracy only for I'm lost and Find. Someone sitting still must not look missing: send a heartbeat where the OS allows it, and log where it doesn't.
- Offline: keep only the newest unsent fix and send it on reconnect. Cache the roster, leader numbers, hotel and meeting point.
- Sharing stops when the trip ends or you leave. Pausing is allowed and shown to others.

## 7. Design: obsessive UI, ruthless simplicity

- Usable one-handed, in bright sun, by a 70-year-old: body text 18 pt or larger, touch targets 56 dp or larger, respects system font size.
- One primary action per screen. Under a minute from install to visible in the group.
- A black-and-white interface where the only strong color is status. Every status also has a word and an icon. Light and dark, from one theme file.
- English and Arabic with real RTL from the first screen; no hard-coded strings.
- Plain words ("Last seen 12 min ago"). Every empty, offline and permission-denied state says what to do next.

## 8. Phases

I test on real phones after phases 3, 4 and 5, so each must leave the app runnable.

1. **Scaffold.** Workspaces, tooling, CI, env examples, README, AGENTS.md (commands and conventions), docs/TASKS.md, DECISIONS.md and DEVICE_QA.md. Install and configure every native module and permission now, so one dev build covers the whole MVP. End with what I must add before building (Google Maps key, Firebase google-services.json and FCM key, EAS setup) and the exact commands.
2. **Server.** Schema, auth, join, visibility, positions, retention, the section 5 tests, docs/DEPLOY.md (HTTPS and backups) so it's live before my walking test, and a script that fills a trip with fake members, some moving and some stale.
3. **Prove location.** Disclosure, permissions, create/join, foreground and background sharing and the offline queue, on a bare list screen. I then check that two locked phones on mobile data keep updating before you go further.
4. **Real UI.** Onboarding, QR, roster, statuses, map.
5. **Alerts.** I'm lost, meeting point, Find, push.
6. **Groups.** Headcount and no-phone members.
7. **Harden.** Arabic and RTL pass (list the Arabic strings for a native speaker), failure states, delete-my-data, privacy policy link (kasrahlabs.com/privacy). DEVICE_QA.md scripts: locked-phone walk, airplane mode and back, swiped-away app, an Android phone with aggressive battery saving, 4-hour battery drain at Balanced and High. docs/STORE_READINESS.md: Play precise-location and foreground-service declarations, privacy policy additions, App Review notes with a demo join code.

After phase 7, list the REVIEW decisions, hardest to undo first, and explain in plain English up to three things worth understanding about how the app works.
