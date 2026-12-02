# Phase 5: Optimistic Local Writes, Durable Offline Sync Queue & Narrow Tag Invalidation

**Date:** 25 November 2026  
**Branch:** `perf/native-speed`  
**Scope:** Sylf Native (`native/packages/backend`, `native/apps/sylf`)

## Summary

Phase 5 makes user-owned mutations feel instant (`< 10 ms` tap-to-visible via synchronous `ResourceStore.patch` write-through), survive offline periods and app restarts (via a durable, per-owner FIFO `MutationQueue` backed by SQLite on Android/iOS and IndexedDB on Electron/Web), and avoid redundant network invalidation storms (via `ResourceStore.invalidateKeys(...)`).

Critically, **the server remains the sole authority** for progression, rewards, XP/Sylph ledgers, study session settlement, Focus Parties/Realtime, and AI/Planner generation. `MutationQueue` enforces an explicit compile-time and runtime allowlist (`USER_OWNED_MUTATION_KINDS`) that rejects any non-allowlisted mutation kind at the boundary.

---

## Local-First vs. Server-Authoritative Data Matrix

| Data / Action | Ownership Mode | Transport & Storage | Conflict / Refusal Rule | Server Response Handling | UI Feedback | Rationale |
| --- | --- | --- | --- | --- | --- | --- |
| **Quest completion (`complete_quest`)** | **Local-first optimistic + Durable offline queue** (UI checked state only; rewards strictly server-authoritative) | `PATCH /api/quests/:id` via `MutationQueue` (`mutation_queue` in SQLite / IDB) | **409 / 404 / 400 / 403:** drop stale queue entry, run `onRollback` to restore cached quest state, record `recentConflict`, reload narrow keys (`user-stats`, `home-today`, `plan-quests`, `quests-all`, `quests-today`, active `plan-month-*`).<br>**Timeout (non-idempotent):** never blind double-send; drop entry, roll back provisional UI, record reconciliation notice, reload narrow keys so server truth wins. | On `200`: remove from DB; narrow-invalidate `user-stats`, `home-today`, `plan-quests`, `quests-all`, `quests-today` (+ active month key) so server-computed XP, level, streak, and rank load cleanly. | Quest checks off in `< 10 ms` across Today, Quests, and Calendar with subtle `"Syncing"` / `"Saved offline"` label. **Never computes or fabricates XP/Sylph locally.** | The student owns checking off their task list, so offline/instant ticks eliminate perceived lag; reward ledgers, execution versions (`executionProtocol: 2`), and planner mutation guards remain enforced atomically on PostgreSQL. |
| **Calendar event creation (`create_event`)** | **Local-first optimistic + Durable offline queue** (idempotent) | `POST /api/calendar/personal` with client-generated UUID `id` and `revision: 1` via `MutationQueue` | **409 (duplicate client UUID):** treated as **already-synced cleanly** (removed from queue, no rollback, no conflict notice).<br>**400 / 403 / 404:** drop entry, run `onRollback` to remove optimistic event from `plan-month-*` / `home-today`, record notice.<br>**Timeout:** safe to retry with backoff because client UUID makes creation idempotent. | On `200`/`201` (or `409` duplicate): remove from DB; narrow-invalidate `home-today` + `"calendar"` tag (`plan-month-*` only). | Event appears immediately in Calendar month/week/day/agenda and Today timeline (`< 10 ms`); `"Event saved — will sync when online."` when offline. | Personal calendar events are 100% user-owned and already carry client-generated UUIDs (`id`) for idempotent creation. |
| **Study schedule updates (`save_schedule`)** | **Local-first optimistic + Durable offline queue** (LWW coalescing) | `PATCH /api/user/study-schedule` (`dailyGoalMinutes`, `restDays`) via `MutationQueue` | **Coalescing:** consecutive pending `save_schedule` writes for the same `ownerId` coalesce (LWW merge) into **one** `PATCH` both at enqueue time and before drain.<br>**400 / 403 / 409:** drop entry, run `onRollback` restoring prior schedule, reload narrow keys.<br>**Timeout:** safe to retry with backoff (pure LWW state replacement). | On `200`: remove from DB; narrow-invalidate `study-schedule`, `home-today`, `progress-record`. | Daily target and rest days update immediately across Plan (`WeekSheet`), Home (`TodayProgress`), and Account (`StudySection`). | User-owned preferences with idempotent last-write-wins semantics; coalescing prevents redundant PATCH storms after repeated offline edits. |
| **Notes & Canvas documents** | **Local-first (existing owner)** | Phase 14 Notes local storage + Yjs CRDT (`@sylf/notes`) | CRDT convergence owned by `@sylf/notes` (unchanged by Phase 5). | Handled by existing Notes sync engine. | Instant local editing. | Already local-first; preserved as the single owner. |
| **Study session timer & settlement** | **Dedicated replayable journal — STRICTLY Server-Authoritative for settlement & rewards** | `TimerSync` + `SessionProtocolV2` (`lib/timer-sync.ts`, `native/packages/backend/src/session-bridge.ts`) | Server `executionVersion` and PostgreSQL settlement RPCs own acceptance, deduplication, and replay guarantees. | Server returns authoritative `SettlementSummary` (`xpGained`, `sylphGained`, `level`, `hunterRank`, `masteryGranted`). | Live timer ticks locally; credited rewards appear only after server settlement. | **NEVER queued in `MutationQueue`.** `TimerSync` / `SessionProtocolV2` is the sole owner of study time, ledgers, and replay guarantees. |
| **Reward & XP claims (`claimAchievement`, cosmetics, mastery)** | **STRICTLY Online-First / Server-Authoritative** | Direct `POST /api/achievements` (never routed through `MutationQueue`; rejected with `MUTATION_KIND_FORBIDDEN` if attempted) | Atomic PostgreSQL RPCs & ledgers reject duplicate/ineligible claims (`409`/`400`). | Server returns authoritative claim result; UI refreshes `user-stats` / `progress-honours`. | Provisional loading state only; never pre-credits XP, Sylph, or unlocked badges. | Prevents double-claiming, client-side tampering, and ledger drift; preserves transactional replay guarantees. |
| **Focus Parties & Realtime presence** | **STRICTLY Online-First / Server-Authoritative** | Direct `/api/focus-party*` + Supabase Realtime / polling fallback (`party-presence.ts`, `realtime.ts`) | Server owns room membership, invites, and active presence. | Live updates pushed via Realtime or bounded polling fallback. | Honest online/connecting/offline room state. | Shared multi-user state cannot be authoritatively decided offline on one device. |
| **AI / Sylvie & Planner Studio generation** | **STRICTLY Online-First / Server-Authoritative** | Direct SSE `POST /api/system-messages/chat`, `confirmSylvieAction`, `/api/planner/*` | Server owns model routing, daily quotas, tool execution, signed confirmation tokens, and planner revision guards. | Streamed response / explicit refusal text (`DAILY_QUOTA_EXHAUSTED`, etc.). | Streaming status / explicit offline message when disconnected. | Requires server-side AI providers, quota accounting, entitlements, and signed single-use confirmation tokens. |
| **Quest creation / planner-linked quest & goal edits** | **Online-First / Server-Authoritative** | Direct `POST /api/quests`, `PATCH /api/quests/:id`, `/api/goals`, `/api/user/study-schedule/floating-rest-day` | Server assigns integer IDs, enforces rest-day guardrails (`REST_DAY_ALLOCATION_PROHIBITED`), and enforces `lib/planner/server/mutation-guards.ts`. | Server response updates resources or returns refusal words. | Standard saving state + server error notice. | Server assigns primary keys and enforces rest-day and planner-link integrity rules. |

---

## Architecture & Key Changes

### 1. Narrow Resource Invalidation (`native/packages/backend/src/resources.ts`)
- Added `ResourceStore.invalidateKeys(keys: readonly string[])` to refresh only the explicitly named resource keys (and drop matching staged `seeded` / `hydrated` entries) instead of broad tag storms (`today` + `progress` + `traveller` previously triggered 12–16 GETs across hidden mounted Home tabs on every single quest tick).
- Unwatched keys listed in `invalidateKeys` are marked stale (`updatedAt: 0`) for their next subscriber rather than fetched while idle.

### 2. Durable Offline Sync Queue (`native/packages/backend/src/mutation-queue.ts`)
- **Platform-free & Hermes-portable:** Uses JSON deep cloning (no `structuredClone`), no `window` assumptions, no `AbortSignal.prototype.throwIfAborted`, and safe ID generation.
- **Explicit Allowlist:** `USER_OWNED_MUTATION_KINDS = ["complete_quest", "create_event", "save_schedule"]`. Any other kind (e.g., `claim_achievement`, `settle_session`, `join_party`, `send_sylvie`) is rejected with `BackendError("invalid", ..., { code: "MUTATION_KIND_FORBIDDEN" })` and never persisted.
- **Persistence:** Uses `MutationQueuePort` matching `LocalCacheAdapter`'s `enqueueMutation`, `listMutations`, `updateMutation`, `removeMutation`, and `clearMutationsByOwner` (SQLite `mutation_queue` on Android/iOS; IndexedDB `mutations` store on Electron/Web; in-memory fallback when no cache adapter is attached).
- **Delivery & Recovery:**
  - Single-flighted serial FIFO `drain()` per active `ownerId`.
  - Coalesces consecutive pending `save_schedule` records per owner (LWW merge).
  - Deduplicates identical `idempotencyKey` entries per owner.
  - On `offline`, keeps pending and registers `connectivity.wait()` so reconnect or `wake()` auto-drains immediately.
  - On transient `5xx` / `429` (and `timeout` for idempotent `create_event` / `save_schedule`), keeps pending with exponential backoff (`2s -> 5s -> 15s -> 30s`, honoring `retryAfterMs`).
  - On `timeout` for non-idempotent `complete_quest`, drops the uncertain entry without blind double-send, runs rollback, records a reconciliation notice, and reloads narrow affected keys.
  - On `409` duplicate for `create_event`, treats as already-synced cleanly.
  - On sign-out / account switch, stops draining immediately while preserving the departing owner's persisted queued edits keyed by `ownerId` (identical to `TimerSync`). `forgetOwner(ownerId)` permanently wipes only that owner's queued mutations.
- **UI State Subscription:** `state()` and `subscribe()` expose `{ ownerId, pending, syncing, offline, lastError, recentConflict, items }` plus `clearError()`, `retry()`, and `wake()`.

### 3. Backend Composition & Shell Hooks
- `native/packages/backend/src/compose.ts`: Wired `mutations: MutationQueue` onto `Backend`, connected `LocalCacheAdapter`'s mutation methods via `BackendCachePort`, wired `mutations.wake()` inside `backend.wake()`, and wired `mutations.forgetOwner(ownerId)` inside `backend.forgetOwner(ownerId)`.
- `native/packages/backend/src/index.ts`: Exported `./mutation-queue`.
- `native/apps/sylf/src/shell/backend.ts`: Wired `backend?.mutations.wake()` in `noteForeground(true)`.
- `native/apps/sylf/src/shell/live.ts`: Added `useMutationSync()` hook using `useSyncExternalStore` (keeping `@sylf/backend` type-only in app screens).

### 4. Optimistic UI Wiring
- `native/apps/sylf/src/spaces/home/destinations/TodayDestination.tsx`: Ticking a quest synchronously patches `home-today`, `plan-quests`, `quests-all`, and `quests-today` (`< 10 ms`, works offline), displays subtle `"Syncing"` / `"Saved offline"` provisional state via `useMutationSync()`, surfaces conflict notices cleanly, and rolls back automatically on server refusal. Never fabricates XP.
- `native/apps/sylf/src/spaces/home/plan/QuestsView.tsx`: Wired optimistic quest completion (`complete_quest`) and optimistic study week schedule saving (`useSaveSchedule()` -> `save_schedule`).
- `native/apps/sylf/src/spaces/home/plan/CalendarView.tsx`: Wired optimistic calendar event creation (`create_event` with client UUID, patching `plan-month-*` + `home-today`, rolling back cleanly on refusal) and optimistic day-page quest completion (`complete_quest` with narrow `plan-month-*` invalidation).
- `native/apps/sylf/src/shell/account/useSchedule.ts`: Added `saveScheduleOptimistic(...)` and `useSaveSchedule()`, patching `study-schedule`, `home-today`, and `progress-record` immediately with rollback and `save_schedule` queue durability.

---

## Verification Evidence

All commands executed from `native/` on 25 November 2026:

1. **Unit & Integration Tests (`vitest`):**
   - `packages/backend/src/mutation-queue.test.ts` — **11/11 passed**:
     - Offline enqueue -> persistence -> reconnect FIFO drain -> DB cleanup
     - Narrow invalidation on online quest completion (verifies `study-summary`, `study-schedule`, `world-collection` are NOT refetched)
     - `save_schedule` LWW coalescing of 3 offline edits into 1 `PATCH`
     - `complete_quest` 409 conflict -> entry removed, `onRollback` called, `recentConflict` recorded, server truth reloaded
     - `complete_quest` timeout -> no blind double-send, entry reconciled and server truth reloaded
     - `create_event` 409 duplicate -> accepted cleanly (no rollback, no conflict notice) + rich `EventData` path
     - Transient `5xx` backoff + `retry()` / `wake()` recovery
     - Per-owner isolation across sign-out / account switch + scoped `forgetOwner(ownerId)`
     - Strict allowlist guard rejecting `claim_achievement`, `settle_session`, `start_session`, `grant_xp`, `join_party`, `send_sylvie`, `generate_plan`
     - Hermes portability test (removed `structuredClone`, `CustomEvent`, `AbortSignal.prototype.throwIfAborted`, stubbed `window = {}`)
     - End-to-end `createBackend` wiring (`wake()`, sign-out preservation, `forgetOwner()`)
   - `packages/backend/src/resources.test.ts` — **26/26 passed** (including `invalidateKeys` narrow invalidation test)
   - `packages/backend/src/portability.test.ts` — **5/5 passed**
   - `packages/backend/src/forget-owner.test.ts` — **1/1 passed**
   - `packages/platform/src/cache-storage.test.ts` — **8/8 passed**
   - **Total: 51/51 passed.**
2. **Typecheck (`npm run typecheck`):** Passed with 0 errors across `tsconfig.json` and `apps/desktop/tsconfig.json`.
3. **Boundary Audit (`npm run check:boundaries`):** Passed with 0 violations (`@sylf/backend` remains behind dynamic `import()` in `shell/backend.ts`, no server-only or browser-only violations).
4. **Lint (`npx eslint <12 changed files>`):** Passed with 0 errors and 0 warnings.
