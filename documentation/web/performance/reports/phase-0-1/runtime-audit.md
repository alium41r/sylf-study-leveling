# Sylf Web Client & Runtime Performance Audit (Phase 0–1)

**Branch:** `perf/web-speed`  
**Scope:** Read-only code audit of `app/`, `lib/`, `public/sw.js`, `mobile/` shared boundaries, and comparison against Native Phases 3–6 patterns in `/Users/aliumair/.gemini/antigravity/worktrees/sylf/perf_native_speed`.  
**Constraint note:** Runtime execution metrics (`next build` / Chrome CDP) are tracked separately by `@baseline-profiler` (blocked by iCloud `+dataless` eviction on `~/Desktop`; see board `#5`). All findings below are grounded in static inspection with exact `file:line` references.

---

## Executive Summary & Top Ranked Findings

| Rank | Severity | Area | Finding | Primary Owners |
| --- | --- | --- | --- | --- |
| **1** | **P0** | Timers & Idle CPU | `TimerSyncWorker` polls `sync.drain()` every **2,000 ms** unconditionally (`navigator.locks` + full `localStorage` scan + `JSON.parse` + Zod validation) even with 0 pending ops and hidden tabs. | `app/components/TimerSyncWorker.tsx:44`, `lib/timer-sync.ts:183-215` |
| **2** | **P0** | Mount Waterfalls & Bootstrap | **12+ mount requests on `/dashboard`** and **7+ global shell requests on every route** (including unauthenticated `/` & `/login` for `/api/acoustics` + IDB open). Web lacks `/api/native/home` consolidated bootstrap. | `app/components/GlobalSystemWrapper.tsx`, `app/components/AcousticsContext.tsx:76-86`, `app/components/CustomAudioContext.tsx:176`, `app/hooks/useDashboardData.ts:103-146` |
| **3** | **P0** | Bundle & Startup | Root `app/layout.tsx` -> `GlobalSystemWrapper` eagerly bundles **`framer-motion`**, **`LevelUpOverlay`**, **`SystemFab` + `Companion`**, **`SystemOverlay`**, **`TopRightBar`**, and **`@/lib/notes/session`** on every route (`/`, `/login`, `/dashboard`), plus render-blocking Google Fonts & global **`katex/dist/katex.min.css`** in `app/globals.css:1-2`. | `app/layout.tsx:1-87`, `app/components/GlobalSystemWrapper.tsx:5-10`, `app/components/LevelUpProvider.tsx:15`, `app/components/system/SystemAIProvider.tsx:19-20`, `app/components/AuthProvider.tsx:16`, `app/globals.css:1-2` |
| **4** | **P0** | Background Polling | Multiple global/page `setInterval` loops lack `document.visibilityState === "visible"` gating: `useHeartbeat` (60s everywhere outside `/social`), `SessionInviteToast` (30s global), `CalendarReminderAgent` (60s global), `SocialScreen` (3 loops at 15–30s + N×1s friend timers). | `app/hooks/useHeartbeat.ts:37`, `app/components/SessionInviteToast.tsx:47`, `app/calendar/components/CalendarReminderAgent.tsx:106`, `app/social/components/SocialScreen.tsx:162,399-401` |
| **5** | **P1** | 1 Hz Re-render Storm | `FocusScreen` holds `elapsedSeconds`/`breakSeconds`/`remainingSeconds` in top-level state, re-rendering `FocusContent`, `FocusTimerLayoutRouter`, `FocusSessionBar`, and all 60 SVG ticks in `FantasyTimerLayout` at 1 Hz (vs Native Phase 6 `FocusClock` readout isolation). | `app/focus/components/FocusScreen.tsx:91-93,1288-1328`, `app/focus/components/layouts/FantasyTimerLayout.tsx:65-124` |
| **6** | **P1** | Asset / RAM Bloat | `public/sylph-logo.jpg` is **1.64 MB** (`1,641,833` bytes) rendered inside a `28×28 px` badge in `TopRightBar`; `AcousticsContext` MediaSession points to missing `/icon-192.png` & `/icon-512.png` (404s; real assets live in `/icons/`). | `app/components/TopRightBar.tsx:106-110`, `public/sylph-logo.jpg`, `app/components/AcousticsContext.tsx:258-259` |
| **7** | **P1** | Cache Consistency & Sync I/O | `lib/client-data-cache.ts` uses synchronous `localStorage` `JSON.parse` (and scans/parses every `sylf_cache:*` key on `invalidateClientCaches`), while `GoalsTab`, `QuestsTab`, and `dismissBriefing` omit cache invalidation after mutations, and `RankingsSettingsScreen` uses an un-scoped `rankings:${sortBy}` key with a mismatched invalidation fragment. | `lib/client-data-cache.ts:103-125,221-240`, `app/hooks/useDashboardData.ts:85-96`, `app/goals/components/GoalsTab.tsx:137-198`, `app/goals/components/QuestsTab.tsx:100-195`, `app/settings/rankings/components/RankingsSettingsScreen.tsx:152`, `app/settings/achievements/components/AchievementsSettingsScreen.tsx:126` |
| **8** | **P1** | Realtime Architecture | `SocialScreen` opens 2 separate channels (`presence:global` + `db-changes-N` with 14 unfiltered table-events), never disconnects on `document.hidden`, and runs `loadFriends`/`loadConversations` without coalescing; `ModernChatPage` polls at **1,000 ms (1 Hz)** when Realtime is off. | `app/social/components/SocialScreen.tsx:328-368`, `app/hooks/useRealtimePresence.ts:74-96`, `app/hooks/usePostgresChanges.ts:59-78`, `app/social/chat/[conversationId]/page.tsx:210` |
| **9** | **P1** | Perceived Speed & Hydration | Immediate blocking spinners with 0ms delay / no `minShowMs` anti-flicker (`DashboardScreen`, `RouteLoading`, `GoalsTab`, `QuestsTab`, `TimerScreen`, `ShopScreen`, `StudentPlannerScreen`, `CollectionSettingsScreen`); SSR hydration risk from reading `localStorage` / `new Date()` in initial state/render (`useDashboardData`, `NotebookRecognition`, `GoalsTab`). | `app/dashboard/components/DashboardScreen.tsx:67-79`, `app/components/RouteLoading.tsx:6-20`, `app/hooks/useDashboardData.ts:72-80,196-200`, `app/calendar/components/NotebookRecognition.tsx:41-71`, `app/goals/components/GoalsTab.tsx:88-99` |
| **10** | **P2** | Render-phase `setState` & Dark-only Contrast | 5 components call `setState` directly during render; hardcoded `text-white`, `bg-black/*`, `bg-zinc-900` break Light Mode / custom backgrounds (`SessionInviteToast`, `ShopScreen`, Classic/Anime/Landscape focus docks); `/studio` 404s (only `/studio/backgrounds` exists). | `app/components/GlobalSystemWrapper.tsx:364-365`, `app/components/SidebarWrapper.tsx:40-43`, `app/components/AcousticsDynamicIsland.tsx:125-133`, `app/components/SessionInviteToast.tsx:94,110`, `app/shop/components/ShopScreen.tsx:59-86` |

---

## 1. Background Processes, Timers, Realtime, Service Worker & Notifications

### 1.1 Timers (`setInterval`, `setTimeout`), `requestAnimationFrame`, Observers & Workers

| Location | Mechanism & Cadence | Visibility (`document.hidden`) Pause? | Impact & Notes |
| --- | --- | --- | --- |
| `app/components/TimerSyncWorker.tsx:44` + `lib/timer-sync.ts:183-215` | `setInterval(() => void sync.drain(), 2000)` globally for signed-in users (`GlobalSystemWrapper.tsx:463`) | **No** | **P0:** Runs every 2s even when `pending === 0` and tab is hidden; acquires `navigator.locks` and iterates all `localStorage` keys (`this.keys()`) parsing JSON + Zod schemas synchronously (`lib/timer-sync.ts:116-120,189`). Should be event/queue-driven (`schedule` only when `pending > 0` or backoff active). |
| `app/hooks/useHeartbeat.ts:37` | `setInterval(sendHeartbeat, connected ? 5 * 60_000 : 60_000)` globally (`GlobalSystemWrapper.tsx:376`) | **No** | **P0:** Because `useRealtimePresence()` is only mounted inside `/social` (`SocialScreen.tsx:328`), `getRealtimeStatus().connected` is `false` on `/dashboard`, `/focus`, `/calendar`, `/notes`, `/planner`, `/settings`, forcing a `POST /api/user/heartbeat` every 60s even in hidden tabs. |
| `app/components/SessionInviteToast.tsx:47` | `setInterval(fetchInvites, 30000)` globally (`GlobalSystemWrapper.tsx:492`) | **No** | **P1:** Polls `GET /api/invites` every 30s on all authenticated pages regardless of tab visibility; also skips `fetchCachedJSON`. |
| `app/calendar/components/CalendarReminderAgent.tsx:106` | `window.setInterval(() => void check(), 60000)` globally (`GlobalSystemWrapper.tsx:464`) | **No** (interval fires hidden; `lastCheck < 45000` throttles bursts) | **P1:** Fires `POST /api/calendar/reminders` on mount and every 60s even when `document.hidden`. |
| `app/components/Sidebar.tsx:195-201` | `setInterval(..., 30000)` on desktop rail (`mobile === false`) + `focus` & `visibilitychange` | **Yes** (`visibilityState === "visible"`) | Good visibility guard and single-flight `fetchNotificationsSingleFlight()` (`Sidebar.tsx:17-30`). Still fires on every authenticated route mount & window focus without `fetchCachedJSON` TTL gating. |
| `app/social/components/SocialScreen.tsx:396-406` | 3 independent `setInterval`s (`15s/30s/15s` without Realtime, `60s/120s/60s` with Realtime) | **No** | **P1:** `/api/friends`, `/api/friends/requests`, `/api/conversations` keep polling even when tab is hidden. |
| `app/social/components/SocialScreen.tsx:152-186` | `FriendStudyTimer`: `setInterval(..., 1000)` per studying friend | **No** | **P2:** N studying friends = N independent 1s `setInterval` loops running in hidden tabs. |
| `app/social/chat/[conversationId]/page.tsx:210-215` | `1000ms` (1 Hz!) poll on `/messages?after=...` when `!pushConnected`, plus `30s/60s` full refresh | **Yes** (`visibilityState === "hidden"`/`"visible"`) | **P1:** 1 Hz REST polling when Realtime is not configured (`NEXT_PUBLIC_SUPABASE_URL` unset or secret absent). |
| `app/hooks/useFocusPartyRealtime.ts:207-209,270` | 15s recovery `setInterval` (only when disconnected/error) + 1s local tick (`:270`) when any member `FOCUSING` | Recovery: **Yes**; 1s tick: **No** | Good: 1s tick only mounts while someone is `FOCUSING` (`:268`), though hidden tabs still tick React state. |
| `app/calendar/components/useCalendarWorkspace.ts:151-153` | `setInterval(..., 30000)` when `hasConnections` is true | **Yes** (`visibilityState === "visible"`) | Clean visibility guard. |
| `app/focus/components/FocusScreen.tsx:966-968` | `setInterval(..., 500)` while `!isPaused && phase !== "done"` | Uses epoch math (`deriveTimer`) | Acceptable accuracy pattern, but pushes 1 Hz state into root `FocusContent` (see §3). |
| `app/components/CustomAudioContext.tsx:132-144` | `requestAnimationFrame(tick)` while custom audio plays | **No** | **P1:** Runs 60–120 Hz rAF continuously while playing even when `document.hidden` or `timeSubscribersRef.current.size === 0`! |
| `app/components/AcousticsContext.tsx:95-130` | `requestAnimationFrame(updateFrequency)` | **Yes** (`visibilityState !== "hidden"` & `subscribers > 0`) | Cleanly suspends when hidden or unsubscribed. |
| `app/components/landing/journey/JourneyPath.tsx:171-187` | `requestAnimationFrame(draw)` + `ResizeObserver` (`:279`) | **Yes** (`document.hidden`, `paused`, `reduced.matches`) | Cleanly suspends off-screen/hidden. |
| `lib/pixel-display/react/usePixRuntime.ts:11-20` | `PixRuntime` rAF loop + `IntersectionObserver` / `ResizeObserver` | **Yes** (off-screen/backgrounded/reduced-motion) | Clean zero-work idle suspension. |
| **Other Observers & Workers** | `MutationObserver`: `TopRightBar.tsx:58`, `JourneyLanding.tsx:204`, `InkEditor.tsx:313`; `ResizeObserver`: `CalendarAnnotations.tsx:104`, `InkEditor.tsx:918`, `PdfWorkspace.tsx:249`; Workers: `lib/notes/pdf-export.ts:199` (`pdf-export.worker.ts`), `lib/calendar/recognition-client.ts:58` (`/calendar-recognition/worker.js`) | N/A | Workers are short-lived, isolated, and explicitly terminated on completion/abort. `TopRightBar.tsx:64` re-subscribes `MutationObserver` on every `pathname` change unnecessarily (`[pathname]` dep). |

### 1.2 Service Worker (`public/sw.js`) & `Notification` API Safety

- **Registration (`app/calendar/components/CalendarSettings.tsx:61-62`):** `navigator.serviceWorker.register("/sw.js", { scope: "/" })` is **strictly opt-in** — triggered only when the user clicks "Enable browser alerts" after `Notification.requestPermission()` returns `"granted"` (`CalendarSettings.tsx:52-63`). No eager SW registration exists on landing or login.
- **SW Behavior (`public/sw.js:1-35`):** Lightweight pass-through SW. On `install`, caches only `/notes-offline.html` (`sylf-notes-public-shell-v1`); on `fetch`, intercepts only `navigate` to `/notes` with offline fallback; never caches authenticated API responses or personal calendar data; `notificationclick` validates `/^\d{4}-\d{2}-\d{2}$/` before focusing/navigating to `/calendar?date=...`.
- **Notifications Opt-in (`app/calendar/components/CalendarReminderAgent.tsx:62-97`):** Checks `browserRemindersEnabled(owner)` (per-user `localStorage` flag) AND `Notification.permission === "granted"` before calling `registration.showNotification(...)` or `new Notification(...)`, wrapped in `try/catch` for mobile WebViews. Safe.

### 1.3 Supabase Realtime Channels vs Native Phase 6

- **Web channels:**
  1. `app/hooks/useRealtimePresence.ts:74`: joins `presence:global`, tracks `{ id: userId, ts }`. Only mounted on `/social` (`SocialScreen.tsx:328`), so `useHeartbeat` never benefits anywhere else.
  2. `app/hooks/usePostgresChanges.ts:52-78`: creates a new channel `db-changes-${++nextChannelInstanceId}` per hook call. `SocialScreen.tsx:333-350` subscribes to **14 unfiltered `postgres_changes` events** across 6 tables (`Friendship`, `FriendRequest`, `Message`, `Conversation`, `ConversationParticipant`, `StudySession`) and triggers immediate uncoalesced REST reloads (`loadFriends(true)`, `loadConversations(true)`, `loadRequests(true)`). `ModernChatPage` (`app/social/chat/[conversationId]/page.tsx:84-86`) subscribes to `Message` filtered by `conversationId=eq.${conversationId}`.
  3. `app/hooks/useFocusPartyRealtime.ts:296`: joins `focus-party:${partyId}`.
- **Gaps vs Native `createRealtime` (`native/packages/backend/src/realtime.ts:1-150`):**
  - Native uses **one** multiplexed channel (`sylf-native-${mine}`) with a demand-driven `retain()`/`release()` lease and `setActive(active)` that **closes the socket when backgrounded**, plus **250ms coalesced tag invalidations** (`COALESCE_MS = 250`).
  - Web never closes Realtime sockets on `document.hidden`, runs 2 separate channels on `/social`, and `usePostgresChanges` does not filter by `userId` on `StudySession`/`Friendship`/`Conversation`, meaning any public/RLS-visible table event wakes callbacks immediately.

---

## 2. Client Caching, Mount Waterfalls & Optimistic Writes

### 2.1 `lib/client-data-cache.ts` Hotspots & Bugs

1. **Synchronous `localStorage` JSON parsing (`lib/client-data-cache.ts:103-125`):** `readStorage()` and `writeStorage()` call synchronous `localStorage.getItem`/`setItem` + `JSON.parse`/`JSON.stringify`. Worse, **`invalidateClientCaches` (`lib/client-data-cache.ts:221-240`) iterates EVERY key in `localStorage` and synchronously `JSON.parse`s every `sylf_cache:*` payload** on the main thread just to check `parsed?.url`! Compare Native Phase 4's async IndexedDB `sylf-native-cache` (`native/packages/platform/src/cache-storage.web.ts`) with tag-indexed records (`native/packages/backend/src/resources.ts`).
2. **Double/fragmented cache keys:**
   - `/api/quests/weekly` is fetched with raw `fetch` + `localStorage["sylf_cached_weekly_quest"]` in `useDashboardData.ts:75,103-112`, while `QuestsTab.tsx:72` uses `fetchCachedJSON("/api/quests/weekly")`.
   - `/api/quests` (`useDashboardData.ts:119`, `TimerScreen.tsx:80`) vs `/api/quests?all=true` (`QuestsTab.tsx:70`).
   - `RankingsSettingsScreen.tsx:152` uses non-owner-scoped `storageKey: "rankings:${sortBy}"` (should include `userId`).
   - `AchievementsSettingsScreen.tsx:126` invalidates `"/api/rankings"`, which fails to match either `RankingsSettingsScreen`'s `storageKey` (`sylf_cache:rankings:level`) or its URL (`/api/user/rankings?sortBy=level`)!
3. **Missing cache invalidations after mutations:**
   - `useDashboardData.ts:85-96`: `dismissBriefing` PATCHes `/api/system-messages` without calling `invalidateClientCache("/api/system-messages")` (dismissed briefing replays from cache for 120s).
   - `GoalsTab.tsx:137-198`: `handleDeleteGoal`, `handleBulkDelete`, `handleSaveGoal`, `handleSaveDeadline` mutate `/api/goals*` and immediately call `fetchGoals()` (`ttlMs: 15_000`) **without** `invalidateClientCache("/api/goals")`, returning stale pre-mutation data!
   - `QuestsTab.tsx:100-195`: `handleDeleteQuest`, `handleBulkDelete`, `handleSaveQuest`, `handleCreateQuest` mutate `/api/quests*` and call `fetchQuests()` (`ttlMs: 15_000`) **without** `invalidateClientCache("/api/quests")`.

### 2.2 Per-Route Mount Waterfalls

Every authenticated route inherits the **Global Shell Mount Waterfall** (`GlobalSystemWrapper` + `AuthProvider` + `Sidebar`):
1. `GET /api/user/stats` (`AuthProvider.tsx:116`)
2. `GET /api/ai-usage` (`SystemAIProvider.tsx:127`, SWR 30s/120s)
3. `GET /api/notifications` (`Sidebar.tsx:20`, raw fetch)
4. `GET /api/acoustics` (`AcousticsContext.tsx:77`, raw fetch — **fires even on `/` and `/login` when unauthenticated!**)
5. `GET /api/invites` (`SessionInviteToast.tsx:36`, raw fetch)
6. `POST /api/calendar/reminders` (`CalendarReminderAgent.tsx:45`, raw fetch)
7. `POST /api/user/heartbeat` (`useHeartbeat.ts:27`, raw fetch)
8. IndexedDB `custom-audio` read (`CustomAudioContext.tsx:176` — **runs even on `/` and `/login`!**)

Route-specific waterfalls on top of those 7 HTTP requests:
- **`/dashboard` (12+ total requests):** `useDashboardData.ts:103-146` adds `GET /api/quests/weekly` (raw), `GET /api/quests`, `GET /api/friends`, `GET /api/system-messages?type=DAILY_BRIEFING...`, `GET /api/insights` + **1.64 MB** `/sylph-logo.jpg`.
- **`/focus` (14+ total requests, sequential):** `FocusScreen.tsx:632,834-836` fetches `/api/quests/${questId}`, `/api/subjects`, AND a **duplicate `/api/user/stats`** (bypassing `AuthProvider`). `useFocusBackground.ts:232-292` runs a **sequential waterfall**: `await fetchFocusBackgroundCatalog()` (`/api/focus-backgrounds`) -> `fetchCustomBackgroundsList()` (`/api/user/focus-backgrounds`) -> `await preloadImage(...)` -> `await fetchServerPreference()` (`/api/user/focus-background-preference`).
- **`/goals` & `/quests`:** `/quests` mounts a client redirect page (`QuestsScreen.tsx:11-18`) to `/goals?tab=quests` (double navigation round-trip!), then `GoalsTab` / `QuestsTab` fetch `/api/goals`, `/api/quests?all=true`, `/api/quests/weekly`.
- **`/timer`:** `TimerScreen.tsx:78-80` fetches `/api/subjects` and `/api/quests` with raw `fetch()` (no SWR cache).
- **`/calendar`:** `useCalendarWorkspace.ts:72,98` + `useCalendarPreferences.ts:20` fire `/api/calendar/month?year=...` (1–2 months), `/api/calendar/personal?start=...&end=...`, `/api/calendar/preferences` all with `cache: "no-store"` (no SWR cache).
- **`/planner` & `/studio`:** `StudentPlannerScreen.tsx:33` gates mount on `GET /api/planner/v2/capabilities` before loading `StudentPlannerWorkspace` (which fetches workspace state). Note `/studio` has no `page.tsx` (404); `/studio/backgrounds` delegates to `app/admin/background-studio/page.tsx`.
- **`/notes`:** `NotesScreen.tsx` opens IndexedDB `NotesLibrary` + `fetchCachedJSON` subjects/cloud connection.
- **`/social`:** `SocialScreen.tsx:292-322` fires `/api/friends`, `/api/friends/requests`, `/api/conversations`, plus `FocusPartyProvider`, plus 2× `/api/realtime/token`.
- **`/shop`:** `ShopScreen.tsx:153` fetches `/api/shop` (`fetchCachedJSON`, `storageKey: shop:data:${userId}`).
- **`/settings/*`:** `/settings` (`SettingsIndexController.tsx:35-36`) opens modal and immediately `router.replace("/dashboard")`. `/settings/collection` (`CollectionSettingsScreen.tsx:154-175`) fires **5 raw uncached `fetch(..., { cache: "no-store" })` requests** (`/api/inventory`, `/api/cosmetics`, `/api/user/focus-backgrounds`, `/api/focus-backgrounds`, `/api/currency/stats`). `/settings/achievements` (`AchievementsSettingsScreen.tsx:64`) fires raw `cache: "no-store"` `/api/achievements`.

> **Native Comparison:** Native Phase 2–4 consolidates `/dashboard` + shell reads into single-flight `GET /api/native/home` (`native/apps/sylf/src/shell/resources.ts:118-264`, `HOME_HYDRATION_KEYS` batched IDB read + `runHomeBootstrap`), which does **not** exist yet in `perf/web-speed` (`app/api/native/home/route.ts` is absent).

### 2.3 Optimistic Writes & Offline Mutation Allowlist (Native Phase 5 Parity)

Following `USER_OWNED_MUTATION_KINDS` in `native/packages/backend/src/mutation-queue.ts:17-21`:
- **Safe candidates for optimistic UI / narrow-key offline queue:**
  - Calendar events (`CalendarWorkspace` already uses `event-operations.ts` + optimistic state) & calendar preferences (`useCalendarPreferences.ts`)
  - Study schedule daily target / rest days
  - User-owned Goal/Quest edits & creations (`GoalsTab`, `QuestsTab`) — *non-reward* edits only
  - Appearance local-first apply (`AppearanceSettingsScreen.tsx:230-285` already applies locally before `POST /api/cosmetics`)
- **Strictly server-authoritative (MUST NOT be optimistic or queued locally):**
  - Focus session settlement, XP, Sylph, level/rank promotion (`TimerSync` replays idempotent receipts only; server settles)
  - Achievement reward claims (`AchievementsSettingsScreen.tsx:95`)
  - Shop purchases (`ShopScreen.tsx`) & Cognitive stat investments (`PublicProfileModal.tsx:276`)
  - Focus Party room/session timer state (`useFocusPartyRealtime.ts`)
  - AI chat & Study Planner generation (`AiPlannerPanel.tsx`, `StudentPlannerWorkspace.tsx`)

---

## 3. CPU, RAM, GPU, Re-renders & Animations

1. **1 Hz Focus Screen Re-render Storm (`FocusScreen.tsx:91-93, 1288-1328`):**
   - `elapsedSeconds`, `breakSeconds`, and `remainingSeconds` are React state on `FocusContent` and passed as props (alongside newly allocated inline callbacks `onOpenBackgroundPicker`, `formatTime`, etc.) into `FocusTimerLayoutRouter`, `FocusSessionBar`, and the active layout.
   - Every 1s tick re-renders the entire tree. In `FantasyTimerLayout.tsx:65-124`, every tick re-renders **60 SVG `<g>` tick elements** plus `drop-shadow(...)` CSS filters.
   - *Fix pattern:* Isolate 1 Hz readout into a tiny leaf `FocusClockReadout` component subscribed to `snapRef` (matching Native Phase 6 `FocusClock.tsx:63` `useSessionReadout`).
2. **Synchronous `setState` During Render (Extra Render Passes):**
   - `GlobalSystemWrapper.tsx:364-365`: `if (isProfileOpen && !hasOpenedProfile) setHasOpenedProfile(true);`
   - `SidebarWrapper.tsx:40-43`: `if (prevPathname !== pathname) { setPrevPathname(pathname); setIsMobileMenuOpen(false); }`
   - `AcousticsDynamicIsland.tsx:125-133`: `if (prevPlaying && !currentIsPlaying) { setPrevPlaying(false); ... }`
   - `AppearanceSettingsScreen.tsx:117-151`: `if (state.source !== source) { setState(...); }`
   - `SystemScreen.tsx:61-63`: `if (plannerHandoffState.userId !== user?.id) { setPlannerHandoff(...); }`
3. **Heavy CSS / GPU Layers & Global Selectors:**
   - `app/globals.css:1-2`: render-blocking `@import url('https://fonts.googleapis.com/...')` + global `@import "katex/dist/katex.min.css"` parsed on every route.
   - `app/globals.css:338-343`: universal `* { -ms-overflow-style: none !important; scrollbar-width: none !important; }`.
   - `ClassicTimerLayout.tsx:63,101`: SVG `<filter><feGaussianBlur stdDeviation="3"/></filter>` + 60s infinite `stroke-dashoffset` animation + `backdrop-blur-xl backdrop-saturate-[150%]`.
   - `AnimeTimerLayout.tsx:58,93`: nested `backdrop-blur-xl` + `backdrop-blur-2xl` + SVG `drop-shadow`.
   - `SettingsPanel.tsx:250`: full-screen frosted glass blur layer (`backdropLayer`).
   - `app/globals.css:582,813,833,1140-1141`: infinite CSS animations (`.progress-bar-fill::after` shimmer, `.fantasy-glow-breathe` animating `filter: drop-shadow(...)`, `.classic-orbiting-bar`, `.animate-float`, `.animate-glow`).
   - Good hygiene observed: `Companion.tsx:67-88` pauses infinite CSS animations via `IntersectionObserver` + `visibilitychange`; `usePixRuntime.ts:11-20` suspends pixel canvas rAF when off-screen/hidden.
4. **Unvirtualized Long Lists:**
   - `AchievementsSettingsScreen.tsx:155`: renders all catalog entries at once without windowing.
   - `SocialScreen.tsx`: renders full `filteredFriends` and `conversations` arrays (each studying friend also mounts a 1s timer).
   - `GoalsTab.tsx` / `QuestsTab.tsx` / `CollectionSettingsScreen.tsx`: render full lists without pagination/virtualization.
   - Good counter-examples: `NotesScreen.tsx:117` (`limit = 50`), `NotebookWorkspace.tsx:119` (`notebookWindow` virtualizes pages with `SCROLL_STEP = 160` + `OVERSCAN = 480`), `StatsSettingsScreen.tsx:235` (`visibleSessions = 6`).
5. **Memory & Asset Bloat:**
   - `public/sylph-logo.jpg` is **1.64 MB** (`1,641,833` B) loaded for a `28×28 px` icon in `TopRightBar.tsx:106-110`.
   - `AuthProvider.tsx:125`: `JSON.stringify(previous) === JSON.stringify(data)` runs on every `/api/user/stats` refresh.

---

## 4. Startup Bundle & Eager Imports

| Heavy Dependency / Module | Where Imported | Eager vs Lazy Status & Impact |
| --- | --- | --- |
| **`framer-motion`** | `GlobalSystemWrapper.tsx:5`, `SidebarWrapper.tsx:5`, `Sidebar.tsx:11`, `LevelUpOverlay.tsx:6` (via `LevelUpProvider.tsx:15`), `SystemFab.tsx:4` & `SystemOverlay.tsx:4` (via `SystemAIProvider.tsx:19-20`), `SessionInviteToast.tsx:5`, `SessionEndToast.tsx:4` | **P0 Eager Root Bloat:** Shipped in the root layout bundle on **every** page including `/` and `/login`. Also missing from `next.config.ts:68` `optimizePackageImports: ["lucide-react"]`. |
| **`LevelUpOverlay` (792 lines) + `SystemFab` + `Companion` + `SystemOverlay`** | `LevelUpProvider.tsx:15`, `SystemAIProvider.tsx:19-20` | **P0:** Statically imported into root providers even when `pending === null` or user is signed out on `/`, `/login`. |
| **`@/lib/notes/session`** | `AuthProvider.tsx:16`, `lib/client-data-cache.ts:13` | **P1:** Pulled into root bundle on every route even though Notes logout barrier/flush only applies if a Notes session was opened. |
| **`katex/dist/katex.min.css`** | `app/globals.css:2` | **P1:** Global CSS + KaTeX font weights loaded eagerly on routes with zero math (`/`, `/login`, `/focus`, `/shop`). Should be imported only inside `MarkdownRenderer.tsx`. |
| **`react-markdown`, `remark-*`, `rehype-katex`** | `app/components/MarkdownRenderer.tsx:4-7` | **Good:** Lazy-loaded via `React.lazy` in `DashboardScreen.tsx:35`, `Sidebar.tsx:15`, `LazyMarkdownRenderer.tsx`. |
| **`@blocknote/*` & `yjs`** | `lib/notes/blocknote-adapter.ts:1,30-33`, `lib/notes/library.ts:1`, `app/notes/components/InkEditor.tsx:70` | **Mixed:** `@blocknote/core` is properly dynamic (`await import(...)`), **good**. `yjs` is statically imported in `NotesScreen.tsx` -> `library.ts:1` on `/notes` load. |
| **`pdfjs-dist` & `pdf-lib`** | `lib/notes/pdf-reader.ts:6`, `lib/notes/pdf-export.ts:199` -> `pdf-export.worker.ts` | **Good:** `pdfjs-dist` is dynamically imported on PDF open; `pdf-lib` runs inside `pdf-export.worker.ts` (off main thread, on-demand). |
| **`@huggingface/transformers`** | `lib/calendar/recognition-client.ts:58` -> `/calendar-recognition/worker.js` | **Good:** Isolated inside a dedicated on-demand Web Worker (`/calendar-recognition/worker.js`); zero main-bundle impact. |
| **`PixelStudio`** | `app/locker/components/IdentityTab.tsx:16` -> `LockerScreen.tsx:6` | **P2:** Statically imported when visiting `/locker` (even on Items or Acoustics tabs). Should be `dynamic(() => ..., { ssr: false })`. |
| **4 Focus Timer Layouts** | `app/focus/components/FocusTimerLayoutRouter.tsx:12-15` | **P2:** `Classic`, `Anime`, `Landscape`, and `Fantasy` layouts are all statically imported into `/focus` even though 1 layout is active. |
| **`mobile/` shared boundary** | `mobile/src/MobileApp.tsx:18-21`, `mobile/src/components/MobileRouteOutlet.tsx:17-150` | **Note:** `MobileRouteOutlet` cleanly uses `React.lazy` per screen, **but** `MobileApp.tsx` wraps the app in `AuthProvider` + `GlobalSystemWrapper` + `SylfAppShell`, inheriting all root eager imports (`framer-motion`, `AcousticsContext` mount fetch, `CustomAudioContext` IDB read, `TimerSyncWorker` 2s loop, `lib/notes/session`). |

---

## 5. Perceived Speed, Loading States, Hydration, Errors & Contrast Bugs

### 5.1 Blocking Spinners & Flicker (vs Native Phase 3 `Loading.tsx`)

Web screens use immediate `isLoading = true` states with **0 ms delay** and **no minimum display hold**, flashing spinners on fast reads and hiding cached/partial UI:
- `app/dashboard/components/DashboardScreen.tsx:67-79` ("Entering the Sanctuary..." blocks entire dashboard until `AuthProvider` `/api/user/stats` resolves)
- `app/components/RouteLoading.tsx:6-20` (used by `loading.tsx` boundaries without `150ms` delay)
- `app/goals/components/GoalsTab.tsx:126-135`, `QuestsTab.tsx:92-98`
- `app/shop/components/ShopScreen.tsx:112`, `app/timer/components/TimerScreen.tsx:28`, `app/calendar/components/CalendarScreen.tsx:20-32`
- `app/components/planner/student/StudentPlannerScreen.tsx:81-87`, `app/settings/collection/components/CollectionSettingsScreen.tsx:147`, `app/settings/achievements/components/AchievementsSettingsScreen.tsx:51`
- `app/focus/components/FocusScreen.tsx:1451`: renders blank `<div className="min-h-screen bg-bg-void" />` while `!user`.
- *Fix pattern:* Port Native Phase 3 `createDeferredLoadingController` (`native/packages/design-system/src/components/Loading.tsx:68-251`: `LOADING_DELAY_MS = 150`, `LOADING_MIN_SHOW_MS = 300`, `hasData` bypass) + seed state from SWR cache.

### 5.2 SSR Hydration Mismatch Risks

- **`app/hooks/useDashboardData.ts:72-80`:** `useState(() => localStorage.getItem("sylf_cached_weekly_quest"))` reads `localStorage` during initial render (Next.js SSRs `"use client"` components -> server HTML has `null`, client first render has cached object -> hydration mismatch!).
- **`app/calendar/components/NotebookRecognition.tsx:41-71`:** `useState(() => localStorage.getItem(key))` reads `localStorage` during initial render.
- **`app/hooks/useDashboardData.ts:196-200` & `app/goals/components/GoalsTab.tsx:88-99`:** `new Date().getDay()` / `new Intl.DateTimeFormat(...).format(new Date())` evaluated inline during render (timezone/midnight mismatch risk on SSR).
- *Good counter-examples to emulate:* `AppearanceSettingsScreen.tsx:101` and `JourneyLanding.tsx:218` properly use `useSyncExternalStore`.

### 5.3 Broken Assets, 404 Routes & Stale References

1. **404 MediaSession artwork (`app/components/AcousticsContext.tsx:258-259`):** Requests `/icon-192.png` and `/icon-512.png`, which do not exist in `public/` (actual paths are `/icons/icon-192.png` and `/icons/icon-512.png` as declared in `app/layout.tsx:36-37`).
2. **Missing `/studio` index (`app/studio/`):** Only `app/studio/backgrounds/page.tsx` exists; `/studio` returns 404.
3. **Unused `/home` branch (`app/components/TopRightBar.tsx:77`):** Checks `pathname === "/home"`, though `app/home/` does not exist.
4. **Client redirect hop (`app/quests/components/QuestsScreen.tsx:11-18` & `app/settings/components/SettingsIndexController.tsx:35-36`):** `/quests` renders a client component that `router.replace("/goals?tab=quests")` after mount instead of a server `redirect()`.

### 5.4 Hardcoded Dark-Only Colors Breaking Light Mode / Custom Surfaces

- `app/components/SessionInviteToast.tsx:94,110`: `text-white`, `text-gray-400 hover:bg-white/5` inside `.system-card` (invisible/low-contrast text in Light Mode!).
- `app/shop/components/ShopScreen.tsx:59-86`: `RARITY_BADGE_STYLE` and `RARITY_LOCK_BADGE` hardcode `bg-zinc-800 text-zinc-300`, `bg-zinc-900/80 border-zinc-700/60`, `bg-blue-950/60`, `bg-purple-950/60`, `bg-amber-950/60`, `bg-rose-950/60`.
- `app/focus/components/layouts/ClassicTimerLayout.tsx:101,132,139,197` & `AnimeTimerLayout.tsx:58,70,93` & `LandscapeTimerLayout.tsx:56,78,92,102,137,148`: hardcode `bg-black/40`, `bg-black/35`, `bg-black/30`, `text-white`, `border-white/12`. Over scenic dark photography this is intentional, **but** in Classic Light Mode (no backdrop image, `bg-bg-void` = `#ffffff`) these docks render dark translucent black boxes with `text-white` rather than adapting to `--surface-1` / `--text-primary`.
- `app/components/SidebarWrapper.tsx:98` & `app/components/AiPlannerModal.tsx:52`: hardcode `bg-black/70` instead of `bg-bg-overlay`.
