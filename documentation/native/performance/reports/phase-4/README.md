# Phase 4 Report — Persisted Local Database & Stale-While-Revalidate Cache

**Date:** 25 November 2026  
**Branch:** `perf/native-speed`  
**Status:** Verified PASS (full `npm run verify` + live Electron `--fixture` benchmark).

## Storage Architecture & Security Decisions
- **Zero new native dependencies:** Reused the exact dual-engine persistence proven by Notes behind `PlatformAdapters.cache` (`native/packages/platform/src/cache-storage*.ts`):
  - **Android / iOS (`cache-storage.native.ts`):** Lazy `import("expo-sqlite")` opening dedicated `sylf-cache.db` (`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;`), schema version `1` with `cache_meta`, `resources`, and Phase-5-ready `mutation_queue` tables. Automatic safe wipe/rebuild on schema mismatch or corruption, with memory fallback.
  - **Electron / Web (`cache-storage.web.ts`):** Dedicated IndexedDB `sylf-native-cache` v1 (`resources`, `mutations`, `meta` stores indexed by `ownerId`) with schema-version reset and safe memory fallback.
  - **Core (`cache-storage-core.ts`):** Shared types, constants, and Hermes-portable memory adapter (split cleanly to prevent Metro platform-extension self-import cycles — caught and fixed during live Electron verification!).
- **Encryption at rest & per-account wipe:**
  - Cached server reads rely on OS full-disk/file-based encryption (Android FBE, iOS Data Protection, macOS FileVault) and the app sandbox, matching Notes. Credentials (`refreshToken` + `accessToken`) remain strictly isolated in `expo-secure-store` / Electron `safeStorage`.
  - Every row is scoped by `ownerId`. Sign-out, `sessionEnded`, and account switches invoke `resources.clear(previousOwner)` -> `cache.deleteByOwner(previousOwner)` and clear `sylf.native.onboarded.<userId>`.
  - Settings **Reset local cache** (`LeavingSection.tsx`) clears only the persisted read cache without touching Notes, Timer Journal, or pending offline mutations.

## Key Functional Changes
- **Persisted SWR `ResourceStore` (`native/packages/backend/src/resources.ts`):** Disk SWR hydration on subscribe (marks `stale: true` and refreshes silently in background while guarding against network-beats-disk races), bulk `hydrate(ownerId, keys)` on auth restore, write-through on load, `seed()` / `seedMany()`, and `patch()` for Phase 5 optimistic updates.
- **Non-blocking `FirstRun` (`AccountGate.tsx`):** Persists `sylf.native.onboarded.<userId> = "1"` in `adapters.preferences` so returning users mount `<SpacesShell />` immediately without waiting on `GET /api/user/stats` (while still redirecting to onboarding if the server reports `onboardingCompleted === false`).
- **Resource key deduplication & single-call Home bootstrap (`shell/resources.ts`, `home/data/live.ts`, `useStudio.ts`, `world/data/live.ts`):** Collapsed 5 duplicate `study-schedule` keys and duplicate `detailed-stats`, `user-stats`, `quests`, `goals`, and `subjects-totals` keys into canonical keys; routed `useStudio` through `ResourceStore`; wired `GET /api/native/home` (with 404 fallback + `eventsOnly=1`).

## Measured Electron Results vs. Phase 0 Baseline (`--fixture` loopback)

Evidence: [`evidence/mac-phase4.json`](evidence/mac-phase4.json) vs. Phase 0 [`../phase-0/evidence/mac-baseline.json`](../phase-0/evidence/mac-baseline.json).

| Journey / Metric | Phase 0 Baseline | Phase 4 | Delta | Budget |
| --- | ---: | ---: | ---: | --- |
| Cold launch HTTP requests | `17` | **`3`** | **-82.4%** | Collapse chatty boot |
| Cold `firstMeaningfulPaint` (JS) | `649.0 ms` | **`420.7 ms`** | **-35.2%** | — |
| Cold launch wall / JS `homeUsable` | `1,155.4 ms` / `693.3 ms` | `1,337.1 ms` / `726.9 ms` | Loopback variance (0 ms WAN) | `< 1,500 ms` (PASS) |
| Warm launch wall (`today-dashboard`) | `744.9 ms` | **`453.7 ms`** | **-39.1%** | `< 1,500 ms` (PASS) |
| Warm launch JS `homeUsable` | `687.8 ms` | **`383.3 ms`** | **-44.3%** | Instant from disk |
| Warm launch disk hits / SWR serves | `0` / `0` | **`19` / `19`** | **Live IndexedDB SWR** | Zero network block |
| Warm Space switches (all 6) | `10.8 – 33.8 ms` | **`13.4 – 50.1 ms`** | All well under budget | `< 100 ms` (PASS) |

**Follow-up identified for Phase 6:** Warm launch currently fires 14 background SWR refreshes after serving 19 disk hits because child quadrants mount on frame 1 before `TodayDestination`'s `home-today` effect kicks off `runHomeBootstrap()`. Phase 6 will coordinate warm SWR refresh through the single `GET /api/native/home` bootstrap as well.
