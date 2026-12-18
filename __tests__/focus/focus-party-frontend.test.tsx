/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import {
  formatFocusTime,
  getRankBadgeStyles,
  getTimerStateBadgeStyles,
} from "@/app/social/components/focus-party/focus-party-utils";
import { FocusRoomEntry } from "@/app/social/components/focus-party/FocusRoomEntry";
import { FocusPartyRoom } from "@/app/social/components/focus-party/FocusPartyRoom";
import { FocusPartyInviteModal } from "@/app/social/components/focus-party/FocusPartyInviteModal";
import { FocusPartySection } from "@/app/social/components/focus-party/FocusPartySection";
import * as FocusPartyContextModule from "@/app/social/components/focus-party/FocusPartyContext";

// Mock the explicit target-owner Pixel presenter to keep unit tests fast and DOM-focused
vi.mock("@/app/components/companion/TargetPixelCompanion", () => ({
  TargetPixelCompanion: ({ companion, size }: any) => (
    <div data-testid={`pixel-companion-${companion?.ownerId ?? "unavailable"}`} data-owner={companion?.ownerId}>
      Pixel companion ({companion?.ownerId ?? "unavailable"})
    </div>
  ),
}));

const { mockRouterPush } = vi.hoisted(() => ({ mockRouterPush: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush, replace: vi.fn() }),
}));

// Mock AuthProvider
vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: 1, username: "ali", name: "Ali", hunterRank: "S", level: 25 },
    isLoading: false,
  }),
}));

describe("Focus Party: Pure Frontend Utilities", () => {
  it("formats seconds correctly into MM:SS and HH:MM:SS", () => {
    expect(formatFocusTime(0)).toBe("00:00");
    expect(formatFocusTime(45)).toBe("00:45");
    expect(formatFocusTime(125)).toBe("02:05");
    expect(formatFocusTime(3599)).toBe("59:59");
    expect(formatFocusTime(3600)).toBe("01:00:00");
    expect(formatFocusTime(3665)).toBe("01:01:05");
  });

  it("returns appropriate rank styling classes", () => {
    expect(getRankBadgeStyles("S")).toContain("text-rose-400");
    expect(getRankBadgeStyles("A")).toContain("text-amber-400");
    expect(getRankBadgeStyles("B")).toContain("text-purple-300");
    expect(getRankBadgeStyles("C")).toContain("text-sky-300");
    expect(getRankBadgeStyles("D")).toContain("text-emerald-300");
    expect(getRankBadgeStyles("E")).toContain("text-slate-300");
  });

  it("returns proper timer state badge classes and labels", () => {
    const focusing = getTimerStateBadgeStyles("FOCUSING");
    expect(focusing.label).toBe("FOCUSING");
    expect(focusing.badgeClass).toContain("emerald");

    const paused = getTimerStateBadgeStyles("PAUSED");
    expect(paused.label).toBe("PAUSED");
    expect(paused.badgeClass).toContain("amber");

    const left = getTimerStateBadgeStyles("LEFT");
    expect(left.label).toBe("LEFT");

    const notStarted = getTimerStateBadgeStyles("NOT_STARTED");
    expect(notStarted.label).toBe("NOT STARTED");
  });
});

function baseContext(
  overrides: Partial<FocusPartyContextModule.FocusPartyContextValue> = {}
): FocusPartyContextModule.FocusPartyContextValue {
  return {
    partySummary: null,
    party: null,
    session: null,
    timerViews: {},
    collectiveSeconds: 0,
    connectionState: "disconnected",
    pendingInvites: [],
    viewMode: "lobby",
    setViewMode: vi.fn(),
    isLoading: false,
    isActionLoading: false,
    error: null,
    hasActiveParty: false,
    isLeader: false,
    isInFocus: false,
    myParticipant: null,
    myTimerView: null,
    myTimerState: "NOT_STARTED",
    myLiveSeconds: 0,
    refresh: vi.fn(),
    createParty: vi.fn(),
    joinParty: vi.fn(),
    leaveParty: vi.fn(),
    kickMember: vi.fn(),
    inviteFriend: vi.fn(),
    respondToInvite: vi.fn(),
    enterFocus: vi.fn(),
    startTimer: vi.fn(),
    pauseTimer: vi.fn(),
    resumeTimer: vi.fn(),
    leaveFocus: vi.fn(),
    clearError: vi.fn(),
    ...overrides,
  };
}

const roomParty = {
  party: {
    id: 10,
    name: "Solitary Grind",
    leaderId: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    disbandedAt: null,
    isCurrentUserLeader: true,
    kind: "PRIVATE" as const, conversationId: null, serverId: null, channelId: null,
    memberCount: 3,
  },
  members: [
    { userId: 1, name: "Ali", username: "ali", hunterRank: "S", avatarUrl: null, characterConfig: null, joinedAt: new Date().toISOString(), isLeader: true },
    { userId: 2, name: "Dark", username: "dark", hunterRank: "A", avatarUrl: null, characterConfig: null, joinedAt: new Date().toISOString(), isLeader: false },
    { userId: 3, name: "Sara", username: "sara", hunterRank: "B", avatarUrl: null, characterConfig: null, joinedAt: new Date().toISOString(), isLeader: false },
  ],
  activeSession: null,
};

const timer = (userId: number, timerState: "NOT_STARTED" | "FOCUSING" | "PAUSED" | "LEFT") => ({
  userId,
  timerState,
  accumulatedSeconds: 0,
  currentStartedAt: null,
  liveSeconds: 0,
  isFocusing: timerState === "FOCUSING",
});

const liveSession = {
  id: 99,
  startedAt: new Date().toISOString(),
  collectiveSeconds: 0,
  members: [timer(2, "FOCUSING"), timer(3, "LEFT")],
};

const withRoom = (overrides: Partial<FocusPartyContextModule.FocusPartyContextValue> = {}) =>
  baseContext({
    partySummary: roomParty.party,
    party: roomParty,
    connectionState: "connected",
    hasActiveParty: true,
    isLeader: true,
    ...overrides,
  });

describe("Focus Room: entry without a room", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it("shows one centred button and none of the old lobby", () => {
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(baseContext());
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Focus Room" })).toBeInTheDocument();
    expect(screen.getByTestId("enter-focus-btn")).toHaveTextContent("Open a room");
    expect(screen.queryByPlaceholderText(/Party name/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Drop in/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId("leave-party-btn")).not.toBeInTheDocument();
  });

  it("opens a room named after the user and goes straight to the timer page", async () => {
    const createParty = vi.fn().mockResolvedValue({ success: true, partyId: 77 });
    const setViewMode = vi.fn();
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(baseContext({ createParty, setViewMode }));
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    await act(async () => {
      fireEvent.click(screen.getByTestId("enter-focus-btn"));
    });

    expect(createParty).toHaveBeenCalledWith("Ali's room");
    expect(setViewMode).toHaveBeenCalledWith("room");
    expect(mockRouterPush).toHaveBeenCalledWith("/focus-party/77/focus");
    expect(sessionStorage.length).toBeGreaterThan(0);
  });

  it("stays put when opening a room fails", async () => {
    const createParty = vi.fn().mockResolvedValue({ success: false, error: "nope" });
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(baseContext({ createParty }));
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    await act(async () => {
      fireEvent.click(screen.getByTestId("enter-focus-btn"));
    });
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("joins a friend's room from an invite in one click, or declines it", async () => {
    const respondToInvite = vi.fn().mockResolvedValue({ success: true });
    const invites = [
      {
        id: 101,
        partyId: 5,
        partyName: "Midnight Grind",
        senderId: 2,
        senderName: "Dark",
        senderUsername: "dark",
        senderAvatarUrl: null,
        createdAt: new Date().toISOString(),
        status: "PENDING" as const,
      },
    ];
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(
      baseContext({ pendingInvites: invites, respondToInvite })
    );
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    expect(screen.getByText("Midnight Grind")).toBeInTheDocument();
    expect(screen.getByText("from Dark")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId("decline-invite-101"));
    });
    expect(respondToInvite).toHaveBeenCalledWith(101, "DECLINED");
    expect(mockRouterPush).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByTestId("accept-invite-101"));
    });
    expect(respondToInvite).toHaveBeenCalledWith(101, "ACCEPTED");
    expect(mockRouterPush).toHaveBeenCalledWith("/focus-party/5/focus");
  });

  it("shows and dismisses errors", () => {
    const clearError = vi.fn();
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(baseContext({ error: "Network down", clearError }));
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Network down");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss error" }));
    expect(clearError).toHaveBeenCalled();
  });
});

describe("Focus Room: entry with a room", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it("shows members faded with nobody inside when no session is live", () => {
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(withRoom());
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Solitary Grind" })).toBeInTheDocument();
    expect(screen.getByTestId("focus-room-count")).toHaveTextContent("No one's in the room");
    expect(screen.getByRole("list", { name: "Room members" }).children).toHaveLength(3);
    expect(screen.getByTestId("enter-focus-btn")).toHaveTextContent("Join");
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
  });

  it("shows only who is in the room and how many", () => {
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(
      withRoom({ session: liveSession, timerViews: { 2: timer(2, "FOCUSING"), 3: timer(3, "LEFT") } })
    );
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    const faces = screen.getByRole("list", { name: "In the room" });
    expect(faces.children).toHaveLength(1);
    expect(faces).toHaveTextContent("D");
    expect(screen.getByTestId("focus-room-count")).toHaveTextContent("1 in the room");
    expect(screen.getByText("Live")).toBeInTheDocument();
  });

  it("joins the session and goes straight to the timer page", async () => {
    const enterFocus = vi.fn().mockResolvedValue({ success: true });
    const setViewMode = vi.fn();
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(withRoom({ enterFocus, setViewMode }));
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    await act(async () => {
      fireEvent.click(screen.getByTestId("enter-focus-btn"));
    });

    expect(enterFocus).toHaveBeenCalled();
    expect(setViewMode).toHaveBeenCalledWith("room");
    expect(mockRouterPush).toHaveBeenCalledWith("/focus-party/10/focus");
    expect(sessionStorage.length).toBeGreaterThan(0);
  });

  it("does not navigate when joining fails", async () => {
    const enterFocus = vi.fn().mockResolvedValue({ success: false, error: "Full" });
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(withRoom({ enterFocus }));
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    await act(async () => {
      fireEvent.click(screen.getByTestId("enter-focus-btn"));
    });
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("returns to the room without re-joining when already inside", async () => {
    const enterFocus = vi.fn();
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(withRoom({ isInFocus: true, enterFocus }));
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    expect(screen.getByTestId("enter-focus-btn")).toHaveTextContent("Return to room");
    await act(async () => {
      fireEvent.click(screen.getByTestId("enter-focus-btn"));
    });
    expect(enterFocus).not.toHaveBeenCalled();
    expect(mockRouterPush).toHaveBeenCalledWith("/focus-party/10/focus");
  });

  it("opens invites and leaves the room after confirming", async () => {
    const onOpenInvite = vi.fn();
    const leaveParty = vi.fn().mockResolvedValue({ success: true });
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(withRoom({ leaveParty }));
    render(<FocusRoomEntry onOpenInvite={onOpenInvite} />);

    fireEvent.click(screen.getByTestId("lobby-invite-btn"));
    expect(onOpenInvite).toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("leave-party-btn"));
    expect(screen.getByText("Leave this room?")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByTestId("confirm-leave-party-btn"));
    });
    expect(leaveParty).toHaveBeenCalled();
  });

  it("keeps Invite available with four members (cap is 200)", () => {
    const full = {
      ...roomParty,
      members: [
        ...roomParty.members,
        { ...roomParty.members[2], userId: 4, name: "Omar", username: "omar" },
      ],
    };
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(withRoom({ party: full }));
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);
    expect(screen.getByTestId("lobby-invite-btn")).toBeInTheDocument();
  });

  it("lets the owner remove someone, but not themselves", async () => {
    const kickMember = vi.fn().mockResolvedValue({ success: true });
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(withRoom({ kickMember }));
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "Manage Ali" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Manage Dark" }));
    expect(screen.getByText("Remove Dark from the room?")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByTestId("kick-member-2"));
    });
    expect(kickMember).toHaveBeenCalledWith(2);
  });

  it("gives other members no remove controls", () => {
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(withRoom({ isLeader: false }));
    render(<FocusRoomEntry onOpenInvite={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /^Manage / })).not.toBeInTheDocument();
  });
});

describe("Focus Room: section", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows a quiet loading state", () => {
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(baseContext({ isLoading: true }));
    render(<FocusPartySection />);
    expect(screen.getByTestId("focus-party-loading")).toHaveTextContent("Loading the room");
  });

  it("renders the entry and opens the invite dialog", () => {
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue(withRoom());
    render(<FocusPartySection friends={[{ id: 9, name: "Zed", username: "zed" }]} />);

    expect(screen.getByTestId("focus-room-entry")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("lobby-invite-btn"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Invite friends");
    expect(screen.getByTestId("invite-friend-row-9")).toBeInTheDocument();
  });
});

describe("Focus Party: Focus Room Component", () => {
  const mockStartTimer = vi.fn();
  const mockPauseTimer = vi.fn();
  const mockResumeTimer = vi.fn();
  const mockLeaveFocus = vi.fn();
  const mockSetViewMode = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockSessionData = {
    id: 99,
    startedAt: new Date().toISOString(),
    collectiveSeconds: 310,
    members: [
      {
        userId: 1,
        timerState: "NOT_STARTED" as const,
        accumulatedSeconds: 0,
        currentStartedAt: null,
        liveSeconds: 0,
        isFocusing: false,
      },
      {
        userId: 2,
        timerState: "FOCUSING" as const,
        accumulatedSeconds: 120,
        currentStartedAt: new Date().toISOString(),
        liveSeconds: 145,
        isFocusing: true,
      },
    ],
  };

  const mockPartyWithMembers = {
    party: {
      id: 10,
      name: "Alpha Squad",
      leaderId: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      disbandedAt: null,
      isCurrentUserLeader: true,
      kind: "PRIVATE" as const, conversationId: null, serverId: null, channelId: null,
      memberCount: 2,
    },
    members: [
      {
        userId: 1,
        name: "Ali",
        username: "ali",
        hunterRank: "S",
        avatarUrl: null,
        characterConfig: null,
        joinedAt: new Date().toISOString(),
        isLeader: true,
      },
      {
        userId: 2,
        name: "Dark",
        username: "dark",
        hunterRank: "A",
        avatarUrl: null,
        characterConfig: null,
        joinedAt: new Date().toISOString(),
        isLeader: false,
      },
    ],
    activeSession: mockSessionData,
  };

  const setupRoomContext = (overrides: Partial<FocusPartyContextModule.FocusPartyContextValue> = {}) => {
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue({
      partySummary: mockPartyWithMembers.party,
      party: mockPartyWithMembers,
      session: mockSessionData,
      timerViews: {
        1: mockSessionData.members[0],
        2: mockSessionData.members[1],
      },
      collectiveSeconds: 310,
      connectionState: "connected",
      pendingInvites: [],
      viewMode: "room",
      setViewMode: mockSetViewMode,
      isLoading: false,
      isActionLoading: false,
      error: null,
      hasActiveParty: true,
      isLeader: true,
      isInFocus: true,
      myParticipant: mockSessionData.members[0],
      myTimerView: mockSessionData.members[0],
      myTimerState: "NOT_STARTED",
      myLiveSeconds: 0,
      refresh: vi.fn(),
      createParty: vi.fn(),
      joinParty: vi.fn(),
      leaveParty: vi.fn(),
      kickMember: vi.fn(),
      inviteFriend: vi.fn(),
      respondToInvite: vi.fn(),
      enterFocus: vi.fn(),
      startTimer: mockStartTimer,
      pauseTimer: mockPauseTimer,
      resumeTimer: mockResumeTimer,
      leaveFocus: mockLeaveFocus,
      clearError: vi.fn(),
      ...overrides,
    });
  };

  it("renders Focus Room with participants and collective time", () => {
    setupRoomContext();
    render(<FocusPartyRoom />);

    expect(screen.getByText("ACTIVE FOCUS ROOM")).toBeInTheDocument();
    expect(screen.getByText("Alpha Squad")).toBeInTheDocument();
    expect(screen.getByTestId("collective-focus-timer")).toHaveTextContent("05:10"); // 310s = 05:10
    expect(screen.getByTestId("room-participant-1")).toBeInTheDocument();
    expect(screen.getByTestId("room-participant-2")).toBeInTheDocument();
  });

  it("9. starts timer when Start Timer is clicked", async () => {
    setupRoomContext({ myTimerState: "NOT_STARTED", myLiveSeconds: 0 });
    render(<FocusPartyRoom />);

    const startBtn = screen.getByTestId("start-timer-btn");
    expect(startBtn).toBeInTheDocument();

    fireEvent.click(startBtn);
    expect(mockStartTimer).toHaveBeenCalled();
  });

  it("10. pauses timer when Pause Timer is clicked while FOCUSING", async () => {
    setupRoomContext({ myTimerState: "FOCUSING", myLiveSeconds: 150 });
    render(<FocusPartyRoom />);

    const pauseBtn = screen.getByTestId("pause-timer-btn");
    expect(pauseBtn).toBeInTheDocument();

    fireEvent.click(pauseBtn);
    expect(mockPauseTimer).toHaveBeenCalled();
  });

  it("11. resumes timer when Resume Timer is clicked while PAUSED", async () => {
    setupRoomContext({ myTimerState: "PAUSED", myLiveSeconds: 150 });
    render(<FocusPartyRoom />);

    const resumeBtn = screen.getByTestId("resume-timer-btn");
    expect(resumeBtn).toBeInTheDocument();

    fireEvent.click(resumeBtn);
    expect(mockResumeTimer).toHaveBeenCalled();
  });

  it("13. leaves focus room when Leave Focus is clicked", async () => {
    setupRoomContext();
    render(<FocusPartyRoom />);

    fireEvent.click(screen.getByTestId("leave-focus-room-btn"));
    expect(mockLeaveFocus).toHaveBeenCalled();
  });

  it("navigates back to lobby without leaving session", async () => {
    setupRoomContext();
    render(<FocusPartyRoom />);

    fireEvent.click(screen.getByTestId("back-to-lobby-btn"));
    expect(mockSetViewMode).toHaveBeenCalledWith("lobby");
  });
});

describe("Focus Party: Invite Friends Modal", () => {
  const mockInviteFriend = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const friendsList = [
    { id: 2, name: "Dark", username: "dark", hunterRank: "A" },
    { id: 3, name: "Sara", username: "sara", hunterRank: "B" },
    { id: 4, name: "Omar", username: "omar", hunterRank: "C" },
  ];

  const setupInviteContext = (memberIds: number[] = [1]) => {
    vi.spyOn(FocusPartyContextModule, "useFocusParty").mockReturnValue({
      partySummary: { id: 10, name: "Alpha Squad", leaderId: 1, createdAt: "", updatedAt: "", disbandedAt: null, isCurrentUserLeader: true, kind: "PRIVATE" as const, conversationId: null, serverId: null, channelId: null, memberCount: memberIds.length },
      party: {
        party: { id: 10, name: "Alpha Squad", leaderId: 1, createdAt: "", updatedAt: "", disbandedAt: null, isCurrentUserLeader: true, kind: "PRIVATE" as const, conversationId: null, serverId: null, channelId: null, memberCount: memberIds.length },
        members: memberIds.map(id => ({ userId: id, name: `User ${id}`, username: `user${id}`, hunterRank: "B", avatarUrl: null, characterConfig: null, joinedAt: "", isLeader: id === 1 })),
        activeSession: null,
      },
      session: null,
      timerViews: {},
      collectiveSeconds: 0,
      connectionState: "connected",
      pendingInvites: [],
      viewMode: "lobby",
      setViewMode: vi.fn(),
      isLoading: false,
      isActionLoading: false,
      error: null,
      hasActiveParty: true,
      isLeader: true,
      isInFocus: false,
      myParticipant: null,
      myTimerView: null,
      myTimerState: "NOT_STARTED",
      myLiveSeconds: 0,
      refresh: vi.fn(),
      createParty: vi.fn(),
      joinParty: vi.fn(),
      leaveParty: vi.fn(),
      kickMember: vi.fn(),
      inviteFriend: mockInviteFriend,
      respondToInvite: vi.fn(),
      enterFocus: vi.fn(),
      startTimer: vi.fn(),
      pauseTimer: vi.fn(),
      resumeTimer: vi.fn(),
      leaveFocus: vi.fn(),
      clearError: vi.fn(),
    });
  };

  it("5. invites eligible friends and shows Invited status", async () => {
    setupInviteContext([1]);
    mockInviteFriend.mockResolvedValue({ success: true, inviteId: 88 });

    render(<FocusPartyInviteModal friends={friendsList} onClose={vi.fn()} />);

    expect(screen.getByText("Sara")).toBeInTheDocument();
    const inviteSaraBtn = screen.getByTestId("send-invite-btn-3");
    expect(inviteSaraBtn).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(inviteSaraBtn);
    });

    expect(mockInviteFriend).toHaveBeenCalledWith(3);
    await waitFor(() => {
      expect(screen.getByText("Invited")).toBeInTheDocument();
    });
  });

  it("marks already-present members as In room", () => {
    setupInviteContext([1, 2]); // Dark (id 2) is already in party
    render(<FocusPartyInviteModal friends={friendsList} onClose={vi.fn()} />);

    expect(screen.getByText("In room")).toBeInTheDocument();
  });

  it("keeps invites enabled with four members (no 4-seat cap)", () => {
    setupInviteContext([1, 5, 6, 7]); // 4 members
    render(<FocusPartyInviteModal friends={friendsList} onClose={vi.fn()} />);

    expect(screen.queryByText(/This room is full/i)).not.toBeInTheDocument();
    expect(screen.getByText("4 studying")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Invite/i }).length).toBeGreaterThan(0);
  });

});
