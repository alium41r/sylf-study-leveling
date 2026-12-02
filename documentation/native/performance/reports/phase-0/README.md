# Phase 0 Baseline Report — Sylf Native

**Captured:** 24 November 2026  
**Branch / Commit:** `perf/native-speed` (instrumentation landed at `62e01d4`; `--fixture` + warm-launch runner extension in `native/tooling/checks/perf-baseline.mjs`)  
**Raw evidence:** [`evidence/mac-baseline.json`](evidence/mac-baseline.json)

> [!IMPORTANT]
> **Measurement scope & host constraints:** The host M1 Mac (8 GB RAM) SSD `/` has only **152 MiB free** (99% full). Because of that disk-space ceiling, Docker Desktop's daemon (`com.docker.backend`) could not start (`docker info` / `docker version` / `docker desktop status` timed out; no native PostgreSQL binary is installed), and `npm run android:build` failed at 1m37s with `java.io.IOException: No space left on device`.
>
> Accordingly:
> - **Mac Electron client + loopback-fixture baseline** is **measured and recorded** below (isolating pure client boot, JS bundle/parse cost, request fanout/waterfalls, screen switches, and UI mutations against a ~0.3 ms in-memory loopback server).
> - **Real Next.js + PostgreSQL per-route SQL timings** are **`UNVERIFIED`** until Docker Desktop can start on freed disk space.
> - **Galaxy Tab S9 FE (`R52Y10745WJ` / `SM_X510`) real-device baseline** is **`UNVERIFIED`** until disk space is freed for `npm run android:build`. No production server or account was touched.

---

## 1. Instrumentation Summary

Phase 0 added opt-in, PII-free, Hermes-portable instrumentation (off by default in production):

- **Backend collector (`@sylf/backend`):** `native/packages/backend/src/perf.ts` (`PerfCollector`), wired into `client.ts`, `resources.ts`, `compose.ts`, and `index.ts`. Fixed-size ring buffers (default 256 events each for requests and resources); normalizes routes & resource keys to strip IDs, UUIDs, usernames, emails, tokens, and unsafe query values while preserving route shape and allowlisted flags (`summary`, `limit`, `totals`, `all`, `unreadOnly`, `global`, `type`).
- **Shell lifecycle & screen marks (`@sylf/app`):** `native/apps/sylf/src/shell/perf.ts`, with minimal non-invasive hooks in `backend.ts`, `SpacesShell.tsx`, and `SpaceStage.tsx`. Zero static imports from `@sylf/backend`; attaches `globalThis.__SYLF_PERF__` **only** when explicitly enabled (`EXPO_PUBLIC_SYLF_PERF=1`, `SYLF_PERF=1`, `?sylfPerf=1`, `localStorage` `sylf.perf.enabled=1`, or runtime toggle).
- **Repeatable runner:** `native/tooling/checks/perf-baseline.mjs` (supports `--origin <url>`, disposable PostgreSQL server via `scripts/test/run-backend-local.mjs --serve`, or `--fixture` in-memory loopback mode).

---

## 2. Journey Baseline vs. Adopted Budgets

| Journey | Budget | Mac Electron (`--fixture` loopback) | SM-X510 Tablet | Budget Verdict & Notes |
| --- | --- | --- | --- | --- |
| **Cold launch to Home usable** | `< 1,500 ms` | **1,155.42 ms** wall (`693.3 ms` JS `bootStart→homeUsable`) | `UNVERIFIED` (host `ENOSPC`) | **At risk on real network:** already consumes **77% of the 1.5 s budget** with ~0.3 ms loopback HTTP and **0 ms** WAN/TLS/SQL latency; fires **17 HTTP requests / 14 resources**. |
| **Warm launch to Home usable** | `< 1,500 ms` (0 ms network block) | **744.85 ms** wall (`687.8 ms` JS `bootStart→homeUsable`) | `UNVERIFIED` (host `ENOSPC`) | **Fails zero-network-blocking goal:** still fires **17 HTTP requests / 14 resources** on every restart because `resources.ts` is memory-only. |
| **Home → Workspace** | `< 100 ms` | **10.84 ms** | `UNVERIFIED` (host `ENOSPC`) | Passes on M1 desktop; `SpaceStage` unmounts previous Space after exit animation. |
| **Workspace → Notes** | `< 100 ms` | **32.49 ms** | `UNVERIFIED` (host `ENOSPC`) | Passes on M1 desktop (`dock-notes` open window). |
| **Workspace → World** | `< 100 ms` | **14.15 ms** | `UNVERIFIED` (host `ENOSPC`) | Passes on M1 desktop (preview/lobby mount). |
| **World → Home** | `< 100 ms` | **29.31 ms** | `UNVERIFIED` (host `ENOSPC`) | Passes on M1 desktop (within resource TTL; unmounts World). |
| **Home → Plan** | `< 100 ms` | **33.76 ms** | `UNVERIFIED` (host `ENOSPC`) | Passes on M1 desktop (loopback data; real server SQL unmeasured). |
| **Plan → Home (Today)** | `< 100 ms` | **31.57 ms** | `UNVERIFIED` (host `ENOSPC`) | Passes on M1 desktop. |
| **Mutation: quest tick (`quest.tick.ui`)** | `< 100 ms` | **0.55 ms** wall (`1.7 ms` perf span) | `UNVERIFIED` (host `ENOSPC`) | Loopback-only: `TodayDestination.tick` still awaits `PATCH /api/quests/:id` before invalidating `today`/`progress`/`traveller` (will scale 1:1 with real WAN + DB latency until Phase 5 optimistic writes). |

---

## 3. Cold & Warm Boot Lifecycle Breakdown (Mac Electron, `--fixture`)

Measured via `globalThis.__SYLF_PERF__.snapshot()` inside the Electron renderer (`1280×820`, `EXPO_PUBLIC_SYLF_PERF=1` web bundle):

| Lifecycle Mark (ms since `bootStart`) | Cold Launch | Warm Launch (Reload) | What Happened |
| --- | ---: | ---: | --- |
| `bootStart` | `0.0 ms` | `0.0 ms` | Module evaluation started |
| `backendPrepare` | `0.9 ms` | `0.2 ms` | `prepareBackend()` ran synchronously |
| `backendReady` | `64.4 ms` | `49.9 ms` | Dynamic `import("@sylf/backend")` + `createBackend()` completed |
| `authRestored` | `74.8 ms` | `54.5 ms` | Host `/api/auth/native/session` restored `userId` |
| `firstMeaningfulPaint` | `649.0 ms` | `373.3 ms` | First frame of `<SpacesShell />` after `FirstRun` awaited `GET /api/user/stats` + lazy `AccountGate` & `HomeSpace` |
| `homeUsable` | `693.3 ms` | `687.8 ms` | `HomeSpace` mounted **and** `home-today` resource settled (`ready`) |
| **Total wall (`BrowserWindow` / `loadURL` → `today-dashboard`)** | **1,155.42 ms** | **744.85 ms** | Includes Electron window/HTML bootstrap + JS parse + 17 HTTP requests |

### Cold-Launch Request Fanout Confirmed Live (`17` HTTP Requests, `14` Resources)

Captured from `electron.journeys.coldLaunchToHomeUsable.coldRequests` in [`evidence/mac-baseline.json`](evidence/mac-baseline.json):

| Method & Normalized Route | Calls | Deduped | Avg TTFB (ms) | Avg Total (ms) | Payload (bytes) | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `GET /api/user/stats` | 1 | 0 | 1.6 | 2.3 | 269 | Blocks `FirstRun` before `<SpacesShell />` mounts |
| `POST /api/user/heartbeat` | 1 | 0 | 3.1 | 3.2 | 2 | Fired on auth restore |
| `GET /api/quests` | 1 | 0 | 6.8 | 7.9 | 389 | Part of `home-today` |
| `GET /api/calendar/personal?end=*&start=*` | 1 | 0 | 6.3 | 7.9 | 389 | Part of `home-today` |
| `GET /api/user/study-schedule` | **2** | **0** | 8.5 | 10.1 | 74 | **Duplicate un-deduped read** (`home-today` + separate resource key) |
| `GET /api/user/detailed-stats?summary=true` | **2** | **0** | 8.8 | 10.3 | 534 | **Duplicate un-deduped read** (`home-today` + separate resource key) |
| `GET /api/subjects` | 1 | 0 | 30.1 | 32.4 | 56 | Home Today subject colours |
| `GET /api/quests?all=true&limit=100` | 1 | 0 | 30.1 | 35.2 | 608 | `TodayUpcoming` |
| `GET /api/goals` | 1 | 0 | 30.2 | 35.3 | 179 | `TodayGoals` |
| `GET /api/insights` | 1 | 0 | 30.2 | 37.0 | 2 | `TodayBriefing` |
| `GET /api/system-messages?global=true&limit=1&type=DAILY_BRIEFING&unreadOnly=true` | 1 | 0 | 30.2 | 37.0 | 15 | `TodayBriefing` |
| `GET /api/quests/weekly` | 1 | 0 | 30.4 | 37.6 | 27 | `TodayObjectives` (fixture returned contract mismatch, recorded as `errorCount: 1`) |
| `GET /api/friends/requests` | 1 | 0 | 30.4 | 39.0 | 67 | `TodaySocial` |
| `GET /api/focus-party` | 1 | 0 | 30.4 | 39.1 | 125 | `TodaySocial` |
| `GET /api/friends` | 1 | 0 | 30.3 | 39.1 | 573 | `TodaySocial` |

**Key empirical confirmations of Phase 1 static findings:**
1. **17 HTTP requests on every cold and warm launch** (even on the loopback fixture where `POST /api/auth/native/token` refresh isn't triggered; real cold starts add the sequential refresh round-trip on top).
2. **Duplicate un-deduped reads on cold Home:** `GET /api/user/study-schedule` and `GET /api/user/detailed-stats?summary=true` each fire **twice** with `dedupedCount: 0` because distinct resource keys call them across waves.
3. **574 ms pure client cost before first meaningful paint** (`authRestored` 74.8 ms → `firstMeaningfulPaint` 649.0 ms) even with sub-millisecond loopback responses, confirming Phase 6 cold-boot JS/chunk work and `FirstRun` gating are major contributors alongside network/DB latency.

---

## 4. Per-Route Server Timings (Localhost Fixture vs. Real PostgreSQL)

- **Loopback fixture (`http://127.0.0.1:59731`, 22 GET routes + 3 mutations, 3 warm runs each):** All 22 GET routes and 3 mutations (`PATCH /api/user/study-schedule`, `PATCH /api/quests/:id`, `POST /api/sessions`) returned HTTP 200 in `0.22–1.44 ms` warm p95 (in-memory Node fixture; full table in [`evidence/mac-baseline.json`](evidence/mac-baseline.json)).
- **Real Next.js + disposable PostgreSQL 17 timings:** **`UNVERIFIED`** — Docker Desktop could not start (`ENOSPC` / 152 MiB free on `/`). Re-run once disk space is freed and Docker Desktop is running.

---

## 5. Galaxy Tab S9 FE (`SM_X510`) Status

- **Device check:** `R52Y10745WJ` (`SM_X510`) was connected and authorized over USB ADB with no Avast One or Google Play Protect prompt active (`mCurrentFocus=DreamActivity`). The owner's existing 20 Nov 2026 APK was left untouched.
- **Build attempt:** `EXPO_PUBLIC_SYLF_API_ORIGIN=http://127.0.0.1:3111 EXPO_PUBLIC_SYLF_PERF=1 SYLF_ANDROID_ABIS=arm64-v8a npm run android:build` failed at 1m37s with `java.io.IOException: No space left on device` (`/` at 152 MiB free). The partial `native/apps/sylf/android/` directory was removed cleanly.
- **Status:** All tablet metrics (`coldLaunchToHomeUsable`, warm Space switches, tap-to-visible mutation, PSS memory) are **`UNVERIFIED (blocked by host disk space)`**.

---

## 6. How to Reproduce

### Mac Electron + Loopback Fixture (works without Docker)
```bash
cd native
EXPO_PUBLIC_SYLF_PERF=1 npm run build:web
cd ..
node native/tooling/checks/perf-baseline.mjs --fixture --out documentation/native/performance/reports/phase-0/evidence/mac-baseline.json
```

### Full Localhost Next.js + Disposable PostgreSQL + Mac Electron (requires Docker Desktop + free disk space)
```bash
# Ensure Docker Desktop is running and either Next.js production build exists (npm run build) or pass --dev:
node native/tooling/checks/perf-baseline.mjs --dev --out documentation/native/performance/reports/phase-0/evidence/mac-postgres-baseline.json
```

### Galaxy Tab S9 FE (`SM_X510`) against Local Server (requires >= 5 GB free disk space + Docker Desktop)
```bash
export ANDROID_HOME=~/Library/Android/sdk
export JAVA_HOME=~/development/jdk17/zulu17.70.113-ca-jdk17.0.21.0.3-macosx_aarch64/Contents/Home
export PATH="$PATH:$ANDROID_HOME/platform-tools"
adb reverse tcp:3111 tcp:3111
cd native
EXPO_PUBLIC_SYLF_API_ORIGIN=http://127.0.0.1:3111 EXPO_PUBLIC_SYLF_PERF=1 SYLF_ANDROID_ABIS=arm64-v8a npm run android:build
npm run android:install
adb shell dumpsys window | grep mCurrentFocus   # STOP immediately if Avast One or Play Protect appears
npm run android:smoke
```
