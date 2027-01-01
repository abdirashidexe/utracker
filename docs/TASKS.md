# Ayna – Task Tracker

## Phases

- [x] **Phase 1 – Scaffold**
      Workspaces, tooling, CI, env examples, README, AGENTS.md, TASKS.md,
      DECISIONS.md and DEVICE_QA.md. Every native module installed and configured.
      Ends with typecheck + lint + tests passing.

- [x] **Phase 2 – Server**
      Schema, auth, join, visibility, positions, retention. All section-5 security
      tests. `docs/DEPLOY.md` (HTTPS + backups). Fake-data seed script.

- [x] **Phase 3 – Prove location**
      _(Test on real phones after this phase.)_
      Disclosure screen, permissions, create/join flow, foreground + background
      sharing, offline queue – shown on a bare list screen.
      _QA gate: two locked phones on mobile data keep updating._

- [x] **Phase 4 – Real UI**
      _(App must be runnable after this phase.)_
      Onboarding, QR, roster, statuses, map.

- [x] **Phase 5 – Alerts**
      _(App must be runnable after this phase.)_
      I'm lost, meeting point, Find, push notifications.

- [x] **Phase 6 – Groups**
      Headcount and no-phone members.

- [x] **Phase 7 – Harden**
      Arabic + RTL pass, failure states, delete-my-data, privacy policy link.
      DEVICE_QA.md scripts. `docs/STORE_READINESS.md`. Offline ages advance
      from cached `server_time`. Ends with typecheck + lint + tests passing.

---

## Needs me

The following items require your accounts, keys or money. They block the
first EAS build; nothing else can proceed without them.

1. **Expo account**

   ```powershell
   npm install -g eas-cli
   eas login
   cd apps/mobile
   eas init          # links to your Expo project; paste the projectId into .env
   ```

2. **Google Maps Android API key**
   - Create a key in [Google Cloud Console](https://console.cloud.google.com)
     with the Maps SDK for Android enabled.
   - Restrict it to your Android package `com.kasrah.ayna`.
   - Store it as an EAS environment variable:
     ```powershell
     eas env:create --scope project --name GOOGLE_MAPS_API_KEY --value <key>
     ```
   - Add a `google-services.json` with the key to `apps/mobile/` (gitignored).

3. **Firebase project (for push notifications)**
   - Create a project at [console.firebase.google.com](https://console.firebase.google.com).
   - Download `google-services.json` and place it in `apps/mobile/`.
   - Upload the FCM V1 service-account JSON key:
     ```powershell
     cd apps/mobile
     eas credentials          # select Android → FCM V1 → upload JSON file
     ```

4. **Apple Developer account** (for iOS dev builds through EAS)
   - Enrol at [developer.apple.com](https://developer.apple.com).
   - EAS handles provisioning profiles automatically on first iOS build.

5. **EAS build commands** (after completing steps 1–4):

   ```powershell
   cd apps/mobile
   eas build --profile development --platform android
   # For iOS (runs on EAS cloud macOS runner):
   eas build --profile development --platform ios
   # Then start the dev client locally:
   npx expo start --dev-client
   ```

6. **VPS + domain** (needed before the phase-3 walking test)
   - Any Ubuntu 22.04 VPS (DigitalOcean, Hetzner, etc.).
   - Point a domain's A record at the VPS IP.
   - Follow [docs/DEPLOY.md](docs/DEPLOY.md) step-by-step.

7. **API URL for preview builds** (needed for the phase-3 walking test)
   The preview EAS profile reads `EXPO_PUBLIC_API_URL` from an EAS env var.
   After deploying your server, set it:

   ```powershell
   cd apps/mobile
   eas env:create --scope project --name EXPO_PUBLIC_API_URL `
     --value https://your-domain.example.com
   ```

   Then build the walking-test APK:

   ```powershell
   eas build --profile preview --platform android
   # iOS (EAS cloud):
   eas build --profile preview --platform ios
   ```

   Install the APK directly (no Expo Go or dev client needed); it embeds the
   JS bundle so it works over mobile data without a local Metro server.

8. **FCM V1 key and server redeploy (Phase 5 push)**
   - Confirm the FCM V1 service-account JSON is uploaded
     (`eas credentials` → Android → FCM V1).
   - Redeploy the Phase 5 server before testing I'm lost, Find and meeting
     point. The live VPS still has the Phase 4 schema until you pull and
     restart.

9. **Phase 6 server redeploy**
   - Pull and restart the VPS before testing headcount or no-phone members.
     The live server still has the Phase 5 schema until you do.

10. **Phase 7 server redeploy**
    - Pull and restart the VPS. Paused members' position uploads are ignored
      on the Phase 7 server.

11. **Privacy policy page**
    - Publish `https://kasrahlabs.com/privacy` (see `docs/STORE_READINESS.md`).
      The app already links to that URL.

12. **Native locale strings (next EAS build)**
    - iOS/Android permission text in Arabic ships only after a new EAS build.
    - Have a native speaker review `docs/ARABIC.md`.

13. **App Review demo code**
    - Seed the review server and paste the live join code into
      `docs/STORE_READINESS.md`.
