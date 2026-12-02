# Phase 3 Report — Perceived Speed, Shared Loading Vocabulary & Motion

**Date:** 25 November 2026  
**Branch:** `perf/native-speed`  
**Status:** Verified PASS (TypeScript, ESLint, Vitest 9/9 `Loading.test.ts` + 962/962 full Native suite, 0 boundary violations, `build:web` clean, live Electron verified).

## What Changed

### 1. Shared Loading Vocabulary (`@sylf/design-system`)
- Added `native/packages/design-system/src/components/Loading.tsx` and exported from `index.ts`:
  - **Timing constants (tunable):** `LOADING_DELAY_MS = 150`, `LOADING_MIN_SHOW_MS = 300`, `LOADING_LONG_WAIT_MS = 1500`.
  - **Anti-flicker controller & hook:** `createDeferredLoadingController` + `useDeferredLoading(loading, { delayMs?, minShowMs?, longWaitMs?, hasData? }): { visible, slow }`.
    - Fast loads (`< 150 ms`) never show a skeleton (`0 ms` added wait).
    - Loads already backed by cached data (`hasData: true`) always return `visible: false`.
    - Once a loader appears (`>= 150 ms`), it remains visible for at least `300 ms` to avoid flash/flicker, then clears immediately when ready.
    - `slow` flips `true` past `1500 ms` for calm progress feedback; all timers clean up on unmount.
  - **Shaped skeleton & motion primitives:** `SkeletonBox`, `SkeletonLine`, `SkeletonRow`, `SkeletonCard`, `ContentReveal`, and `StaleIndicator`.
    - Uses semantic design-system tokens (`color.line`, `Plane`) so Light/Dark and custom accent themes render cleanly.
    - Respects `theme.motion.reduced` / `motion.amount === 0` (static calm tint, no pulse/translate).

### 2. Screen Coverage Across Spaces & Startup
- **Live result metadata (`native/apps/sylf/src/shell/live-result.ts`):** Exposed `stale: boolean` on `LiveStatus` / `toLiveResult` so screens can show subtle background refresh hints without hiding cached content.
- **Startup screen (`native/apps/sylf/src/shell/account/AccountAccessStatus.tsx`):** Upgraded to honest phase copy (`"Restoring your session…"` / `"Preparing your workspace…"`), deferred spinner, calm slow-wait message past 1.5 s, and Retry / Continue offline actions.
- **Home (`HomePage.tsx`, `TodayDestination.tsx`, `TodayProgress.tsx`, `TodaySocial.tsx`, `OverviewView.tsx`, `MessagesView.tsx`, `PartiesView.tsx`):** Replaced generic 3-bar placeholders and raw `"Loading..."` strings with deferred shaped skeletons (including a 2×2/paired/stack `TodaySkeleton`), `StaleIndicator` in `HomePage`, and `ContentReveal`.
- **Workspace (`workspace/tools/shared.tsx`, `ResourcesTool.tsx`):** Upgraded `ToolLoading` to deferred shaped skeletons and replaced `ResourcesTool`'s blank `<View />` loading state.
- **World (`world/panels/shared.tsx`, `TravellerPanel.tsx`, `CollectionPanel.tsx`):** Upgraded `PanelLoading` to deferred shaped skeletons and added `PanelFailed` with a Retry button (`world-panel-retry`) while preserving World art and empty states.

## Verification
- `Loading.test.ts`: 9/9 fake-timer unit tests PASS (zero-flash <150 ms, 150 ms show, 300 ms min-hold, immediate hide past min-hold, `hasData` bypass, `slow` hint, reload min-hold cancel, zero timer leaks).
- Full Native `npm run verify`: PASS (81/81 files, 962 passed, 0 typecheck/lint/boundary errors).
- Visual verification on tablet (`SM_X510`) in Light/Dark/custom accents: `UNVERIFIED` pending host disk space for Android APK build (recorded in `tablet-checklist.md` & Final Report).
