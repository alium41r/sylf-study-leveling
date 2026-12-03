# Web Speed Phase 0–1 — Server, API, Database & Security Audit

**Date:** 3 December 2026  
**Target Repo / Branch:** `/Users/aliumair/Desktop/sylf` (`perf/web-speed`, branched from `main` `37b7747`)  
**Reference Worktree (Read-Only):** `/Users/aliumair/.gemini/antigravity/worktrees/sylf/perf_native_speed`  
**Scope:** Static code, Prisma schema/migrations, import graph, mount request waterfall, and `vibe-security` audit across `app/api/**`, `lib/**`, `prisma/**`, `proxy.ts`, and major web pages.

---

## Executive Summary

1. **None of Native Phase 2's server/DB/infra fixes are on `main` (`37b7747`) yet.** Every authenticated request and hot API route on `main` still pays the `lib/prisma.ts` production `pg.Pool`/`PrismaClient` leak, the Edge `proxy.ts` hop on `/api/*`, 5 missing PostgreSQL indexes (most critically `Quest(userId, scheduledFor, createdAt)` and the partial expression indexes on `StudySession` and `XpLedger`), `to_jsonb(s)` full-history `StudySession` scans in `GET /api/friends`, static `@google/genai` + Planner V2 AI/OCR/PDF imports in hot timer/quest routes, and sequential DB waves across `user/stats`, `subjects`, `detailed-stats`, `achievements`, `quests/weekly`, and `calendar/personal`.
2. **Additional Web-only API & DB hotspots exist outside Native Phase 2:**
   - `GET /api/currency/stats` (`app/api/currency/stats/route.ts:14-47`) runs 3 sequential queries and loads **every** `SylphLedger` and `HpLedger` row into Node memory just to compute sums.
   - `GET /api/shop` (`app/api/shop/route.ts:20-43`) awaits `cachedWithRedis("shop:db-items", ...)` sequentially before `Promise.all` and **discards `dbItems`** (returning `CATALOG_ITEMS` on line 80).
   - `GET /api/calendar/month` (`app/api/calendar/month/route.ts:42` + `lib/study-schedule-service.ts:258-364`) sequentially runs `HpPenaltyService.reconcileDailyHpPenalty(userId)` and `user.findUnique` before its 4-way month fetch.
   - `GET /api/conversations` (`app/api/conversations/route.ts:40,89`) and `GET /api/conversations/[id]` (`app/api/conversations/[id]/route.ts:56,128`) always select and serialize full `characterConfig` JSON for every participant, and `PATCH /api/conversations/[id]` (`lines 245-275`) executes an N+1 loop of `upsert` + `user.findUnique` + `systemMessage.create`.
   - `GET /api/user/rankings` (`app/api/user/rankings/route.ts:25-31`) runs `getCachedGlobalRankings()` (which loads the entire `User` table) sequentially before `friendship.findMany`, on top of the `"rankings:global"` vs `"rankings:global:v2"` invalidation bug in `lib/cache-service.ts:28,124`.
   - `GET /api/planner/capabilities` (`app/api/planner/capabilities/route.ts:4`) and `GET /api/planner/studio?readiness=1` (`app/api/planner/studio/route.ts:5`) eagerly import heavy Planner V2 / Studio AI & PDF/OCR modules even for simple readiness/capability reads.
   - Most private API routes omit `Cache-Control: private, no-store`, and several `[id]` routes (`quests/[id]`, `goals/[id]`, `conversations/[id]`, `conversations/[id]/messages`) pass unvalidated `parseInt(id)` (`NaN` → 500) or unvalidated `ids` arrays into Prisma.
3. **Web mount waterfalls are 2-wave gated by `AuthProvider`:** Every protected web route waits for `AuthProvider` (`GET /api/user/stats`) before mounting/firing page data AND global agents (`Sidebar` `/api/notifications`, `SessionInviteToast` `/api/invites`, `CalendarReminderAgent` `/api/calendar/reminders`, plus page fetches). On `/dashboard`, this produces **11 HTTP requests across 2 sequential RTT waves** (`user/stats` + `heartbeat` + `acoustics` → `notifications`, `invites`, `calendar/reminders`, `quests/weekly`, `quests`, `friends`, `system-messages`, `insights`).

---

## 1. Native Phase 2 Parity Checklist (`main` `37b7747` vs `perf_native_speed`)

All items below exist in `/Users/aliumair/.gemini/antigravity/worktrees/sylf/perf_native_speed` and are **missing from `main` (`37b7747`)**.

| # | Target File | Exact Change on `perf_native_speed` vs `main` | Invariants to Preserve |
| --- | --- | --- | --- |
| **N1** | `lib/prisma.ts` | Cache `globalForPrisma.pool`, `globalForPrisma.prisma`, and `globalForPrisma.prismaVersion` in **all** environments including `NODE_ENV === "production"` (`lines 111-129` vs `main:88-99` which only cached in dev). Have `getApplicationPool()` return `applicationPool ?? globalForPrisma.pool` immediately without re-entering `getPrismaClient()` (`lines 46-55` vs `main:25-30`). Add `resolvePoolMax()` (`lines 24-43`) reading `PG_POOL_MAX` (`1..50`), defaulting to `5` in production and `20` in dev/test (vs `main:70` hardcoded `20`). | Keep `SCHEMA_BUILD_VERSION = 44`, `options: "-c statement_timeout=30000"`, dev `require.cache` busting, and `pool.on("error")`. |
| **N2** | `proxy.ts` | Exclude `/api/*` (except `/api/dev` and `/api/dev/:path*`) from the Edge middleware `matcher` (`perf_native_speed:154-156`: `"/((?!_next/static\|_next/image\|favicon.ico\|.*\\.(?:svg\|png\|jpg\|jpeg\|gif\|webp\|ico\|woff\|woff2)$\|api/\|api$).*)"`, plus explicit `"/api/dev"`, `"/api/dev/:path*"`) vs `main:154` which only skipped `api/auth`. | Keep `/dev` and `/api/dev` blocked in production (`404`); all API routes continue enforcing auth via `getSession()`. |
| **N3** | `prisma/schema.prisma` & `prisma/migrations/20261124000000_native_speed_indexes/migration.sql` | Add 5 additive PostgreSQL indexes (`schema.prisma:424,854,893` + raw SQL partial/expression indexes in migration):<br>1. `Quest_userId_scheduledFor_createdAt_idx` on `"Quest"("userId", "scheduledFor", "createdAt")`<br>2. `StudySession_userId_actualCivilDate_idx` on `"StudySession"("userId", ("executionContext" ->> 'actualCivilDate')) WHERE "executionState" IS NOT NULL`<br>3. `XpLedger_userId_focus_sessionId_idx` on `"XpLedger"("userId", ((metadata ->> 'sessionId')::int)) WHERE "reason" = 'FOCUS_SESSION' AND "metadata" ? 'sessionId'`<br>4. `BlockedUser_blockedId_userId_idx` on `"BlockedUser"("blockedId", "userId")`<br>5. `SystemMessage_userId_sessionId_createdAt_idx` on `"SystemMessage"("userId", "sessionId", "createdAt" DESC)` | Schema changes require `npx prisma generate` and preserving existing SQL triggers/policies/partial indexes (`Do not use db push`). On live production DBs, pre-create with `CREATE INDEX CONCURRENTLY IF NOT EXISTS` before `prisma migrate deploy`. |
| **N4** | `lib/cache-service.ts` | Export `GLOBAL_RANKINGS_REDIS_KEY = "rankings:global:v2"` (`line 20`) and pass it to both `cachedWithRedis(...)` (`line 30`) and `invalidateRedisKeys(GLOBAL_RANKINGS_REDIS_KEY)` (`line 126` vs `main:124` which passed `"rankings:global"` and never invalidated `"rankings:global:v2"`). | Keep `revalidateTag("global-rankings", "max")` and `unstable_cache` tags. |
| **N5** | `lib/achievement-facts.ts` | Replace 10 queries across 2 sequential waves (`user.findUnique` → `Promise.all` of 9 queries including full `friendship.findMany` transfer, `main:10-63`) with a single parameterized `$queryRaw` aggregation across `"User"`, `"Quest"`, `"Friendship"`, `"StudySession"`, `"Subject"`, `"PlannerPlan"`, `"FocusSessionMember"`, `"UserFocusBackground"`, `"UserInventory"`, `"SylphLedger"` (`lines 29-105`), retaining a 1-wave `Promise.all` Prisma fallback (`lines 108-185`) when `client.$queryRaw` is absent in unit tests. | Keep exact predicate parity for `studyMinutes`, `friends` (distinct non-self), `sessions`, `partySessions`, `items`, `sylphSpent`, and `null` return when user does not exist. |
| **N6** | `lib/planner/v2/server/sessions-web.ts` (new), `app/api/sessions/route.ts`, `app/api/quests/[id]/route.ts` | Extract `durableSessions(): SessionService` into `lib/planner/v2/server/sessions-web.ts` importing only `getApplicationPool`, `PlannerDatabase`, and `SessionService` (zero AI/LLM/OCR/PDF/research imports). Replace `durablePlanner().sessions.*` in `app/api/sessions/route.ts:7,79,131,138,190,226` and `app/api/quests/[id]/route.ts:12,94` with `durableSessions().*`. | Preserve all `SessionService` protocol v2 transitions, legacy settlement RPCs, `expectedExecutionVersion`, and `DurablePlannerError` mapping. |
| **N7** | `app/api/quests/route.ts` | Remove static top-level `import { calculateSemanticScopeWeight, evaluateSyllabusScopeWithAI } from "@/lib/ai/scope-evaluator"` (`main:12`, which pulled `@google/genai` into `GET /api/quests`) and replace with dynamic `await import("@/lib/ai/scope-evaluator")` inside `POST` only when `rawSubjectNodeId` is present (`perf_native_speed:259-260`). | Preserve quota reservation/refund (`reserveQuota`/`releaseQuota`) on scope evaluation in `POST`. |
| **N8** | `app/api/friends/route.ts` & `app/api/friends/requests/route.ts` | In `friends/route.ts`: replace `prisma.user.findUnique({ timezone })` with `getUserTimezone(userId)` inside `Promise.all` (`lines 41-48` vs `main:35-40`); eliminate both `to_jsonb(s)` full-history scans in raw SQL (`lines 62-89` vs `main:61-81`) using direct `"executionState"` and `"executionContext"->>'actualCivilDate'` predicates so partial & civil-date indexes apply; add additive `?compact=1` skipping `characterConfig` and `selectedCompanionsForUsers` (`lines 15,30,91-93`). Same additive `?compact=1` in `friends/requests/route.ts:19,38,46-48`. | Keep non-compact default response identical for existing web callers until updated; keep `BlockedUser` bidirectional filtering. |
| **N9** | `app/api/calendar/personal/route.ts` & `lib/calendar/personal-service.ts` | In `personal/route.ts:64-84` & `personal-service.ts:52-85`: replace `user.findUniqueOrThrow({ timezone })` with `options?.timezone` or `getUserTimezone(userId)`; add `?eventsOnly=1` / `{ eventsOnly: true }` skipping `CalendarNote`, `SharedCalendar`, and `after(runCalendarSyncBatch)` on lightweight views. | Keep default full calendar GET behavior and `after(runCalendarSyncBatch)` when `eventsOnly` is absent. |
| **N10** | `app/api/user/stats/route.ts` | Prime timezone via `getUserTimezone(session.userId)` (populated by `getSession`), then fetch `user.findUnique` and `readTodaySessions(primedTimezone)` in parallel (`Promise.all`, `lines 20-90` vs `main:22-99` sequential), re-querying only if DB timezone differs. | Preserve admin bootstrap check, `expireSessionCookie` on 401, `toCompactUserMediaUrl`, and exact `todayStudySeconds`/`activeTime` math. |
| **N11** | `app/api/subjects/route.ts` | Replace `prisma.user.findUnique({ timezone })` with `getUserTimezone(userId)` (`line 26` vs `main:25-29`) and run `subject.findMany` + `studySession.groupBy` (`totals=1`) in a single `Promise.all` (`lines 36-90` vs `main:35-75` sequential). | Preserve `activeSubjectWhere(userId)` and legacy `durationSeconds = 0` fallback in `totals`. |
| **N12** | `app/api/user/detailed-stats/route.ts` | Collapse 4 sequential waves to 1 parallel wave (`Promise.all([user.findUnique, studySession.findMany, quest.findMany/resolve, quest.groupBy, goal.findMany/resolve, goal.groupBy])`, `lines 24-85` vs `main:24-182` where `user` ran first and `quest.groupBy` ran at line 158 after `Promise.all`, and `goal.findMany` transferred all rows even for `summary=true`). | Preserve `summary=true` contract and `Cache-Control: private, max-age=15, stale-while-revalidate=30`. |
| **N13** | `app/api/achievements/route.ts`, `app/api/quests/weekly/route.ts`, `app/api/system-messages/route.ts` | - `achievements/route.ts:9-15`: run `readAchievementFacts(userId)` and `userAchievement.findMany` in `Promise.all`.<br>- `quests/weekly/route.ts:24-60`: use `getUserTimezone(userId)` + `Promise.all([user, studySession.aggregate, inventoryItem.findFirst])` (4 sequential waves → 1 parallel wave when timezone matches).<br>- `system-messages/route.ts:55-64`: run `systemMessage.findMany` and `systemMessage.count` in `Promise.all`. | Preserve `unreadCount`, `weeklyTargetMinutes` tenacity scaling, and achievement claim atomicity. |
| **N14** | `app/api/acoustics/route.ts` & `app/api/focus-backgrounds/route.ts` | - `acoustics/route.ts:32-50`: add `Cache-Control: public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400`.<br>- `focus-backgrounds/route.ts:59`: widen `Cache-Control` to `public, max-age=60, s-maxage=300, stale-while-revalidate=3600`. | Catalog routes contain zero per-user data. |
| **N15** | `lib/planner/studio/workflows.ts` | Run `history(userId)` and `feedbackFor(userId)` in `Promise.all` inside `loadState()` (`perf_native_speed:983-986` vs `main:986-988` sequential). | Keep `StudioState` shape identical. |
| **N16** | `app/api/native/home/route.ts` (new) | Consolidated `GET /api/native/home` bootstrap endpoint: 1 `getSession(req)`, 1 parallel `Promise.all` wave of 16 reads + optional wave 2 friend aggregates (2 raw SQL queries), returning 15 fields (`today`, `stats`, `schedule`, `questsToday`, `questsAll`, `goals`, `todayEvents`, `summary`, `subjects`, `weeklyQuest`, `friends`, `friendRequests`, `party`, `briefing`, `insights`) with `Cache-Control: private, no-store`. | Strictly userId-scoped, exact domain math parity with individual routes, zero HP mutation on read. |

*(Note: `perf_native_speed` also adds `lib/account-capability.ts` for mobile/web account action abstraction; not a server/DB perf fix, though worth noting if shared client code is synced.)*

---

## 2. Ranked Findings — Remaining Web-Facing API, DB & Security Audit

### P0 — Critical Latency, Scalability, Pool Exhaustion & Security Bugs

1. **[P0-1] Production `pg.Pool` + `PrismaClient` Leak & Unpinned Pool Max (`lib/prisma.ts:25-30,68-99`)**
   - **Impact:** In `NODE_ENV === "production"`, `globalForPrisma.pool` and `globalForPrisma.prisma` are never cached (`lines 88-99`), and `getApplicationPool()` calls `getPrismaClient()` every time (`line 26`), allocating a fresh `Pool({ max: 20 })` + `PrismaClient` per call in Planner V2 (`lib/planner/v2/server/web.ts`), Studio (`lib/planner/studio/snapshot.ts:85`), and durable sessions. Causes cold TCP/TLS/PgBouncer handshakes and risks connection exhaustion under concurrent web bursts.
   - **Fix:** Port Native Phase 2 fix **N1** (`lib/prisma.ts` singleton caching in all envs + `PG_POOL_MAX` defaulting to `5` in prod).

2. **[P0-2] 5 Missing PostgreSQL Indexes + Full-History `to_jsonb(s)` Scans (`prisma/schema.prisma`, `app/api/friends/route.ts:61-81`)**
   - **Impact:** `Quest` daily/month lookups (`userId, scheduledFor`), V2 `StudySession` `actualCivilDate` queries (`stats`, `quests`, `subjects`, `friends`), `XpLedger` session receipts (`sessions?receipt=1`), `BlockedUser` reverse lookups (`blockedId, userId`), and `SystemMessage` thread/notification reads (`userId, sessionId, createdAt DESC`) all lack composite/partial indexes on `main`. Worse, `GET /api/friends` (`app/api/friends/route.ts:61-81`) uses `to_jsonb(s)` in two SQL queries, forcing sequential scans across every user's historical `StudySession` rows.
   - **Fix:** Port Native Phase 2 fixes **N3** + **N8** (`20261124000000_native_speed_indexes` + direct column SQL in `friends/route.ts`).
   - **Additional Index Opportunity (Web):** `ConversationParticipant` has `@@unique([userId, conversationId])` and `@@index([conversationId, userId])` (`prisma/schema.prisma:929-930`) — `userId` is leading in the unique index so `GET /api/conversations` (`where: { userId }`) is covered, and `Message` has `@@index([conversationId, createdAt(sort: Asc)])` (`line 942`) which supports `id` or `createdAt` ordering, though `GET /api/conversations/[id]` (`orderBy: { id: "desc" }`) and `GET /api/conversations/[id]/messages` (`where: { conversationId, id: { gt } } orderBy: { id: "asc" }`) benefit from `@@index([conversationId, id])` or rely on PK + filter.

3. **[P0-3] Edge `proxy.ts` Overhead on All Non-Auth `/api/*` Requests (`proxy.ts:154`)**
   - **Impact:** `proxy.ts:154` only excludes `api/auth`, so every `/api/user/stats`, `/api/quests`, `/api/friends`, `/api/sessions`, etc. runs Edge `jwtVerify` in `proxy.ts` (`lines 81-138`) even though `proxy.ts` performs zero API authorization (returns `NextResponse.next()` at line 138).
   - **Fix:** Port Native Phase 2 fix **N2** (exclude `api/` except `/api/dev` in `proxy.ts` `matcher`).

4. **[P0-4] `GET /api/user/rankings` Full-Table Scan + Broken Redis Cache Invalidation (`app/api/user/rankings/route.ts:25-31`, `lib/cache-service.ts:24-43,124`)**
   - **Impact:**
     - `lib/cache-service.ts:29-42` loads **every row of `User`** plus privacy and completed-quest counts into Node/Redis, and `invalidateRankingsCache()` (`line 124`) invalidates `"rankings:global"` instead of `"rankings:global:v2"` (`line 28`) — stale leaderboards persist up to 5 minutes after XP/quest completions.
     - `app/api/user/rankings/route.ts:25-31` awaits `getCachedGlobalRankings()` sequentially before `prisma.friendship.findMany()` (should be `Promise.all`).
   - **Fix:** Port **N4** (`GLOBAL_RANKINGS_REDIS_KEY`), parallelize `getCachedGlobalRankings()` + `friendship.findMany()` in `rankings/route.ts`, and in Phase 2/3 move global top-50/sort ranking to SQL / bounded Redis sorted sets rather than loading unbounded `User` rows into JS.

---

### P1 — High Impact: Cold-Start Bloat, Sequential DB Waves & Over-Fetching

5. **[P1-1] Static `@google/genai` + Planner V2 AI/OCR/PDF Imports on Hot Routes (`app/api/quests/route.ts:12`, `app/api/quests/[id]/route.ts:12`, `app/api/sessions/route.ts:7`, `app/api/planner/capabilities/route.ts:4`, `app/api/planner/studio/route.ts:5`)**
   - **Evidence:**
     - `app/api/quests/route.ts:12` statically imports `scope-evaluator.ts` (`@google/genai`) even on `GET /api/quests`.
     - `app/api/sessions/route.ts:7` and `app/api/quests/[id]/route.ts:12` statically import `lib/planner/v2/server/web.ts`, which statically imports `ResearchService` (`lib/planner/v2/server/research.ts:5-16`), pulling PDF indexing (`pdf-runtime` / `pdfjs-dist`), OCR (`ocr.ts`), and provider dispatchers into every timer tick/checkpoint/quest completion cold start.
     - `app/api/planner/capabilities/route.ts:4` statically imports `studentWorkspaceEnabled` from `lib/planner/v2/server/student-workspace.ts`, which also statically imports `ResearchService` (`line 18`) and `GenerationService` (`line 12`), making a simple capability check pay the full Planner V2 cold-start module graph.
     - `app/api/planner/studio/route.ts:5` statically imports `workflows.ts` (which pulls `gateway.ts`, `research.ts`, `telemetry-runtime`), so even `GET /api/planner/studio?readiness=1` (`line 54`) loads the full Studio AI stack.
   - **Fix:** Port **N6** & **N7** (`sessions-web.ts` + dynamic `import()` in `quests/route.ts`); additionally extract `studentWorkspaceEnabled()` into a pure config helper (e.g., `lib/planner/v2/server/config.ts`) for `planner/capabilities/route.ts`, and lazy-import `workflows.ts` inside `planner/studio/route.ts` after checking `readiness=1`.

6. **[P1-2] `GET /api/currency/stats` Sequential Reads + Unbounded Ledger Table Transfers (`app/api/currency/stats/route.ts:14-47`)**
   - **Evidence:** Executes 3 **sequential** queries (`prisma.sylphLedger.findMany` → `prisma.hpLedger.findMany` → `prisma.user.findUnique`) and streams **all** `SylphLedger` and `HpLedger` rows to Node just to sum `amount > 0` / `amount < 0` in JS (`lines 22-42`).
   - **Impact:** O(N) memory/network growth with user lifetime ledger size + 3× DB RTT on `/settings/collection`.
   - **Fix:** Replace with a single `Promise.all` of SQL `SUM(CASE WHEN amount > 0 ...)` aggregates (or 2 `aggregate()` calls per table + `user.findUnique`) + `Cache-Control: private, no-store`.

7. **[P1-3] `GET /api/shop` Dead Redis/DB Query + Sequential Fetch (`app/api/shop/route.ts:20-76`)**
   - **Evidence:** `line 20` awaits `cachedWithRedis("shop:db-items", 300, () => prisma.item.findMany(...))` sequentially **before** `Promise.all([userInventory, userStats])` (`lines 49-73`), and **`dbItems` is never referenced anywhere in the response** (`line 80` returns static `CATALOG_ITEMS`). Also `ShopScreen.tsx:150` mounts `fetchCachedJSON("/api/shop")` after `AuthProvider`, paying this penalty on `/shop`.
   - **Fix:** Remove the unused `dbItems` query (or wire it only if DB catalog is actually intended) so authed `/api/shop` immediately runs the 2-way `Promise.all([userInventory, userStats])` with `Cache-Control: private, no-store` (or `Vary: Cookie`).

8. **[P1-4] `GET /api/calendar/month` Sequential HP Penalty + User Query (`app/api/calendar/month/route.ts:40-49`, `lib/study-schedule-service.ts:258-364`)**
   - **Evidence:** On every `/calendar` month load (and every month swipe!), `calendar/month/route.ts:42` awaits `HpPenaltyService.reconcileDailyHpPenalty(userId)` sequentially before `StudyScheduleService.getMonthCalendarData(userId, year, month)`, which itself awaits `prisma.user.findUnique` (`line 258`) sequentially before its 4-way `Promise.all`. Also `useCalendarWorkspace.ts:69-78` fires `/api/calendar/month` for every month touched by a week/month grid in parallel with `/api/calendar/personal`.
   - **Fix:** Skip/throttle `reconcileDailyHpPenalty` on read or run it at most once per local day (reusing `lastDailyPenaltyEvaluatedDate` or `after()`), and parallelize/prime the user schedule lookup in `getMonthCalendarData` using `getUserTimezone` / single read.

9. **[P1-5] Sequential DB Waves Across Hot Web Routes (Beyond Native Phase 2)**
   - `app/api/achievements/route.ts:25-31` + `lib/achievement-facts.ts:10-63`: 12 queries / 4 sequential waves (port **N5** + **N13**).
   - `app/api/user/stats/route.ts:22-99`: 3 sequential waves (port **N10**).
   - `app/api/user/detailed-stats/route.ts:24-160`: 4 sequential waves (port **N12**).
   - `app/api/quests/weekly/route.ts:23-75`: 4 sequential waves (port **N13**).
   - `app/api/subjects/route.ts:25-75`: 3–4 sequential waves + redundant `user.findUnique({ timezone })` (port **N11**).
   - `app/api/system-messages/route.ts:55-64`: sequential `count` after `findMany` (port **N13**).
   - `app/api/notifications/route.ts:41-67`: sequential `getDbNotificationPreferences(userId)` before `prisma.systemMessage.findMany` (run in `Promise.all`!).
   - `app/api/profile/stats/route.ts:15-35`: 3 sequential queries (`user.findUnique` → `quest.count` → `userAchievement.count`; collapse to `Promise.all`).
   - `app/api/invites/route.ts:22-41` (`GET`: `updateMany` then `findMany`; `POST` lines 73-108: 3 sequential queries `friendship.findFirst` → `sessionInvite.findFirst` → `subject.findFirst`).
   - `app/api/users/search/route.ts:25-44`: sequential `friendship.findMany` → `BlockedUser` query → `user.findMany` (first two run cleanly in `Promise.all`).
   - `app/api/user/sessions/route.ts:25-56`: 4 sequential ops (`user.findUnique({ timezone })` → `authSession.updateMany` → `pruneAuthSessions` → `authSession.findMany`); replace `user.findUnique` with `getUserTimezone(userId)` and parallelize update + prune.
   - `app/api/calendar/connections/route.ts:59-94`: sequential `calendarConnection.findMany` → `externalCalendarMutation.findMany` (parallelize via `Promise.all`).
   - `app/api/conversations/[id]/route.ts:245-275`: **N+1 loop** in `PATCH` (`addMemberIds`) calling `conversationParticipant.upsert`, `prisma.user.findUnique({ where: { id: userId } })` inside the loop on every iteration, and `systemMessage.create` sequentially! Fetch `adder` once and batch `createMany({ skipDuplicates: true })`!
   - `lib/planner/studio/workflows.ts:986-988` & `lib/planner/studio/snapshot.ts:110-132`: `POST /api/planner/studio` mutates then calls `loadState(userId, { sync: false })` (`app/api/planner/studio/route.ts:66-75`), which executes `compileContext` (3 sequential header queries `user` → `loadSpace` → `PlanVersion` + 9-way `Promise.all` fetching up to 2,000 `StudySession`s) + `history` + `feedbackFor` sequentially! Port **N15** and parallelize `compileContext` header queries (`loadSpace` + `PlanVersion` + `user`).

10. **[P1-6] Over-Fetching & Unused Companion / Avatar / Config Payloads**
    - **Base64 `avatarUrl`/`bannerUrl` DB transfer before compaction:** `app/api/user/stats/route.ts:32-33,126-127`, `app/api/conversations/route.ts:37,86`, `app/api/conversations/[id]/route.ts:52,58,77,124,130,143`, and `app/api/conversations/[id]/messages/route.ts:15,64` select the full `avatarUrl`/`bannerUrl` column (15–150 KB base64 `data:image/...` strings for uploaded images) from PostgreSQL on every request, compute SHA-1, and discard the string for `/api/media/...` (`lib/user-media.ts:34-49`). Only `app/api/media/...` actually needs the raw data bytes! Future optimization: store a lightweight `avatarVersion` / `mediaHash` or `CASE WHEN length("avatarUrl") > 1024 ...` in SQL so list/stats endpoints never transfer 150 KB blobs over Postgres wire.
    - **`characterConfig` + `selectedCompanionsForUsers` over-fetch in Social & Stats:**
      - `app/api/user/stats/route.ts:42` always returns `characterConfig` (up to ~64 KB JSON) and `socialLinks` on every `AuthProvider` boot/refresh, even though only Locker/Profile/Dashboard companion uses it.
      - `app/api/friends/route.ts:90` and `app/api/friends/requests/route.ts:45` always run `selectedCompanionsForUsers` (`User` + `BlockedUser` + `PixelCreation`), even when `/dashboard` (`useDashboardData.ts:126`) never renders friend companions! Passing `?compact=1` from `/dashboard` (and `SocialScreen` if companions are fetched lazily) eliminates both queries + `characterConfig` payload.
      - `app/api/conversations/route.ts:40,89` selects and returns `characterConfig` for every participant of every conversation, even though the conversation list (`SocialScreen.tsx`) only displays `avatarUrl`/`activeAvatar`/`activeFrame`.
    - **`GET /api/user/focus-backgrounds` N× Supabase HTTP calls (`app/api/user/focus-backgrounds/route.ts:44-70`):** Calls `getUserBackgroundSignedUrl` up to 10 times per GET even when clients can consume `/api/user/focus-backgrounds/[id]/image`.

---

### P2 — Medium Impact: Cache-Control Hygiene & Minor Query/Runtime Cleanups

11. **[P2-1] Missing `Cache-Control` Headers Across Public & Private Routes**
    - **Public / Catalog routes:**
      - `app/api/acoustics/route.ts:202-207`: `Cache-Control` completely missing (`force-dynamic` behavior). Port **N14** (`public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400`).
      - `app/api/focus-backgrounds/route.ts:59`: `s-maxage=60, stale-while-revalidate=120` — widen per **N14** (`max-age=60, s-maxage=300, stale-while-revalidate=3600`).
    - **Private authenticated routes missing `Cache-Control: private, no-store`** (risking shared/browser/CDN heuristic caching or missing explicit `no-store`):
      - `app/api/user/stats/route.ts`, `app/api/quests/route.ts`, `app/api/quests/[id]/route.ts`, `app/api/quests/weekly/route.ts`, `app/api/goals/route.ts`, `app/api/goals/[id]/route.ts`, `app/api/subjects/route.ts`, `app/api/subjects/[id]/route.ts`, `app/api/friends/route.ts`, `app/api/friends/requests/route.ts`, `app/api/conversations/[id]/route.ts`, `app/api/conversations/[id]/messages/route.ts`, `app/api/focus-party/route.ts`, `app/api/notifications/route.ts`, `app/api/notifications/preferences/route.ts`, `app/api/invites/route.ts`, `app/api/insights/route.ts`, `app/api/shop/route.ts`, `app/api/inventory/route.ts`, `app/api/cosmetics/route.ts`, `app/api/currency/stats/route.ts`, `app/api/achievements/route.ts`, `app/api/skills/route.ts`, `app/api/user/rankings/route.ts`, `app/api/user/study-schedule/route.ts`, `app/api/user/sessions/route.ts`, `app/api/user/privacy/route.ts`, `app/api/ai-usage/route.ts`, `app/api/ai-costs/route.ts`, `app/api/calendar/month/route.ts`, `app/api/system-messages/route.ts`.

12. **[P2-2] Unnecessary `user.findUnique` / `tx.user.update` Side Effects**
    - `app/api/user/heartbeat/route.ts:43-46`: Writes `lastSeenAt` on every 60s beat (expected), and `app/api/waitlist/route.ts:46-53` spawns a module-level `setInterval(..., 5 * 60 * 1000)` even in serverless/test imports.
    - `app/api/cosmetics/route.ts:87-91`: `POST /api/cosmetics` runs `prisma.user.update({ where: { id: session.userId }, data: updateData })` without a `select` clause, fetching and returning **every column on `User`** (including `characterConfig`, `avatarUrl`, `bannerUrl`, `notificationPreferences`, etc., stripping only `password` in JS!). Replace with explicit `select`.
    - `app/api/user/account/route.ts:133-136` & `app/api/user/onboarding/route.ts:242-245`: `tx.user.update` omits `select`, loading full `User` rows including large `characterConfig`/`avatarUrl`/`bannerUrl` blobs (and `account/route.ts:181` + `onboarding/route.ts:293` return uncompacted `avatarUrl` instead of `toCompactUserMediaUrl`).

---

### Security & Authorization Findings (`vibe-security` Audit)

Applied `vibe-security` rules (Auth via `getSession`, Prisma explicit `userId` scoping, IDOR checks, mass assignment, input validation, rate limiting, raw SQL parameterization):

1. **[Medium — Security/Validation] Missing `receiverId` Integer Validation & Missing Block Check in `POST /api/invites` (`app/api/invites/route.ts:63-118`)**
   - **Vulnerability:** `receiverId` is only checked for truthiness (`if (!receiverId)`), not `Number.isSafeInteger(receiverId) && receiverId > 0`, and `POST` checks `friendship` (`lines 73-80`) without checking `areUsersBlocked(userId, receiverId)` (if a stale friendship existed or race occurs) and checks `subjectId` with `Number(subjectId)` without `Number.isSafeInteger` validation (`line 102`).
   - **Recommended Fix:** Validate `receiverId` and optional `subjectId` with Zod (`z.number().int().positive()`), and reject if `areUsersBlocked(userId, receiverId, { failClosed: true })`.

2. **[Medium — Security/Availability] Unvalidated `parseInt(id)` Passing `NaN` to Prisma in Dynamic `[id]` Routes (`app/api/quests/[id]/route.ts:42,88,101,108,332`, `app/api/goals/[id]/route.ts:40,83,115,141`, `app/api/conversations/[id]/route.ts:24,171`, `app/api/conversations/[id]/messages/route.ts:36,92`, `app/api/invites/[id]/route.ts:21`, `app/api/friends/requests/[id]/route.ts:21`)**
   - **Vulnerability:** Calling `parseInt(id)` without checking `Number.isSafeInteger(n) && n > 0` sends `id: NaN` to Prisma on malformed path segments (e.g., `/api/quests/abc`), causing unhandled Prisma validation exceptions (`500 Internal Server Error`) and log noise. In `conversations/[id]/route.ts:33`, `parseInt(beforeParam)` has the same defect.
   - **Recommended Fix:** Use a strict positive-int parser (`/^\d+$/` + `Number.isSafeInteger(n) && n > 0`) returning `400 Bad Request` cleanly.

3. **[Medium — Security/Enumeration] Unauthenticated Username Enumeration Without Rate Limit (`app/api/auth/check-username/route.ts:5-69`)**
   - **Vulnerability:** `GET /api/auth/check-username?username=...` is unauthenticated (`getSession` is optional) and has **zero rate limiting**, allowing automated enumeration of registered usernames.
   - **Recommended Fix:** Apply per-IP sliding-window `rateLimit` (`lib/rate-limit.ts`) matching `login`/`forgot-password`.

4. **[Low — Security/Input Validation] Unvalidated Array Elements & Unbounded `body` in `PATCH /api/system-messages`, `DELETE /api/goals`, `POST /api/friends/block`, `POST /api/friends/remove`**
   - `app/api/system-messages/route.ts:98-105`: `body.messageIds` checks `Array.isArray` only — should validate `z.array(z.number().int().positive()).max(200)` to prevent malformed element types (500) or huge `IN (...)` queries.
   - `app/api/goals/route.ts:139`: `DELETE` checks `Array.isArray(ids)` only — should validate `z.array(z.number().int().positive()).max(100)`.
   - `app/api/friends/block/route.ts:21-28,73-80` & `app/api/friends/remove/route.ts:21-28`: check `typeof targetUserId !== "number"` only (allows `NaN`, floats, negative numbers, `0` via `||` fallback if `0` wasn't caught) — enforce `Number.isSafeInteger(targetUserId) && targetUserId > 0`.
   - `app/api/shop/purchase/route.ts:33-46` and `app/api/skills/unlock/route.ts:75-83`: use `$queryRawUnsafe`/`$executeRawUnsafe` with positional `$1..$4` parameters (safe from SQL injection today, but should be migrated to tagged `$queryRaw` / `$executeRaw` per `vibe-security` policy to eliminate `*Unsafe` lint/audit exceptions).

5. **[Low — Security/Defense-in-Depth] `POST /api/user/account/delete` & `POST /api/user/reset-progress` Should Rate-Limit Unverified Password Attempts**
   - `app/api/user/account/delete/route.ts:30-37` and `app/api/user/reset-progress/route.ts:34-41` verify `bcrypt.compare(password, user.password)` for unverified accounts without per-user `rateLimit(...)` (unlike the OTP `checkSecurityCode` path or `email-change` in `account/route.ts:104`). Adding `rateLimit` prevents online password guessing against an open session cookie.

*(Positive security checks verified: `getSession(req)` is enforced on all protected routes with `tokenVersion` + `AuthSession` revocation; Prisma queries are explicitly `userId`-scoped; `shop/purchase`, `skills/unlock`, `quests/[id]`, and `sessions` use atomic PostgreSQL RPCs/transactions; `media/user/[id]/[kind]` and `media/conversation/[id]/avatar` enforce block, privacy, and safe data-URI parsing with `X-Content-Type-Options: nosniff`; `cron/*` routes fail closed with `crypto.timingSafeEqual`.)*

---

## 3. Web Page Mount Request Waterfalls & Consolidated Bootstrap Design

### 3.1 Global Shell Overhead (Every Authenticated Page Mount)

From `app/components/AuthProvider.tsx:154-168`, `app/components/GlobalSystemWrapper.tsx:375-499`, `app/components/Sidebar.tsx:164-226`, `app/components/SessionInviteToast.tsx:28-49`, `app/calendar/components/CalendarReminderAgent.tsx:31-116`, and `app/components/AcousticsContext.tsx:77`:

- **Wave 1 (Immediate on mount, before `user` resolves):**
  1. `GET /api/user/stats` (`AuthProvider.tsx:116`, 3 sequential DB waves on `main`)
  2. `POST /api/user/heartbeat` (`useHeartbeat.ts` via `GlobalSystemWrapper.tsx:376`)
  3. `GET /api/acoustics` (`AcousticsContext.tsx:77` — uncached on `main`!)
- **Wave 2 (Blocked until `GET /api/user/stats` resolves `user`):**
  4. `GET /api/notifications` (`Sidebar.tsx:20,193` — desktop rail + mobile drawer share single-flight, **not** mounted on `/login`, `/register`, `/focus`, `/onboarding`, `/settings*`, `/focus-party*` per `SidebarWrapper.tsx:16,30-33,60`)
  5. `GET /api/invites` (`SessionInviteToast.tsx:36` — fires on ALL pages when `user` is truthy, plus 30s `setInterval`)
  6. `POST /api/calendar/reminders` (`CalendarReminderAgent.tsx:45` — fires on ALL pages when `user?.id` is truthy, plus 60s `setInterval`)
  - *Note:* `Sidebar` + `SessionInviteToast` + `CalendarReminderAgent` do not return on `document.hidden` for `SessionInviteToast` (`SessionInviteToast.tsx:47` polls every 30s unconditionally).

### 3.2 Per-Page Mount Waterfalls

| Web Route | Wave 1 (Global Parallel) | Wave 2 (Blocked on `user` from `/api/user/stats`) | Wave 3 / Notes | Total Mount Reqs (Cold) |
| --- | --- | --- | --- | --- |
| **`/dashboard`** (`DashboardScreen.tsx`, `useDashboardData.ts`) | `user/stats`, `heartbeat`, `acoustics` | `notifications`, `invites`, `calendar/reminders`, `quests/weekly`, `quests`, `friends` *(non-compact!)*, `system-messages?type=DAILY_BRIEFING&global=true&limit=1&unreadOnly=true`, `insights` | `useDashboardData` also synchronously `JSON.parse`s `localStorage.getItem("sylf_cached_weekly_quest")` (`lines 73-79`) and `user.characterConfig` (`lines 182-187`). | **11 HTTP reqs (2 RTT waves)** |
| **`/quests`** (`QuestsScreen.tsx` → redirects to `/goals?tab=quests`) | `user/stats`, `heartbeat`, `acoustics` | Client `router.replace("/goals?tab=quests")` (`QuestsScreen.tsx:17`) → `GoalsScreen` mounts `QuestsTab`, which waits for `user` and fires: `notifications`, `invites`, `calendar/reminders`, `quests?all=true`, `quests/weekly`, `goals` (`QuestsTab.tsx:70-75`) | Unnecessary client redirect hop on `/quests` adds an extra render/route transition before fetches start! Note `/goals` (default tab) fires `goals` instead of `quests?all=true` + `quests/weekly`. | **9 HTTP reqs (redirect + 2 RTT waves)** |
| **`/calendar`** (`CalendarScreen.tsx`, `CalendarWorkspace.tsx`) | `user/stats`, `heartbeat`, `acoustics` | `CalendarScreen.tsx:20` & `CalendarWorkspace.tsx:99` gate on `user`, then fire: `notifications`, `invites`, `calendar/reminders`, `calendar/preferences` (`useCalendarPreferences.ts:20`), `calendar/month?year=...&month=...` (1–2 months depending on week/month overlap, `useCalendarWorkspace.ts:71`), `calendar/personal?start=...&end=...` (`line 98`) | `calendar/personal` runs `after(runCalendarSyncBatch)` on every GET. Weekends/month boundaries fire 2× `/api/calendar/month` sequentially after `HpPenaltyService`. | **9–10 HTTP reqs (2 RTT waves)** |
| **`/focus`** (`FocusScreen.tsx`, `useFocusBackground.ts`) | `user/stats`, `heartbeat`, `acoustics`, `focus-backgrounds` (`useFocusBackground.ts:232` runs before `user`!) | `invites`, `calendar/reminders`, `user/focus-backgrounds` (10 signed URL calls!), `focus-backgrounds/preference`, `quests/${questId}` (if `questId` query param), plus image preload `<img>` | `Sidebar` is hidden on `/focus` (`SidebarWrapper.tsx:16`), so `/api/notifications` does not fire. `FocusScreen` also calls `router.prefetch?.("/timer")` (`line 64`). | **8–9 HTTP reqs (2 RTT waves + image preload)** |
| **`/timer`** (`TimerScreen.tsx`) | `user/stats`, `heartbeat`, `acoustics` | `notifications`, `invites`, `calendar/reminders`, `subjects`, `quests` (`TimerScreen.tsx:78-81`) | Wait on `user` even though cookie auth is already valid. | **8 HTTP reqs (2 RTT waves)** |
| **`/social`** (`SocialScreen.tsx`, `FocusPartyContext.tsx`) | `user/stats`, `heartbeat`, `acoustics` | `notifications`, `invites`, `calendar/reminders`, `friends` *(non-compact)*, `friends/requests`, `conversations`, `focus-party`, `realtime/token` (x2 hooks: `useRealtimePresence` + `usePostgresChanges`) | `SocialScreen.tsx:377` loads all 3 (`friends`, `requests`, `conversations`) regardless of active tab; `FocusPartyProvider` fetches `/api/focus-party` (`FocusPartyContext.tsx:139`). | **11–12 HTTP reqs (2 RTT waves)** |
| **`/shop`** (`ShopScreen.tsx`) | `user/stats`, `heartbeat`, `acoustics` | `notifications`, `invites`, `calendar/reminders`, `shop` (`ShopScreen.tsx:157` — fires once on mount and re-fires when `user?.id` resolves from `undefined` to `id` if `fetchShopData` isn't gated on `user?.id`! Wait: `ShopScreen.tsx:148-194` calls `fetchShopData()` **twice** on cold load: once when `user?.id` is `undefined` (`shop:data:0`!) and a second time when `user?.id` resolves!) | **Bug in `ShopScreen.tsx:148-194`:** `fetchShopData` runs when `user?.id === undefined`, hitting `/api/shop` anonymously (or with cookie under wrong `storageKey: shop:data:0`), then re-runs when `user?.id` arrives! | **8 HTTP reqs (2 RTT waves, `/api/shop` hit 1–2×)** |
| **`/settings`** (`SettingsIndexController.tsx`) | `user/stats`, `heartbeat`, `acoustics` | Immediately calls `openSettings(); router.replace("/dashboard")` (`SettingsIndexController.tsx:35-36`) or redirects to `/settings/${tab}` | Paying `/dashboard` mount waterfall immediately after redirect. | Redirects immediately |
| **`/settings/stats`** | `user/stats`, `heartbeat`, `acoustics` | `invites`, `calendar/reminders`, `user/detailed-stats` (full, without `?summary=true`), `cognitive-stats/invest` (inside `CognitiveAttributes`) | `Sidebar` is hidden on `/settings/*`. | **7 HTTP reqs (2 RTT waves)** |
| **`/settings/collection`** | `user/stats`, `heartbeat`, `acoustics` | `invites`, `calendar/reminders`, `inventory`, `cosmetics`, `user/focus-backgrounds`, `focus-backgrounds`, `currency/stats` (`CollectionSettingsScreen.tsx:154-160`) | 5 parallel endpoints in Wave 2; `currency/stats` scans all ledgers! | **10 HTTP reqs (2 RTT waves)** |
| **`/settings/rankings`** / **`/settings/achievements`** | `user/stats`, `heartbeat`, `acoustics` | `invites`, `calendar/reminders` + `user/rankings?sortBy=level` OR `achievements` | `achievements` runs 12 queries (4 seq waves) on `main`. | **6 HTTP reqs (2 RTT waves)** |
| **`/planner`** (`StudentPlannerScreen.tsx`) | `user/stats`, `heartbeat`, `acoustics`, `planner/capabilities` (fires before `user`!) | `notifications`, `invites`, `calendar/reminders`, then Wave 3 (`StudentPlannerEntry` mounts only after `capabilities` resolves!): `planner/workspace` (`GET /api/planner/workspace`) | **3 sequential RTT waves** (`capabilities` blocks `StudentPlannerEntry` mount → `planner/workspace`!). | **8+ HTTP reqs (3 RTT waves)** |

---

### 3.3 Concrete Consolidated Web Bootstrap Plan

#### Goal
Collapse Web cold/warm mount HTTP waterfalls from **8–12 requests across 2–3 sequential RTT waves** down to **1–2 parallel requests** on `/dashboard` (and eliminate the `AuthProvider` serial gate on other routes), while preserving **100% compatibility** with:
- Atomic settlement RPCs (`claim_quest_reward`, `start_study_session`, `purchase_shop_item`, `unlock_skill_node_atomic`), `executionTransaction`, and ledger invariants.
- `Sylf Native` (`GET /api/native/home` contract + `homeBootstrapSchema`).

#### Step 1: Extract Shared Pure Server Bootstrap Service (`lib/home-bootstrap.ts`)
- Move the Wave 1 + Wave 2 parallel DB queries and domain derivation currently in `perf_native_speed/app/api/native/home/route.ts` into a shared server module `lib/home-bootstrap.ts` (`readHomeBootstrap(userId, options)`).
- Support options so both Native and Web reuse **one** single-auth, single-parallel-wave implementation without duplicating progression math:
  - `include`: slice selector (`"native"` vs `"dashboard"` vs `"shell"`), or default full Home payload.
  - `includeCharacterConfig`: `false` for `/api/native/home` (preserving exact `homeBootstrapSchema` parity), `true` (or omitted when `PixelCompanionCard` uses `/api/pixel-creations` / compact companion) for web `/dashboard`.
  - `includeNotificationsAndInvites`: `true` for web `/api/dashboard/bootstrap` (folds `notifications`, `unreadCount`, `invites`, `weeklyQuest`, `quests`, `friends`, `briefing`, `insights`, `stats` into **one HTTP round trip**!).

#### Step 2: Port `GET /api/native/home` & Add `GET /api/dashboard/bootstrap`
1. **Port `app/api/native/home/route.ts`** unchanged in external JSON contract (`homeBootstrapSchema`), delegating to `lib/home-bootstrap.ts` (`Cache-Control: private, no-store`).
2. **Add `GET /api/dashboard/bootstrap/route.ts`** (or `GET /api/web/bootstrap?scope=dashboard|shell`):
   - **Single `getSession(req)`** (primes `getUserTimezone(userId)`).
   - **Wave 1 (`Promise.all`)**:
     - `user` (with `stats: { select: { endurance: true, tenacity: true } }`)
     - `todaySessions` (using `StudySession_userId_actualCivilDate_idx`)
     - `quests` (`scheduledFor: today`, using `Quest_userId_scheduledFor_createdAt_idx`, skipping nested `sessions` scan by deriving `questTodaySeconds` from `todaySessions` just like `native/home`!)
     - `weekSessions` (`StudySession` aggregate for `weeklyQuest`) + `freezeItem` (`STREAK_FREEZE`)
     - `friendships`, `blockedRows` (compact friends — skipping `selectedCompanionsForUsers`, using direct SQL columns in Wave 2 if `friendIds.length > 0`)
     - `briefingRows` (`DAILY_BRIEFING`, `sessionId: null`, `read: false`, `take: 1`)
     - `insights` (`dismissed: false`, `category: { not: "warning" }`, `take: 10`)
     - `notifications` (latest 15 filtered by `dbNotificationPreferences`, fetched in parallel!)
     - `pendingInvites` (active non-expired `sessionInvite` rows — expire + read cleanly)
   - **Wave 2 (only if `friendIds.length > 0`)**:
     - Index-backed `friendCompletedRows` + `friendActiveRows` (`2` SQL queries, zero `to_jsonb(s)`).
   - **Headers:** `Cache-Control: private, no-store`.
   - **Result for `/dashboard`:** Collapses **9–11 HTTP requests across 2 RTT waves** (`user/stats`, `notifications`, `invites`, `quests/weekly`, `quests`, `friends`, `system-messages`, `insights`) into **1 single HTTP request (`GET /api/dashboard/bootstrap`)** + optional non-blocking background `POST /api/user/heartbeat` & cached `GET /api/acoustics`!

#### Step 3: Eliminate Wave-1 Client Blocking (`AuthProvider` + `GlobalSystemWrapper`)
- **In `AuthProvider.tsx`:** Expose a bootstrap seeding helper (or read pre-seeded `initialUser` / `fetchCachedJSON` / `/api/dashboard/bootstrap` on `/dashboard`) so `/dashboard` does **not** wait for `GET /api/user/stats` before requesting dashboard data, and `AuthProvider` does not duplicate `GET /api/user/stats` when `/api/dashboard/bootstrap` already returned `stats`.
- **In `GlobalSystemWrapper.tsx`, `Sidebar.tsx`, `SessionInviteToast.tsx`:** Allow `notifications` and `invites` to be seeded from the bootstrap response (or shared `fetchCachedJSON` cache keys) on `/dashboard`, avoiding duplicate Wave 2 fetches.
- **In `ShopScreen.tsx:148-194`:** Gate `fetchShopData` on `user !== undefined` (or `if (!authLoading)`), eliminating the double `/api/shop` call on cold load (`shop:data:0` → `shop:data:<id>`).
- **In `SocialScreen.tsx`:** Pass `?compact=1` when companion sprites are not visible in the active list, or lazy-fetch companions after list paint; initialize `friends`, `requests`, `conversations` via `fetchCachedJSON` only for the active tab first or coalesce into a single `/api/social/bootstrap` if needed.
- **In `QuestsScreen.tsx` (`/quests`):** Convert `/quests` into a server-side `redirect("/goals?tab=quests")` in `app/quests/page.tsx` instead of a client-side `useEffect` `router.replace` that forces an extra render cycle and loading flash.
- **In `StudentPlannerScreen.tsx` (`/planner`):** Merge `studentReadiness` + account schedule facts into `/api/planner/workspace` (or fire `capabilities` + `workspace` in parallel when `initialPlanId` / cached flag is known) to collapse the 3-wave `/planner` waterfall to 1–2 waves.

---

## 4. Proposed Phase 2 File-Ownership Split

To execute Phase 2 server/DB work cleanly in parallel without merge conflicts, split ownership into 4 disjoint tracks:

| Track / Agent | Owned Files | Scope |
| --- | --- | --- |
| **Track A: DB Pool, Schema & Edge Proxy** | `lib/prisma.ts`, `proxy.ts`, `prisma/schema.prisma`, `prisma/migrations/20261124000000_native_speed_indexes/`, `lib/cache-service.ts`, `lib/achievement-facts.ts` | Port **N1–N5**: production pool singleton + `PG_POOL_MAX`, exclude `/api/` from `proxy.ts`, 5-index migration, `GLOBAL_RANKINGS_REDIS_KEY` fix, single-SQL `readAchievementFacts`. |
| **Track B: Cold-Start Import Splitting & Core Route Parallelization** | `lib/planner/v2/server/sessions-web.ts` (new), `lib/planner/v2/server/config.ts` (new), `app/api/sessions/route.ts`, `app/api/quests/route.ts`, `app/api/quests/[id]/route.ts`, `app/api/quests/weekly/route.ts`, `app/api/subjects/route.ts`, `app/api/achievements/route.ts`, `app/api/planner/capabilities/route.ts`, `app/api/planner/studio/route.ts`, `lib/planner/studio/workflows.ts`, `lib/planner/studio/snapshot.ts` | Port **N6, N7, N11, N13, N15** + lazy-import Studio/Planner V2 AI modules from `capabilities` & `studio?readiness=1` + parallelize `compileContext` header queries. |
| **Track C: Web/Social/Calendar/Shop/Stats Routes + Security Hardening** | `app/api/friends/route.ts`, `app/api/friends/requests/route.ts`, `app/api/friends/block/route.ts`, `app/api/friends/remove/route.ts`, `app/api/calendar/personal/route.ts`, `lib/calendar/personal-service.ts`, `app/api/calendar/month/route.ts`, `lib/study-schedule-service.ts`, `app/api/calendar/connections/route.ts`, `app/api/conversations/route.ts`, `app/api/conversations/[id]/route.ts`, `app/api/conversations/[id]/messages/route.ts`, `app/api/notifications/route.ts`, `app/api/invites/route.ts`, `app/api/invites/[id]/route.ts`, `app/api/users/search/route.ts`, `app/api/shop/route.ts`, `app/api/currency/stats/route.ts`, `app/api/cosmetics/route.ts`, `app/api/profile/stats/route.ts`, `app/api/user/stats/route.ts`, `app/api/user/detailed-stats/route.ts`, `app/api/user/rankings/route.ts`, `app/api/user/sessions/route.ts`, `app/api/system-messages/route.ts`, `app/api/acoustics/route.ts`, `app/api/focus-backgrounds/route.ts`, `app/api/auth/check-username/route.ts`, `app/api/goals/route.ts`, `app/api/goals/[id]/route.ts` | Port **N8–N14** + fix `currency/stats` SQL sum, `shop` dead query, `calendar/month` sequential HP reconcile, `conversations/[id]` N+1 loop & `characterConfig` over-fetch, `notifications`/`profile/stats`/`users/search`/`user/sessions`/`calendar/connections` sequential waves, `Cache-Control` headers across all routes, `parseStrictPositiveInt` `[id]` validation, `invites` block/int check, `check-username` rate limit. |
| **Track D: Consolidated Bootstrap & Client Waterfall Wiring** *(runs after Tracks A–C or shares `lib/home-bootstrap.ts` contract)* | `lib/home-bootstrap.ts` (new), `app/api/native/home/route.ts` (new), `app/api/dashboard/bootstrap/route.ts` (new), `app/hooks/useDashboardData.ts`, `app/components/AuthProvider.tsx`, `app/components/Sidebar.tsx`, `app/components/SessionInviteToast.tsx`, `app/shop/components/ShopScreen.tsx`, `app/quests/page.tsx` | Port **N16** (`GET /api/native/home`) via shared `lib/home-bootstrap.ts`, add `GET /api/dashboard/bootstrap`, wire `/dashboard` to single-request bootstrap (seeding `AuthProvider`, `Sidebar`, `SessionInviteToast`), fix `/shop` double mount fetch, and make `/quests` server-redirect. |
