/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { deriveMemberTimer, MAX_MEMBER_TIMER_SECONDS } from "@/lib/focus-party-types";
import { FocusSessionBar, FocusRoomShellContext } from "@/app/focus/components/FocusSessionBar";
import { ImmersiveModeProvider } from "@/app/components/ImmersiveModeContext";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import { MinimizedFocusRoomCard } from "@/app/components/MinimizedFocusRoomCard";
import { StudyRoomPeopleGrid } from "@/app/social/components/study-room/StudyRoomPeopleGrid";
import { StudyRoomChat } from "@/app/social/components/study-room/StudyRoomChat";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => "/dashboard",
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: 1, username: "ali", name: "Ali", hunterRank: "S", level: 25 },
    isLoading: false,
  }),
}));

vi.mock("@/app/components/ProfileModalContext", () => ({
  useProfileModal: () => ({
    openProfile: vi.fn(),
  }),
}));

vi.mock("@/app/social/components/study-room/StudyRoomMessagesContext", () => ({
  useSharedStudyRoomMessages: () => ({
    messages: [],
    send: vi.fn().mockResolvedValue(true),
    sending: false,
    error: null,
    unreadCount: 0,
    markSeen: vi.fn(),
  }),
}));

describe("Focus Room Overhaul — Regression Suite", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    if (!Element.prototype.scrollTo) {
      Element.prototype.scrollTo = vi.fn();
    }
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("clamps deriveMemberTimer to 12 hours (43,200 seconds)", () => {
    const now = Date.now();
    const sixteenHoursAgo = new Date(now - 16 * 3600 * 1000).toISOString();
    const derived = deriveMemberTimer(0, sixteenHoursAgo, "FOCUSING", now);
    expect(derived.isFocusing).toBe(true);
    expect(derived.liveSeconds).toBe(MAX_MEMBER_TIMER_SECONDS);
    expect(derived.liveSeconds).toBe(43_200);

    const accumulatedOver = deriveMemberTimer(50_000, null, "PAUSED", now);
    expect(accumulatedOver.liveSeconds).toBe(43_200);
  });

  it("hides duplicate Focus Session label and default FOCUS pill in FocusSessionBar room mode", () => {
    const { rerender } = render(
      <ImmersiveModeProvider>
        <FocusRoomShellContext.Provider value={{ isRoom: true, roomId: 42, isScenic: true }}>
          <FocusSessionBar
            phaseLabel="FOCUS"
            modeDisplayName="Pomodoro"
            subjectName="Focus Session"
            questData={null}
            isPaused={false}
            background={null}
            onOpenBackgroundPicker={vi.fn()}
          />
        </FocusRoomShellContext.Provider>
      </ImmersiveModeProvider>
    );

    const bar = screen.getByTestId("focus-session-bar");
    expect(bar).toHaveAttribute("data-room-bar", "true");
    expect(bar).toHaveAttribute("data-scenic", "true");
    expect(screen.queryByText("Focus Session")).not.toBeInTheDocument();
    expect(screen.queryByText("FOCUS")).not.toBeInTheDocument();

    // Non-default state (paused) shows the status pill.
    rerender(
      <ImmersiveModeProvider>
        <FocusRoomShellContext.Provider value={{ isRoom: true, roomId: 42, isScenic: false }}>
          <FocusSessionBar
            phaseLabel="FOCUS"
            modeDisplayName="Pomodoro"
            subjectName="Calculus"
            questData={null}
            isPaused={true}
            background={null}
            onOpenBackgroundPicker={vi.fn()}
          />
        </FocusRoomShellContext.Provider>
      </ImmersiveModeProvider>
    );

    expect(screen.getByText("Paused")).toBeInTheDocument();
    expect(screen.getByText("Calculus")).toBeInTheDocument();
  });

  it("uses theme-aware contrast tokens in ImmersiveModeButton focus-bar variant", async () => {
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, writable: true, value: true });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => null });
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      writable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });
    render(
      <ImmersiveModeProvider>
        <ImmersiveModeButton variant="focus-bar" />
      </ImmersiveModeProvider>
    );
    const btn = await screen.findByTestId("immersive-mode-btn-focus-bar");
    expect(btn.className).toContain("text-text-secondary");
    expect(btn.className).not.toContain("text-white/75");
  });

  it("hides duplicate header in StudyRoomPeopleGrid when hideHeader is true and applies data-scenic", () => {
    render(
      <StudyRoomPeopleGrid
        party={{ party: { name: "Quiet Library" } }}
        members={[
          {
            userId: 1,
            username: "ali",
            name: "Ali",
            hunterRank: "S",
            avatarUrl: null,
            characterConfig: null,
            joinedAt: new Date().toISOString(),
            isLeader: true,
          },
        ]}
        timerViews={{
          1: {
            userId: 1,
            timerState: "FOCUSING",
            accumulatedSeconds: 120,
            currentStartedAt: new Date().toISOString(),
            liveSeconds: 120,
            isFocusing: true,
          },
        }}
        currentUserId={1}
        hideHeader
        scenic
      />
    );

    const grid = screen.getByTestId("study-room-people");
    expect(grid).toHaveAttribute("data-scenic", "true");
    expect(screen.queryByRole("heading", { name: "Quiet Library" })).not.toBeInTheDocument();
  });

  it("renders panel header, empty state, and data-scenic in StudyRoomChat", () => {
    render(
      <StudyRoomChat
        partyId={42}
        members={[]}
        currentUser={{ id: 1, username: "ali", name: "Ali", avatarUrl: null }}
        variant="panel"
        scenic
        panelTitle="Room chat"
        emptyMessage="Say hi to the room..."
        headerAction={<button type="button">Switch</button>}
      />
    );

    const chat = screen.getByLabelText("Study room chat");
    expect(chat).toHaveAttribute("data-scenic", "true");
    expect(screen.getByText("Room chat")).toBeInTheDocument();
    expect(screen.getByText("Say hi to the room...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Switch" })).toBeInTheDocument();
  });

  it("renders MinimizedFocusRoomCard, navigates on Return, and leaves via DELETE", async () => {
    const dispatched = vi.fn();
    window.addEventListener("focus-party-state-changed", dispatched);

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/focus-party" && (!init?.method || init.method === "GET")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              activeParty: {
                id: 77,
                name: "Midnight Study",
                leaderId: 1,
                disbandedAt: null,
                kind: "PRIVATE",
              },
            }),
        });
      }
      if (url === "/api/focus-party/77" && (!init?.method || init.method === "GET")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              party: { id: 77, name: "Midnight Study", disbandedAt: null },
              members: [],
              activeSession: {
                id: 500,
                startedAt: new Date().toISOString(),
                collectiveSeconds: 125,
                members: [
                  {
                    userId: 1,
                    timerState: "PAUSED",
                    accumulatedSeconds: 125,
                    currentStartedAt: null,
                    liveSeconds: 125,
                    isFocusing: false,
                  },
                ],
              },
            }),
        });
      }
      if (url === "/api/focus-party/77" && init?.method === "DELETE") {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await act(async () => {
      render(<MinimizedFocusRoomCard />);
    });

    const card = await screen.findByTestId("minimized-focus-room-card");
    expect(card).toBeInTheDocument();
    expect(screen.getByText("Midnight Study")).toBeInTheDocument();
    expect(screen.getByText("Time studied")).toBeInTheDocument();
    expect(screen.getByTestId("minimized-room-clock")).toHaveTextContent("00:02:05");

    fireEvent.click(screen.getByRole("button", { name: "Return to room" }));
    expect(mockPush).toHaveBeenCalledWith("/focus-party/77/focus");

    fireEvent.click(screen.getByTestId("minimized-room-leave-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("minimized-focus-room-card")).not.toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/focus-party/77", expect.objectContaining({ method: "DELETE" }));
    expect(dispatched).toHaveBeenCalled();

    window.removeEventListener("focus-party-state-changed", dispatched);
  });
});
