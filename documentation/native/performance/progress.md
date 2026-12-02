# Sylf Native Speed Optimization — Progress Log

Running log for the Sylf Native speed plan on branch `perf/native-speed` (Phases 0–7 + live Galaxy Tab S9 FE `SM-X510` verification complete on branch; production deploy and Docker PostgreSQL SQL timings remain `UNVERIFIED` pending owner actions).

See also:
- [Speed plan overview](README.md)
- [Live Galaxy Tab S9 FE (`SM-X510`) Optimization Report](reports/tablet-optimization/README.md)
- [Final Report (Phases 0–7)](reports/final/README.md)
- [Owner Handoff](../handoffs/native-speed.md)
- Phase reports: [Phase 0](reports/phase-0/README.md) · [Phase 1](reports/phase-1/README.md) · [Phase 2](reports/phase-2/README.md) · [Phase 3](reports/phase-3/README.md) · [Phase 4](reports/phase-4/README.md) · [Phase 5](reports/phase-5/README.md) · [Phase 6](reports/phase-6/README.md)

## Environment & Constraints

| Dimension | Recorded State (24 Nov – 2 Dec 2026) |
| --- | --- |
| **Host machine** | macOS Apple Silicon (M1, **8 GB RAM**, `7.4 GiB` free on `/` SSD on 2 Dec 2026). All heavy builds, Vitest runs, and Electron checks ran strictly one process at a time (`--no-daemon` Gradle; temporary `native/apps/sylf/android/` deleted after verification). |
| **Git baseline** | Branch `perf/native-speed` created from `main` (`37b7747`); Phases 0–7 (`62e01d4`..`d1a30b8`) + tablet/web idle-burn & RAM optimization (`26b12fc`). |
| **Android tablet** | **Galaxy Tab S9 FE (`R52Y10745WJ`, model `SM_X510`) LIVE VERIFIED (2 Dec 2026)** via side-by-side release APK `app.sylf.client.perf` (`44.4 MiB`) against local loopback fixture (`127.0.0.1:3111`). Owner's Nov 20 `app.sylf.client` untouched; zero Avast/Play Protect prompts; see [tablet-optimization report](reports/tablet-optimization/README.md). |
| **Local PostgreSQL / Docker** | Docker Desktop daemon (`com.docker.backend`) could not start on low disk space; native `postgres` binaries are not installed. All Mac Electron measurements therefore ran against `--fixture` loopback (0 ms and simulated 250 ms WAN), while real PostgreSQL 17 SQL query timings remain `UNVERIFIED`. |
| **Production safety** | Zero production requests, deployments, migrations, or secret access performed. All production steps are documented with exact rollbacks in [Final Report §5](reports/final/README.md#5-owner-actions-exact-execution-order--rollback-for-every-step). |

## Adopted Defaults & Budgets

1. **Platform priority:** Android/iPad tablet is primary (`SM_X510` checklist ready); Electron macOS host follows the same `@sylf/platform` architecture and is verified in lockstep.
2. **Offline scope:**
   - **Reads:** Disk-backed SWR (`expo-sqlite` WAL `sylf-cache.db` / `IndexedDB` `sylf-native-cache`) works offline after first visit.
   - **User-owned writes:** Optimistic local `ResourceStore.patch` + allowlisted durable `MutationQueue` (`complete_quest`, `create_event`, `save_schedule`).
   - **Server-authoritative flows:** Rewards/XP claims, session settlement (`TimerSync`/`SessionProtocolV2`), Focus Parties/Realtime, and AI/Planner generation remain strictly online-first.
3. **Encryption at rest:** Local cache relies on OS FBE / FileVault + app sandbox (matching Notes); credentials (`refreshToken` + encrypted `accessToken`) remain strictly inside `expo-secure-store` / Electron `safeStorage`; per-owner rows wipe immediately on sign-out or account switch.
4. **Enforced performance budgets (`check-perf-budgets.mjs` & `perf-baseline.mjs --check-budgets`):**
   - Cold launch wall to usable Home (loopback): `< 1,500 ms`
   - Warm launch wall to usable Home: `< 1,500 ms` with `>= 1` disk SWR hit (`0 ms` network blocking)
   - Cold & warm launch HTTP requests: `<= 3`
   - Warm Space / screen switch to content: `< 100 ms`
   - Quest tick tap-to-visible: `< 100 ms`
   - `HomeSpace` web JS chunk: `<= 75 KB`

## Phase Status (Final)

| Phase | Status | Commit | Evidence / Verification |
| --- | --- | :---: | --- |
| **Phase 0: Baseline & instrumentation** | **Complete** *(Mac Electron loopback captured; Postgres SQL & `SM_X510` `UNVERIFIED`)* | `62e01d4`, `b85dc2e` | [Phase 0 Report](reports/phase-0/README.md) · [`mac-baseline.json`](reports/phase-0/evidence/mac-baseline.json) |
| **Phase 1: Find the causes** | **Complete** *(static audit; prod region RTT `UNVERIFIED`)* | `62e01d4` | [Phase 1 Report](reports/phase-1/README.md) |
| **Phase 2: Server, query & auth-boot fixes** | **Complete** *(102 root Vitest, 934 Native Vitest, `prisma validate`, tsc, eslint PASS; live Postgres SQL `UNVERIFIED`)* | `ab5d44c` | [Phase 2 Report](reports/phase-2/README.md) |
| **Phase 3: Perceived speed, loading states & motion** | **Complete** *(9/9 `Loading.test.ts` + 962 Native Vitest PASS; tablet visual `UNVERIFIED`)* | `020313c` | [Phase 3 Report](reports/phase-3/README.md) |
| **Phase 4: Local database & persisted SWR cache** | **Complete** *(full `verify` + Electron loopback `17→3` cold reqs, `745→454 ms` warm, `19` disk hits)* | `020313c` | [Phase 4 Report](reports/phase-4/README.md) · [`mac-phase4.json`](reports/phase-4/evidence/mac-phase4.json) |
| **Phase 5: Optimistic writes, queue & sync** | **Complete** *(51/51 backend/cache tests PASS including 11 `mutation-queue.test.ts`)* | `7e1a1fc` | [Phase 5 Report](reports/phase-5/README.md) |
| **Phase 6: Start-up, bundle split & device perf** | **Complete** *(83/83 suites 989 PASS; `17→2` cold/warm reqs; `HomeSpace` `111→48 KB`)* | `7e1a1fc` | [Phase 6 Report](reports/phase-6/README.md) · [`mac-phase6.json`](reports/phase-6/evidence/mac-phase6.json) |
| **Phase 7: Verify, budget guard & documentation** | **Complete on branch** *(`spaces-check` 52/52 PASS; `check-budgets` 12/12 PASS; WAN-250ms verified; `npm run verify` PASS)* | Phase 7 | [Final Report](reports/final/README.md) · [`mac-final.json`](reports/final/evidence/mac-final.json) · [`mac-final-wan250.json`](reports/final/evidence/mac-final-wan250.json) |

## Progression Table (Mac Electron `--fixture` + Live `SM-X510` Tablet, Phase 0 → Dec 2)

| Journey / Metric | Budget | Phase 0 | Phase 4 | Phase 6 | Final (0 ms) | Final (250 ms WAN sim) | SM-X510 Tablet (2 Dec, `app.sylf.client.perf`) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | :---: |
| Cold launch HTTP requests | `<= 3` | `17` | `3` | `2` | **`2`** | **`2`** | **`2`** (`heartbeat` + `/api/native/home`) |
| Warm launch HTTP requests | `<= 3` | `17` | `14` | `2` | **`2`** | **`2`** | **`2`** (Home Today) |
| Cold launch wall (`today-dashboard`) | `< 1,500 ms` | `1,155.42 ms` | `1,337.07 ms` | `1,402.05 ms` | **`1,313.73 ms`** | **`1,412.26 ms`** | **`286 ms`** (`am start -W`, Sign-In) |
| Warm launch wall (`today-dashboard`) | `< 1,500 ms` | `744.85 ms` | `453.67 ms` | `453.99 ms` | **`448.20 ms`** | **`440.43 ms`** | **`239 ms`** (Home Today; `289 ms` Plan) |
| Warm disk hits / SWR serves | `>= 1` | `0 / 0` | `19 / 19` | `19 / 19` | **`19 / 19`** | **`19 / 19`** | **SQLite WAL active** (`libexpo-sqlite.so`, instant restore) |
| Warm Space / screen switches (6 journeys) | `< 100 ms` | `10.8–33.8 ms` | `13.4–50.1 ms` | `10.6–42.8 ms` | **`11.0–39.7 ms`** | **`26.9–52.3 ms`** | **Instant keep-alive** (Plan/Workspace/World/Home verified) |
| Quest tick UI (`quest.tick.ui`) | `< 100 ms` | `0.55 ms` *(blocking)* | `2.39 ms` *(blocking)* | `7.61 ms` *(opt.)* | **`6.81 ms`** *(opt.)* | **`1.17 ms`** *(vs `254 ms` PATCH)* | **Instant optimistic** (`PATCH /api/quests/31` in `2 ms`) |
| `HomeSpace` web JS chunk | `<= 75 KB` | `111 KB` | `111 KB` | `48 KB` | **`47.1 KB`** | **`47.1 KB`** | N/A (Hermes APK `44.4 MiB`) |
| Tablet Plan PSS RAM / Views | — | `176.9 MB` / `689` *(Nov 20)* | — | — | — | — | **`120.8 MB` (`-31.7%`) / `175` Views (`-74.6%`)** |
| Tablet steady-state idle frames (10 s) | `0` | Active redraws | — | — | — | — | **`0` frames** (Plan & Home Today); bg `0.0%` CPU / `+0` switches |

## Chronological Log

- **2026-11-24:** Started `perf/native-speed` from `main` (`37b7747`). Confirmed `SM_X510` connected over USB ADB. Completed Phase 1 static audits (`62e01d4`) and Phase 0 instrumentation + Mac Electron loopback baseline (`b85dc2e`). Recorded host disk constraint (`152 MiB` free) blocking Docker PostgreSQL and Android Gradle APK build (`ENOSPC`).
- **2026-11-25 (Phase 2 — `ab5d44c`):** Landed `lib/prisma.ts` production pool singleton fix + `PG_POOL_MAX`, `proxy.ts` `/api/*` exclusion, 5-index additive Prisma migration, `GET /api/friends` rewrite (`?compact=1`), `?eventsOnly=1`, cold-start `@google/genai` & Planner V2 stripping, hot-route query parallelization, `cache-service.ts` key fix, `GET /api/native/home`, persisted encrypted `accessToken`, and Electron session IPC dedupe. Verified with 102 root Vitest tests, 934 Native Vitest tests, `prisma validate`, typecheck, eslint, and boundary checks.
- **2026-11-25 (Phases 3 & 4 — `020313c`):** Landed `@sylf/design-system` `Loading.tsx` anti-flicker loading vocabulary (`useDeferredLoading`, shaped skeletons, `ContentReveal`, `StaleIndicator`), `stale` propagation, dual-engine `LocalCacheAdapter` (`expo-sqlite` WAL + `IndexedDB`), disk-backed SWR `ResourceStore`, non-blocking `FirstRun`, key deduplication, and `GET /api/native/home` wiring. Electron loopback dropped cold requests `17 → 3` and warm launch `745 ms → 454 ms` with `19` live disk SWR hits.
- **2026-11-25 (Phases 5 & 6 — `7e1a1fc`):** Landed allowlisted durable `MutationQueue` + `invalidateKeys()` + optimistic Today/Quests/Calendar/Schedule writes, removed production `runParitySuite()` + eager `@sylf/notes`/Focus JPEG imports from `App.tsx`, coalesced warm-launch bootstrap (`14 → 2` HTTP requests), lazy-loaded Home destinations & `RichText` (`HomeSpace` `111 KB → 48 KB`), added 800 ms idle prefetch, enabled keep-alive Spaces in `SpaceStage.tsx`, isolated 1 Hz `useSessionReadout()` in Focus, and virtualized `ResourcesTool`. Verified with 83/83 Native test files (989 passed) and live Electron benchmark.
- **2026-11-25 (Phase 7):** Updated `spaces-check.mjs` for keep-alive Spaces (**52/52 PASS**, `switchMs: 19.9–33.1 ms`, `p95: 17.7 ms`, 0 console errors). Added `--latency-ms=<N>` and `--check-budgets` to `perf-baseline.mjs` and wired `< 1 s` `check:perf-budgets` into `native/package.json` `verify`. Captured final loopback (`mac-final.json`, 12/12 budgets PASS) and simulated 250 ms WAN (`mac-final-wan250.json`: warm launch `440.43 ms` from disk SWR with 0 ms added by 250 ms WAN, optimistic quest tick `1.17 ms` vs `254.16 ms` `PATCH`). Rebuilt clean default web bundle (perf OFF), ran full `npm run verify`, and finalized Final Report, Backend Guide, Speed Plan, Tablet Checklist, and Owner Handoff.
- **2026-11-25 (Independent Final Review):** Independent read-only review across the full `main...HEAD` diff (137 files) returned **PASS** (0 Critical, 0 Moderate, 4 minor notes recorded in Final Report; truncated `tablet-checklist.md` anchor fixed). Branch `perf/native-speed` is clean, unpushed, and ready for owner review and Owner Actions.
- **2026-12-02 (Live `SM-X510` Tablet Build, Functional Test & Profile — `26b12fc`):** Built side-by-side clean release APK `app.sylf.client.perf` (`44.4 MiB`, `6m 17s`, `arm64-v8a`) and verified live on Galaxy Tab S9 FE (`R52Y10745WJ`) against local loopback fixture (`127.0.0.1:3111`). Owner's Nov 20 `app.sylf.client` left untouched; zero Avast/Play Protect prompts. Measured `286 ms` cold launch, **`239 ms`** signed-in SQLite WAL warm launch with strictly **`2`** Home HTTP requests, instant optimistic quest tick, keep-alive Space switching (with World drift paused when hidden), **`0` steady-state idle frames** (Plan & Home Today), `106`-frame active Home scroll at `1.89%` jank (`p50 10 ms`, `p99 14 ms`), Plan PSS **`120.8 MB`** (`-31.7%` vs `176.9 MB`) and **`175` Views** (`-74.6%` vs `689`), `0` WebViews, `0` `SYLF_FOUNDATION` log lines, background **`0.0%` CPU / `+0` switches / `0` services, alarms, jobs, wakelocks**, and cooling thermals (`AP 35.9→32.1°C`, `SKIN 33.3→31.8°C`, `BAT 28.8→28.7°C`). Live `atrace` proved the residual `30.4 Hz` foreground Main-UI `voluntary_ctxt_switches` (`3.5–4.6%` of 1 core, `0` frames, `0.0%` RenderThread/`mqt_v_js`) originates entirely in upstream React Native 0.88.1 `FabricEventDispatcher.kt` (`BatchEventDispatchedListeners`), disappearing (`0.00 Hz`) on `onHostPause()`. Report written to [`reports/tablet-optimization/README.md`](reports/tablet-optimization/README.md).
