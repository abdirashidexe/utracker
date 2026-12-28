# Ayna – Agent Conventions

## First, every chat

1. Read `SPEC.md`.
2. Read this file (`AGENTS.md`).
3. If `docs/TASKS.md` and `docs/DECISIONS.md` exist, read them.
4. Do the **next unfinished phase** in `docs/TASKS.md` (or Phase 1 if the file does
   not exist yet), then stop.

---

## Commands

All commands are run from the **repo root** unless noted.

| Task | Command |
|------|---------|
| Install deps | `npm install` |
| Type check (all) | `npm run typecheck` |
| Lint (all) | `npm run lint` |
| Test (all) | `npm run test` |
| Format | `npm run format` |
| Server dev | `cd apps/server && npm run dev` |
| Mobile dev client | `cd apps/mobile && npx expo start --dev-client` |
| EAS build (Android) | `cd apps/mobile && eas build --profile development --platform android` |
| EAS build (iOS) | `cd apps/mobile && eas build --profile development --platform ios` |

> **Windows / PowerShell note:** use `;` not `&&` for chaining commands, or run
> each command separately. Every script in this repo must work in PowerShell.

---

## Conventions

- **Never ask clarifying questions.** Make the best call and log it in
  `docs/DECISIONS.md` (what, why, how to undo). Tag decisions that are
  hard to undo with `REVIEW`.
- **Stop only when:** you need accounts, keys or money (stub the feature,
  add it under "Needs me" in `docs/TASKS.md`), or before a destructive
  action.
- **A phase is done only when** `npm run typecheck`, `npm run lint` and
  `npm run test` have all passed. Then commit, update `docs/TASKS.md` and
  stop.
- **Background location, push and battery** are not "working" until tested
  on a physical device. Add each such check to `docs/DEVICE_QA.md`.
- **Read a file before editing it.** Touch only what the current phase needs.
  No extra features, abstractions or dependencies without a logged reason.
- Check library APIs against the **installed version** (type definitions or
  package docs), not memory. Never invent URLs.
- iOS builds go through EAS cloud. No iOS simulator; no Docker.

---

## Workspace layout

```
apps/mobile/   Expo SDK 58, TypeScript strict, Expo Router
apps/server/   Express 5 + SQLite (better-sqlite3)
packages/shared/ Zod schemas + types (GroupType, Role, MemberStatus, …)
```

## Key files

| File | Purpose |
|------|---------|
| `SPEC.md` | Full product + technical brief |
| `docs/TASKS.md` | Phase checklist and "Needs me" list |
| `docs/DECISIONS.md` | Architecture and judgment-call log |
| `docs/DEVICE_QA.md` | Physical-device QA checklist |
| `docs/DEPLOY.md` | Server deployment guide (phase 2+) |
