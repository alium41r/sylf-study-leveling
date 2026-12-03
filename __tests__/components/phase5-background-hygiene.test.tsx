/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  user: {
    id: 7,
    email: "scholar@example.com",
    username: "scholar7",
    name: "Scholar Seven",
    hunterRank: "B",
    level: 10,
    currentXP: 100,
    xpToNextLevel: 500,
    hp: 100,
    maxHp: 100,
    streakDays: 2,
    totalStudyMinutes: 120,
    sylph: 50,
    hasCompletedOnboarding: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  } as Record<string, unknown> | null,
  refreshStats: vi.fn(),
  pathname: "/timer",
  timerStatus: { pending: 0, error: null as string | null },
  timerStart: vi.fn(),
  timerStop: vi.fn(),
  timerWake: vi.fn(),
  timerDrain: vi.fn(),
  timerChanged: (() => {}) as () => void,
  realtimeConfigured: false,
  attachRealtimeAuth: vi.fn(),
  removeChannel: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/app/components/ProfileModalContext", () => ({
  useProfileModal: () => ({ openProfile: vi.fn() }),
}));

vi.mock("@/app/components/companion/TargetPixelCompanion", () => ({
  TargetPixelCompanion: () => <div data-testid="target-companion" />,
}));

vi.mock("@/app/components/companion/OwnCompanionPreview", () => ({
  OwnCompanionPreview: () => <div data-testid="own-companion" />,
}));

vi.mock("@/app/components/ImmersiveModeButton", () => ({
  ImmersiveModeButton: () => null,
}));

vi.mock("@/app/components/AddFriendModal", () => ({
  AddFriendModal: () => null,
}));

vi.mock("@/app/components/FriendRequestsModal", () => ({
  FriendRequestsModal: () => null,
}));

vi.mock("@/app/social/components/focus-party", () => ({
  FocusPartyProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  FocusPartySection: () => null,
  useFocusParty: () => ({
    hasActiveParty: false,
    pendingInvites: [],
    session: null,
  }),
}));

vi.mock("@/app/social/components/ChatHeader", () => ({
  ChatHeader: () => <div data-testid="chat-header" />,
}));

vi.mock("@/app/social/components/MessageItem", () => ({
  MessageItem: ({ message }: { message: { content: string } }) => <div>{message.content}</div>,
}));

vi.mock("@/app/social/components/ChatInputBar", () => ({
  ChatInputBar: ({ onSendMessage }: { onSendMessage: (text: string) => void }) => (
    <button type="button" onClick={() => onSendMessage("ping")}>
      Send
    </button>
  ),
}));

vi.mock("@/app/social/components/ChatDetailsDrawer", () => ({
  ChatDetailsDrawer: () => null,
}));

vi.mock("@/app/social/components/ChatEmptyState", () => ({
  ChatEmptyState: () => <div>Empty</div>,
}));

vi.mock("framer-motion", async () => {
  const actual = await vi.importActual<typeof import("framer-motion")>("framer-motion");
  return {
    ...actual,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  };
});

vi.mock("@/lib/timer-sync", () => ({
  getTimerSync: () => ({
    status: () => mocks.timerStatus,
    start: mocks.timerStart,
    stop: mocks.timerStop,
    wake: mocks.timerWake,
    drain: mocks.timerDrain,
    subscribe: (cb: () => void) => {
      mocks.timerChanged = cb;
      return vi.fn();
    },
    onAccepted: () => vi.fn(),
  }),
}));

vi.mock("@/lib/supabase-browser", () => ({
  isRealtimeConfigured: () => mocks.realtimeConfigured,
  attachRealtimeAuth: (...args: unknown[]) => mocks.attachRealtimeAuth(...args),
  getSupabaseBrowser: () => ({ removeChannel: mocks.removeChannel }),
}));

vi.mock("@/app/components/AuthProvider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/components/AuthProvider")>();
  return {
    ...actual,
    useAuth: () => ({
      user: mocks.user,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshStats: mocks.refreshStats,
      mutateUser: vi.fn(),
      seedUser: vi.fn(),
    }),
  };
});

import TimerSyncWorker from "@/app/components/TimerSyncWorker";
import { useHeartbeat } from "@/app/hooks/useHeartbeat";
import CalendarReminderAgent from "@/app/calendar/components/CalendarReminderAgent";
import { SessionInviteToast } from "@/app/components/SessionInviteToast";
import { AuthProvider, useAuth } from "@/app/components/AuthProvider";
import { usePostgresChanges } from "@/app/hooks/usePostgresChanges";
import { useFocusPartyRealtime } from "@/app/hooks/useFocusPartyRealtime";
import { SocialScreen } from "@/app/social/components/SocialScreen";
import ModernChatPage from "@/app/social/chat/[conversationId]/page";
import { clearClientCache } from "@/lib/client-data-cache";

const origHiddenDesc = Object.getOwnPropertyDescriptor(document, "hidden");
const origVisDesc = Object.getOwnPropertyDescriptor(document, "visibilityState");

function setDocumentHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => hidden,
  });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (hidden ? "hidden" : "visible"),
  });
}

function dispatchVisibility(hidden: boolean) {
  setDocumentHidden(hidden);
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

describe("Phase 5 background hygiene", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00.000Z"));
    clearClientCache();
    localStorage.clear();
    vi.clearAllMocks();
    setDocumentHidden(false);
    mocks.pathname = "/timer";
    mocks.timerStatus = { pending: 0, error: null };
    mocks.realtimeConfigured = false;
    mocks.user = {
      id: 7,
      email: "scholar@example.com",
      username: "scholar7",
      name: "Scholar Seven",
      hunterRank: "B",
      level: 10,
      currentXP: 100,
      xpToNextLevel: 500,
      hp: 100,
      maxHp: 100,
      streakDays: 2,
      totalStudyMinutes: 120,
      sylph: 50,
      hasCompletedOnboarding: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
  });

  afterEach(() => {
    cleanup();
    clearClientCache();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (origHiddenDesc) Object.defineProperty(document, "hidden", origHiddenDesc);
    else Reflect.deleteProperty(document, "hidden");
    if (origVisDesc) Object.defineProperty(document, "visibilityState", origVisDesc);
    else Reflect.deleteProperty(document, "visibilityState");
  });

  it("TimerSyncWorker registers 0 intervals/polls when pending === 0 or document.hidden === true", async () => {
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");

    const { unmount } = render(<TimerSyncWorker />);
    expect(mocks.timerStart).toHaveBeenCalledTimes(1);
    expect(setIntervalSpy).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(mocks.timerDrain).not.toHaveBeenCalled();

    // Even with pending > 0, hiding clears the interval and stops polling
    mocks.timerStatus = { pending: 1, error: null };
    act(() => mocks.timerChanged());
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);

    dispatchVisibility(true);
    mocks.timerDrain.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(mocks.timerDrain).not.toHaveBeenCalled();

    // Mounting while already hidden does not start sync or register any intervals
    unmount();
    vi.clearAllMocks();
    render(<TimerSyncWorker />);
    expect(mocks.timerStart).not.toHaveBeenCalled();
    expect(setIntervalSpy).not.toHaveBeenCalled();

    // Becoming visible starts sync and schedules retry because pending > 0
    dispatchVisibility(false);
    expect(mocks.timerStart).toHaveBeenCalledTimes(1);
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);
  });

  it("useHeartbeat pauses interval when hidden and sends anchor on visible only when stale", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = renderHook(() => useHeartbeat());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Hide tab and advance 120s — 0 heartbeats should fire while hidden
    dispatchVisibility(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Become visible after >= 60s -> sends 1 stale anchor heartbeat immediately
    dispatchVisibility(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Hide briefly (10s < 60s) and become visible -> NOT stale, no immediate beat
    dispatchVisibility(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    dispatchVisibility(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Advance 60s while visible -> normal interval beat fires
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("CalendarReminderAgent pauses 60s polling when hidden and wakes only on visible", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ reminders: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<CalendarReminderAgent />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Hiding must NEVER call check(), and advancing 180s while hidden must NOT poll
    dispatchVisibility(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Becoming visible checks immediately (since > 45s elapsed) and resumes 60s interval
    dispatchVisibility(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("SessionInviteToast pauses 30s polling when hidden, wakes on visible, and uses semantic tokens", async () => {
    const invitesPayload = [
      {
        id: 11,
        sender: { name: "Ari", username: "ari", hunterRank: "A" },
        subject: { id: 5, title: "Physics" },
        createdAt: "2026-12-03T11:55:00.000Z",
      },
    ];
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(invitesPayload), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<SessionInviteToast />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Ari")).toBeInTheDocument();

    // Verify semantic light/dark tokens replaced hardcoded dark-only colors
    const senderSpan = screen.getByText("Ari");
    expect(senderSpan.className).toContain("text-text-primary");
    expect(senderSpan.className).not.toContain("text-white");

    const declineBtn = screen.getByRole("button", { name: "Decline" });
    expect(declineBtn.className).toContain("text-text-muted");
    expect(declineBtn.className).toContain("hover:bg-surface-hover");
    expect(declineBtn.className).not.toContain("text-gray-400");
    expect(declineBtn.className).not.toContain("hover:bg-white/5");

    // Pause completely when hidden
    dispatchVisibility(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Wake on visible and resume 30s polling
    dispatchVisibility(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("AuthProvider runs 0 retry timers when refreshStats succeeds cleanly", async () => {
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(mocks.user), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    function Probe() {
      const { user, isLoading } = useAuth();
      return <span data-testid="auth-probe">{isLoading ? "loading" : user?.id ?? "guest"}</span>;
    }

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByTestId("auth-probe").textContent).toBe("7");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(setIntervalSpy).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("usePostgresChanges coalesces burst events over 250ms and disconnects when hidden", async () => {
    mocks.realtimeConfigured = true;
    let changeHandler: ((payload: Record<string, unknown>) => void) | null = null;
    const fakeChannel = {
      on: vi.fn((_type: string, _filter: unknown, cb: (payload: Record<string, unknown>) => void) => {
        changeHandler = cb;
        return fakeChannel;
      }),
      subscribe: vi.fn((cb: (status: string) => void) => {
        cb("SUBSCRIBED");
        return fakeChannel;
      }),
      unsubscribe: vi.fn(),
    };
    mocks.attachRealtimeAuth.mockResolvedValue({
      channel: vi.fn(() => fakeChannel),
    });

    const onEvent = vi.fn();
    const { result } = renderHook(() =>
      usePostgresChanges([{ event: "UPDATE", table: "StudySession" }], onEvent)
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(result.current.connected).toBe(true);
    expect(changeHandler).not.toBeNull();

    // Burst 5 events within 100ms -> coalesced into 1 callback after 250ms
    act(() => {
      for (let i = 0; i < 5; i++) {
        changeHandler!({ table: "StudySession", new: { id: i } });
      }
    });
    expect(onEvent).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(onEvent).toHaveBeenCalledTimes(1);

    // Hidden disconnects channel; visible reconnects
    dispatchVisibility(true);
    expect(mocks.removeChannel).toHaveBeenCalledWith(fakeChannel);
    expect(result.current.connected).toBe(false);

    dispatchVisibility(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(mocks.attachRealtimeAuth).toHaveBeenCalledTimes(2);
    expect(result.current.connected).toBe(true);
  });

  it("useFocusPartyRealtime pauses 1s timer tick while document.hidden", async () => {
    const t0 = "2026-12-03T11:59:50.000Z";
    const partyResponse = {
      party: {
        id: 4,
        name: "Study",
        leaderId: 7,
        createdAt: t0,
        updatedAt: t0,
        disbandedAt: null,
        isCurrentUserLeader: true,
        memberCount: 1,
      },
      members: [
        {
          userId: 7,
          username: "scholar7",
          name: null,
          hunterRank: "B",
          avatarUrl: null,
          characterConfig: null,
          joinedAt: t0,
          isLeader: true,
        },
      ],
    };
    const sessionResponse = {
      session: {
        id: 8,
        startedAt: t0,
        collectiveSeconds: 10,
        members: [
          {
            userId: 7,
            timerState: "FOCUSING",
            accumulatedSeconds: 0,
            liveSeconds: 10,
            isFocusing: true,
            currentStartedAt: t0,
            joinedAt: t0,
            leftAt: null,
          },
        ],
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        new Response(
          JSON.stringify(String(input).endsWith("/session") ? sessionResponse : partyResponse),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const { result } = renderHook(() => useFocusPartyRealtime(4, 7));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(result.current.collectiveSeconds).toBe(10);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(result.current.collectiveSeconds).toBe(12);

    // While hidden, 1s tick interval is paused (state stays at 12 until visible)
    dispatchVisibility(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(result.current.collectiveSeconds).toBe(12);

    // Becoming visible immediately recomputes from epoch math
    dispatchVisibility(false);
    expect(result.current.collectiveSeconds).toBe(17);
  });

  it("SocialScreen shares one 1 Hz ticker across N studying friends and pauses polling/animations when hidden", async () => {
    const t0 = "2026-12-03T11:59:50.000Z";
    const friendsPayload = [1, 2, 3].map((id) => ({
      friendshipId: id,
      id,
      name: `Friend ${id}`,
      username: `friend${id}`,
      hunterRank: "C",
      level: 5,
      totalStudyMinutes: 60,
      totalStudySeconds: 3600,
      todayMinutes: 10,
      todaySeconds: 600,
      completedTodaySeconds: 600,
      isOnline: true,
      isStudying: true,
      activeSessionStartedAt: t0,
      avatarUrl: null,
      activeAvatar: "default",
      activeFrame: "default",
      activeTitle: null,
      bio: null,
      streakDays: 1,
      lastSeenAt: t0,
    }));

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/friends/requests")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("/api/friends")) {
        return new Response(JSON.stringify(friendsPayload), { status: 200 });
      }
      if (url.includes("/api/conversations")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    render(<SocialScreen />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    // 3 studying friends share ONE 1000ms interval (plus the 3 polling intervals = 4 total)
    const oneSecondIntervals = setIntervalSpy.mock.calls.filter(([, ms]) => ms === 1000);
    expect(oneSecondIntervals).toHaveLength(1);
    const initialCalls = fetchMock.mock.calls.length;

    // Pause completely when hidden (0 polling calls over 60s)
    dispatchVisibility(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(initialCalls);

    // Resuming visible refreshes stale endpoints and restores 1 single shared ticker
    setIntervalSpy.mockClear();
    dispatchVisibility(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(initialCalls);
    expect(setIntervalSpy.mock.calls.filter(([, ms]) => ms === 1000)).toHaveLength(1);
  });

  it("ModernChatPage uses adaptive backoff (3s -> 5s -> 10s), resets on send, and pauses when hidden", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/messages") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            id: 2,
            content: "ping",
            createdAt: "2026-12-03T12:00:10.000Z",
            senderId: 7,
            sender: { id: 7, name: "Scholar Seven", username: "scholar7", hunterRank: "B" },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/messages?after=")) {
        return new Response(JSON.stringify({ messages: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          conversation: { id: 42, isGroup: false, name: null, participants: [] },
          messages: [
            {
              id: 1,
              content: "hello",
              createdAt: "2026-12-03T12:00:00.000Z",
              senderId: 8,
              sender: { id: 8, name: "Ari", username: "ari", hunterRank: "A" },
            },
          ],
          hasMore: false,
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const origScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = vi.fn();
    try {
      const params = Promise.resolve({ conversationId: "42" });
      await act(async () => {
        render(
          <React.Suspense fallback={null}>
            <ModernChatPage params={params} />
          </React.Suspense>
        );
        await vi.advanceTimersByTimeAsync(1);
      });

      const pollCalls = () =>
        fetchMock.mock.calls.filter(([u]) => String(u).includes("/messages?after=")).length;

      expect(pollCalls()).toBe(0);

      // 1st poll at 3000ms
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2999);
      });
      expect(pollCalls()).toBe(0);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(pollCalls()).toBe(1);

      // 2nd poll backs off to 5000ms
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4999);
      });
      expect(pollCalls()).toBe(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(pollCalls()).toBe(2);

      // 3rd poll backs off to 10000ms
      await act(async () => {
        await vi.advanceTimersByTimeAsync(9999);
      });
      expect(pollCalls()).toBe(2);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(pollCalls()).toBe(3);

      // Sending a message resets backoff back to 3000ms
      await act(async () => {
        screen.getByRole("button", { name: "Send" }).click();
        await vi.advanceTimersByTimeAsync(1);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(pollCalls()).toBe(4);

      // Hiding pauses all polling completely
      dispatchVisibility(true);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(pollCalls()).toBe(4);
    } finally {
      Element.prototype.scrollIntoView = origScrollIntoView;
    }
  });
});
