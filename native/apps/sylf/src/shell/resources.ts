// Pure, React-Native-free canonical resource keys, resource definitions, and single-flight Home bootstrap coordinator.
// Shared across `shell/live.ts` hooks, `shell/backend.ts` hydration, and pure `spaces/*/data/live.ts` mappers/tests.
import type {
  Backend,
  FocusParty,
  Friend,
  Goal,
  HomeBootstrap,
  Quest,
  ResourceDefinition,
  StudySchedule,
  StudySummary,
  Subject,
  UserStats,
} from "@sylf/backend";

export const RESOURCE_KEYS = {
  userStats: "user-stats",
  studySchedule: "study-schedule",
  studySummary: "study-summary",
  subjects: "subjects",
  subjectsTotals: "subjects-totals",
  questsToday: "quests-today",
  questsAll: "quests-all",
  goals: "goals",
  focusParty: "focus-party",
  friends: "friends",
  homeToday: "home-today",
  homeFocus: "home-focus",
  homeCircle: "home-circle",
  progressRecord: "progress-record",
  progressWeeklyQuest: "progress-weekly-quest",
  planQuests: "plan-quests",
  todayBriefing: "today-briefing",
  todayInsights: "today-insights",
  plannerStudio: "planner-studio",
} as const;

/** Hot keys pre-hydrated in one SQLite/IndexedDB batch right when `auth.restore()` yields a signed-in `userId`. */
export const HOME_HYDRATION_KEYS: readonly string[] = [
  RESOURCE_KEYS.homeToday,
  RESOURCE_KEYS.userStats,
  RESOURCE_KEYS.studySchedule,
  RESOURCE_KEYS.studySummary,
  RESOURCE_KEYS.subjects,
  RESOURCE_KEYS.questsToday,
  RESOURCE_KEYS.questsAll,
  RESOURCE_KEYS.goals,
  RESOURCE_KEYS.focusParty,
  RESOURCE_KEYS.friends,
  RESOURCE_KEYS.homeCircle,
  RESOURCE_KEYS.progressRecord,
  RESOURCE_KEYS.progressWeeklyQuest,
  RESOURCE_KEYS.planQuests,
  RESOURCE_KEYS.todayBriefing,
  RESOURCE_KEYS.todayInsights,
];

interface BootstrapFlight {
  promise: Promise<HomeBootstrap | null>;
  controller: AbortController;
  waiters: number;
}

interface RecentBootstrap {
  boot: HomeBootstrap;
  completedAt: number;
  userId: number | null;
  consumedByToday: boolean;
}

interface BootstrapState {
  flight: BootstrapFlight | null;
  recent: RecentBootstrap | null;
  /** User ID for which at least one Home bootstrap has completed on this backend instance. */
  bootstrappedUserId: number | null | undefined;
  unsupported: boolean;
}

/** Short coalescing window so quadrants/Today mounting right after FirstRun share one bootstrap response. */
export const BOOTSTRAP_COALESCE_WINDOW_MS = 2_000;

const bootstrapStates = new WeakMap<Backend, BootstrapState>();
const seededCanonicalBoots = new WeakSet<HomeBootstrap>();

function getBootstrapState(backend: Backend): BootstrapState {
  let state = bootstrapStates.get(backend);
  if (!state) {
    state = { flight: null, recent: null, bootstrappedUserId: undefined, unsupported: false };
    bootstrapStates.set(backend, state);
  }
  return state;
}

function currentUserIdOf(backend: Backend): number | null {
  return backend.auth?.getSnapshot?.().userId ?? null;
}

function attachSignal(flight: BootstrapFlight, signal: AbortSignal): () => void {
  flight.waiters++;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    flight.waiters = Math.max(0, flight.waiters - 1);
    if (flight.waiters === 0) flight.controller.abort();
  };
  const onAbort = () => release();
  if (signal.aborted) release();
  else signal.addEventListener("abort", onAbort, { once: true });
  return () => {
    signal.removeEventListener("abort", onAbort);
    release();
  };
}

/** Seeds all raw canonical Home resources once per bootstrap payload in a single batched write. */
export function seedCanonicalHomeResources(backend: Backend, boot: HomeBootstrap): void {
  if (seededCanonicalBoots.has(boot)) return;
  seededCanonicalBoots.add(boot);
  backend.resources.seedMany([
    { key: RESOURCE_KEYS.userStats, data: boot.stats, tags: ["progress", "traveller"] },
    { key: RESOURCE_KEYS.studySchedule, data: boot.schedule, tags: ["plan", "today", "progress"] },
    { key: RESOURCE_KEYS.studySummary, data: boot.summary, tags: ["progress", "today", "sessions"] },
    { key: RESOURCE_KEYS.questsToday, data: boot.questsToday, tags: ["plan", "today"] },
    { key: RESOURCE_KEYS.questsAll, data: boot.questsAll.quests, tags: ["plan", "today"] },
    { key: RESOURCE_KEYS.goals, data: boot.goals, tags: ["plan"] },
    { key: RESOURCE_KEYS.subjects, data: boot.subjects, tags: ["subjects"] },
    { key: RESOURCE_KEYS.progressRecord, data: { summary: boot.summary, schedule: boot.schedule }, tags: ["progress"] },
    { key: RESOURCE_KEYS.progressWeeklyQuest, data: boot.weeklyQuest, tags: ["progress", "today"] },
    { key: RESOURCE_KEYS.planQuests, data: { quests: boot.questsAll.quests, goals: boot.goals }, tags: ["plan", "today"] },
    { key: RESOURCE_KEYS.focusParty, data: boot.party, tags: ["circle", "party"] },
    { key: RESOURCE_KEYS.friends, data: boot.friends, tags: ["circle"] },
    { key: RESOURCE_KEYS.todayBriefing, data: boot.briefing.messages[0] ?? null, tags: ["sylvie"] },
    { key: RESOURCE_KEYS.todayInsights, data: boot.insights, tags: ["sylvie"] },
  ]);
}

/**
 * Starts (or joins) the single consolidated `GET /api/native/home` request for this backend.
 * Returns `null` when an older backend responds with 404 (`not-found`) so callers fall back cleanly to individual reads.
 */
export async function runHomeBootstrap(backend: Backend, signal: AbortSignal): Promise<HomeBootstrap | null> {
  const state = getBootstrapState(backend);
  if (state.unsupported) return null;
  const userId = currentUserIdOf(backend);
  if (state.recent && state.recent.userId !== userId) {
    state.recent = null;
  }
  let flight = state.flight;
  if (!flight) {
    const controller = new AbortController();
    const promise = backend.reads
      .homeBootstrap(controller.signal)
      .then((boot) => {
        state.bootstrappedUserId = userId;
        state.recent = {
          boot,
          completedAt: Date.now(),
          userId,
          consumedByToday: false,
        };
        seedCanonicalHomeResources(backend, boot);
        return boot;
      })
      .catch((error: unknown) => {
        const kind = (error as { kind?: string } | null)?.kind;
        if (kind === "not-found") {
          state.unsupported = true;
          return null;
        }
        throw error;
      })
      .finally(() => {
        if (state.flight?.controller === controller) {
          state.flight = null;
        }
      });
    flight = { promise, controller, waiters: 0 };
    state.flight = flight;
  }
  const detach = attachSignal(flight, signal);
  try {
    return await flight.promise;
  } finally {
    detach();
  }
}

/**
 * One-shot consumption of a bootstrap that just finished (e.g. triggered by FirstRun or a child quadrant
 * on warm launch) so `home-today` reuses it without firing a second `GET /api/native/home`.
 * Subsequent post-boot invalidations of `home-today` always see `consumedByToday === true` and fetch fresh data.
 */
export function consumeRecentHomeBootstrap(backend: Backend): HomeBootstrap | null {
  const state = getBootstrapState(backend);
  const recent = state.recent;
  if (!recent || recent.consumedByToday) return null;
  if (recent.userId !== currentUserIdOf(backend)) {
    state.recent = null;
    return null;
  }
  if (Date.now() - recent.completedAt >= BOOTSTRAP_COALESCE_WINDOW_MS) {
    state.recent = null;
    return null;
  }
  recent.consumedByToday = true;
  return recent.boot;
}

/** Marks the current recent bootstrap as consumed by `home-today` once `home-today` finishes loading it. */
export function markHomeBootstrapConsumedByToday(backend: Backend, boot: HomeBootstrap): void {
  const state = getBootstrapState(backend);
  if (state.recent?.boot === boot) {
    state.recent.consumedByToday = true;
  }
}

/**
 * Coordinates Home child resources with the single-flight `GET /api/native/home` bootstrap:
 * - If a bootstrap is already in flight, joins it.
 * - If a bootstrap just completed within the short boot coalescing window and `home-today` hasn't finished consuming it, reuses it.
 * - If no bootstrap has completed yet for this user (cold launch or warm-launch disk SWR refresh where child effects run before `home-today`), starts ONE single-flight bootstrap so all quadrants coalesce into a single HTTP request.
 * - After initial boot completes, targeted post-boot tag invalidations return `null` so only the invalidated endpoint refetches.
 */
export async function ensureHomeBootstrap(backend: Backend, signal: AbortSignal): Promise<HomeBootstrap | null> {
  const state = getBootstrapState(backend);
  if (state.unsupported) return null;
  const userId = currentUserIdOf(backend);

  if (state.flight) {
    const detach = attachSignal(state.flight, signal);
    try {
      return await state.flight.promise;
    } catch (error) {
      const kind = (error as { kind?: string } | null)?.kind;
      if (kind === "offline" || kind === "signed-out" || kind === "cancelled") throw error;
      return null;
    } finally {
      detach();
    }
  }

  if (
    state.recent &&
    !state.recent.consumedByToday &&
    state.recent.userId === userId &&
    Date.now() - state.recent.completedAt < BOOTSTRAP_COALESCE_WINDOW_MS
  ) {
    return state.recent.boot;
  }

  if (state.bootstrappedUserId !== userId) {
    try {
      return await runHomeBootstrap(backend, signal);
    } catch (error) {
      const kind = (error as { kind?: string } | null)?.kind;
      if (kind === "offline" || kind === "signed-out" || kind === "cancelled") throw error;
      return null;
    }
  }

  return null;
}

/** Joins an in-flight or initial-boot `GET /api/native/home` bootstrap; returns `null` for post-boot targeted refreshes. */
export const joinInFlightHomeBootstrap = ensureHomeBootstrap;

/** Returns fresh cached data from a canonical resource if present and within TTL, avoiding redundant reads across composite views. */
export function readFreshResourceData<T>(backend: Backend, definition: ResourceDefinition<T>, ttlMs: number): T | null {
  const snap = backend.resources.resource(definition).getSnapshot();
  if (snap.data === null || snap.stale || snap.updatedAt === null) return null;
  if (Date.now() - snap.updatedAt >= ttlMs) return null;
  return snap.data;
}

export const userStatsResource = (backend: Backend): ResourceDefinition<UserStats> => ({
  key: RESOURCE_KEYS.userStats,
  tags: ["progress", "traveller"],
  ttlMs: 30_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return boot.stats;
    return backend.reads.stats(signal);
  },
});

export const studyScheduleResource = (backend: Backend): ResourceDefinition<StudySchedule> => ({
  key: RESOURCE_KEYS.studySchedule,
  tags: ["plan", "today", "progress"],
  ttlMs: 60_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return boot.schedule;
    return backend.reads.schedule(signal);
  },
});

export const studySummaryResource = (backend: Backend): ResourceDefinition<StudySummary> => ({
  key: RESOURCE_KEYS.studySummary,
  tags: ["progress", "today", "sessions"],
  ttlMs: 60_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return boot.summary;
    return backend.reads.studySummary(signal);
  },
});

export const subjectsResource = (backend: Backend): ResourceDefinition<Subject[]> => ({
  key: RESOURCE_KEYS.subjects,
  tags: ["subjects"],
  ttlMs: 5 * 60_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return boot.subjects;
    return backend.reads.subjects(signal);
  },
});

export const subjectsTotalsResource = (backend: Backend): ResourceDefinition<Subject[]> => ({
  key: RESOURCE_KEYS.subjectsTotals,
  tags: ["subjects", "sessions"],
  ttlMs: 60_000,
  load: (signal) => backend.reads.subjects(signal, true),
});

export const questsTodayResource = (backend: Backend): ResourceDefinition<Quest[]> => ({
  key: RESOURCE_KEYS.questsToday,
  tags: ["plan", "today"],
  ttlMs: 60_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return boot.questsToday;
    return backend.reads.questsToday(signal);
  },
});

export const questsAllResource = (backend: Backend): ResourceDefinition<Quest[]> => ({
  key: RESOURCE_KEYS.questsAll,
  tags: ["plan", "today"],
  ttlMs: 60_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return boot.questsAll.quests;
    return (await backend.reads.plan.questPage(null, signal)).quests;
  },
});

export const goalsResource = (backend: Backend): ResourceDefinition<Goal[]> => ({
  key: RESOURCE_KEYS.goals,
  tags: ["plan"],
  ttlMs: 60_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return boot.goals;
    return backend.reads.goals(signal);
  },
});

export const focusPartyResource = (backend: Backend): ResourceDefinition<FocusParty> => ({
  key: RESOURCE_KEYS.focusParty,
  tags: ["circle", "party"],
  ttlMs: 30_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return boot.party;
    return backend.reads.party(signal);
  },
});

export const friendsResource = (backend: Backend): ResourceDefinition<Friend[]> => ({
  key: RESOURCE_KEYS.friends,
  tags: ["circle"],
  ttlMs: 60_000,
  async load(signal) {
    const boot = await joinInFlightHomeBootstrap(backend, signal);
    if (boot) return boot.friends;
    return backend.reads.friends(signal);
  },
});
