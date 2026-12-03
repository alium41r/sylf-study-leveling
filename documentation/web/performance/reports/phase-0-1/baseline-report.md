# Sylf Web Performance Baseline Report (Phase 0–1)

Generated: `2026-12-03`  
Branch: `perf/web-speed`  
Machine: Apple M1 (8 GB RAM)  
Harness: [scripts/verify/web-perf-baseline.mjs](file:///Users/aliumair/Desktop/sylf/scripts/verify/web-perf-baseline.mjs)  
Raw Data (`--latency-ms=0`): [baseline.json](file:///Users/aliumair/Desktop/sylf/documentation/web/performance/reports/phase-0-1/baseline.json)

---

## 1. Build, Typecheck, Test & Mobile Bundle Status

| Check | Command | Outcome | Observed Details |
| --- | --- | --- | --- |
| Typegen | `npx next typegen` | **PASS** | Completed (exit 0) |
| TypeScript | `NODE_OPTIONS="--max-old-space-size=4096" npx tsc --noEmit` | **PASS** | Default 2 GB V8 heap hit OOM (`FATAL ERROR: JavaScript heap out of memory` at ~2035 MB); passes cleanly with 4 GB heap |
| Vitest | `npm run test -- --run` | **2 failed / 394 passed / 36 skipped** (432 files) | **4,741 passed / 2 failed / 316 skipped** (5,059 tests), duration `221.48s`. Both failures are CPU-load timeouts: [ink.test.ts](file:///Users/aliumair/Desktop/sylf/__tests__/notes/ink.test.ts#L536) (60,000 ms timeout) and [quick-plan-research.test.tsx](file:///Users/aliumair/Desktop/sylf/__tests__/planner/quick-plan-research.test.tsx#L148) (15,000 ms timeout) |
| Mobile Build & Audit | `npm run mobile:build && npm run mobile:verify` | **PASS** | Vite built in `13.06s`; `489` bundled files, **7,843.65 KB JS**, **944.41 KB CSS**; `verify-mobile-bundle: PASSED` (0 server-only symbols/secrets) |
| Next.js Build (Turbopack default) | `npm run build` | **FAIL** | Turbopack panicked (`TurbopackInternalError: Symlink [project]/node_modules is invalid, it points out of the filesystem root`) due to `node_modules` symlink to `/Users/aliumair/.cache/sylf-deps/node_modules` |
| Next.js Build (Webpack) | `NODE_OPTIONS="--max-old-space-size=4096" ./node_modules/.bin/next build --webpack` | **PASS** | Compiled in `103s`, TypeScript `59s`, `105/105` static pages generated. `.next/static`: `446` files — **7,943.84 KB JS** (`357` chunks) and **1,105.10 KB CSS** (`29` files) |

### Largest `.next/static` Chunks

- **Top JS chunks**: `843dea70.30703a7a12c1fe8e.js` (`465.84 KB`), `b6b7b085.6902ca53834e8f35.js` (`422.83 KB`), `3712.c521956b3a0f8e52.js` (`330.76 KB`), `app/system/page-*.js` (`297.37 KB`), `f1a800da.aee497ef41a206f6.js` (`257.37 KB`), `9167.f4473ffdc52f9ef8.js` (`256.91 KB`), `app/notes/page-*.js` (`194.17 KB`), `framework-*.js` (`185.25 KB`), `app/calendar/page-*.js` (`184.98 KB`).
- **Top CSS chunk**: `ce2d2d113eb3e062.css` (**331.02 KB**), followed by `6f8886f25a70713c.css` (`78.15 KB`) and `2ec6bbfab7e42e27.css` (`67.69 KB`).

---

## 2. Route Load Metrics (`--latency-ms=0`, Headless Chrome CDP)

All routes were tested with `next start` under synthetic env and deterministic CDP `Fetch` `/api/*` interception (`fallbackApiEndpoints: []`). Public routes (`/`, `/login`) ran unauthenticated; all other routes ran with a synthetic HS256 `hunter_token` session cookie (`hasCompletedOnboarding: true`).

- **Console & Hydration**: `0` console errors, `0` console warnings, `0` hydration warnings, and `0` failed requests across all 26 `(viewport × route)` cold+warm measurements.
- **HTTP >= 400**: Only `/studio` returned **404** (`Document` 404 — the studio route in `app/` is `/studio/backgrounds`, while Planning Studio lives at `/planner`).
- **Client Redirects**: `/quests` redirects client-side to `/goals?tab=quests`; `/settings` redirects client-side to `/dashboard` (opening the Settings overlay).

### Desktop (`1440×900`)

| Route | Final Path | Cold FCP / LCP (ms) | Cold DCL / Load (ms) | Warm FCP / LCP (ms) | Cold CLS | INP (ms) | JS Xfer / Parsed (KB) | Reqs (API) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | `/` | 1688 / 1688 | 1611.0 / 2633.9 | 228 / 228 | 0.0005 | 25.2 | 375.4 / 1585.9 | 55 (5) |
| `/login` | `/login` | 560 / 760 | 579.5 / 1329.0 | 92 / 164 | 0.0000 | 20.1 | 397.4 / 1640.0 | 67 (5) |
| `/dashboard` | `/dashboard` | 388 / **1836** | 405.8 / 1782.8 | 108 / 256 | 0.0174 | 34.1 | 886.6 / 3466.6 | 145 (12) |
| `/focus` | `/focus` | 552 / 552 | 395.6 / 1220.9 | 212 / 212 | 0.0559 | 20.7 | 444.1 / 1942.2 | 68 (10) |
| `/quests` | `/goals?tab=quests` | 504 / 1292 | 495.9 / 952.5 | 152 / 308 | 0.0000 | 38.1 | 694.3 / 2810.6 | 125 (9) |
| `/calendar` | `/calendar` | 308 / **1776** | 338.7 / 1596.4 | 320 / 580 | 0.0362 | 36.0 | 653.1 / 2655.6 | 124 (12) |
| `/planner` | `/planner` | 704 / 1028 | 696.7 / 957.0 | 176 / 244 | 0.0001 | 16.3 | 922.5 / **3632.8** | 136 (10) |
| `/studio` *(404)* | `/studio` | 316 / 316 | 337.9 / 600.2 | 76 / 76 | 0.0001 | 14.4 | 884.7 / 3465.6 | 128 (6) |
| `/notes` | `/notes` | 360 / 480 | 405.8 / 738.0 | 88 / 136 | 0.0005 *(warm 0.1438)* | 21.5 | 884.7 / 3465.6 | 126 (7) |
| `/social` | `/social` | 340 / 456 | 311.1 / 605.9 | 112 / 160 | **0.1063** | 34.0 | 884.7 / 3465.6 | 133 (13) |
| `/shop` | `/shop` | 424 / 424 | 469.8 / 762.6 | 112 / 112 | 0.0077 | 23.4 | 886.2 / 3465.8 | 134 (9) |
| `/settings` | `/dashboard` | 280 / 480 | 295.7 / 1110.5 | 76 / 144 | **0.2123** | 35.3 | **1025.7** / **3983.4** | **216** (12) |
| `/settings/appearance` | `/settings/appearance` | 320 / 400 | 329.1 / 650.5 | 96 / 224 | 0.0000 | 14.4 | 385.4 / 1674.6 | 62 (5) |

### Mobile (`390×844`)

| Route | Final Path | Cold FCP / LCP (ms) | Cold DCL / Load (ms) | Warm FCP / LCP (ms) | Cold CLS | INP (ms) | JS Xfer / Parsed (KB) | Reqs (API) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | `/` | 412 / 412 | 411.9 / 823.6 | 132 / 132 | 0.0000 | 28.5 | 375.4 / 1585.9 | 54 (5) |
| `/login` | `/login` | 368 / 484 | 386.7 / 1846.6 | 80 / 152 | 0.0000 | 32.7 | 397.4 / 1640.0 | 67 (5) |
| `/dashboard` | `/dashboard` | 372 / 468 | 384.7 / 697.9 | 88 / 188 | 0.0000 | 24.2 | 423.2 / 1804.2 | 79 (12) |
| `/focus` | `/focus` | 292 / 292 | 238.9 / 832.1 | 140 / 140 | 0.0000 | 23.7 | 864.5 / 1942.2 | 124 (10) |
| `/quests` | `/goals?tab=quests` | 260 / 392 | 274.9 / 497.6 | 96 / 164 | 0.0000 | 24.2 | 365.2 / 1535.6 | 60 (9) |
| `/calendar` | `/calendar` | 272 / 412 | 285.5 / 500.6 | 100 / 180 | 0.0000 | 26.4 | 866.0 / 1664.5 | 129 (12) |
| `/planner` | `/planner` | 256 / 504 | 268.1 / 472.7 | 116 / 116 | 0.0000 | 16.5 | 859.5 / 1627.5 | 128 (10) |
| `/studio` *(404)* | `/studio` | 1140 / **1140** | 1159.7 / 1339.0 | 132 / 132 | 0.0000 | 19.2 | 379.3 / 1460.3 | 77 (6) |
| `/notes` | `/notes` | 256 / 324 | 271.5 / 501.5 | 120 / 188 | 0.0000 | 13.0 | 473.3 / 1907.1 | 56 (7) |
| `/social` | `/social` | 252 / 560 | 280.4 / 559.7 | 96 / **628** | 0.0000 | 31.9 | 760.7 / 2031.8 | 144 (13) |
| `/shop` | `/shop` | 276 / 276 | 266.8 / 626.3 | 132 / 132 | 0.0000 | 21.1 | 744.4 / 1555.8 | 113 (9) |
| `/settings` | `/dashboard` | 344 / 504 | 359.3 / 689.8 | 104 / 204 | 0.0000 | 21.1 | 584.6 / 2390.3 | 156 (12) |
| `/settings/appearance` | `/settings/appearance` | 312 / 388 | 332.7 / 464.5 | 108 / 140 | 0.0000 | 6.5 | 832.2 / 1674.6 | 114 (5) |

---

## 3. Mount API Waterfalls & `--latency-ms=250` Sensitivity

### Key Mount API Call Chains (Desktop Cold)

- **`/` and `/login` (5 API reqs)**: `GET /api/acoustics`, `GET /api/user/stats`, `GET /api/ai-usage`, `POST /api/calendar/reminders`, `GET /api/invites` — global shell providers fire authenticated API calls even on public/guest pages.
- **`/dashboard` (12 API reqs)**: `acoustics`, `user/stats`, `notifications`, `pixel-creations`, `quests/weekly`, `quests`, `friends`, `system-messages?type=DAILY_BRIEFING...`, `insights`, `ai-usage`, `calendar/reminders`, `invites`.
- **`/focus` (10 API reqs)**: includes **duplicate** `GET /api/user/stats` (`2x`), plus `focus-backgrounds`, `subjects`, `user/focus-backgrounds`, `focus-backgrounds/preference`, `acoustics`, `ai-usage`, `invites`, `calendar/reminders`. (Warm reload hit `24` API reqs.)
- **`/calendar` (12 API reqs)**: fires **3 separate** `GET /api/calendar/month` calls (`month=10`, `month=11`, `month=0`) alongside `calendar/preferences`, `calendar/personal`, `floating-rest-day`, plus global shell calls.
- **`/planner` (10 API reqs)**: fires **duplicate** `GET /api/planner/capabilities` (`2x`) and **duplicate** `GET /api/planner/workspace` (`2x`).
- **`/social` (13 API reqs)**: fires **duplicate** `GET /api/realtime/token` (`2x`), `friends`, `friends/requests`, `conversations`, `focus-party`, `pixel-creations`, plus global shell calls.
- **`/shop` (9 API reqs)**: fires **duplicate** `GET /api/shop` (`2x`).

### `--latency-ms=250` Impact on Core Routes

| Viewport | Route | Cold FCP (ms) | Cold LCP (ms) | Cold DCL / Load (ms) | Warm LCP (ms) |
| --- | --- | --- | --- | --- | --- |
| Desktop | `/dashboard` | 644 | 1256 | 710.0 / 1307.7 | 500 |
| Desktop | `/focus` | 1104 | 1104 | 707.2 / 731.7 | 364 |
| Desktop | `/calendar` | 244 | 764 | 254.4 / 421.3 | 524 |
| Desktop | `/social` | 1244 | **2348** | 281.0 / 1410.6 | **944** |
| Mobile | `/dashboard` | 976 | **1744** | 1060.8 / 1121.8 | 1076 |
| Mobile | `/focus` | 576 | 576 | 255.4 / 267.0 | 380 |
| Mobile | `/calendar` | 236 | 604 | 243.2 / 415.8 | 436 |
| Mobile | `/social` | 308 | 912 | 332.1 / 503.3 | 392 |

Under 250 ms simulated API latency, `/social` desktop cold LCP escalates to **2,348 ms** and `/dashboard` mobile cold LCP escalates to **1,744 ms** due to multi-wave auth-gated fetching.

---

## 4. 10-Second Untouched Idle Check (Visible vs Simulated `document.hidden`)

| Route | Visibility | `setInterval` Callbacks (Registered) | `setTimeout` Callbacks (Registered) | App `rAF` Callbacks | Compositor `rAF` Frames | Running Web Animations | Idle Network Requests |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/dashboard` | `visible` | 5 (6) | 0 (42) | 0 | 601 | 9 | 0 |
| `/dashboard` | `hidden` | **5** (6) | 0 (44) | 0 | 600 | 0 | 0 |
| `/focus` | `visible` | **28** (7) | 0 (20) | 0 | 600 | 1 | 0 |
| `/focus` | `hidden` | **28** (7) | 1 (38) | 0 | 600 | **1** | **7** (`GET /api/sessions?id=9001...`, `PATCH /api/sessions`, `GET /api/subjects` x2, `GET /api/user/stats` x3) |
| `/calendar` | `visible` | 5 (7) | 0 (45) | 0 | 601 | 9 | 0 |
| `/calendar` | `hidden` | **5** (7) | 0 (47) | 0 | 600 | 0 | 0 |
| `/social` | `visible` | **15** (10) | 0 (34) | 0 | 600 | 2 | 0 |
| `/social` | `hidden` | **15** (10) | 0 (36) | 0 | 599 | **2** | 0 |

Key observations:
- Every route fires at least `5` `setInterval` callbacks per 10 s (0.5 Hz `TimerSyncWorker`), and **none** of `/dashboard`, `/focus`, `/calendar`, or `/social` pause their `setInterval` polling/ticks when `document.hidden === true`.
- `/focus` executes **28 interval callbacks / 10 s** (`~2.8 Hz`) even when idle and hidden, plus flushes `7` network requests when hidden.
- `/social` executes **15 interval callbacks / 10 s** (`1.5 Hz`) and keeps `2` Web Animations running when hidden.

---

## 5. Multi-Route Navigation Memory Leak Check (2× Cycle)

Cycled `2×` across `["/dashboard", "/focus", "/calendar", "/social", "/quests", "/shop", "/settings"]` with forced `HeapProfiler.collectGarbage` before each measurement:

| Checkpoint | JS Heap Used | JS Heap Total | DOM Nodes | JS Event Listeners |
| --- | --- | --- | --- | --- |
| Initial (`/dashboard`) | 49,047,012 B (46.78 MB) | 50,593,792 B | 5,549 | 2,593 |
| After Cycle 1 | 60,983,096 B (58.16 MB) | 63,176,704 B | 5,554 | 3,063 |
| After Cycle 2 | 60,375,584 B (57.58 MB) | 62,390,272 B | 5,590 | 3,114 |
| **Net Delta (Initial → Cycle 2)** | **+11,328,572 B (+10.80 MB)** | **+11,796,480 B** | **+41** | **+521** |

JS Event Listeners increased monotonically across both cycles (`2,593 → 3,063 → 3,114`, **+521 listeners**) alongside **+10.80 MB** retained heap.

---

## 6. Top Baseline Takeaways for Phase 2–4

1. **Global Shell Overhead & Public Route Leakage**: `/` and `/login` parse ~1.6 MB JS and fire 5 authenticated API calls on mount; authenticated routes transfer ~885 KB–1.03 MB JS and parse ~3.47–3.98 MB JS on desktop cold load, plus a 331 KB CSS bundle.
2. **Duplicate & Fragmented API Waterfalls**: 9–13 API calls per page mount (including duplicate `user/stats`, `planner/capabilities`, `planner/workspace`, `realtime/token`, `shop`, and 3× `calendar/month`), driving 250 ms latency LCP up to `2,348 ms` (`/social`) and `1,744 ms` (`/dashboard` mobile).
3. **Unpaused Idle Timers & Animations**: `5`–`28` `setInterval` callbacks per 10 s persist under `document.hidden`, `/focus` & `/social` keep Web Animations running when hidden, and multi-route navigation leaks `+521` event listeners / `+10.80 MB` heap over 2 cycles.
4. **Routing/CLS Polish**: `/studio` is a 404, `/quests` and `/settings` rely on client-side redirects, and `/settings` (`0.2123`), `/notes` warm (`0.1438`), and `/social` (`0.1063`) exceed the `0.10` CLS threshold on desktop.
