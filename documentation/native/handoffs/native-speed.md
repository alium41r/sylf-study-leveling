# Owner Handoff — Sylf Native Speed Optimization (`perf/native-speed`)

**Date:** 25 November 2026  
**Branch:** `perf/native-speed` (branched from `main` `37b7747`)  
**Full details:** [Final Report](../performance/reports/final/README.md) · [Speed Plan](../performance/README.md) · [Backend Guide](../backend/README.md) · [Tablet Checklist](../handoffs/tablet-checklist.md#native-speed-plan-phases-07-tablet-verification)

---

## 1. What Is Ready on `perf/native-speed`

All seven phases of the Sylf Native speed plan (Phases 0–7) are implemented and verified locally across TypeScript, ESLint, unit/contract tests, boundary/single-copy audits, static/bundle performance budget gates, and real Electron runs:

- **Server & Database (Phase 2 — `ab5d44c`):**
  - Fixed `lib/prisma.ts` production `pg.Pool` + `PrismaClient` singleton leak; added `PG_POOL_MAX` (prod default `5`).
  - Excluded non-dev `/api/*` from Edge middleware (`proxy.ts`).
  - Added 5 missing PostgreSQL indexes (`prisma/migrations/20261124000000_native_speed_indexes/migration.sql`) and rewrote `GET /api/friends` to eliminate `to_jsonb(s)` full-table scans.
  - Stripped static `@google/genai` and Planner V2 AI/OCR imports from hot `quests` and `sessions` routes (`lib/planner/v2/server/sessions-web.ts`).
  - Parallelized sequential DB waves across hot routes, fixed `rankings:global:v2` Redis invalidation, added `?compact=1` / `?eventsOnly=1`, and added `GET /api/native/home` consolidated bootstrap.
  - Persisted encrypted `accessToken` + `accessExpiresAt` in existing secure vault (`token-session.mjs`) and removed Electron's duplicate `/api/auth/native/session` boot IPC.
- **Perceived Speed & Disk SWR Cache (Phases 3–4 — `020313c`):**
  - Added `@sylf/design-system` anti-flicker loading primitives (`useDeferredLoading` 150 ms / 300 ms / 1500 ms, shaped skeletons, `ContentReveal`, `StaleIndicator`) and honest startup surface.
  - Added zero-new-native-dep `LocalCacheAdapter` (`expo-sqlite` WAL `sylf-cache.db` on Android/iOS; `IndexedDB` `sylf-native-cache` on Electron/Web) with per-owner wipe on sign-out and Settings "Reset local cache".
  - Upgraded `ResourceStore` to disk-backed SWR, unblocked `FirstRun` for returning users, canonicalized duplicate resource keys, and wired `GET /api/native/home`.
- **Optimistic Writes, Startup Trim & Keep-Alive Spaces (Phases 5–6 — `7e1a1fc`):**
  - Added allowlisted durable `MutationQueue` (`complete_quest`, `create_event`, `save_schedule`) and narrow `invalidateKeys()`, keeping XP/rewards, session settlement, Focus Parties/Realtime, and AI/Planner strictly server-authoritative.
  - Removed production `runParitySuite()` + eager `@sylf/notes` & Focus JPEGs from `App.tsx`, coalesced warm-launch bootstrap (`14 → 2` requests), lazy-loaded non-Today Home destinations + `RichText` (`HomeSpace` `111 KB → 47.1 KB`), kept visited Spaces warm in `SpaceStage.tsx`, isolated 1 Hz Focus clock ticks, and virtualized `ResourcesTool`.
- **Regression Guards & Verification (Phase 7):**
  - Updated `spaces-check.mjs` for keep-alive Spaces (**52/52 PASS**, `19.9–33.1 ms` switches, 60 fps, 0 console errors).
  - Wired fast `< 1 s` `npm run check:perf-budgets` into `native/package.json`'s `verify` script and added `--latency-ms=<N>` + `--check-budgets` to `perf-baseline.mjs`.

## 2. Headline Measured Results (Mac Electron)

| Metric | Phase 0 Baseline | Final (0 ms loopback) | Final (250 ms WAN sim) | Budget |
| --- | ---: | ---: | ---: | :---: |
| Cold / Warm HTTP requests | `17` / `17` | **`2`** / **`2`** (**-88.2%**) | **`2`** / **`2`** | `<= 3` (PASS) |
| Warm launch to Home usable | `744.85 ms` | **`448.20 ms`** (**-39.8%**) | **`440.43 ms`** (`19` disk SWR hits) | `< 1,500 ms` (PASS) |
| Warm Space / screen switches | `10.8 – 33.8 ms` | **`11.0 – 39.7 ms`** | **`26.9 – 52.3 ms`** | `< 100 ms` (PASS) |
| Quest tick UI (`quest.tick.ui`) | `0.55 ms` *(blocked on PATCH)* | **`6.81 ms`** *(optimistic)* | **`1.17 ms`** *(vs `254.16 ms` PATCH)* | `< 100 ms` (PASS) |
| `HomeSpace` web JS chunk | `111 KB` | **`47.1 KB`** (**-57.6%**) | **`47.1 KB`** | `<= 75 KB` (PASS) |

## 3. What Remains `UNVERIFIED`

1. **Galaxy Tab S9 FE (`SM_X510` / Android 16 / Hermes):** Blocked by host `/` SSD space (`ENOSPC` on `npm run android:build`). Owner's 20 Nov APK was left untouched.
2. **Local disposable PostgreSQL 17 SQL query timings:** Blocked by Docker Desktop unable to start on low host disk space.
3. **Production Vercel ↔ Supabase region RTT:** Untouched per safety rules; requires Owner Action Step 3.

## 4. Exact Next Actions for the Owner (In Order)

Full commands and per-step rollbacks are in [Final Report §5](../performance/reports/final/README.md#5-owner-actions-exact-execution-order--rollback-for-every-step):

1. **Pre-create the 5 PostgreSQL indexes `CONCURRENTLY`** on production `DIRECT_URL` (zero table write locks).
2. **Run `npx prisma migrate deploy`** to register `20261124000000_native_speed_indexes`.
3. **Match Vercel Function Region to Supabase DB region** via root `vercel.json` `"regions": ["<region>"]`.
4. *(Optional)* Tune `PG_POOL_MAX` in Vercel if overriding the new production default of `5`.
5. **Review, merge `perf/native-speed` → `main`, and deploy to Vercel** (backwards-compatible; instant rollback safe).
6. **Free ~5 GB on Mac `/` SSD**, start Docker Desktop to run `test-backend-postgres.mjs` / `perf-baseline.mjs --dev`, and run the appended **Native Speed Plan (Phases 0–7) Tablet Verification** checklist in [`tablet-checklist.md`](tablet-checklist.md#native-speed-plan-phases-07-tablet-verification) on `SM_X510` (stopping immediately if Avast One or Google Play Protect appears).
