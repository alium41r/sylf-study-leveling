# Sylf Native speed plan

**Status (25 November 2026): Phases 0–7 are implemented, verified on Mac Electron + Vitest/TypeScript/ESLint/budget gates on branch `perf/native-speed` ([Final Report](reports/final/README.md); [Owner Handoff](../handoffs/native-speed.md)).** Production deployment, local disposable PostgreSQL 17 SQL timings (blocked by Docker Desktop on low host disk), and Galaxy Tab S9 FE (`SM_X510`) APK verification (blocked by host disk `ENOSPC`) remain **`UNVERIFIED`** pending owner actions. Source, tests, and recorded measurements win over this page.

## Why this exists

On 20 November 2026 the owner used the production Native app on the tablet and found the delay too long to accept. Native is its own codebase (`native/`: the Expo app and the Electron host), separate from the web app's UI, but it reaches every piece of data through the existing Next.js API on Vercel and then PostgreSQL. The aim is an app that feels like a good Android or Mac app: screens appear at once, taps respond at once, and the network is never something the person watches.

## Key Outcomes (Mac Electron Loopback & Simulated 250 ms WAN)

Full tables, lifecycle marks, and honest `UNVERIFIED` callouts live in the [Final Report](reports/final/README.md).

- **Cold & warm launch HTTP requests:** `17 → 2` (**-88.2%**) via consolidated `GET /api/native/home`, canonical resource keys, and warm-launch bootstrap coalescing.
- **Warm launch to Home usable:** `744.85 ms → 448.20 ms` (**-39.8%**) on loopback, and **`440.43 ms`** under **250 ms simulated WAN latency** (`19` IndexedDB SWR disk hits / `19` stale serves — **0 ms added by 250 ms WAN RTT**).
- **Optimistic quest tick tap-to-visible:** **`1.17 ms`** wall (`6.2 ms` perf span) under **250 ms simulated WAN latency** (`PATCH /api/quests/:id` RTT `254.16 ms`).
- **`HomeSpace` JS chunk:** `111 KB → 47.1 KB` (**-57.6%**) via lazy Home destinations, lazy `RichText`, and removal of eager `runParitySuite()` / `@sylf/notes` / Focus JPEG cold-boot imports.
- **Keep-alive Spaces:** `desktop:spaces-check` **52/52 PASS** (`switchMs: 19.9–33.1 ms`, `p95: 17.7 ms`, 0 console errors).
- **Automated budget guard:** `cd native && npm run check:perf-budgets` (runs in `< 1 s` inside `npm run verify`) and `perf-baseline.mjs --fixture --check-budgets` prevent regressions.

## Principles (Enforced)

- **Measure before fixing:** Every phase cites recorded JSON evidence (`phase-0`, `phase-4`, `phase-6`, `final`).
- **The server stays the source of truth** for accounts, rewards, XP/Sylph ledgers, session settlement, Focus Parties/Realtime, and AI/Planner generation.
- **Local-first only where the user owns the data:** Reads use disk-backed SWR (`expo-sqlite` WAL / `IndexedDB`) keyed by `ownerId` and wiped on sign-out; allowlisted user-owned writes (`complete_quest`, `create_event`, `save_schedule`) use optimistic `ResourceStore.patch` + durable `MutationQueue`.
- **Extend the owners that exist** (`@sylf/backend` `ResourceStore`, `TimerSync`, `PlatformAdapters.cache`, `lib/prisma.ts`) with **zero new native dependencies**.
- **Loading animations hide real work. They never add waiting:** `useDeferredLoading` (150 ms delay / 300 ms min-hold / 1500 ms slow cue) never flashes on fast or cached reads.
- **Presume broken until a real test shows otherwise:** Items that could not run on `SM_X510`, Docker PostgreSQL 17, or production are explicitly labelled `UNVERIFIED`.

## Phases (Completed on `perf/native-speed`)

| Phase | Summary | Report & Evidence |
| --- | --- | --- |
| **Phase 0: Baseline & instrumentation** | Opt-in PII-free `PerfCollector` (`@sylf/backend`), shell lifecycle marks (`shell/perf.ts`), `perf-baseline.mjs`, and Mac Electron loopback baseline (`1,155 ms` cold / `745 ms` warm / `17` HTTP requests). | [Phase 0 Report](reports/phase-0/README.md) · [`mac-baseline.json`](reports/phase-0/evidence/mac-baseline.json) |
| **Phase 1: Find the causes** | Full static server/DB/infra and Native client/waterfall/bundle/storage/motion audit confirming all 7 hypotheses plus newly uncovered P0 defects (prod `pg.Pool` leak, `proxy.ts` `/api/*` hop, `@google/genai` hot imports, prod `runParitySuite()`). | [Phase 1 Report](reports/phase-1/README.md) |
| **Phase 2: Server, query & auth-boot fixes** | Fixed `lib/prisma.ts` production pool leak + `PG_POOL_MAX`, excluded `/api/*` in `proxy.ts`, added 5 PostgreSQL indexes migration, rewrote `GET /api/friends`, stripped cold-start `@google/genai`, parallelized hot routes, added `GET /api/native/home`, persisted encrypted `accessToken` in vault, deduped Electron session IPC. | [Phase 2 Report](reports/phase-2/README.md) |
| **Phase 3: Perceived speed, loading states & motion** | Built `@sylf/design-system` `Loading.tsx` (`useDeferredLoading`, shaped skeletons, `ContentReveal`, `StaleIndicator`), exposed `stale` in `toLiveResult`, upgraded startup screen & Home/Workspace/World states. | [Phase 3 Report](reports/phase-3/README.md) |
| **Phase 4: Local database & persisted SWR cache** | Dual-engine `LocalCacheAdapter` (`expo-sqlite` WAL `sylf-cache.db` / `IndexedDB` `sylf-native-cache`) behind `PlatformAdapters.cache`, disk SWR `ResourceStore` with per-owner wipe & Settings reset, non-blocking `FirstRun` flag, resource key dedupe, `GET /api/native/home` wiring. | [Phase 4 Report](reports/phase-4/README.md) · [`mac-phase4.json`](reports/phase-4/evidence/mac-phase4.json) |
| **Phase 5: Optimistic writes, queue & sync** | Documented Local-First vs. Server-Authoritative matrix, allowlisted durable `MutationQueue` (`complete_quest`, `create_event`, `save_schedule`), `ResourceStore.invalidateKeys()`, optimistic UI with rollback/conflict handling. | [Phase 5 Report](reports/phase-5/README.md) |
| **Phase 6: Start-up, bundle split & device perf** | Removed prod `runParitySuite()` & eager `@sylf/notes`/Focus JPEGs from `App.tsx`, coalesced warm bootstrap (`14 → 2` reqs), lazy Home destinations + `RichText` (`HomeSpace` `111 → 47.1 KB`), 800 ms idle prefetch, keep-alive Spaces in `SpaceStage.tsx`, 1 Hz Focus isolation, `FlatList` in `ResourcesTool`. | [Phase 6 Report](reports/phase-6/README.md) · [`mac-phase6.json`](reports/phase-6/evidence/mac-phase6.json) |
| **Phase 7: Verify, budget guard & documentation** | Updated `spaces-check.mjs` for keep-alive Spaces (`52/52 PASS`), added `--latency-ms` & `--check-budgets` to `perf-baseline.mjs`, wired `< 1 s` `check:perf-budgets` into `npm run verify`, captured final loopback + 250 ms WAN evidence, finalized architecture/handoff docs. | [Final Report](reports/final/README.md) · [`mac-final.json`](reports/final/evidence/mac-final.json) · [`mac-final-wan250.json`](reports/final/evidence/mac-final-wan250.json) |

## Automated Performance Budget Guard

- **Fast static + bundle gate (wired into `cd native && npm run verify`):**
  ```bash
  cd native && npm run check:perf-budgets
  ```
  Checks zero static `@sylf/shared/parity` / `./shell/notes/library` imports in `App.tsx`, zero static `@google/genai` / `scope-evaluator` imports in `app/api/quests/route.ts` and `lib/planner/v2/server/sessions-web.ts`, production `globalForPrisma.pool` caching in `lib/prisma.ts`, and `HomeSpace-*.js <= 75 KB` when `dist/` is built.
- **Runtime Electron budget gate (against live JSON report):**
  ```bash
  cd native && EXPO_PUBLIC_SYLF_PERF=1 npm run build:web
  node tooling/checks/perf-baseline.mjs --fixture --check-budgets --out=../documentation/native/performance/reports/final/evidence/mac-final.json
  node tooling/checks/check-perf-budgets.mjs --report=../documentation/native/performance/reports/final/evidence/mac-final.json
  ```

## Related

- [Final Report (Phases 0–7)](reports/final/README.md): full before/after tables, ranked causes, plan diff, `UNVERIFIED` list, ordered Owner Actions with rollbacks, and known risks.
- [Owner Handoff (`perf/native-speed`)](../handoffs/native-speed.md): concise merge, deploy, and verification handoff.
- [Progress log](progress.md): running phase tracker, environment constraints, adopted budgets, and chronological log.
- [Backend guide](../backend/README.md): updated architecture for `PlatformAdapters.cache`, `GET /api/native/home`, `MutationQueue`, persisted `accessToken`, and opt-in `perf`.
- [Tablet checklist](../handoffs/tablet-checklist.md): includes the appended Native Speed Plan (Phases 0–7) verification checklist for Galaxy Tab S9 FE (`SM_X510`).
- [ADR 0011: the shared backend foundation](../decisions/0011-shared-backend-foundation.md): the foundation this plan extended.
