# Phase 2 Report — Server, Database & Boot Waterfall Fixes

**Date:** 25 November 2026  
**Branch:** `perf/native-speed`  
**Status:** Verified PASS (code, Prisma schema, TypeScript, ESLint, 102 root Vitest tests, 934 Native Vitest tests, boundary & single-copy checks). Live PostgreSQL query timings remain `UNVERIFIED` locally while Docker daemon is unavailable on low host disk; production deploy steps are listed under Owner Actions.

## What Changed (Strictly Driven by Phase 1 Findings)

### 1. Database Connection Pooling & Infrastructure (`lib/prisma.ts`, `proxy.ts`, `lib/cache-service.ts`, `prisma/`)
- **Fixed production `pg.Pool` + `PrismaClient` leak (`lib/prisma.ts`):** `globalForPrisma.pool`, `globalForPrisma.prisma`, and `globalForPrisma.prismaVersion` are now cached in all environments including `NODE_ENV === "production"`. `getApplicationPool()` returns the cached singleton directly without re-entering `getPrismaClient()`. Added `resolvePoolMax()` reading `PG_POOL_MAX` (`1..50`), defaulting to `5` in production/serverless (safe under Supabase/PgBouncer fanout) and `20` in dev/test.
- **Added 5 proven missing PostgreSQL indexes (`prisma/schema.prisma`, `prisma/migrations/20261124000000_native_speed_indexes/migration.sql`):**
  1. `Quest(userId, scheduledFor, createdAt)`
  2. `StudySession(userId, (executionContext->>'actualCivilDate')) WHERE "executionState" IS NOT NULL`
  3. `XpLedger(userId, ((metadata->>'sessionId')::int)) WHERE "reason" = 'FOCUS_SESSION' AND "metadata" ? 'sessionId'`
  4. `BlockedUser(blockedId, userId)`
  5. `SystemMessage(userId, sessionId, createdAt DESC)`
- **Excluded `/api/*` from Edge middleware (`proxy.ts`):** Updated `config.matcher` to bypass non-dev `/api/*` requests while keeping all web page routes, `/dev`, and `/api/dev` guarded.
- **Fixed global rankings Redis invalidation mismatch (`lib/cache-service.ts`):** Aligned `invalidateRankingsCache()` with `GLOBAL_RANKINGS_REDIS_KEY = "rankings:global:v2"`.
- **Collapsed achievement facts (`lib/achievement-facts.ts`):** Replaced 10 queries across 2 sequential waves + full `Friendship` transfer with a single parameterized `$queryRaw` query (retaining a 1-wave parallel Prisma fallback for mocked unit tests).

### 2. Cold-Start Import Stripping & Hot Route Optimizations (`app/api/**`, `lib/planner/**`, `lib/calendar/**`)
- **Stripped static `@google/genai` & Planner V2 AI stack from hot routes:**
  - `app/api/quests/route.ts`: dynamic `await import("@/lib/ai/scope-evaluator")` inside `POST` only when `rawSubjectNodeId` is set (`GET /api/quests` no longer parses `@google/genai`).
  - `lib/planner/v2/server/sessions-web.ts` (new): exports lean `durableSessions(): SessionService` with zero AI/OCR/PDF/research imports; adopted by `app/api/sessions/route.ts` and `app/api/quests/[id]/route.ts` with all atomic settlement/protocol invariants preserved.
- **Eliminated `to_jsonb(s)` full-history scans & added backwards-compatible lean modes:**
  - `app/api/friends/route.ts`: rewrote raw SQL to query `"executionContext"->>'actualCivilDate'` and `"executionState"` directly (hitting the partial open-session and new civil-date indexes), removed redundant `user.findUnique({ timezone })`, and added additive `?compact=1` skipping unused `selectedCompanionsForUsers`.
  - `app/api/friends/requests/route.ts`: added additive `?compact=1`.
  - `app/api/calendar/personal/route.ts` & `lib/calendar/personal-service.ts`: added additive `?eventsOnly=1` skipping `CalendarNote`, `SharedCalendar`, and `after(runCalendarSyncBatch)`, and removed redundant `user.findUniqueOrThrow({ timezone })`.
- **Parallelized sequential DB waves & added catalog cache headers:**
  - `app/api/user/stats/route.ts`, `app/api/subjects/route.ts`, `app/api/user/detailed-stats/route.ts` (4 -> 2 waves + `goal.groupBy`), `app/api/achievements/route.ts`, `app/api/quests/weekly/route.ts` (4 -> 2 waves), `app/api/system-messages/route.ts`, `lib/planner/studio/workflows.ts` (`history` + `feedbackFor` parallel).
  - Added `Cache-Control` headers to `app/api/acoustics/route.ts` (`public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400`) and `app/api/focus-backgrounds/route.ts` (`public, max-age=60, s-maxage=300, stale-while-revalidate=3600`).
- **Added consolidated `GET /api/native/home` bootstrap endpoint (`app/api/native/home/route.ts`):**
  - Single `getSession(req)` check (401 before DB queries, strict `userId` scoping, `Cache-Control: private, no-store`, generic 500 on error).
  - Reuses existing domain helpers in 1–2 parallel DB waves to return all 15 typed Home fields (`today`, `stats`, `schedule`, `questsToday`, `questsAll`, `goals`, `todayEvents`, `summary`, `subjects`, `weeklyQuest`, `friends`, `friendRequests`, `party`, `briefing`, `insights`) matching `homeBootstrapSchema`.

### 3. Native Auth Persistence, Electron IPC Dedupe & Compact Reads (`native/`)
- **Persisted encrypted `accessToken` + `accessExpiresAt` in the existing secure vault (`native/packages/backend/src/token-session.mjs`):** Warm/short-gap (<15 min) restarts skip the blocking `POST /api/auth/native/token` RTT #1 while staying 100% backwards-compatible with legacy vaults and wiping both tokens on sign-out/`session_ended`.
- **Eliminated Electron double `/api/auth/native/session` IPC (`native/apps/sylf/src/shell/backend.ts`, `native/packages/backend/src/gateway.ts`):** `readHostSession()` passes `{ initialSession }` once into `createHostGateway()`.
- **Wired compact read flags & `reads.homeBootstrap` (`native/packages/backend/src/{reads,contracts}.ts`):** `reads.friends` and `reads.friendRequests` pass `?compact=1`; `reads.calendar` supports `{ eventsOnly }`; added `homeBootstrapSchema` and `reads.homeBootstrap(signal)` (to be consumed by Home in Phase 4).

## Verification Results

| Check | Scope | Result |
| --- | --- | --- |
| `npx prisma validate` | `prisma/schema.prisma` | PASS |
| Root `npx tsc --noEmit` | Full web/server repo | PASS (0 errors) |
| Root `npx vitest run` | 10 suites (`phase2-db-infra`, `phase2-native-speed-routes`, `middleware`, `session-route`, `s4-settle-guard`, `quest-completion-atomicity`, `personal-api`, `system-achievements-api`, `achievements-claim`, `s3-social-authz`) | PASS (102/102 tests) |
| Root `npx eslint` | 26 changed/new TS files | PASS (0 errors, 0 warnings) |
| Native `npm run typecheck` | `native/` + desktop | PASS (0 errors) |
| Native `npm run test` | Full Native suite | PASS (79/79 files, 934 passed, 1 skipped) |
| Native `npm run check:boundaries` | 562 native source files | PASS (0 violations) |
| Native `npm run check:single-copy` | Native workspace | PASS (0 failures) |
| Native `npx eslint` | 9 changed/new files | PASS (0 errors, 0 warnings) |

## Owner Actions Prepared (Not Applied to Production)
1. Pre-create the 5 indexes with `CREATE INDEX CONCURRENTLY IF NOT EXISTS` before `npx prisma migrate deploy` (exact SQL recorded in Final Report).
2. Pin Vercel Function Region (`vercel.json` `"regions": ["<supabase-region>"]`) to match the production Supabase PostgreSQL region.
3. Optional: set `PG_POOL_MAX` env var in Vercel if overriding the new serverless default of `5`.
