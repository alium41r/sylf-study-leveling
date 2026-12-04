# Sylf coding agent instructions

Canonical project-wide instructions; `CLAUDE.md` imports this file. Keep instructions here.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

## Git baseline

- `main` is the single baseline (consolidated 13 November 2026; see the [consolidation report](documentation/infrastructure/reports/2026-11-13-repository-consolidation/README.md)). Sylf Native in `native/` is the primary client and wins over older implementations.
- Start each task on a branch from `main`, in its own worktree when another agent may be active. Commit work before ending a session; do not leave large uncommitted trees behind, and never edit files another worktree owns.
- Keep `refs/backup/*` refs until the owner removes them.

## Working model

- Sylf is a study/progression app: Next.js 16 App Router, React 19, strict TypeScript, Tailwind CSS 4/CSS Modules, and Prisma/PostgreSQL. Use npm and `package-lock.json`; `@/` resolves to the repository root.
- Routes, UI, and API handlers live in `app/`; shared engines, contracts, services, and catalogs in `lib/`. Before architectural decisions, inspect relevant implementations, consumers, and tests. Extend existing owners rather than creating parallel state, persistence, calculations, or UI systems.
- Web composition starts at `app/layout.tsx`, `app/components/GlobalSystemWrapper.tsx`, and `app/components/SylfAppShell.tsx`. `mobile/` is a Vite/Capacitor client reusing screens/providers through navigation/API adapters. Preserve shared boundaries; keep database/server-only code and provider credentials out of client imports.
- Scope changes to the request, follow nearby conventions, and preserve unrelated working-tree changes. Avoid unrelated refactors and cleanup.

## Repository layout

| Path | Contents |
| --- | --- |
| `native/` | Primary Sylf Native client workspace (Electron desktop + Expo/React Native tablets and shared packages); see `native/README.md`. |
| `app/` | Next.js App Router routes, route-local components, and API handlers. |
| `lib/` | Shared engines, contracts, services, and catalogs; no route components. |
| `__tests__/` | Vitest suites grouped by app/lib/feature area. |
| `prisma/` | Schema and ordered migration history. |
| `public/` | Runtime static assets served by the app. |
| `assets/` | Non-runtime source/design artwork, `sylvs/` vector sources, `media/`, and reference screenshots; never served at runtime. |
| `scripts/` | Build, asset, database, test, verify, security, and QA utilities; see `scripts/README.md`. |
| `config/` | Auxiliary TypeScript/Vitest/SVGO configuration; framework configs stay at the root. |
| `mobile/` | Vite/Capacitor client; `mobile/dist/` is generated and ignored. |
| `tools/ai-agent/` | Independent development agent package; not part of the web build. |
| `documentation/` | Current contracts, indexes, reports, evidence, security, research, specifications, and the design-system reference set. |
| `archive/` | Dormant source and historical source assets. |
| `android/` | Capacitor Android project. |

## Existing authorities

Inspect these owners and their callers before changing behavior:

| Area | Owners and invariants |
| --- | --- |
| Study timer | `lib/timer-engine.ts`, `lib/timer-leader.ts`, and `app/focus/components/FocusScreen.tsx`: derive time from epoch snapshots; preserve single-writer tab leadership and separate focus/break accounting. |
| Progression and rewards | `lib/game-engine.ts`, `lib/difficulty-engine.ts`, `lib/session-math.ts`, `lib/cognitive-stats.ts`, and `lib/skill-tree.ts`. Settlement/reward claims also use atomic PostgreSQL RPCs; preserve transactions, ledgers, and replay guarantees. |
| Schedule and subjects | `lib/study-schedule-service.ts` resolves fixed/floating rest days; `lib/timezone-service.ts` handles user-local dates; `lib/subject-service.ts` defines active-subject filtering/lifecycle dependencies. Reuse these across manual, AI, and calendar flows. |
| Planner and AI | `lib/planner/contracts.ts` and `lib/planner/server/` own revisions/materialization; `lib/planner/server/mutation-guards.ts` protects linked quest/goal edits. The Planning Studio's pure kernel is `lib/planner/kernel/` (also shipped to Native through `@sylf/shared`) and its server, model gateway and plan store are `lib/planner/studio/`; see [STUDIO.md](documentation/planner/STUDIO.md). Reuse `lib/ai/` routing, provider adapters, model configuration, entitlements, and quota accounting. See the [Planner index](documentation/planner/README.md). |
| Authentication and data | Protected APIs use `getSession` from `lib/auth-server.ts` for cookie authentication/revocation plus resource ownership checks; `proxy.ts` redirects are insufficient authorization. Use `lib/prisma.ts`; inspect `prisma/schema.prisma` and ordered `prisma/migrations/`, including RPCs, triggers, and RLS. |
| Shared client systems | Reuse `AuthProvider`/`refreshStats`, `lib/api-transport.ts`, and `lib/client-data-cache.ts`; preserve mutation invalidation and logout cleanup. Audio uses Acoustics/CustomAudio contexts and `lib/acoustics/`; Focus Parties use `lib/focus-party-service.ts` and their shared context. |

Preserve polling fallbacks for Supabase Realtime and in-process fallbacks for Redis. Reuse shared `lib/` catalogs rather than copying content definitions into pages. Schema changes need corresponding migrations and `npx prisma generate`; update `SCHEMA_BUILD_VERSION` in `lib/prisma.ts` when fields change.

## Appearance

- Appearance supports light/dark modes, custom accent/background colors, and legacy presets. Use semantic tokens in `app/globals.css`, generated by `lib/color-utils.ts` and applied by `GlobalSystemWrapper`. Never assume a fixed palette or dark surfaces; `ThemeProvider` alone does not implement appearance.
- Follow `app/settings/appearance/` for persistence/application. Preserve preference synchronization and contrast handling; use foreground/accent contrast tokens appropriate to the actual surface.
- Focus backgrounds have a separate catalog/preference flow: `app/focus/hooks/useFocusBackground.ts` and `lib/focus-background-preference.ts`. Extend it instead of adding another selector/store.

## Documentation

- Start at the [documentation index](documentation/README.md) and relevant feature index/current contract. Source, tests, schema, and configuration resolve discrepancies. Reports/audits and QA evidence describe their own run; phase specs are design inputs, not proof of current behavior. `FINAL`/`ARCHITECTURE` filenames do not establish current requirements.
- Consult the [design index](documentation/design/README.md) before using the `documentation/design/design-system/` reference set: its generic master and older landing guidance have explicit limitations. `archive/` holds dormant material; `antigravity project template/` is a starter, not Sylf's architecture specification.
- Update current docs when behavior changes. Put new reports in `documentation/<feature>/reports/<task-or-phase>/`, with evidence beside them; preserve established evidence/writer paths described by the indexes. Link detailed contracts instead of copying them here.
- Load only documentation relevant to the current task. Do not exhaustively read historical reports, evidence, or unrelated feature documentation unless the task requires it.

## Commands and verification

Check `package.json` and tool configuration when commands change.

| Purpose | Command |
| --- | --- |
| Web development | `npm run dev` |
| Production build / serve | `npm run build` / `npm run start` |
| Tests | `npm run test -- --run [path-filter]` (Vitest; `npm test` watches) |
| Typecheck | `npx tsc --noEmit`; run `npx next typegen` first on a fresh checkout or after route changes |
| Lint | `npm run lint` (`eslint .`) for a full audit, or `npx eslint <changed-files>` |
| Mobile build / bundle checks | `npm run mobile:build` and `npm run mobile:verify` |
| Planner database integration | `node scripts/test/test-planner-postgres.mjs [path-filter]` (disposable PostgreSQL; Docker required) |
| Sylf Native, open signed in (from `native/`) | `SYLF_INSPECT_QUERY="space=home&home=focus" npm run desktop:inspect` |

Next.js builds do not run linting.

**Opening Sylf Native.** A browser preview of `native/` (Expo web, port 8081) cannot sign in: it has no backend and stops at the connection screen. Open and verify the native app through Electron instead, with the loopback fixture: `desktop:inspect` to look, a check in `native/apps/desktop/src/checks/` to prove behavior. The steps, flags and app-link queries are in [Opening the app in Electron](native/README.md#opening-the-app-in-electron-for-agents).

For meaningful code changes, run relevant tests, typecheck, and lint; add regression coverage for changed behavior. Build for routing, shared-screen, server/client boundary, configuration, or dependency changes; run mobile checks for shared client changes. Visually verify UI at relevant desktop/mobile sizes, in both modes and with custom colors. Database/provider suites may be opt-in: inspect prerequisites, report skipped coverage/blockers, and distinguish existing failures from regressions. Documentation-only edits need content, reference, and diff checks.
