// Home's mappers against the shapes the server really sends. They hold no rule of the server's: a quest gets no invented time, a hidden value stays hidden, and
// levels, ranks and rewards pass through untouched.
import { describe, expect, it, vi } from "vitest";
import type { Backend, CalendarEvent, Friend, HomeBootstrap, Quest, UserStats, StudySummary } from "@sylf/backend";
import {
  HOME_HYDRATION_KEYS,
  RESOURCE_KEYS,
  focusPartyResource,
  friendsResource,
  goalsResource,
  questsAllResource,
  studyScheduleResource,
  studySummaryResource,
  subjectsResource,
  userStatsResource,
} from "../../../shell/resources";
import { liveHomeViews, localDay, mapCircle, mapProgress, mapRecent, mapToday, mapTodaySessionCount } from "./live";

const at = (hour: number, minute = 0) => new Date(2026, 10, 2, hour, minute);
const event = (id: string, start: Date, end: Date, overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, title: id, allDay: false, startDate: localDay(start), endDate: localDay(end), startsAt: start.toISOString(), endsAt: end.toISOString(), ...overrides });
const quest = (id: number, overrides: Partial<Quest> = {}): Quest => ({ id, title: `Quest ${id}`, status: "PENDING", scheduledFor: "2026-11-02", subjectId: 9, targetMinutes: 30, subject: { id: 9, name: "Physics" }, ...overrides });
const schedule = { dailyGoalMinutes: 120, restDays: [0] };

describe("Today", () => {
  it("puts timed events on the line, past then next then later, and never gives a quest a time", () => {
    const view = mapToday([event("later", at(16), at(17)), event("seminar", at(9), at(10)), event("next", at(13), at(14))], [quest(1), quest(2, { status: "COMPLETED" }), quest(3)], schedule, null, at(11));
    expect(view.entries.map((entry) => [entry.title, entry.state])).toEqual([["seminar", "past"], ["next", "next"], ["later", "later"]]);
    expect(view.objectives.map((objective) => objective.title)).toEqual(["Quest 1", "Quest 3", "Quest 2"]);
    expect(view.objectives[0]).toMatchObject({ questId: 1, subject: "Physics", subjectId: 9, minutes: 30, detail: "Physics, 30 min" });
    expect(view.objectives[0]).not.toHaveProperty("startsAt");
    expect(view.summary).toBe("2 quests to finish, and 2 events ahead.");
  });

  it("counts real study blocks toward planned time, without including a class", () => {
    const view = mapToday([event("class", at(8), at(9)), event("study", at(12), at(12, 45), { category: "time-block" })], [], schedule, { dailyStudy: [], todayDate: "2026-11-02" }, at(11));
    expect(view.entries[0].minutes).toBeUndefined();
    expect(view.entries[1].minutes).toBe(45);
    expect(view.target).toEqual({ studied: 0, goal: 120, rest: false });
    expect(mapToday([], [], schedule, null, at(11)).target).toBeUndefined();
  });

  it("keeps an event that started before now and has not ended as the next thing", () => {
    expect(mapToday([event("now", at(10), at(12))], [], schedule, null, at(11)).entries[0].state).toBe("next");
  });

  it("leaves all-day events off the line, and other days out", () => {
    const view = mapToday([event("trip", at(0), at(0), { allDay: true, startsAt: null, endsAt: null, title: "Field trip" }), event("tomorrow", new Date(2026, 10, 3, 9), new Date(2026, 10, 3, 10))], [], schedule, null, at(11));
    expect(view.entries).toEqual([]);
    expect(view.allDay).toEqual(["Field trip"]);
  });

  it("says a rest day is one, and says when everything is done", () => {
    expect(mapToday([], [], schedule, { dailyStudy: [], todayDate: "2026-11-01" }, at(11)).summary).toBe("A rest day. Nothing is planned.");
    expect(mapToday([], [], schedule, null, at(11)).summary).toBe("Nothing is planned yet.");
    expect(mapToday([], [quest(1, { status: "COMPLETED" })], schedule, null, at(11)).summary).toBe("Everything for today is done.");
  });
});

describe("Focus history", () => {
  it("names a session after its quest, then its subject, and hides a tap that lasted nothing", () => {
    const row = { startedAt: at(9).toISOString(), endedAt: at(10).toISOString(), breakSeconds: 0, focusRate: null, subjectColor: null };
    const recent = mapRecent({ nextCursor: null, sessions: [{ ...row, id: 1, durationSeconds: 1500, subjectName: "Physics", questTitle: "Past paper" }, { ...row, id: 2, durationSeconds: 600, subjectName: "Physics", questTitle: null }, { ...row, id: 3, durationSeconds: 90, subjectName: null, questTitle: null }, { ...row, id: 4, durationSeconds: 0, subjectName: null, questTitle: null }] }, at(11));
    expect(recent.map((session) => [session.title, session.minutes, session.seconds])).toEqual([["Past paper", 25, 1500], ["Physics", 10, 600], ["Study session", 2, 90]]);
    expect(recent[0].detail).toContain("Physics. Today");
  });

  it("counts all non-empty sessions from today beyond mapRecent's 8-row preview cap", () => {
    const now = at(18);
    const yesterday = new Date(2026, 10, 1, 16, 0);
    const sessions = [
      ...Array.from({ length: 10 }, (_, idx) => ({
        id: idx + 1,
        durationSeconds: 300,
        breakSeconds: 0,
        focusRate: null,
        startedAt: at(8 + idx).toISOString(),
        endedAt: at(8 + idx, 5).toISOString(),
        subjectName: null,
        subjectColor: null,
        questTitle: null,
      })),
      {
        id: 11,
        durationSeconds: 0,
        breakSeconds: 0,
        focusRate: null,
        startedAt: at(7).toISOString(),
        endedAt: at(7).toISOString(),
        subjectName: null,
        subjectColor: null,
        questTitle: null,
      },
      {
        id: 12,
        durationSeconds: 1200,
        breakSeconds: 0,
        focusRate: null,
        startedAt: yesterday.toISOString(),
        endedAt: yesterday.toISOString(),
        subjectName: null,
        subjectColor: null,
        questTitle: null,
      },
    ];
    expect(mapRecent({ sessions, nextCursor: null }, now)).toHaveLength(8);
    expect(mapTodaySessionCount({ sessions, nextCursor: null }, now)).toBe(10);
  });
});

describe("Progress", () => {
  const stats: UserStats = { hunterRank: "D", level: 12, currentXP: 320, xpToNextLevel: 500, streakDays: 1, totalStudySeconds: 7200 };
  const summary: StudySummary = { todayDate: "2026-11-04", dailyStudy: [{ date: "2026-11-01", minutes: 999 }, { date: "2026-11-02", minutes: 60 }, { date: "2026-11-04", minutes: 30 }], subjectBreakdown: [{ name: "Physics", color: "BLUE", seconds: 3000, minutes: 50, sessions: 2 }, { name: "Maths", color: "ROSE", seconds: 1000, minutes: 16, sessions: 1 }], summary: { totalSessions: 3, activeDaysLast30: 2, avgSessionSeconds: 1000, longestSessionSeconds: 2000 } };

  it("reads level, rank and streak as the server gives them, and adds up only this week", () => {
    const view = mapProgress(stats, summary, []);
    expect(view).toMatchObject({ level: 12, rank: "Rank D", levelProgress: 0.64, levelDetail: "320 of 500 XP" });
    expect(view.week.map((day) => day.day)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(view.week.find((day) => day.today)).toMatchObject({ day: "Wed", minutes: 30 });
    expect(view.stats[0]).toMatchObject({ id: "week", value: "1.5", unit: "hr" });
    expect(view.stats[1]).toMatchObject({ value: "1", unit: "day" });
    expect(mapProgress({ ...stats, totalStudySeconds: 72 }, { ...summary, dailyStudy: [{ date: "2026-11-04", minutes: 1.2 }] }, []).stats.map((stat) => [stat.value, stat.unit])).toEqual([["1", "min"], ["1", "day"], ["1", "min"]]);
    expect(view.subjects).toEqual([{ id: "Physics", name: "Physics", share: 0.75 }, { id: "Maths", name: "Maths", share: 0.25 }]);
  });

  it("puts what can be claimed first, then what is closest", () => {
    const record = (id: string, currentProgress: number, target: number, isClaimed = false) => ({ id, title: id, description: "", target, currentProgress, isClaimed });
    const view = mapProgress(stats, summary, [record("far", 1, 100), record("done", 1, 1, true), record("near", 9, 10), record("ready", 5, 5)]);
    expect(view.achievements.map((item) => [item.id, item.earned, item.claimable])).toEqual([["ready", false, true], ["near", false, false], ["far", false, false], ["done", true, false]]);
  });

  it("is honest on an empty account", () => {
    const view = mapProgress({ ...stats, level: 1, currentXP: 0, xpToNextLevel: 182, streakDays: 0, totalStudySeconds: 0 }, { ...summary, dailyStudy: [], subjectBreakdown: [] }, []);
    expect(view.levelProgress).toBe(0);
    expect(view.subjects).toEqual([]);
    expect(view.week.every((day) => day.minutes === 0)).toBe(true);
  });
});

describe("Circle", () => {
  const friend = (overrides: Partial<Friend>): Friend => ({ id: 1, name: "Amara", username: "amara", hunterRank: "C", level: 8, todaySeconds: 2700, isOnline: false, isStudying: false, activeSessionStartedAt: null, visible: { hours: true, session: true, online: true, rank: true }, ...overrides });
  const none = { activeParty: null, pendingInvites: [] };

  it("says hidden for what a friend hides, and never zero", () => {
    const [person] = mapCircle([friend({ hunterRank: null, level: null, todaySeconds: 0, visible: { hours: false, session: false, online: false, rank: false } })], none, [], at(11)).people;
    expect(person.status).toBe("Status hidden");
    expect(person.detail).toBe("Level hidden. Hours hidden");
    expect(JSON.stringify(person)).not.toMatch(/\b0\b/);
  });

  it("shows what is real", () => {
    const view = mapCircle([friend({ isStudying: true, activeSessionStartedAt: at(10, 30).toISOString() }), friend({ id: 2, isOnline: true, todaySeconds: 0 })], none, [], at(11));
    expect(view.people[0]).toMatchObject({ status: "Studying, 30 min", presence: "focusing", detail: "Level 8, Rank C. 45 min today" });
    expect(view.people[1]).toMatchObject({ status: "Online", presence: "online", detail: "Level 8, Rank C. Nothing today" });
  });

  it("carries a party, its invitations and friend requests, with no schedule", () => {
    const view = mapCircle([], { activeParty: { id: 4, name: "Exam prep", memberCount: 3 }, pendingInvites: [{ id: 5, partyName: "Night owls", senderName: null, senderUsername: "mei" }] }, [{ id: 6, sender: { id: 2, name: "Jonas", username: "jonas" } }], at(11));
    expect(view.parties).toEqual([{ id: "4", name: "Exam prep", members: 3, inSession: false }]);
    expect(view.invites).toEqual([{ id: "5", name: "Night owls", from: "mei" }]);
    expect(view.requests).toEqual([{ id: 6, name: "Jonas" }]);
  });
});

describe("Home bootstrap hydration & fallback", () => {
  const sampleBoot: HomeBootstrap = {
    today: "2026-11-02",
    stats: { hunterRank: "D", level: 9, currentXP: 200, xpToNextLevel: 400, streakDays: 4, hasCompletedOnboarding: true },
    schedule: { dailyGoalMinutes: 90, restDays: [0] },
    questsToday: [quest(1)],
    questsAll: { quests: [quest(1), quest(2, { scheduledFor: "2026-11-05" })], nextCursor: null },
    goals: [{ id: 10, title: "Physics exam", status: "ACTIVE", quests: [{ id: 1, status: "PENDING" }] }],
    todayEvents: { events: [event("e1", at(13), at(14))] },
    summary: { todayDate: "2026-11-02", dailyStudy: [{ date: "2026-11-02", minutes: 30 }], subjectBreakdown: [], summary: { totalSessions: 1, activeDaysLast30: 1, avgSessionSeconds: 1800, longestSessionSeconds: 1800 } },
    subjects: [{ id: 9, name: "Physics", color: "BLUE" }],
    weeklyQuest: { targetMinutes: 240, progressMinutes: 60, percentComplete: 25, isCompleted: false },
    friends: [],
    friendRequests: [],
    party: { activeParty: null, pendingInvites: [] },
    briefing: { messages: [] },
    insights: [],
  };

  it("hydrates all canonical Home keys from a single homeBootstrap call without firing individual reads", async () => {
    const { createResourceStore } = await import("@sylf/backend");
    const resources = createResourceStore();
    const homeBootstrap = vi.fn(async () => sampleBoot);
    const statsRead = vi.fn(async () => sampleBoot.stats);
    const scheduleRead = vi.fn(async () => sampleBoot.schedule);
    const backend = {
      resources,
      reads: { homeBootstrap, stats: statsRead, schedule: scheduleRead },
    } as unknown as Backend;

    const views = liveHomeViews(backend);
    const todayView = await views.today.load(new AbortController().signal);
    expect(homeBootstrap).toHaveBeenCalledTimes(1);
    expect(todayView.objectives).toHaveLength(1);
    expect(todayView.target).toEqual({ studied: 30, goal: 90, rest: false });

    const statsRes = resources.resource({ key: RESOURCE_KEYS.userStats, load: statsRead, ttlMs: 30_000 });
    statsRes.subscribe(() => undefined);
    expect(statsRes.getSnapshot().data).toMatchObject({ level: 9, hunterRank: "D" });
    expect(statsRead).not.toHaveBeenCalled();

    const schedRes = resources.resource({ key: RESOURCE_KEYS.studySchedule, load: scheduleRead, ttlMs: 60_000 });
    schedRes.subscribe(() => undefined);
    expect(schedRes.getSnapshot().data).toEqual({ dailyGoalMinutes: 90, restDays: [0] });
    expect(scheduleRead).not.toHaveBeenCalled();
  });

  it("falls back to individual reads with eventsOnly=true when /api/native/home returns not-found", async () => {
    const { createResourceStore } = await import("@sylf/backend");
    const resources = createResourceStore();
    const homeBootstrap = vi.fn(async () => {
      throw Object.assign(new Error("Not found"), { kind: "not-found" });
    });
    const calendar = vi.fn(async () => sampleBoot.todayEvents);
    const backend = {
      resources,
      reads: {
        homeBootstrap,
        questsToday: vi.fn(async () => sampleBoot.questsToday),
        schedule: vi.fn(async () => sampleBoot.schedule),
        calendar,
        studySummary: vi.fn(async () => sampleBoot.summary),
      },
    } as unknown as Backend;

    const views = liveHomeViews(backend);
    const todayView = await views.today.load(new AbortController().signal);
    expect(todayView.objectives).toHaveLength(1);
    expect(calendar).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.any(AbortSignal), { eventsOnly: true });
  });

  it("coalesces warm-launch child SWR refreshes before home-today into ONE homeBootstrap call and preserves targeted post-boot invalidations", async () => {
    const { createResourceStore } = await import("@sylf/backend");
    const ownerId = 42;
    const diskUpdatedAt = Date.now() - 120_000;
    const cachedRecords = new Map<string, { key: string; ownerId: number; tags: string[]; data: unknown; updatedAt: number; schemaVersion: number }>();
    const putCached = (key: string, data: unknown, tags: string[] = []) => {
      cachedRecords.set(key, { key, ownerId, tags, data, updatedAt: diskUpdatedAt, schemaVersion: 1 });
    };
    putCached(RESOURCE_KEYS.homeToday, mapToday(sampleBoot.todayEvents.events, sampleBoot.questsToday, sampleBoot.schedule, sampleBoot.summary, at(11)), ["today", "sessions", "plan"]);
    putCached(RESOURCE_KEYS.userStats, sampleBoot.stats, ["progress", "traveller"]);
    putCached(RESOURCE_KEYS.studySchedule, sampleBoot.schedule, ["plan", "today", "progress"]);
    putCached(RESOURCE_KEYS.studySummary, sampleBoot.summary, ["progress", "today", "sessions"]);
    putCached(RESOURCE_KEYS.subjects, sampleBoot.subjects, ["subjects"]);
    putCached(RESOURCE_KEYS.goals, sampleBoot.goals, ["plan"]);
    putCached(RESOURCE_KEYS.questsAll, sampleBoot.questsAll.quests, ["plan", "today"]);
    putCached(RESOURCE_KEYS.friends, sampleBoot.friends, ["circle"]);
    putCached(RESOURCE_KEYS.focusParty, sampleBoot.party, ["circle", "party"]);
    putCached(RESOURCE_KEYS.homeCircle, mapCircle(sampleBoot.friends, sampleBoot.party, sampleBoot.friendRequests, at(11)), ["circle"]);

    const cache = {
      async get(_owner: number, key: string) { return cachedRecords.get(key) ?? null; },
      async getMany(_owner: number, keys: readonly string[]) {
        const out: Record<string, (typeof cachedRecords extends Map<string, infer V> ? V : never)> = {};
        for (const key of keys) {
          const rec = cachedRecords.get(key);
          if (rec) out[key] = rec;
        }
        return out;
      },
      async put(rec: { key: string; ownerId: number; tags: string[]; data: unknown; updatedAt: number; schemaVersion: number }) { cachedRecords.set(rec.key, rec); },
      async putMany(recs: readonly { key: string; ownerId: number; tags: string[]; data: unknown; updatedAt: number; schemaVersion: number }[]) {
        for (const rec of recs) cachedRecords.set(rec.key, rec);
      },
      async delete(_owner: number, key: string) { cachedRecords.delete(key); },
      async deleteByOwner() { cachedRecords.clear(); },
      async clearAll() { cachedRecords.clear(); },
    };

    const resources = createResourceStore({ cache, getOwnerId: () => ownerId });
    await resources.hydrate(ownerId, HOME_HYDRATION_KEYS);

    let resolveBoot!: (boot: HomeBootstrap) => void;
    const homeBootstrap = vi.fn(() => new Promise<HomeBootstrap>((resolve) => { resolveBoot = resolve; }));
    const statsRead = vi.fn(async () => sampleBoot.stats);
    const scheduleRead = vi.fn(async () => sampleBoot.schedule);
    const summaryRead = vi.fn(async () => sampleBoot.summary);
    const subjectsRead = vi.fn(async () => sampleBoot.subjects);
    const goalsRead = vi.fn(async () => sampleBoot.goals);
    const questPageRead = vi.fn(async () => sampleBoot.questsAll);
    const friendsRead = vi.fn(async () => sampleBoot.friends);
    const partyRead = vi.fn(async () => sampleBoot.party);
    const friendRequestsRead = vi.fn(async () => sampleBoot.friendRequests);

    const backend = {
      auth: { getSnapshot: () => ({ status: "signed-in" as const, userId: ownerId, user: null, ended: false }) },
      resources,
      reads: {
        homeBootstrap,
        stats: statsRead,
        schedule: scheduleRead,
        studySummary: summaryRead,
        subjects: subjectsRead,
        goals: goalsRead,
        friends: friendsRead,
        party: partyRead,
        friendRequests: friendRequestsRead,
        plan: { questPage: questPageRead },
      },
    } as unknown as Backend;

    const views = liveHomeViews(backend);
    // Warm launch: child quadrant resources subscribe BEFORE TodayDestination's home-today.
    const unsubs = [
      resources.resource(userStatsResource(backend)).subscribe(() => undefined),
      resources.resource(studyScheduleResource(backend)).subscribe(() => undefined),
      resources.resource(studySummaryResource(backend)).subscribe(() => undefined),
      resources.resource(subjectsResource(backend)).subscribe(() => undefined),
      resources.resource(goalsResource(backend)).subscribe(() => undefined),
      resources.resource(questsAllResource(backend)).subscribe(() => undefined),
      resources.resource(friendsResource(backend)).subscribe(() => undefined),
      resources.resource(focusPartyResource(backend)).subscribe(() => undefined),
      resources.resource(views.circle).subscribe(() => undefined),
      resources.resource(views.today).subscribe(() => undefined),
    ];

    expect(homeBootstrap).toHaveBeenCalledTimes(1);
    resolveBoot(sampleBoot);
    await new Promise((r) => setTimeout(r, 10));

    expect(homeBootstrap).toHaveBeenCalledTimes(1);
    expect(statsRead).not.toHaveBeenCalled();
    expect(scheduleRead).not.toHaveBeenCalled();
    expect(summaryRead).not.toHaveBeenCalled();
    expect(subjectsRead).not.toHaveBeenCalled();
    expect(goalsRead).not.toHaveBeenCalled();
    expect(questPageRead).not.toHaveBeenCalled();
    expect(friendsRead).not.toHaveBeenCalled();
    expect(partyRead).not.toHaveBeenCalled();
    expect(friendRequestsRead).not.toHaveBeenCalled();

    // Post-boot targeted tag invalidation ("circle") must NOT re-trigger full homeBootstrap.
    resources.invalidate("circle");
    await new Promise((r) => setTimeout(r, 10));
    expect(homeBootstrap).toHaveBeenCalledTimes(1);
    expect(friendsRead).toHaveBeenCalled();
    expect(partyRead).toHaveBeenCalled();
    expect(friendRequestsRead).toHaveBeenCalled();

    // Post-boot "today" invalidation MUST fetch fresh homeBootstrap (never serving stale boot).
    homeBootstrap.mockImplementationOnce(async () => sampleBoot);
    resources.invalidate("today");
    await new Promise((r) => setTimeout(r, 10));
    expect(homeBootstrap).toHaveBeenCalledTimes(2);

    unsubs.forEach((unsub) => unsub());
  });

  it("reuses FirstRun's just-completed bootstrap when home-today mounts right afterward", async () => {
    const { createResourceStore } = await import("@sylf/backend");
    const resources = createResourceStore();
    const homeBootstrap = vi.fn(async () => sampleBoot);
    const statsRead = vi.fn(async () => sampleBoot.stats);
    const backend = {
      auth: { getSnapshot: () => ({ status: "signed-in" as const, userId: 7, user: null, ended: false }) },
      resources,
      reads: { homeBootstrap, stats: statsRead },
    } as unknown as Backend;

    // FirstRun subscribes to user-stats before HomeSpace/TodayDestination mounts.
    const statsRes = resources.resource(userStatsResource(backend));
    const unsubStats = statsRes.subscribe(() => undefined);
    await new Promise((r) => setTimeout(r, 10));
    expect(homeBootstrap).toHaveBeenCalledTimes(1);
    expect(statsRead).not.toHaveBeenCalled();
    expect(statsRes.getSnapshot().data).toMatchObject({ level: 9 });

    // TodayDestination mounts shortly after and loads home-today.
    const views = liveHomeViews(backend);
    const todayView = await views.today.load(new AbortController().signal);
    expect(todayView.objectives).toHaveLength(1);
    expect(homeBootstrap).toHaveBeenCalledTimes(1);

    unsubStats();
  });
});
