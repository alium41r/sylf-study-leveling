/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import {
  clampLiveSessionElapsedSeconds,
  MAX_LIVE_STUDY_PRESENCE_SECONDS,
  studySessionIsPubliclyLive,
} from "@/lib/session-math";
import {
  isStaleAbandonedSession,
  lastSessionActivityAt,
} from "@/lib/planner/v2/server/sessions";
import { prisma } from "@/lib/prisma";

const mockPush = vi.fn();
const mockRefreshStats = vi.fn(async () => {});
const authMock = vi.hoisted(() => ({
  user: {
    id: 10,
    username: "dark",
    name: "dark",
    hunterRank: "C",
    level: 43,
    activeSessionId: null as number | null,
    activeSessionStartedAt: null as string | null,
    activeSessionRunningSince: null as string | null,
    activeSessionState: null as "RUNNING" | "PAUSED" | null,
    activeSessionSubjectId: null as number | null,
    activeSessionSubjectName: null as string | null,
    activeSessionQuestId: null as number | null,
    activeSessionStudySeconds: 0,
  } as Record<string, unknown> | null,
}));

const endOpenSessionsMock = vi.hoisted(() => vi.fn());
const getSessionMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/social",
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({
    user: authMock.user,
    isLoading: false,
    refreshStats: mockRefreshStats,
  }),
}));

vi.mock("@/lib/auth-server", () => ({
  getSession: (...args: unknown[]) => getSessionMock(...args),
}));

vi.mock("@/lib/planner/v2/server/sessions-web", () => ({
  durableSessions: () => ({
    endOpenSessions: (...args: unknown[]) => endOpenSessionsMock(...args),
  }),
}));

import { GET as getUserStats } from "@/app/api/user/stats/route";
import { POST as postEndSession } from "@/app/api/sessions/end/route";
import { leaveParty } from "@/lib/focus-party-service";
import { MinimizedFocusRoomCard } from "@/app/components/MinimizedFocusRoomCard";

let visibilityState: DocumentVisibilityState = "visible";

function setVisibility(state: DocumentVisibilityState, dispatch = false) {
  visibilityState = state;
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibilityState,
  });
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => visibilityState === "hidden",
  });
  if (dispatch) {
    document.dispatchEvent(new Event("visibilitychange"));
  }
}

describe("Active study session & 38-hour zombie glitch regressions", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    setVisibility("visible");
    authMock.user = {
      id: 10,
      username: "dark",
      name: "dark",
      hunterRank: "C",
      level: 43,
      activeSessionId: null,
      activeSessionStartedAt: null,
      activeSessionRunningSince: null,
      activeSessionState: null,
      activeSessionSubjectId: null,
      activeSessionSubjectName: null,
      activeSessionQuestId: null,
      activeSessionStudySeconds: 0,
    };
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe("zombie session presence caps", () => {
    it("excludes 38-hour-old V2 RUNNING sessions from public studying indicators while keeping fresh ones live", () => {
      const now = Date.now();
      const thirtyEightHoursAgo = new Date(now - 38.5 * 3600 * 1000);
      const tenMinutesAgo = new Date(now - 10 * 60 * 1000);

      expect(
        studySessionIsPubliclyLive(
          {
            executionState: "RUNNING",
            startedAt: thirtyEightHoursAgo,
            runningSince: thirtyEightHoursAgo,
            endedAt: null,
            durationSeconds: 0,
          },
          now
        )
      ).toBe(false);

      expect(
        studySessionIsPubliclyLive(
          {
            executionState: "RUNNING",
            startedAt: tenMinutesAgo,
            runningSince: tenMinutesAgo,
            endedAt: null,
            durationSeconds: 600,
          },
          now
        )
      ).toBe(true);

      expect(clampLiveSessionElapsedSeconds(thirtyEightHoursAgo, now)).toBe(
        MAX_LIVE_STUDY_PRESENCE_SECONDS
      );
    });

    it("detects >12h stale abandoned sessions and derives their honest last-activity end timestamp", () => {
      const serverNow = new Date("2026-12-30T07:21:00.000Z");
      const zombie = {
        startedAt: new Date("2026-12-28T16:29:56.184Z"),
        runningSince: new Date("2026-12-28T16:29:56.184Z"),
        durationSeconds: 607,
        breakSeconds: 0,
        executionContext: {
          timezone: "Asia/Karachi",
          actualCivilDate: "2026-12-28",
          lastTransitionAt: "2026-12-28T16:40:03.570Z",
        },
      };
      expect(isStaleAbandonedSession(zombie, serverNow)).toBe(true);
      expect(lastSessionActivityAt(zombie, serverNow).toISOString()).toBe(
        "2026-12-28T16:40:03.570Z"
      );

      const fresh = {
        startedAt: new Date(serverNow.getTime() - 6 * 60_000),
        runningSince: new Date(serverNow.getTime() - 6 * 60_000),
        durationSeconds: 0,
        breakSeconds: 0,
        executionContext: null,
      };
      expect(isStaleAbandonedSession(fresh, serverNow)).toBe(false);
    });
  });

  describe("GET /api/user/stats — owner visibility of prior-day open sessions", () => {
    it("surfaces a 38-hour-old open session to the owner without inflating todayStudySeconds", async () => {
      getSessionMock.mockResolvedValue({ userId: 10 });
      vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
        id: 10,
        email: "dark@sylf.dev",
        username: "dark",
        name: "dark",
        password: "hash",
        level: 43,
        timezone: "UTC",
        hp: 100,
        maxHp: 100,
      } as NonNullable<Awaited<ReturnType<typeof prisma.user.findUnique>>>);

      const thirtyEightHoursAgo = new Date(Date.now() - 38.5 * 3600 * 1000);
      vi.spyOn(prisma.studySession, "findMany").mockResolvedValue([
        {
          id: 999,
          subjectId: 5,
          questId: null,
          durationMinutes: 15,
          durationSeconds: 900,
          startedAt: thirtyEightHoursAgo,
          endedAt: null,
          executionState: "RUNNING",
          runningSince: thirtyEightHoursAgo,
          executionContext: { actualCivilDate: "2020-01-01", timezone: "UTC" },
          subject: { name: "Physics" },
        },
      ] as unknown as Awaited<ReturnType<typeof prisma.studySession.findMany>>);

      const res = await getUserStats(new NextRequest("http://localhost/api/user/stats"));
      expect(res.status).toBe(200);
      const body = await res.json();

      // Prior-day zombie session must NOT inflate today's totals...
      expect(body.todayStudySeconds).toBe(0);
      expect(body.completedTodaySeconds).toBe(0);
      // ...but MUST surface to the owner so the top-center bar shows it and lets them end it!
      expect(body.activeSessionId).toBe(999);
      expect(body.activeSessionState).toBe("RUNNING");
      expect(body.activeSessionStartedAt).toBe(thirtyEightHoursAgo.toISOString());
      expect(body.activeSessionSubjectName).toBe("Physics");
    });
  });

  describe("POST /api/sessions/end", () => {
    it("rejects unauthenticated callers and account mismatches, and ends open sessions atomically", async () => {
      getSessionMock.mockResolvedValueOnce(null);
      const unauth = await postEndSession(
        new NextRequest("http://localhost/api/sessions/end", { method: "POST", body: "{}" })
      );
      expect(unauth.status).toBe(401);

      getSessionMock.mockResolvedValueOnce({ userId: 10 });
      const mismatch = await postEndSession(
        new NextRequest("http://localhost/api/sessions/end", {
          method: "POST",
          body: JSON.stringify({ expectedOwnerId: 99 }),
        })
      );
      expect(mismatch.status).toBe(409);

      getSessionMock.mockResolvedValueOnce({ userId: 10 });
      endOpenSessionsMock.mockResolvedValueOnce({
        endedCount: 1,
        endedSessionIds: [999],
        settlement: { sessionId: 999, isFinal: true },
      });
      const ok = await postEndSession(
        new NextRequest("http://localhost/api/sessions/end", {
          method: "POST",
          body: JSON.stringify({ sessionId: 999, expectedOwnerId: 10 }),
        })
      );
      expect(ok.status).toBe(200);
      expect(endOpenSessionsMock).toHaveBeenCalledWith(
        10,
        expect.objectContaining({ sessionId: 999 })
      );
    });
  });

  describe("leaveParty empty-room session sweep", () => {
    it("closes any lingering open FocusSession when the last member leaves and disbands the room", async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([
        { result: { success: true, partyDisbanded: true, remainingMembers: 0 } },
      ]);
      const memberUpdateSpy = vi
        .spyOn(prisma.focusSessionMember, "updateMany")
        .mockResolvedValueOnce({ count: 1 });
      const sessionUpdateSpy = vi
        .spyOn(prisma.focusSession, "updateMany")
        .mockResolvedValueOnce({ count: 1 });

      const result = await leaveParty(77, 10);
      expect(result.partyDisbanded).toBe(true);
      expect(memberUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ session: { partyId: 77, endedAt: null } }),
        })
      );
      expect(sessionUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { partyId: 77, endedAt: null },
        })
      );
    });

    it("does NOT end the FocusSession when other members remain in the room", async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([
        { result: { success: true, partyDisbanded: false, remainingMembers: 2, leaderId: 11 } },
      ]);
      const sessionUpdateSpy = vi.spyOn(prisma.focusSession, "updateMany");

      const result = await leaveParty(77, 10);
      expect(result.partyDisbanded).toBe(false);
      expect(sessionUpdateSpy).not.toHaveBeenCalled();
    });
  });

  describe("Top-center Studying bar (MinimizedFocusRoomCard)", () => {
    it("surfaces a solo local timer exited from /focus and ends both localStorage and server on End", async () => {
      const now = Date.now();
      localStorage.setItem(
        "runningTimerState_5_none_10",
        JSON.stringify({
          v: 2,
          cacheVersion: 3,
          ownerId: 10,
          focusMs: 120_000,
          breakMs: 0,
          runningSinceMs: now - 5_000,
          isPaused: false,
          phase: "focus",
          remainingMs: null,
          sessionId: 444,
          timestamp: now,
        })
      );

      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (url === "/api/focus-party") {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ activeParty: null }) });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      await act(async () => {
        render(<MinimizedFocusRoomCard />);
      });

      const bar = await screen.findByTestId("minimized-focus-room-card");
      expect(bar).toHaveAttribute("data-study-source", "local");
      expect(screen.getByText("Studying")).toBeInTheDocument();
      expect(screen.getByTestId("minimized-room-clock")).toHaveTextContent("00:02:05");

      fireEvent.click(screen.getByRole("button", { name: "Return to timer" }));
      expect(mockPush).toHaveBeenCalledWith("/focus?subjectId=5");

      fireEvent.click(screen.getByTestId("minimized-room-leave-btn"));
      await waitFor(() => {
        expect(screen.queryByTestId("minimized-focus-room-card")).not.toBeInTheDocument();
      });

      expect(localStorage.getItem("runningTimerState_5_none_10")).toBeNull();
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/sessions/end",
        expect.objectContaining({
          method: "POST",
        })
      );
      expect(mockRefreshStats).toHaveBeenCalled();
    });

    it("surfaces a server-only 38-hour glitched session and ends it cleanly without claiming ghost focusSeconds", async () => {
      const thirtyEightHoursAgo = new Date(Date.now() - 38.5 * 3600 * 1000).toISOString();
      authMock.user = {
        ...authMock.user!,
        activeSessionId: 999,
        activeSessionStartedAt: thirtyEightHoursAgo,
        activeSessionRunningSince: thirtyEightHoursAgo,
        activeSessionState: "RUNNING",
        activeSessionSubjectId: 5,
        activeSessionSubjectName: "Physics",
        activeSessionStudySeconds: 300,
      };

      const endBodies: Array<Record<string, unknown>> = [];
      const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        if (url === "/api/focus-party") {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ activeParty: null }) });
        }
        if (url === "/api/sessions/end") {
          endBodies.push(JSON.parse(String(init?.body ?? "{}")));
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, endedCount: 1 }) });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      await act(async () => {
        render(<MinimizedFocusRoomCard />);
      });

      const bar = await screen.findByTestId("minimized-focus-room-card");
      expect(bar).toHaveAttribute("data-study-source", "server");
      expect(screen.getByText("Physics")).toBeInTheDocument();
      expect(screen.getByText("Still running")).toBeInTheDocument();

      fireEvent.click(screen.getByTestId("minimized-room-leave-btn"));
      await waitFor(() => {
        expect(screen.queryByTestId("minimized-focus-room-card")).not.toBeInTheDocument();
      });

      expect(endBodies).toHaveLength(1);
      expect(endBodies[0]).toMatchObject({ sessionId: 999, expectedOwnerId: 10 });
      // Must NOT send ghost focusSeconds when ending a server-only zombie session!
      expect(endBodies[0]).not.toHaveProperty("focusSeconds");
    });

    it("does not poll /api/focus-party while document is hidden", async () => {
      setVisibility("hidden");
      const fetchMock = vi.fn();
      global.fetch = fetchMock as unknown as typeof fetch;

      await act(async () => {
        render(<MinimizedFocusRoomCard />);
        await Promise.resolve();
      });

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("never flashes behind SessionEndToast when a session was already ended locally in TimerSync", async () => {
      const { getTimerSync } = await import("@/lib/timer-sync");
      const sync = getTimerSync(10);
      const startedAt = new Date(Date.now() - 13_000).toISOString();
      const endedAt = new Date().toISOString();
      sync.create({
        ownerId: 10,
        clientKey: "11111111-1111-4111-8111-111111111111",
        startedAt,
        subjectId: 5,
        sessionId: 777,
      });
      sync.finish("11111111-1111-4111-8111-111111111111", 13, 0, false, endedAt);

      // Simulate stale AuthProvider / stats response still carrying session 777 mid-drain.
      authMock.user = {
        ...authMock.user!,
        activeSessionId: 777,
        activeSessionStartedAt: startedAt,
        activeSessionRunningSince: startedAt,
        activeSessionState: "RUNNING",
        activeSessionSubjectId: 5,
        activeSessionSubjectName: "Mathematics",
        activeSessionStudySeconds: 0,
      };

      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (url === "/api/focus-party") {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ activeParty: null }) });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      await act(async () => {
        render(<MinimizedFocusRoomCard />);
        await Promise.resolve();
      });

      expect(screen.queryByTestId("minimized-focus-room-card")).not.toBeInTheDocument();
    });
  });
});
