# Phase 6 Report — Start-Up, Bundle Trim, Keep-Alive Spaces & Device Performance

**Date:** 25 November 2026  
**Branch:** `perf/native-speed`  
**Status:** Verified PASS (full `npm run verify`: 83/83 files, 989 passed; live Electron `--fixture` benchmark + `frontend-check`).

## What Changed

1. **Cold-boot bundle & sync JS work trimmed (`App.tsx`, `flush-hook.ts`, `photos.ts`):**
   - Removed static `@sylf/shared/parity` import and production `runParitySuite()` execution (`planning.solve()`, `inkGeometry()`, `Y.Doc`, `calculator`) from `App.tsx`; gated strictly behind `DEV_TOOLS` dynamic `import()`.
   - Replaced static `flushNotes` (`@sylf/notes` + `yjs`) import with zero-dependency `shell/notes/flush-hook.ts`, registered only when Notes loads.
   - Decoupled bundled Focus scene JPEGs (`lake.jpg`, `cedars.jpg`, 640 KB) out of `scenes/catalog.ts` into `scenes/photos.ts` loaded only by lazy Focus UI.
2. **Warm-launch bootstrap coalescing (`shell/resources.ts`, `home/data/live.ts`):**
   - Upgraded `ensureHomeBootstrap` + 2 s one-shot `consumeRecentHomeBootstrap` so the first Home quadrant or `FirstRun` read on cold OR warm launch starts a single `GET /api/native/home` request and all other quadrants join it — collapsing warm-launch background fanout from **14 -> 2 HTTP requests** (`-88.2%` vs Phase 0's 17).
3. **Lazy Home destinations, lazy `RichText`, & gentle idle prefetch (`HomeSpace.tsx`, `TodayBriefing.tsx`, `shell/prefetch.ts`):**
   - `React.lazy` for `PlanDestination`, `FocusDestination`, `CircleDestination`, and `ProgressDestination` (keeping `TodayDestination` eager) and lazy `RichText` in `TodayBriefing`. Cut `HomeSpace` JS chunk size **-56.8%** (`111 KB -> 48 KB`).
   - Added `scheduleIdlePrefetchQueue` (`prefetch.ts`) to gently pre-warm `PlanDestination` then `WorkspaceSpace` chunks sequentially after 800 ms idle.
4. **Keep-alive Spaces & Focus 1 Hz isolation (`SpaceStage.tsx`, `WorldSpace.tsx`, `FocusDestination.tsx`, `FocusEnvironment.tsx`, `ResourcesTool.tsx`):**
   - `SpaceStage` keeps visited Spaces mounted while hiding inactive Spaces (`display: "none"`, `pointerEvents: "none"`, `aria-hidden`), and `WorldSpace` pauses `LobbyScene` drift and hides `StatusBar` when inactive.
   - Isolated 1 Hz `useSessionReadout()` ticks into memoized leaf components in `FocusDestination` and `FocusEnvironment` (eliminating 1 Hz full-tree re-renders).
   - Switched `ResourcesTool` library rendering from unbounded `.map()` to virtualized `FlatList`.

## Measured Electron Results (`--fixture` loopback)

Evidence: [`evidence/mac-phase6.json`](evidence/mac-phase6.json).

| Journey / Metric | Phase 0 Baseline | Phase 4 | Phase 6 | Phase 0 -> Phase 6 |
| --- | ---: | ---: | ---: | ---: |
| Cold launch HTTP requests | `17` | `3` | **`2`** | **-88.2%** |
| Warm launch HTTP requests | `17` | `14` | **`2`** | **-88.2%** |
| Cold `firstMeaningfulPaint` (JS) | `649.0 ms` | `420.7 ms` | **`433.5 ms`** | **-33.2%** |
| Warm launch wall (`today-dashboard`) | `744.9 ms` | `453.7 ms` | **`454.0 ms`** | **-39.1%** |
| Warm launch JS `homeUsable` | `687.8 ms` | `383.3 ms` | **`380.6 ms`** | **-44.7%** |
| Warm disk hits / SWR serves | `0` / `0` | `19` / `19` | **`19` / `19`** | Disk SWR live |
| `HomeSpace` JS bundle size | `111 KB` | `111 KB` | **`48 KB`** | **-56.8%** |
| Warm Space switches (all 6) | `10.8 – 33.8 ms` | `13.4 – 50.1 ms` | **`10.6 – 42.8 ms`** | All `< 100 ms` |
| Quest tick UI (`quest.tick.ui`) | `0.55 ms` (blocking) | `2.39 ms` (blocking) | **`7.61 ms`** (optimistic) | `< 100 ms` |
