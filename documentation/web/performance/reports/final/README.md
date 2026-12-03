# Sylf Web Performance & Stability — Final Report

Generated: `2026-12-03`  
Branch: `perf/web-speed` (branched from `main` at `37b7747`)  
Reference Native baseline: `/Users/aliumair/.gemini/antigravity/worktrees/sylf/perf_native_speed` (`perf/native-speed`)  
Evidence:
- Baseline (Phase 0–1): [baseline-report.md](file:///Users/aliumair/Desktop/sylf/documentation/web/performance/reports/phase-0-1/baseline-report.md), [baseline.json](file:///Users/aliumair/Desktop/sylf/documentation/web/performance/reports/phase-0-1/baseline.json), [api-audit.md](file:///Users/aliumair/Desktop/sylf/documentation/web/performance/reports/phase-0-1/api-audit.md), [runtime-audit.md](file:///Users/aliumair/Desktop/sylf/documentation/web/performance/reports/phase-0-1/runtime-audit.md)
- Final CDP (`0 ms`): [final.json](file:///Users/aliumair/Desktop/sylf/documentation/web/performance/reports/final/evidence/final.json)
- Final CDP (`250 ms` WAN): [final-wan250.json](file:///Users/aliumair/Desktop/sylf/documentation/web/performance/reports/final/evidence/final-wan250.json)
- Final themed screenshots (`24` PNGs across Light, Dark, Custom Accent × Desktop & Mobile): [screenshots/](file:///Users/aliumair/Desktop/sylf/documentation/web/performance/reports/final/evidence/screenshots)
- Budget Guard: [check-web-perf-budgets.mjs](file:///Users/aliumair/Desktop/sylf/scripts/verify/check-web-perf-budgets.mjs)

---

## 1. Verification Summary & Build / Test Gates

| Gate | Command | Baseline (`37b7747`) | Final (`perf/web-speed`) | Outcome |
| --- | --- | --- | --- | --- |
| Typegen & Typecheck | `./node_modules/.bin/next typegen && NODE_OPTIONS="--max-old-space-size=4096" ./node_modules/.bin/tsc --noEmit` | PASS (`4 GB` heap) | **PASS** (`0` errors, `4 GB` heap) | **PASS** |
| Prisma Schema | `./node_modules/.bin/prisma validate` | — | **PASS** | **PASS** |
| Budget Guard | `node scripts/verify/check-web-perf-budgets.mjs --check-mobile` | Not present | **`passed: true` (`10/10` static + `sylph-badge.webp` `2,102 B` + `mobile` entry `145,673 B` / `142.3 KB`)** | **PASS** |
| Production Build (Webpack) | `NODE_OPTIONS="--max-old-space-size=4096" ./node_modules/.bin/next build --webpack` | PASS (`103s` compile, `59s` TS, `105` static pages) | **PASS** (**`18.9s` compile**, **`37.9s` TS**, **`106/106` static pages**) | **PASS (-81.7% compile time)** |
| Mobile Vite/Capacitor Build | `npm run mobile:build && npm run mobile:verify` | PASS (`489` files, `7,843.65 KB` JS, `944.41 KB` CSS; entry chunk `303.97 KB`) | **PASS** (`569` files, `7,911.51 KB` JS, `971.87 KB` CSS; **entry chunk `145.67 KB`** `-52.1%`, `0` server secrets) | **PASS** |
| Full Vitest Suite | `npm run test -- --run` | `394` passed / `2` failed / `36` skipped (`432` files; `4,741 / 2 / 316` tests, `221.48s`) | **`406` passed / `1` failed / `36` skipped (`443` files; `4,856 / 1 / 316` of `5,173` tests, `96.19s`)** | **IMPROVED** (`quick-plan-research.test.tsx:148` now passes; only pre-existing CPU-load timeout `ink.test.ts:536` timed out under full contention) |
| Isolated `ink.test.ts` | `npx vitest run __tests__/notes/ink.test.ts` | Timed out under full suite | **PASS (`25/25` in `18.87s`)** | **PASS** |
| Targeted Phase 7 Regressions | `npx vitest run __tests__/lib/client-data-cache-idb.test.ts __tests__/lib/phase3-cache-wiring.test.ts __tests__/lib/web-perf-budgets.test.ts __tests__/mobile/shop-navigation.test.tsx` | — | **PASS (`4/4` files, `44/44` tests)** | **PASS** |
| ESLint (Phase 7 files) | `./node_modules/.bin/eslint ...` | — | **PASS (`0` errors, `5` pre-existing warnings)** | **PASS** |
| Chrome CDP (`0 ms` & `250 ms` WAN) | `node scripts/verify/web-perf-baseline.mjs` | `/studio` HTTP `404` | **`0` console errors, `0` warnings, `0` hydration warnings, `0` failed reqs, `0` HTTP `>= 400`** | **PASS** |
| Independent Diff Review | `diff-reviewer` (`VERDICT`) | — | **`PASS` (`0` Critical, `0` Moderate, `3` minor non-blocking notes)** | **PASS** |
| Live PostgreSQL 17 Suites | `node scripts/test/test-backend-postgres.mjs` / `test-planner-postgres.mjs` | — | **`UNVERIFIED`** (`Docker` unavailable on host: `DOCKER_UNAVAILABLE`) | **UNVERIFIED** |
| Next.js Default Turbopack Build | `npm run build` | FAIL (`Symlink [project]/node_modules is invalid`) | **`UNVERIFIED` / Blocked strictly by symlinked `node_modules`** (`--webpack` passes cleanly) | **UNVERIFIED (symlink)** |

---

## 2. Before vs. After Performance Metrics (Headless Chrome CDP)

### Desktop (`1440×900`, `--latency-ms=0`)

| Route | Baseline Cold FCP / LCP (ms) | Final Cold FCP / LCP (ms) | LCP Delta | Baseline Cold JS Xfer / Parsed (KB) | Final Cold JS Xfer / Parsed (KB) | Baseline API Reqs → Final API Reqs | Baseline Cold CLS → Final Cold CLS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | 1688 / 1688 | **784 / 784** | **-53.6%** | 375.4 / 1585.9 | **288.9 / 1270.3** | 5 → **2** (`-60%`) | 0.0005 → **0.0005** |
| `/login` | 560 / 760 | **204 / 308** | **-59.5%** | 397.4 / 1640.0 | **335.5 / 1392.1** | 5 → **2** (`-60%`) | 0.0000 → **0.0000** |
| `/dashboard` | 388 / 1836 | **256 / 336** | **-81.7%** | 886.6 / 3466.6 | 891.8 / 3504.2 | 12 → **6** (`-50%`) | 0.0174 → **0.0002** |
| `/focus` | 552 / 552 | **320 / 320** | **-42.0%** | 444.1 / 1942.2 | 442.6 / **1841.7** | 10 → **8** | 0.0559 → 0.0559 |
| `/quests` → `/goals?tab=quests` | 504 / 1292 | **208 / 576** | **-55.4%** | 694.3 / 2810.6 | 891.8 / 3504.2 | 9 → **8** | 0.0000 → 0.0030 |
| `/calendar` | 308 / 1776 | **204 / 340** | **-80.9%** | 653.1 / 2655.6 | 891.8 / 3504.2 | 12 → **9** (`3× month → 1×`) | 0.0362 → 0.0341 |
| `/planner` | 704 / 1028 | **268 / 436** | **-57.6%** | 922.5 / 3632.8 | **918.7 / 3581.9** | 10 → **7** (`2× cap/ws → 1×`) | 0.0001 → 0.0001 |
| `/studio` → `/studio/backgrounds` | 316 / 316 *(404)* | **264 / 320 *(200 OK)*** | **404 fixed** | 884.7 / 3465.6 | 892.8 / 3463.1 | 6 *(404)* → **6 *(200)*** | 0.0001 → 0.0966 |
| `/notes` | 360 / 480 | **228 / 288** | **-40.0%** | 884.7 / 3465.6 | **879.7 / 3411.4** | 7 → **6** | 0.0005 *(warm **0.1438**)* → **0.0005 *(warm 0.0000)*** |
| `/social` | 340 / 456 | **260 / 496** | — | 884.7 / 3465.6 | **877.8 / 3410.3** | 13 → **12** | 0.1063 → **0.0018 (-98.3%)** |
| `/shop` | 424 / 424 | 632 / 632 | — | 886.2 / 3465.8 | **879.3 / 3410.6** | 9 → **7** (`2× shop → 1×`) | 0.0077 → **0.0066** |
| `/settings` → `/dashboard` | 280 / 480 | **272 / 760** | — | 1025.7 / 3983.4 | 1028.9 / 4019.9 | 12 → **5** (`216 → 205` total reqs) | 0.2123 → 0.1947 *(desktop cold)* |
| `/settings/appearance` | 320 / 400 | **212 / 252** | **-37.0%** | 385.4 / 1674.6 | **361.1 / 1597.9** | 5 → **4** | 0.0000 → 0.0000 |

> **Warm reloads (`0 ms`, Desktop)**: `/dashboard` LCP `256 → 192 ms`; `/calendar` LCP `580 → 144 ms` (`-75.2%`); `/quests` LCP `308 → 112 ms`; `/planner` LCP `244 → 96 ms`; `/notes` LCP `136 → 112 ms` (`CLS 0.1438 → 0.0000`); `/settings/appearance` LCP `224 → 80 ms`.

### Mobile (`390×844`, `--latency-ms=0`)

| Route | Baseline Cold FCP / LCP (ms) | Final Cold FCP / LCP (ms) | Baseline Warm LCP → Final Warm LCP (ms) | Baseline API Reqs → Final API Reqs |
| --- | --- | --- | --- | --- |
| `/` | 412 / 412 | **240 / 240** (`-41.7%`) | 132 → **80** | 5 → **2** |
| `/login` | 368 / 484 | **224 / 280** (`-42.1%`) | 152 → **100** | 5 → **2** |
| `/dashboard` | 372 / 468 | 372 / 644 | 188 → **116** | 12 → **6** |
| `/focus` | 292 / 292 | **276 / 276** | 140 → **88** | 10 → **8** |
| `/quests` | 260 / 392 | **204 / 436** | 164 → **120** | 9 → **8** |
| `/calendar` | 272 / 412 | **208 / 304** (`-26.2%`) | 180 → **136** | 12 → **9** |
| `/planner` | 256 / 504 | **228 / 380** (`-24.6%`) | 116 → **80** | 10 → **7** |
| `/studio` | 1140 / 1140 *(404)* | **240 / 288** (`-74.7%`, `200 OK`) | 132 → **100** | 6 → **6** |
| `/notes` | 256 / 324 | 272 / 328 | 188 → **96** | 7 → **6** |
| `/social` | 252 / 560 | **204 / 276** (`-50.7%`) | 628 → **96 (-84.7%)** | 13 → **12** |
| `/shop` | 276 / 276 | **232 / 232** (`-15.9%`) | 132 → **64** | 9 → **7** |
| `/settings` | 344 / 504 | **264 / 480** | 204 → **128** | 12 → **5** |
| `/settings/appearance` | 312 / 388 | **228 / 252** (`-35.1%`) | 140 → **124** | 5 → **4** |

### Simulated WAN (`--latency-ms=250`) & Optimistic Quest Tick

| Viewport | Route | Baseline Cold LCP → Final Cold LCP (ms) | Baseline Warm LCP → Final Warm LCP (ms) | Delta (Cold / Warm) |
| --- | --- | --- | --- | --- |
| Desktop | `/dashboard` | 1256 → 1320 | 500 → **408** | +5.1% / **-18.4%** |
| Desktop | `/focus` | 1104 → **1012** | 364 → **348** | **-8.3% / -4.4%** |
| Desktop | `/calendar` | 764 → 896 | 524 → 524 | +17.3% / 0.0% |
| Desktop | `/social` | **2348 → 1240** | **944 → 592** | **-47.2% / -37.3%** |
| Mobile | `/dashboard` | **1744 → 704** | **1076 → 360** | **-59.6% / -66.5%** |
| Mobile | `/focus` | 576 → **512** | 380 → **348** | **-11.1% / -8.4%** |
| Mobile | `/calendar` | 604 → **536** | 436 → 816 | **-11.3%** / +87.2% |
| Mobile | `/social` | 912 → **772** | 392 → 600 | **-15.4%** / +53.1% |

- **Optimistic Quest Tick (`/goals?tab=quests`)**: `tapToDomChangeMs = 4 ms` at `0 ms` latency and **`3.6 ms`** at `250 ms` WAN latency (`PATCH /api/quests/[id]` settled asynchronously in the background).

### 10-Second Idle & `document.hidden` Hygiene (`0 ms` final)

| Route | Visibility | Interval Callbacks (`Base → Final`) | Running Web Animations (`Base → Final`) | Idle Network Reqs (`Base → Final`) |
| --- | --- | --- | --- | --- |
| `/dashboard` | `visible` | `5 → 0` | `9 → 9` | `0 → 0` |
| `/dashboard` | `hidden` | **`5 → 0`** | `0 → 0` | `0 → 0` |
| `/focus` | `visible` | `28 → 23` | `1 → 1` | `0 → 0` |
| `/focus` | `hidden` | **`28 → 3 (-89.3%)`** | **`1 → 0`** | **`7 → 0 (-100%)`** |
| `/calendar` | `visible` | `5 → 0` | `9 → 9` | `0 → 0` |
| `/calendar` | `hidden` | **`5 → 0`** | `0 → 0` | `0 → 0` |
| `/social` | `visible` | `15 → 10` | `2 → 2` | `0 → 0` |
| `/social` | `hidden` | **`15 → 0 (-100%)`** | **`2 → 0`** | `0 → 0` |

### Multi-Route 2× 7-Route Leak Check (`["/dashboard", "/focus", "/calendar", "/social", "/quests", "/shop", "/settings"]`)

| Metric | Baseline (`0 ms`) | Final (`0 ms`) | Final (`250 ms`) | Improvement (`0 ms`) |
| --- | --- | --- | --- | --- |
| Net JS Heap Delta (`Initial → Cycle 2`) | `+11,328,572 B` (**`+10.80 MB`**) | `+4,252,044 B` (**`+4.06 MB`**) | `+5,286,736 B` (**`+5.04 MB`**) | **`-62.4%` retained heap delta** |
| Net JS Event Listener Delta | **`+521`** (`2,593 → 3,114`) | **`+64`** (`3,141 → 3,205`) | **`+57`** (`3,150 → 3,207`) | **`-87.7%` listener growth** |

### Bundle & Asset Footprints

- **`.next/static` (Webpack)**: `448` files — `8,039.56 KB` JS (`362` chunks), `1,127.42 KB` CSS (`26` files), top CSS chunk `327.84 KB` (`331.02 KB` baseline). KaTeX CSS removed from global stylesheet and lazy-loaded inside `MarkdownRenderer.tsx`; Google Fonts `@import` replaced with `<link>` tags in `app/layout.tsx`.
- **`mobile/dist` entry chunk**: `303.97 KB` → **`145.67 KB`** (`-52.1%`, `< 200 KB` budget).
- **Sylph coin badge (`public/sylph-badge.webp`)**: Replaced `1.64 MB` `/sylph-logo.jpg` across `TopRightBar.tsx`, `ShopScreen.tsx`, and `QuestsTab.tsx` with **`2,102 B`** (`2.05 KB`, **`-99.87%`**).

---

## 3. Summary of Changes Across Phases 0–7

### Ported from Sylf Native (`perf/native-speed`)
- `lib/prisma.ts`: Production-safe singleton `pool`/`prisma` caching, configurable `PG_POOL_MAX`, and nested dev `require.cache` cleanup.
- `proxy.ts`: Bypass middleware auth/session DB work for `/api/(?!dev)` paths so API handlers authenticate once via `getSession`.
- `prisma/migrations/20261124000000_native_speed_indexes/migration.sql` & `prisma/schema.prisma`: 6 composite indexes for notifications, messages, quests, sessions, friendships, and calendar events.
- `lib/cache-service.ts`, `lib/achievement-facts.ts`, `lib/home-bootstrap.ts`, `lib/planner/v2/server/{config,sessions-web}.ts`, and hot API routes (`/api/friends`, `/api/friends/requests`, `/api/calendar/personal`, `/api/user/stats`, `/api/subjects`, `/api/user/detailed-stats`, `/api/achievements`, `/api/quests/weekly`, `/api/system-messages`, `/api/acoustics`, `/api/focus-backgrounds`, `/api/studio/workflows`, `/api/native/home`, `/api/dashboard/bootstrap`).

### Web-Specific Server, Cache & UI Improvements
- **Phase 2 Server Hardening**: SQL aggregation in `/api/currency/stats`, removed unused Redis/DB query in `/api/shop`, deferred HP reconciliation via `after()` in `/api/calendar/month`, batched N+1 reads/updates in `/api/conversations`, parallelized queries across `/api/notifications`, `/api/invites`, `/api/profile/stats`, `/api/users/search`, `/api/user/sessions`, `/api/calendar/connections`; strict positive-int `[id]` validation, Zod schemas & `areUsersBlocked`, IP rate limiting on `check-username`, and tagged `$queryRaw`/`$executeRaw` in `shop/purchase` & `skills/unlock`.
- **Phase 3 IndexedDB SWR & Optimistic Writes**: Upgraded [lib/client-data-cache.ts](file:///Users/aliumair/Desktop/sylf/lib/client-data-cache.ts), added [lib/client-idb-cache.ts](file:///Users/aliumair/Desktop/sylf/lib/client-idb-cache.ts), [lib/client-optimistic-queue.ts](file:///Users/aliumair/Desktop/sylf/lib/client-optimistic-queue.ts), and [lib/client-prefetch.ts](file:///Users/aliumair/Desktop/sylf/lib/client-prefetch.ts). Enforces per-owner IDB scoping, instant logout & `401` cache clearing, `NO_PERSIST_FRAGMENTS` exclusion, `sanitizeEntryForPersistence` redaction of `briefing`/`insights`/`systemMessages`/`aiMemory` on bootstrap payloads across all 4 `writeIdbEntry` call sites, and server-authoritative mutation guards.
- **Phase 4 Anti-Flicker Loading & CLS**: [useDeferredLoading.ts](file:///Users/aliumair/Desktop/sylf/app/hooks/useDeferredLoading.ts) (`150 ms` delay / `300 ms` min-hold / `1500 ms` slow hint + `hasData` 0 ms bypass) and [DeferredLoading.tsx](file:///Users/aliumair/Desktop/sylf/app/components/ui/DeferredLoading.tsx) across `RouteLoading` + 12 screen components, plus layout height reserves cutting `/social` CLS (`0.1063 → 0.0018`) and `/notes` warm CLS (`0.1438 → 0.0000`).
- **Phase 5 Background, Timer & Render Hygiene**: Eliminated unconditional `TimerSyncWorker` 2 s polling; visibility-paused polling across `useHeartbeat`, `AuthProvider`, `SessionInviteToast`, `CalendarReminderAgent`, `SocialScreen`, `useRealtimePresence`, `usePostgresChanges` (+250 ms coalescing), `useFocusPartyRealtime`, `ModernChatPage`; stopped hidden audio rAF and skipped eager audio/IDB boot on `/` & `/login`; fixed MediaSession `/icons/icon-*.png` 404s; isolated 1 Hz `FocusClockContext` and prevented idle hidden `/focus` network flushes; added `[data-tab-hidden="true"]` CSS animation pausing and `VirtualList` (>40 items).
- **Phase 6 Startup Bundle Split & Bugs Fixed**: Dynamic code splitting for `LevelUpOverlay`, `SystemFab`, `SystemOverlay`, `TimerSyncWorker`, `TopRightBar`, `PixelStudio`, and `prepareNotesLogout`; gated auth wrappers and `/api/ai-usage` off public landing/auth routes; fixed `/studio` 404 ([app/studio/page.tsx](file:///Users/aliumair/Desktop/sylf/app/studio/page.tsx)), `/quests` server redirect, render-phase `setState`, dark-only contrast (`SessionInviteToast`, `ShopScreen`, `SidebarWrapper`, `AiPlannerModal`), Shop search `!pl-10` & card footer wrap, `useFocusBackground` parallel fetch, duplicate `/planner` (`capabilities`/`workspace`), and `3×` `/calendar` month requests.
- **Phase 7 Regression Guard & Verification**: Created [check-web-perf-budgets.mjs](file:///Users/aliumair/Desktop/sylf/scripts/verify/check-web-perf-budgets.mjs) and [web-perf-budgets.test.ts](file:///Users/aliumair/Desktop/sylf/__tests__/lib/web-perf-budgets.test.ts).

---

## 4. `UNVERIFIED` Items

1. **Live PostgreSQL 17 Migration & Query Timings (`DOCKER_UNAVAILABLE`)**: Docker daemon was not running on the host (`docker info` returned `DOCKER_UNAVAILABLE`), so live disposable PostgreSQL suites ([test-backend-postgres.mjs](file:///Users/aliumair/Desktop/sylf/scripts/test/test-backend-postgres.mjs), [test-planner-postgres.mjs](file:///Users/aliumair/Desktop/sylf/scripts/test/test-planner-postgres.mjs)) and runtime query plans for `20261124000000_native_speed_indexes` could not be executed.
2. **Next.js Default Turbopack Build (`npm run build`)**: Blocked strictly because `/Users/aliumair/Desktop/sylf/node_modules` is a symlink to `/Users/aliumair/.cache/sylf-deps/node_modules` (workaround for iCloud Drive evicting `node_modules` on `Desktop`). Turbopack panics on symlinks pointing outside the project root; full Webpack production build (`next build --webpack`) and `mobile:build` succeeded cleanly.

---

## 5. Owner Actions & Rollback

### Owner Actions
1. **Apply DB Index Migration**: Before deploying or running against your target database, apply [prisma/migrations/20261124000000_native_speed_indexes/migration.sql](file:///Users/aliumair/Desktop/sylf/prisma/migrations/20261124000000_native_speed_indexes/migration.sql) (e.g. `npx prisma migrate deploy` against your target DB). Optionally set `PG_POOL_MAX` in production environment variables if tuning serverless connection limits.
2. **Verify Live PostgreSQL Suites (when Docker is running)**:
   ```bash
   node scripts/test/test-backend-postgres.mjs
   node scripts/test/test-planner-postgres.mjs
   ```
3. **Run Turbopack Build in a Non-Symlinked Local Workspace**: On `/Users/aliumair/development/sylf` (already fast-forward synced with `perf/web-speed`, outside iCloud Drive), run `npm ci && npm run build` so `node_modules` is a real directory inside the project root.

### Exact Rollback Commands
- **Return workspace to pre-optimization `main` (`37b7747`) without modifying `main`**:
  ```bash
  git checkout main
  ```
- **Revert the entire `perf/web-speed` branch changes on top of a branch while keeping history**:
  ```bash
  git revert --no-commit 37b7747..perf/web-speed && git commit -m "revert: rollback perf/web-speed optimizations"
  ```
- **Revert a single index migration in PostgreSQL (if already applied)**: drop the 6 indexes named in [migration.sql](file:///Users/aliumair/Desktop/sylf/prisma/migrations/20261124000000_native_speed_indexes/migration.sql) (`DROP INDEX CONCURRENTLY IF EXISTS ...`).
