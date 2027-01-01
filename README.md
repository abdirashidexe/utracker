# Ayna

A mobile app to keep pilgrims on Umrah together.

Ayna answers one question: **Is everyone accounted for, and if not, where were they last?**

---

## Monorepo layout

```
apps/mobile/   Expo SDK 58 app (TypeScript, Expo Router, dev-client builds)
apps/server/   Express 5 + SQLite server
packages/shared/ Zod schemas and types shared by both
docs/          TASKS.md, DECISIONS.md, DEVICE_QA.md, DEPLOY.md, STORE_READINESS.md
```

## Prerequisites

- Node.js 22 (see `.nvmrc`)
- npm 10+
- An Android or iOS device for testing (no simulator required; builds go through EAS)

## Setup

```powershell
# 1. Install all workspace dependencies
npm install

# 2. Copy env examples
Copy-Item apps/server/.env.example  apps/server/.env
Copy-Item apps/mobile/.env.example  apps/mobile/.env

# 3. Run server in dev mode
cd apps/server
npm run dev

# 4. Start Expo dev server (in a separate terminal)
cd apps/mobile
npx expo start --dev-client
```

## Scripts (run from repo root)

| Command             | What it does                               |
|---------------------|--------------------------------------------|
| `npm run typecheck` | TypeScript check across all workspaces     |
| `npm run lint`      | ESLint across all workspaces               |
| `npm run test`      | Tests across all workspaces                |
| `npm run format`    | Prettier format                            |

## Building the mobile app (EAS)

> **Before the first build** you need to complete the "Needs me" steps in
> [docs/TASKS.md](docs/TASKS.md).

```powershell
# Android development APK
cd apps/mobile
eas build --profile development --platform android

# iOS development build (requires Apple Developer account + macOS runner in EAS)
eas build --profile development --platform ios

# Then start the dev client
npx expo start --dev-client
```

## Project spec

See [SPEC.md](SPEC.md) for the full product and technical specification.
