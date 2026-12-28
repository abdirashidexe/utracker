# Ayna – Architecture Decisions

Entries are newest-first. Hard-to-undo decisions are tagged **REVIEW**.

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
