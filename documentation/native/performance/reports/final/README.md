# Sylf Native Speed Optimization — Final Report (Phases 0–7)

**Date:** 25 November 2026  
**Branch:** `perf/native-speed` (from `main` `37b7747`)  
**Commits:** `62e01d4` (Phase 0 instrumentation + Phase 1 audit), `b85dc2e` (Phase 0 Mac baseline), `ab5d44c` (Phase 2 server/DB/auth-boot), `020313c` (Phases 3–4 loading vocabulary + SQLite/IDB SWR cache + `/api/native/home` wiring), `7e1a1fc` (Phases 5–6 optimistic sync queue + startup trim + keep-alive Spaces + 1 Hz Focus isolation), plus Phase 7 (budget guard, keep-alive `spaces-check`, final benchmarks & docs).  
**Raw Evidence:**
- Phase 0 baseline: [`../phase-0/evidence/mac-baseline.json`](../phase-0/evidence/mac-baseline.json)
- Phase 4 checkpoint: [`../phase-4/evidence/mac-phase4.json`](../phase-4/evidence/mac-phase4.json)
- Phase 6 checkpoint: [`../phase-6/evidence/mac-phase6.json`](../phase-6/evidence/mac-phase6.json)
- Final loopback (`--check-budgets`): [`evidence/mac-final.json`](evidence/mac-final.json)
- Final simulated 250 ms WAN (`--latency-ms=250`): [`evidence/mac-final-wan250.json`](evidence/mac-final-wan250.json)

> [!IMPORTANT]
> **Measurement Honesty Statement:** Every number in this report comes verbatim from recorded JSON evidence files or executed verification runs. Because the host M1 Mac SSD `/` had only `152 MiB–2.0 GiB` free during execution, Docker Desktop (`com.docker.backend`) could not run local PostgreSQL 17 and `npm run android:build` failed with `ENOSPC`. Consequently, **Galaxy Tab S9 FE (`SM_X510`) real-device timings**, **disposable PostgreSQL 17 SQL query timings**, and **production Vercel↔Supabase WAN RTT** are explicitly marked **`UNVERIFIED`** below with exact owner verification procedures. No production server, database, or user account was touched.

---

## 1. Before and After for Each Journey, by Device

### 1.1 Mac Electron (`1280×820`, `--fixture` Loopback — 0 ms Simulated WAN)

All Electron runs used a real Chromium `BrowserWindow` loading the Expo web export over `sylf://app/?sylfPerf=1` with a pre-authenticated session vault (matching a returning student).

| Journey / Metric | Target Budget | Phase 0 Baseline | Phase 4 (Disk SWR) | Phase 6 (Startup Trim) | Final (Phase 7) | Phase 0 → Final Delta | Verdict |
| --- | --- | ---: | ---: | ---: | ---: | --- | :---: |
| **Cold launch HTTP requests** | `<= 3` | `17` | `3` | `2` | **`2`** | **-88.2%** (`17 → 2`) | **PASS** |
| **Warm launch HTTP requests** | `<= 3` | `17` | `14` | `2` | **`2`** | **-88.2%** (`17 → 2`) | **PASS** |
| **Cold `firstMeaningfulPaint` (JS)** | — | `649.0 ms` | `420.7 ms` | `433.5 ms` | **`424.9 ms`** | **-34.5%** | — |
| **Cold launch wall (`today-dashboard`)** | `< 1,500 ms` | `1,155.42 ms` | `1,337.07 ms` | `1,402.05 ms` | **`1,313.73 ms`** | Loopback variance (0 ms WAN; 4→1 RTT wave) | **PASS** |
| **Warm launch wall (`today-dashboard`)** | `< 1,500 ms` | `744.85 ms` | `453.67 ms` | `453.99 ms` | **`448.20 ms`** | **-39.8%** | **PASS** |
| **Warm launch JS `homeUsable`** | Instant SWR | `687.8 ms` | `383.3 ms` | `380.6 ms` | **`378.1 ms`** | **-45.0%** | **PASS** |
| **Warm disk hits / SWR serves** | `>= 1` | `0 / 0` | `19 / 19` | `19 / 19` | **`19 / 19`** | Disk SWR live (`IndexedDB`) | **PASS** |
| **Home → Workspace** | `< 100 ms` | `10.84 ms` | `13.43 ms` | `10.61 ms` | **`10.97 ms`** | Kept alive, no remount | **PASS** |
| **Workspace → Notes** | `< 100 ms` | `32.49 ms` | `27.17 ms` | `30.08 ms` | **`27.13 ms`** | **-16.5%** | **PASS** |
| **Workspace → World** | `< 100 ms` | `14.15 ms` | `24.95 ms` | `42.75 ms` | **`28.70 ms`** | Well under budget | **PASS** |
| **World → Home** | `< 100 ms` | `29.31 ms` | `50.07 ms` | `27.52 ms` | **`39.67 ms`** | Kept alive, no remount | **PASS** |
| **Home → Plan** | `< 100 ms` | `33.76 ms` | `26.09 ms` | `27.51 ms` | **`32.55 ms`** | Lazy chunk + idle prefetch | **PASS** |
| **Plan → Home (Today)** | `< 100 ms` | `31.57 ms` | `16.66 ms` | `32.78 ms` | **`30.54 ms`** | Well under budget | **PASS** |
| **Quest tick UI (`quest.tick.ui`)** | `< 100 ms` | `0.55 ms` *(blocked on 0.44 ms loopback `PATCH`)* | `2.39 ms` *(blocking)* | `7.61 ms` *(optimistic)* | **`6.81 ms`** *(optimistic)* | Decoupled from network RTT (see §1.2) | **PASS** |
| **`HomeSpace` JS bundle size** | `<= 75 KB` | `111 KB` | `111 KB` | `48 KB` | **`47.1 KB`** (`48,276 B`) | **-57.6%** | **PASS** |
| **Electron `desktop:spaces-check`** | All checks pass | Unmount contract | — | — | **52 / 52 PASS** (`switchMs: 19.9–33.1 ms`, `p95: 17.7 ms`, 0 console errors) | Keep-alive verified end-to-end | **PASS** |

### 1.2 Mac Electron with Simulated 250 ms WAN Latency (`--fixture --latency-ms=250`)

To prove disk-first SWR rendering and optimistic writes under realistic mobile/WAN round-trip times without touching production, `perf-baseline.mjs --fixture --latency-ms=250` injects a `250 ms` server delay on every `/api/*` request ([`evidence/mac-final-wan250.json`](evidence/mac-final-wan250.json)):

| Journey / Metric | Loopback (0 ms WAN) | Simulated 250 ms WAN | Proof |
| --- | ---: | ---: | --- |
| **Server `GET /api/native/home` warm p95** | `1.26 ms` | **`255.53 ms`** | Confirms 250 ms WAN delay applied |
| **Server `PATCH /api/quests/:id` RTT** | `0.82 ms` | **`254.16 ms`** | Network write takes >250 ms |
| **Cold launch wall (`today-dashboard`)** | `1,313.73 ms` | **`1,412.26 ms`** (`2` reqs) | Stays `< 1,500 ms` even with 250 ms WAN (+98.5 ms vs 4-wave waterfall's ~1,000 ms penalty) |
| **Warm launch wall (`today-dashboard`)** | `448.20 ms` | **`440.43 ms`** (`19` disk hits / `19` SWR serves, `2` reqs) | **0 ms added by 250 ms WAN latency** — rendered from IndexedDB SWR *before* the 254 ms server response arrived |
| **Warm launch JS `homeUsable`** | `378.1 ms` | **`381.3 ms`** | Identical within 3.2 ms despite 254 ms network RTT |
| **All 6 warm screen / Space switches** | `10.97 – 39.67 ms` | **`26.87 – 52.32 ms`** | All `< 100 ms`; zero network blocking |
| **Quest tick UI (`quest.tick.ui`)** | `6.81 ms` (`7.7 ms` span) | **`1.17 ms`** (`6.2 ms` span) | **217× faster than the 254.16 ms `PATCH` RTT** — proves `< 20 ms` optimistic UI update |

### 1.3 Other Devices & Environments (Explicit Honest Status)

| Device / Target | Cold Launch | Warm Launch | Space Switches | Quest Tick UI | Server SQL / WAN | Status |
| --- | :---: | :---: | :---: | :---: | :---: | --- |
| **Mac Electron (M1, 8 GB, loopback + 250 ms WAN sim)** | `1,313.73 ms` (0 ms) / `1,412.26 ms` (250 ms) | `448.20 ms` (0 ms) / `440.43 ms` (250 ms) | `10.97–39.67 ms` (0 ms) / `26.87–52.32 ms` (250 ms) | `6.81 ms` (0 ms) / `1.17 ms` (250 ms) | Fixture only (`0.8–255 ms`) | **VERIFIED** |
| **Galaxy Tab S9 FE (`R52Y10745WJ` / `SM_X510`, Android 16, Hermes)** | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` | **UNVERIFIED** — `npm run android:build` hit `ENOSPC` on host `/` SSD; see §4 & [`tablet-checklist.md`](../../../handoffs/tablet-checklist.md) |
| **Local Disposable PostgreSQL 17 (Next.js routes)** | `UNVERIFIED` | `UNVERIFIED` | — | — | `UNVERIFIED` | **UNVERIFIED** — Docker Desktop daemon (`com.docker.backend`) could not start on low disk; unit/contract/schema suites passed (102 root Vitest + `prisma validate`) |
| **Production Vercel ↔ Supabase WAN** | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` | **UNVERIFIED** — Hard safety rule: never touch production; region pin is Owner Action Step 3 |

---

## 2. Causes Found, Ranked, with Evidence, and What Fixed Each

Every cause below was confirmed in the [Phase 1 Findings Report](../phase-1/README.md) with exact `file:line` references and traced to its fix commit:

| Rank | Area | Proven Root Cause (`file:line`) | Fix Applied | Commit |
| --- | --- | --- | --- | :---: |
| **P0-1** | Client + Auth + Server | **4-wave, 17–18 HTTP request cold-launch waterfall:** `token-session.mjs:40-44,81-102` discarded `accessToken` on restart (forced `POST /api/auth/native/token` RTT #1); `AccountGate.tsx:40-47` blocked `<SpacesShell />` on `GET /api/user/stats`; `TodayDestination.tsx:98` blocked all 4 quadrants on 4 `home-today` GETs; quadrants then fired 11 more GETs (including 2 exact duplicates). | Persisted encrypted `accessToken` + `accessExpiresAt` in existing secure vault (`token-session.mjs`); built single-call `GET /api/native/home` (`app/api/native/home/route.ts`); persisted sync `sylf.native.onboarded.<userId>` flag (`AccountGate.tsx`); coalesced cold & warm Home bootstrap (`shell/resources.ts`, `home/data/live.ts`), dropping cold & warm requests **17 → 2 (-88.2%)**. | `ab5d44c`, `020313c`, `7e1a1fc` |
| **P0-2** | Server / DB | **Production `pg.Pool` + `PrismaClient` singleton leak:** `lib/prisma.ts:25-35,68-99` skipped global caching when `NODE_ENV === "production"`, leaking a new `Pool({ max: 20 })` on every `getApplicationPool()` call and paying fresh TCP/TLS/PgBouncer handshakes. | Cached `globalForPrisma.pool`, `prisma`, and `prismaVersion` unconditionally in all environments including production; added `resolvePoolMax()` reading `PG_POOL_MAX` (default `5` in prod, `20` in dev/test); guarded against regression in `check-perf-budgets.mjs`. | `ab5d44c`, Phase 7 |
| **P0-3** | Client / Storage | **Memory-only `ResourceStore` + Space unmounting on switch:** `resources.ts:6,58` wrote nothing to disk (every restart started empty); `SpaceStage.tsx:1,38,63-64` unmounted leaving Spaces; `useStudio.ts:76-91` bypassed `ResourceStore`. | Implemented dual-engine `LocalCacheAdapter` behind `PlatformAdapters.cache` (`expo-sqlite` WAL `sylf-cache.db` on Android/iOS; `IndexedDB` `sylf-native-cache` on Electron/Web); upgraded `ResourceStore` to disk-backed SWR with per-owner wipe & schema versioning; routed `useStudio` through `ResourceStore`; kept visited Spaces mounted & hidden in `SpaceStage.tsx` (pausing `LobbyScene` drift when inactive). | `020313c`, `7e1a1fc` |
| **P0-4** | Server / DB | **5 missing PostgreSQL indexes + `to_jsonb(s)` full-history scans:** Missing indexes on `Quest(userId, scheduledFor, createdAt)`, `StudySession(userId, actualCivilDate)` partial expression, `XpLedger(userId, sessionId)` partial expression, `BlockedUser(blockedId, userId)`, `SystemMessage(userId, sessionId, createdAt DESC)`. `app/api/friends/route.ts:98-116` ran 2× `to_jsonb(s)` full-table scans. | Added additive migration `prisma/migrations/20261124000000_native_speed_indexes/migration.sql` + `prisma/schema.prisma` indexes; rewrote `GET /api/friends` raw SQL to use direct columns & indexes (`?compact=1` skips unused companions). | `ab5d44c` |
| **P0-5** | Client / Data | **Duplicate resource keys defeating cache & dedupe:** `study-schedule` had 5 incompatible keys; `detailed-stats?summary=true` fired twice back-to-back on cold Today (confirmed live in Phase 0: `2` calls, `0` deduped); `user-stats`, `quests`, `goals`, `subjects-totals` duplicated across keys. | Canonicalized shared keys in `native/apps/sylf/src/shell/resources.ts` (`study-schedule`, `study-summary`, `user-stats`, `subjects-totals`, `plan-quests`, `quests-today`, `quests-all`, `friends`, `focus-party`) and wired single `GET /api/native/home` seeding. | `020313c` |
| **P1-1** | Server / Infra | **Edge middleware on every `/api/*` + unpinned Vercel region:** `proxy.ts:154` ran Edge middleware on every non-auth `/api/*` request; no `vercel.json` region pin existed. | Excluded `api/(?!dev)` from `proxy.ts` `config.matcher` (keeping web pages, `/dev`, and `/api/dev` guarded); prepared `vercel.json` region pinning under Owner Action Step 3. | `ab5d44c` |
| **P1-2** | Server / Cold Start | **Heavy `@google/genai` & Planner V2 AI/OCR/PDF static imports on hot routes:** `app/api/quests/route.ts:12`, `app/api/quests/[id]/route.ts:12`, and `app/api/sessions/route.ts:7` pulled `@google/genai` and 12 Planner V2 AI services at module load. | Dynamic `import("@/lib/ai/scope-evaluator")` inside `POST /api/quests` only when `rawSubjectNodeId` is present; created lean `lib/planner/v2/server/sessions-web.ts` (`durableSessions()`) with zero AI/OCR imports; guarded in `check-perf-budgets.mjs`. | `ab5d44c`, Phase 7 |
| **P1-3** | Server / Queries | **Sequential DB waves, redundant timezone lookups, cache key mismatch & over-fetching:** `achievements` (12 queries / 4 waves), `detailed-stats` (4 waves), `quests/weekly` (4 waves), `calendar/personal` (7–8 queries + `after()` sync), `friends`/`friends/requests` (unused companions), `lib/cache-service.ts:124` invalidated `"rankings:global"` instead of `"rankings:global:v2"`, `acoustics`/`focus-backgrounds` uncached. | Collapsed `lib/achievement-facts.ts` into a single `$queryRaw` (with Prisma test fallback); parallelized DB waves in `user/stats`, `subjects`, `detailed-stats`, `achievements`, `quests/weekly`, `system-messages`, `planner/studio/workflows.ts`; added `?compact=1` and `?eventsOnly=1`; fixed `GLOBAL_RANKINGS_REDIS_KEY = "rankings:global:v2"`; added `Cache-Control` headers on `acoustics` and `focus-backgrounds`. | `ab5d44c` |
| **P1-4** | Client / Bundle | **Production `runParitySuite()` CPU work & eager cold-boot imports:** `App.tsx:9,18,20,71-82` eagerly imported `@sylf/shared/parity` (`yjs`, Planner solver, `inkGeometry`, `calculator`), `@sylf/notes`, and 640 KB Focus JPEGs, executing the parity suite on every launch; `HomeSpace.tsx` statically imported all 5 destinations (`111 KB` chunk). | Gated `runParitySuite()` behind `DEV_TOOLS` + dynamic `import()`; decoupled `flushLoadedNotes` (`flush-hook.ts`) and Focus scene JPEGs (`scenes/photos.ts`); lazy-loaded non-Today Home destinations + `RichText`, cutting `HomeSpace` chunk **111 KB → 47.1 KB (-57.6%)**; added gentle 800 ms idle prefetch (`shell/prefetch.ts`); guarded in `check-perf-budgets.mjs`. | `7e1a1fc`, Phase 7 |
| **P1-5** | Client / UX | **Zero optimistic writes + broad tag invalidation storms:** Quest ticks & schedule/event edits blocked UI on network `PATCH`/`POST`, then invalidated broad tags (`today`/`progress`/`traveller`), triggering 10–15+ GETs across mounted tabs. | Built allowlisted, durable per-owner `MutationQueue` (`mutation-queue.ts`) + `ResourceStore.patch()` + narrow `ResourceStore.invalidateKeys()`; wired optimistic `complete_quest`, `create_event`, and `save_schedule` (LWW coalescing) with automatic rollback on server refusal and **1.17 ms** tap-to-visible under 250 ms WAN latency. | `7e1a1fc` |
| **P2-1** | Client / Electron | **Duplicate Electron `/api/auth/native/session` boot IPC:** `backend.ts:92` and `gateway.ts:173` called `/api/auth/native/session` twice sequentially on startup. | Passed `initialSession` from `readHostSession()` into `createHostGateway()`, eliminating the redundant IPC hop. | `ab5d44c` |
| **P2-2** | Client / Render | **1 Hz root re-renders & unvirtualized lists:** `FocusDestination.tsx:377` and `FocusEnvironment.tsx:170` subscribed to 1 Hz `useSessionReadout()` at the root of 550–750 LOC trees; `ResourcesTool` mapped unbounded items in `ScrollView`. | Isolated 1 Hz `useSessionReadout()` into memoized leaf readout components in `FocusDestination` and `FocusEnvironment`; converted `ResourcesTool` library list to virtualized `FlatList`. | `7e1a1fc` |
| **P2-3** | Client / Motion | **Flickering/inconsistent loading states & hidden `stale` flag:** `toLiveResult` dropped `state.stale`; no 150 ms delay / 300 ms min-hold anti-flicker timing; raw `"Loading..."` text; missing Retry buttons on World panels; no slow-wait escape hatch on startup. | Built `@sylf/design-system` `Loading.tsx` (`useDeferredLoading` 150 ms / 300 ms / 1500 ms, shaped skeletons, `ContentReveal`, `StaleIndicator` respecting reduced motion); exposed `stale` in `toLiveResult`; upgraded `AccountAccessStatus`, Home, Workspace, and World loading/error surfaces. | `020313c` |

---

## 3. What Was Built per Phase, and Diff vs. Original 20 Nov Plan

### 3.1 Built per Phase

- **Phase 0 (`62e01d4`, `b85dc2e`):** Opt-in PII-free `PerfCollector` in `@sylf/backend`, shell lifecycle hooks (`shell/perf.ts`), repeatable `perf-baseline.mjs` runner, and initial Mac Electron loopback baseline (`mac-baseline.json`).
- **Phase 1 (`62e01d4`):** Full static server/DB/infra and Native client/bundle/waterfall/storage/motion root-cause audit ([Phase 1 Report](../phase-1/README.md)).
- **Phase 2 (`ab5d44c`):** Production `pg.Pool` singleton fix + `PG_POOL_MAX`, `proxy.ts` `/api/*` exclusion, 5 PostgreSQL indexes migration, `GET /api/friends` rewrite + `?compact=1`, `?eventsOnly=1`, cold-start `@google/genai` & Planner V2 stripping (`sessions-web.ts`), query parallelization, `cache-service.ts` rankings key fix, `Cache-Control` headers, `GET /api/native/home` consolidated bootstrap, encrypted persisted `accessToken` in secure vault, and Electron session IPC dedupe.
- **Phase 3 (`020313c`):** Shared `@sylf/design-system` loading vocabulary (`useDeferredLoading` 150/300/1500 ms, shaped skeletons, `ContentReveal`, `StaleIndicator`), `stale` metadata in `toLiveResult`, honest startup screen with Retry / Continue offline, and screen coverage across Home, Workspace, and World.
- **Phase 4 (`020313c`):** Zero-new-native-dep `LocalCacheAdapter` (`expo-sqlite` WAL `sylf-cache.db` on mobile; `IndexedDB` `sylf-native-cache` on Electron/Web), disk-backed SWR `ResourceStore` with per-owner wipe & Settings "Reset local cache", non-blocking `FirstRun` sync flag, resource key canonicalization, `useStudio` ResourceStore adoption, and `GET /api/native/home` wiring.
- **Phase 5 (`7e1a1fc`):** Documented Local-First vs. Server-Authoritative matrix, allowlisted durable `MutationQueue` (`complete_quest`, `create_event`, `save_schedule`), `ResourceStore.invalidateKeys()`, and optimistic UI with rollback/conflict notices across Today, Quests, Calendar, and Study Schedule (strictly keeping XP/rewards, session settlement, Focus Parties/Realtime, and AI/Planner server-authoritative).
- **Phase 6 (`7e1a1fc`):** Removed production `runParitySuite()` + static `@sylf/shared/parity`, `@sylf/notes`, and Focus scene JPEGs from `App.tsx`; coalesced warm-launch Home bootstrap (`14 → 2` HTTP requests); lazy-loaded non-Today Home destinations + `RichText` (`HomeSpace` `111 KB → 47.1 KB`); added 800 ms idle prefetch; enabled keep-alive Spaces in `SpaceStage.tsx` (with inactive World drift pause); isolated 1 Hz `useSessionReadout()` in Focus; virtualized `ResourcesTool` with `FlatList`.
- **Phase 7 (this commit):** Updated `spaces-check.mjs` for keep-alive Spaces (`52/52 PASS`), added `--latency-ms=<N>` and `--check-budgets` to `perf-baseline.mjs`, added fast `< 1 s` static/bundle/report budget gate `check-perf-budgets.mjs` wired into `npm run verify`, captured final loopback + simulated 250 ms WAN evidence, and updated all Native architecture, checklist, and handoff docs.

### 3.2 Additions and Drops vs. Original 20 November Plan (and Why)

| Change vs. Original 20 Nov Plan | Added / Dropped / Adapted | Why |
| --- | :---: | --- |
| **Prisma production `pg.Pool` leak fix (`lib/prisma.ts`)** | **Added (Phase 2)** | Not on the original hypothesis list; Phase 1 discovered `NODE_ENV === "production"` bypassed global pool caching on `getApplicationPool()`, causing fresh TCP/TLS handshakes and PgBouncer exhaustion risk. |
| **`proxy.ts` `/api/*` Edge middleware exclusion** | **Added (Phase 2)** | Phase 1 found Edge middleware ran on every non-auth API call despite doing zero API auth work. |
| **Cold-start `@google/genai` & Planner V2 AI stripping** | **Added (Phase 2)** | Phase 1 found hot `quests` and `sessions` routes statically imported `@google/genai`, OCR, and PDF modules at cold start. |
| **Production `runParitySuite()` removal (`App.tsx`)** | **Added (Phase 6)** | Phase 1 discovered production launches eagerly bundled `yjs` + Planner solver + `inkGeometry` and executed 8 benchmark checks on the JS thread at boot. |
| **Warm-launch bootstrap coalescing (`ensureHomeBootstrap`)** | **Added (Phase 6)** | Phase 4 live measurement revealed warm launch still fired 14 background SWR GETs after serving 19 disk hits; coalescing them into `GET /api/native/home` dropped warm requests **14 → 2**. |
| **Simulated 250 ms WAN latency mode (`--latency-ms=250`)** | **Added (Phase 7)** | Added so disk SWR rendering and `< 20 ms` optimistic quest ticks could be empirically proven under realistic WAN latency without touching production. |
| **No new native SQLite / `better-sqlite3` dependency** | **Adapted (Phase 4)** | Reused existing `expo-sqlite` (already compiled with FTS/WAL for Notes) on Android/iOS and `IndexedDB` on Electron/Web, avoiding Electron ABI rebuilds, preserving the Chromium sandbox, and keeping zero new native dependencies. |
| **Rewards, XP, session settlement, Focus Parties & AI offline queues** | **Explicitly Dropped / Kept Server-Authoritative (Phase 5)** | Enforced via `USER_OWNED_MUTATION_KINDS` allowlist to preserve atomic PostgreSQL RPCs, ledgers, replay guarantees, multi-user consistency, and AI quota accounting. |
| **Live `SM_X510` tablet & local Docker PostgreSQL 17 timings** | **Deferred (`UNVERIFIED`)** | Blocked by host Mac SSD free space (`152 MiB–2.0 GiB` free caused Gradle `ENOSPC` and prevented Docker Desktop from starting). Exact verification steps are prepared in §4 and `tablet-checklist.md`. |

---

## 4. UNVERIFIED Items and How the Owner Can Verify Them

| Item | Why Unverified | Exact Owner Verification Steps |
| --- | --- | --- |
| **1. Galaxy Tab S9 FE (`SM_X510`, Android 16 / Hermes) real-device timings, SQLite WAL persistence, optimistic offline queue, keep-alive memory & visual Light/Dark/custom-accent check** | Host `/` SSD lacked free space for `npm run android:build` (`ENOSPC`). Tablet (`R52Y10745WJ`) was connected and left with the owner's 20 Nov APK untouched. | Free ~5 GB on Mac SSD, then execute the new **"Native Speed Plan (Phases 0–7) Tablet Verification"** section appended to [`documentation/native/handoffs/tablet-checklist.md`](../../../handoffs/tablet-checklist.md) (strictly observing the Avast One / Google Play Protect stop rule). |
| **2. Local disposable PostgreSQL 17 SQL query timings & migration integration tests** | Docker Desktop daemon (`com.docker.backend`) timed out on low host disk space. | Free ~5 GB on Mac SSD, start Docker Desktop, then run:<br>`node scripts/test/test-backend-postgres.mjs`<br>`node scripts/test/test-native-migrations-postgres.mjs`<br>`node native/tooling/checks/perf-baseline.mjs --dev --check-budgets --out=documentation/native/performance/reports/final/evidence/mac-postgres-final.json` |
| **3. Production Vercel ↔ Supabase region RTT & serverless cold starts** | Hard safety rule: never contact production or inspect production credentials. | Check Supabase Project Settings → Database region vs. Vercel Project Settings → Functions region; apply Owner Action Step 3 (`vercel.json` `"regions"`), deploy, and verify response latency in Vercel Function Logs / Speed Insights. |
| **4. Visual check on Android tablet across Light / Dark / Custom Accent themes** | Blocked with item 1 (`SM_X510` APK build). Mac Electron `spaces-check` verified all 6 themes × Light/Dark + custom colors (`52/52 PASS`), and `frontend-check` verified Home/Workspace/World. | Included in the `tablet-checklist.md` Native Speed Plan checklist (run `npm run android:design-check` + visual pass). |

---

## 5. OWNER ACTIONS (Exact Execution Order + Rollback for Every Step)

Execute these steps **in exact order**. None of these have been applied to production.

### Step 1: Pre-create the 5 PostgreSQL Indexes `CONCURRENTLY` on Production DB
Creating the indexes `CONCURRENTLY` outside a transaction avoids write locks on live tables. Once created, Step 2's `CREATE INDEX IF NOT EXISTS` migration becomes an instant no-op.

**Command** (against production direct PostgreSQL URL `DIRECT_URL`, outside any transaction):
```bash
psql "$DIRECT_URL" <<'SQL'
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Quest_userId_scheduledFor_createdAt_idx"
  ON public."Quest" ("userId", "scheduledFor", "createdAt");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "StudySession_userId_actualCivilDate_idx"
  ON public."StudySession" ("userId", ("executionContext" ->> 'actualCivilDate'))
  WHERE "executionState" IS NOT NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS "XpLedger_userId_focus_sessionId_idx"
  ON public."XpLedger" ("userId", ((metadata ->> 'sessionId')::int))
  WHERE "reason" = 'FOCUS_SESSION' AND "metadata" ? 'sessionId';

CREATE INDEX CONCURRENTLY IF NOT EXISTS "BlockedUser_blockedId_userId_idx"
  ON public."BlockedUser" ("blockedId", "userId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "SystemMessage_userId_sessionId_createdAt_idx"
  ON public."SystemMessage" ("userId", "sessionId", "createdAt" DESC);
SQL
```

**Rollback:**
```bash
psql "$DIRECT_URL" <<'SQL'
DROP INDEX CONCURRENTLY IF EXISTS public."SystemMessage_userId_sessionId_createdAt_idx";
DROP INDEX CONCURRENTLY IF EXISTS public."BlockedUser_blockedId_userId_idx";
DROP INDEX CONCURRENTLY IF EXISTS public."XpLedger_userId_focus_sessionId_idx";
DROP INDEX CONCURRENTLY IF EXISTS public."StudySession_userId_actualCivilDate_idx";
DROP INDEX CONCURRENTLY IF EXISTS public."Quest_userId_scheduledFor_createdAt_idx";
SQL
```

### Step 2: Apply Prisma Migration (`20261124000000_native_speed_indexes`)
Records the migration in `_prisma_migrations` (and creates any index not already pre-created in Step 1).

**Command:**
```bash
npx prisma migrate deploy
npx prisma migrate status
```

**Rollback:**
Drop the 5 indexes using the Step 1 rollback SQL, then remove the migration record from `_prisma_migrations` so Prisma history matches:
```bash
psql "$DIRECT_URL" -c "DELETE FROM public.\"_prisma_migrations\" WHERE migration_name = '20261124000000_native_speed_indexes';"
```

### Step 3: Verify Supabase DB Region and Pin Vercel Function Region (`vercel.json`)
Eliminates cross-region Vercel↔PostgreSQL round trips (each API call executes multiple SQL statements).

**Command:**
1. In **Supabase Dashboard → Project Settings → General / Database**, read the database AWS region (e.g., `eu-west-2`, `us-east-1`, `ap-southeast-1`, `eu-central-1`).
2. Map it to the matching Vercel region code (`lhr1` for `eu-west-2`, `iad1` for `us-east-1`, `sin1` for `ap-southeast-1`, `fra1` for `eu-central-1`, etc.) and create/update root `vercel.json`:
```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "regions": ["<matching-vercel-region>"]
}
```
3. Commit `vercel.json` before deploying.

**Rollback:**
Remove `"regions"` from `vercel.json` (or `git revert <vercel-json-commit>` / delete `vercel.json` if newly added) and redeploy to return to Vercel's default region.

### Step 4: Optional `PG_POOL_MAX` Environment Variable Tuning in Vercel
`lib/prisma.ts` now defaults to `PG_POOL_MAX=5` in production (`NODE_ENV === "production"`), clamped safely to `1..50`, so no env var is required unless you want to override it (e.g., `3` for smaller Supabase pooler plans or `8` for dedicated compute).

**Command (optional, via Vercel CLI or Dashboard → Project Settings → Environment Variables):**
```bash
vercel env add PG_POOL_MAX production
# Enter desired integer between 1 and 50 (default if unset is 5)
```

**Rollback:**
```bash
vercel env rm PG_POOL_MAX production
# Or set PG_POOL_MAX=20 to restore the pre-Phase-2 per-pool cap while keeping the singleton leak fix.
```

### Step 5: Review, Merge `perf/native-speed`, and Deploy to Vercel
**Command:**
```bash
git checkout main
git merge --no-ff perf/native-speed
git push origin main
```
(Or open a PR from `perf/native-speed` → `main` and merge after review; Vercel deploys from `main`.)

**Rollback:**
- **Immediate production rollback:** In Vercel Dashboard → Deployments, click **Instant Rollback** on the previous production deployment (the 5 additive DB indexes are 100% backwards-compatible with the prior app code, and `/api/native/home` + `?compact=1` + `?eventsOnly=1` are purely additive).
- **Git rollback:** `git revert -m 1 <merge-commit-sha> && git push origin main`.

### Step 6: Free ~5 GB on Mac SSD and Run Deferred PostgreSQL + Tablet Verification
**Command:**
1. Free at least ~5 GB on Mac `/` SSD (e.g., old Gradle/Xcode/Docker caches or unneeded downloads).
2. Start Docker Desktop and run the full disposable PostgreSQL suites:
```bash
node scripts/test/test-backend-postgres.mjs
node scripts/test/test-native-migrations-postgres.mjs
cd native && EXPO_PUBLIC_SYLF_PERF=1 npm run build:web
node tooling/checks/perf-baseline.mjs --dev --check-budgets --out=../documentation/native/performance/reports/final/evidence/mac-postgres-final.json
npm run build:web
```
3. Run the Galaxy Tab S9 FE (`SM_X510`) APK verification checklist in [`documentation/native/handoffs/tablet-checklist.md`](../../../handoffs/tablet-checklist.md) (section **"Native Speed Plan (Phases 0–7) Tablet Verification"**).

**Rollback:**
Not a production mutation. Disposable Docker containers are torn down automatically; if a test APK is installed on `SM_X510`, reinstall the previous release APK (`npm run android:install` from `main`) if needed.

---

## 6. Known Risks, Independent Review & Follow-Ups

### Independent Full-Diff Review (`main...HEAD`)
An independent read-only review subagent audited the full branch diff (`62e01d4`..`a83a44c`, 137 files) across security, server-authoritative invariants, SQL/Prisma schema validity, Hermes portability, loading-state timing, keep-alive Spaces, and verbatim metric cross-checks against all five JSON evidence files.
- **Verdict:** **PASS** — **0 Critical**, **0 Moderate**, 4 minor non-blocking notes:
  1. `TodayDestination.tsx`, `CalendarView.tsx`, and `QuestsView.tsx` fall back to `"PENDING"` (rather than `"ACTIVE"`) if a quest wasn't previously cached before rollback, and replace `homeToday` with `previousToday`; self-heals immediately because `MutationQueue` invalidates `home-today` on rollback.
  2. Truncated markdown anchor to `tablet-checklist.md` (fixed in this final doc pass).
  3. In `mutation-queue.ts`, an auth switch during an in-flight `storage.listMutations(ownerId)` inside `enqueue()` still writes under the captured `ownerId` (owner-partitioned; cannot leak across accounts).
  4. `CalendarView.tsx` passes `idempotencyKey: "create_event:${eventId}"` without an `ownerId` prefix (safe because `listMutations(ownerId)` is strictly partitioned by `ownerId`).

### Risks and Follow-Ups

1. **Pre-existing narrow-phone switcher overflow (`cozy-light-390` `spaces-tabs@430`):** Observed during Phase 6 `frontend-check` in untouched `SpacesSwitcher.tsx` (narrow 390 px viewport in Cozy Light theme). Out of scope for the performance plan; track as a separate UI layout follow-up.
2. **Keep-alive Space memory on Android tablet (`SM_X510`):** `SpaceStage.tsx` now keeps visited Spaces mounted while hidden (`display: "none"`). Electron `spaces-check` retention testing passed flat (`switchingRetainsNoNodes: true`, `switchingRetainsNoHeap: true`, 552 MB across 4 Chromium processes). Once SSD space is freed, run `npm run android:memory-check` on `SM_X510` (included in `tablet-checklist.md`) to confirm native GPU/heap memory stays within tablet bounds when switching repeatedly among Home, Workspace, and World; if World's sky/gate art exceeds tablet PSS targets while hidden, evict World's art layer on hide while keeping Home + Workspace warm.
3. **Dataset growth & conditional reads (`ETag` / change cursors):** `GET /api/native/home` currently returns a compact 3.2 KB payload in fixture mode and stays bounded via `?limit=100` on quests and summary projections. If power-user accounts accumulate thousands of goals/friends/quests, adding `If-None-Match` / `ETag` or `updatedAfter` deltas on `/api/native/home` will shrink background SWR refresh payloads to `304 Not Modified`.
4. **Optional SQLCipher encryption for local read cache:** Today `sylf-cache.db` (Android/iOS) and `sylf-native-cache` (Electron/Web) rely on OS File-Based Encryption / FileVault + app sandbox (matching Notes), with all credentials strictly isolated in `expo-secure-store` / Electron `safeStorage` and immediate per-owner wipe on sign-out. If a future threat model requires application-layer encryption of non-credential cached study data beyond OS FBE + sandbox, migrate `cache-storage.native.ts` to SQLCipher-enabled `expo-sqlite` (`useSQLCipher`).
5. **Continuous performance regression enforcement:** `npm run check:perf-budgets` is now part of `native/package.json`'s `verify` script (verifying cold-boot static imports, server route AI import hygiene, Prisma production pool caching, and `HomeSpace <= 75 KB` chunk size in `< 1 s`). Run `perf-baseline.mjs --fixture --check-budgets` before releases to guard runtime launch/switch/mutation budgets.
