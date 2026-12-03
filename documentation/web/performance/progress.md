# Sylf Web Performance & Stability — Progress Log

Running log for Sylf Web (`app/`, `lib/`, and shared `mobile/` client boundaries) optimization on branch `perf/web-speed` (branched from `main` at `37b7747`).

## Environment & Constraints

| Dimension | Recorded State (3 Dec 2026) |
| --- | --- |
| **Host machine** | macOS Apple Silicon (M1, 8 GB RAM, `18 GiB` free on `/`). Heavy Node/Next/Vite/Vitest/Chrome processes are serialized one at a time. |
| **Git baseline** | Branch `perf/web-speed` from `main` (`37b7747`). Active workspace: `/Users/aliumair/Desktop/sylf`, synced via git fast-forward after every phase commit to `/Users/aliumair/development/sylf`. |
| **Dependencies** | Clean non-iCloud install at `/Users/aliumair/.cache/sylf-deps/node_modules` (symlinked from `node_modules`). Note: Turbopack rejects `node_modules` symlinks pointing outside the project root; `next build --webpack` succeeds (`NODE_OPTIONS="--max-old-space-size=4096"`). |
| **Native reference** | Read-only reference: `/Users/aliumair/.gemini/antigravity/worktrees/sylf/perf_native_speed` (`perf/native-speed`). |
| **Production safety** | Zero production DB/Vercel requests, deployments, migrations, or secret reads. |

## Phase Status

| Phase | Status | Notes |
| --- | --- | --- |
| **Phase 0–1: Baseline & Audit** | `Complete` | Captured real Chrome CDP baseline ([baseline-report.md](reports/phase-0-1/baseline-report.md), [baseline.json](reports/phase-0-1/baseline.json)), API/DB/Security audit ([api-audit.md](reports/phase-0-1/api-audit.md)), and Client/Runtime audit ([runtime-audit.md](reports/phase-0-1/runtime-audit.md)). |
| **Phase 2: Network, API & Server** | `Complete` | Ported all 16 Native Phase 2 server/DB fixes (`lib/prisma.ts` pool singleton + `PG_POOL_MAX`, `proxy.ts` `/api/(?!dev)` bypass, 6-index migration, `rankings:global:v2` cache key, single-SQL `achievement-facts`, lean `sessions-web` & `config`, `friends`/`calendar/personal`/`user/stats`/`subjects`/`detailed-stats`/`achievements`/`quests`/`studio`), fixed web-specific routes (`currency/stats` SQL sums, `shop` unused query removal, `calendar/month` `after()` HP reconcile, `conversations` over-fetch + N+1 `PATCH` batching, `notifications`/`invites`/`profile/stats`/`users/search`/`user/sessions`/`calendar/connections` parallelization, `Cache-Control` headers, strict int parsing, rate limits, tagged `$queryRaw`/`$executeRaw`), and added shared `lib/home-bootstrap.ts` powering `GET /api/native/home` + `GET /api/dashboard/bootstrap`. Verified: `prisma validate`, `next typegen && tsc --noEmit` (4 GB heap), `eslint` (0 errors), and 9/9 Phase 2 Vitest suites (96/96 tests). |
| **Phase 3: Client Cache, IDB SWR & Optimistic Writes** | `Complete` | Upgraded `lib/client-data-cache.ts` + added `lib/client-idb-cache.ts`, `lib/client-optimistic-queue.ts`, and `lib/client-prefetch.ts` (sync memory hot layer, async `sylf_web_cache_v1` IndexedDB SWR, zero sync `localStorage` JSON.parse scans, strict `ownerId` isolation & instant logout wipe, `NO_PERSIST_FRAGMENTS` exclusion, `seedClientCache`, `patchClientCache` + narrow `invalidateClientKeys`, allowlisted user-owned optimistic mutations with rollback & hard server-authoritative guard). Wired `AuthProvider`, `/dashboard` single-call bootstrap seeding (eliminating duplicate `/api/notifications`, `/api/invites`, `/api/user/stats`, `/api/quests/weekly`), `GoalsTab`/`QuestsTab` invalidations, `/quests` server redirect, `/shop` double-fetch fix, `Rankings`/`Achievements` cache keys, and `Sidebar` idle prefetch. Verified: 14/14 Vitest suites (94/94 tests), `eslint` (0 errors), `tsc --noEmit`, `mobile:build && mobile:verify` PASS. |
| **Phase 4: Perceived Speed & Anti-Flicker Loading** | `Complete` | Built `app/hooks/useDeferredLoading.ts` (`150 ms` delay / `300 ms` min-hold / `1500 ms` slow hint + `hasData` 0 ms bypass) and `app/components/ui/DeferredLoading.tsx` (semantic-token skeletons + `prefers-reduced-motion` via CSS & JS), replaced blocking 0 ms spinners across `RouteLoading` + 12 screen components, and added layout-matched height reserves for `/settings`, `/notes`, and `/social` CLS (`0d84851`). Verified: 8/8 Vitest suites (52/52 tests), `eslint` (0 errors), `tsc --noEmit`, `mobile:build && mobile:verify` PASS. |
| **Phase 5: CPU, RAM, GPU, Battery & Background Hygiene** | `Complete` | Eliminated unconditional `TimerSyncWorker` 2s polling/scans; paused `useHeartbeat`, `AuthProvider` retry, `SessionInviteToast`, `CalendarReminderAgent`, `SocialScreen` polling & shared 1 Hz `FriendStudyTimer` ticker, `useRealtimePresence`, `usePostgresChanges` (with 250 ms coalescing), `useFocusPartyRealtime`, and `ModernChatPage` adaptive backoff on `document.hidden`; stopped `CustomAudioContext` & `AcousticsContext` rAF when hidden/unsubscribed and skipped eager audio/IDB boot on `/` & `/login`; fixed MediaSession `/icons/icon-*.png` 404s; added 2.1 KB `public/sylph-badge.webp` (`-99.87%` vs 1.64 MB `sylph-logo.jpg`) in `TopRightBar`; isolated 1 Hz `FocusClockContext` readout + prevented idle `/focus` hidden beacon flushes + trimmed SVG/backdrop blur & adapted focus docks for light mode; paused infinite CSS animations when hidden/reduced-motion; added `VirtualList` (>40 items). Verified: 25/25 hygiene + 11/11 render/focus + 3/3 combined suites, `eslint` (0 errors), `tsc --noEmit`, `mobile:build && mobile:verify` PASS. |
| **Phase 6: Startup Bundle Split & Bug Cleanup** | `In Progress` | Splitting root `framer-motion`/overlays/KaTeX CSS/Notes logout from `app/layout.tsx` & `GlobalSystemWrapper.tsx`, lazy-loading Focus layouts & `PixelStudio`, fixing `/studio` 404, render-phase `setState`, SSR hydration risks, duplicate `/planner` & `/calendar` fetches, and dark-only contrast bugs. |
| **Phase 7: Final Verification, Independent Review & Report** | `Pending` | Live desktop + mobile verification (Light/Dark/Custom Accent, `0 ms` + `250 ms` WAN), `next build`, `mobile:build` & `mobile:verify`, budget guard, and full-diff review. |

## Recorded Phase 0–1 Baseline Summary (`37b7747`)

| Metric / Check | Baseline Recorded Value |
| --- | --- |
| `npx next typegen && tsc --noEmit` | PASS (`NODE_OPTIONS="--max-old-space-size=4096"`) |
| `npm run test -- --run` | 394 passed / 2 failed (CPU timeouts: `ink.test.ts:536`, `quick-plan-research.test.tsx:148`) / 36 skipped (432 files; 4,741 / 2 / 316 tests) |
| `npm run mobile:build && npm run mobile:verify` | PASS (`489` files, `7,843.65 KB` JS, `944.41 KB` CSS) |
| `next build --webpack` (`4 GB` heap) | PASS (`105` static pages, `.next/static`: `7,943.84 KB` JS / `357` chunks, `1,105.10 KB` CSS / `29` files, largest CSS `331.02 KB`) |
| `/` & `/login` (Desktop Cold, 0 ms) | `~1.59–1.64 MB` JS parsed (`375–397 KB` xfer), `5` API calls fired unauthenticated, LCP `1,688 ms` (`/`), `760 ms` (`/login`) |
| `/dashboard` (Desktop Cold, 0 ms / 250 ms) | `3,466.6 KB` JS parsed (`886.6 KB` xfer), `12` API calls, LCP `1,836 ms` (0 ms); Mobile LCP `1,744 ms` (250 ms) |
| `/social` (Desktop Cold, 0 ms / 250 ms) | `3,465.6 KB` JS parsed, `13` API calls (2× `realtime/token`), CLS `0.1063`, LCP `456 ms` (0 ms) → **`2,348 ms`** (250 ms) |
| `/calendar` (Desktop Cold, 0 ms) | `2,655.6 KB` JS parsed, `12` API calls (3× `calendar/month`), LCP `1,776 ms` |
| `/focus` (Desktop Cold, 0 ms / 250 ms) | `1,942.2 KB` JS parsed, `10` API calls (2× `user/stats`, 24 warm), LCP `552 ms` → `1,104 ms` (250 ms) |
| `/settings` & `/notes` CLS (Desktop) | `/settings`: `0.2123` CLS (`3,983.4 KB` JS parsed, `216` total reqs); `/notes` warm: `0.1438` CLS |
| `/studio` | HTTP `404` |
| 10 s Idle (`document.hidden`) | `/dashboard` & `/calendar`: `5` intervals/10s; `/social`: `15` intervals + `2` Web Animations; `/focus`: **`28` intervals + `1` Web Animation + `7` network calls** |
| 2× 7-route Navigation Cycle | `+10.80 MB` retained heap (`46.78 → 57.58 MB`), **`+521` JS event listeners** (`2,593 → 3,114`) |
