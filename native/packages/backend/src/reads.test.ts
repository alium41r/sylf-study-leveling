import { describe, expect, it, vi } from "vitest";
import { createBackendClient } from "./client";
import { homeBootstrapSchema } from "./contracts";
import { createReads } from "./reads";

function readsWith(respond: (path: string) => unknown) {
  const paths: string[] = [];
  const transport = vi.fn(async (path: string) => {
    paths.push(path);
    return Response.json(respond(path));
  });
  const client = createBackendClient({ transport });
  return { paths, reads: createReads(client) };
}

const SAMPLE_HOME_BOOTSTRAP = {
  today: "2026-11-24",
  stats: {
    id: 7,
    username: "alice",
    name: "Alice",
    hunterRank: "C",
    level: 12,
    currentXP: 450,
    xpToNextLevel: 1000,
    streakDays: 5,
    sylph: 320,
    hasCompletedOnboarding: true,
  },
  schedule: { dailyGoalMinutes: 120, restDays: [0] },
  questsToday: [
    { id: 101, title: "Chem practice", status: "ACTIVE", scheduledFor: "2026-11-24", subjectId: 2, plannedMinutes: 45 },
  ],
  questsAll: {
    quests: [
      { id: 101, title: "Chem practice", status: "ACTIVE", scheduledFor: "2026-11-24", subjectId: 2, plannedMinutes: 45 },
    ],
    nextCursor: null,
  },
  goals: [{ id: 11, title: "Midterm", status: "ACTIVE", targetDate: "2026-12-01", quests: [{ id: 101, status: "ACTIVE" }] }],
  todayEvents: {
    events: [
      { id: "ev-1", title: "Lecture", allDay: false, startDate: "2026-11-24", endDate: "2026-11-24", startsAt: "2026-11-24T09:00:00.000Z", endsAt: "2026-11-24T10:00:00.000Z" },
    ],
  },
  summary: {
    dailyStudy: [{ date: "2026-11-24", minutes: 60 }],
    subjectBreakdown: [{ name: "Chemistry", color: "#5b8def", seconds: 3600, minutes: 60, sessions: 1 }],
    todayDate: "2026-11-24",
    summary: { totalSessions: 12, activeDaysLast30: 8, avgSessionSeconds: 1800, longestSessionSeconds: 3600 },
  },
  subjects: [{ id: 2, name: "Chemistry", code: "CHEM", color: "#5b8def" }],
  weeklyQuest: { targetMinutes: 300, progressMinutes: 120, percentComplete: 40, isCompleted: false, weekKey: "2026-W48" },
  friends: [
    { id: 8, name: "Bob", username: "bob", hunterRank: "D", level: 6, todaySeconds: 1800, isOnline: true, isStudying: true, activeSessionStartedAt: "2026-11-24T08:00:00.000Z" },
  ],
  friendRequests: [{ id: 55, sender: { id: 9, name: "Cara", username: "cara" } }],
  party: { activeParty: null, pendingInvites: [] },
  briefing: { messages: [] },
  insights: [{ id: 3, category: "momentum", content: "Strong morning streak." }],
};

describe("Phase 2 lean reads & homeBootstrap contract", () => {
  it("requests compact=1 for friends and friendRequests", async () => {
    const { paths, reads } = readsWith((path) => (path.startsWith("/api/friends/requests") ? SAMPLE_HOME_BOOTSTRAP.friendRequests : SAMPLE_HOME_BOOTSTRAP.friends));
    const signal = new AbortController().signal;
    expect(await reads.friends(signal)).toHaveLength(1);
    expect(await reads.friendRequests(signal)).toHaveLength(1);
    expect(paths).toEqual(["/api/friends?compact=1", "/api/friends/requests?compact=1"]);
  });

  it("keeps calendar default unchanged and appends eventsOnly=1 only when requested", async () => {
    const { paths, reads } = readsWith(() => SAMPLE_HOME_BOOTSTRAP.todayEvents);
    const signal = new AbortController().signal;
    await reads.calendar("2026-11-24", "2026-11-25", signal);
    await reads.calendar("2026-11-24", "2026-11-25", signal, { eventsOnly: false });
    await reads.calendar("2026-11-24", "2026-11-25", signal, { eventsOnly: true });
    expect(paths).toEqual([
      "/api/calendar/personal?start=2026-11-24&end=2026-11-25",
      "/api/calendar/personal?start=2026-11-24&end=2026-11-25",
      "/api/calendar/personal?start=2026-11-24&end=2026-11-25&eventsOnly=1",
    ]);
  });

  it("parses GET /api/native/home through homeBootstrapSchema", async () => {
    const { paths, reads } = readsWith(() => ({ ...SAMPLE_HOME_BOOTSTRAP, extraServerField: "allowed" }));
    const result = await reads.homeBootstrap(new AbortController().signal);
    expect(paths).toEqual(["/api/native/home"]);
    expect(result.today).toBe("2026-11-24");
    expect(result.stats.level).toBe(12);
    expect(result.weeklyQuest.percentComplete).toBe(40);
    expect(result.friends[0].username).toBe("bob");
    expect(result.todayEvents.events[0].id).toBe("ev-1");
  });

  it("rejects malformed homeBootstrap payloads at the contract boundary", () => {
    const broken = { ...SAMPLE_HOME_BOOTSTRAP, weeklyQuest: { targetMinutes: "bad" } };
    expect(homeBootstrapSchema.safeParse(broken).success).toBe(false);
  });
});
