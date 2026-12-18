/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import type {
  SocialConversation,
  SocialFriend,
  SocialFriendRequest,
  SocialPrivacySummary,
} from "@/lib/social-rooms";
import {
  clearSocialRoomsStorage,
  encodeServerInvite,
} from "@/lib/social-rooms";

// ─── Navigation & Auth Mocks ──────────────────────────────────────────────────

const mockReplace = vi.fn();
const mockPush = vi.fn();
let mockSearchParamsValue = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: mockPush,
    refresh: vi.fn(),
    back: vi.fn(),
  }),
  useSearchParams: () => mockSearchParamsValue,
  usePathname: () => "/social",
}));

const mockRefreshStats = vi.fn(async () => {});
const mockMutateUser = vi.fn();
const mockLogout = vi.fn(async () => {});

const TEST_USER = {
  id: 10,
  email: "ali@sylf.app",
  username: "ali",
  name: "Ali",
  bio: "Deep work focus",
  hunterRank: "RANK D",
  level: 25,
  currentXP: 100,
  xpToNextLevel: 500,
  hp: 100,
  maxHp: 100,
  streakDays: 7,
  totalStudyMinutes: 1200,
  characterConfig: { outfit: "scholar", density: 2 },
  hasCompletedOnboarding: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({
    user: TEST_USER,
    isLoading: false,
    refreshStats: mockRefreshStats,
    mutateUser: mockMutateUser,
    logout: mockLogout,
  }),
}));

vi.mock("@/app/hooks/useRealtimePresence", () => ({
  useRealtimePresence: () => ({
    enabled: false,
    onlineUserIds: new Set<number>(),
  }),
}));

vi.mock("@/app/hooks/usePostgresChanges", () => ({
  usePostgresChanges: () => ({
    connected: false,
  }),
}));

vi.mock("@/lib/client-data-cache", () => ({
  fetchCachedJSON: async <T,>(url: string, init?: RequestInit): Promise<T | null> => {
    const res = await fetch(url, init);
    if (!res.ok) return null;
    return (await res.json()) as T;
  },
  invalidateClientCache: vi.fn(),
}));

vi.mock("@/lib/api-transport", () => ({
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init),
  fetchWithTimeout: (
    fetchFn: typeof fetch,
    input: RequestInfo | URL,
    init?: RequestInit
  ) => fetchFn(input, init),
}));

vi.mock("@/app/components/companion/TargetPixelCompanion", () => ({
  TargetPixelCompanion: ({ label }: { label?: string }) => (
    <span data-testid="pixel-companion">{label ?? "Companion"}</span>
  ),
}));

vi.mock("@/app/social/components/focus-party/FocusPartySection", () => ({
  FocusPartySection: () => <div data-testid="focus-party-section">Focus Party Room</div>,
}));

import { SocialScreen } from "@/app/social/components/SocialScreen";
import { ProfileModalProvider } from "@/app/components/ProfileModalContext";
import { PublicProfileModal } from "@/app/components/PublicProfileModal";

function renderSocialWorkspace() {
  return render(
    <ProfileModalProvider>
      <SocialScreen />
      <PublicProfileModal />
    </ProfileModalProvider>
  );
}

// ─── Test Fixtures & Fetch Router ─────────────────────────────────────────────

interface FetchFixtureState {
  friends: SocialFriend[];
  requests: SocialFriendRequest[];
  conversations: SocialConversation[];
  privacy: SocialPrivacySummary;
  profileCharacterConfig: Record<string, unknown>;
  savedCustomizations: Array<Record<string, unknown>>;
  conversationMessages: Record<number, Array<{
    id: number;
    conversationId: number;
    senderId: number;
    content: string;
    type: string;
    isEdited: boolean;
    createdAt: string;
    sender: { id: number; name: string; username: string; avatarUrl: string | null };
  }>>;
}

function makeFriend(partial: Partial<SocialFriend> & { id: number; username: string }): SocialFriend {
  return {
    friendshipId: partial.id + 1000,
    name: partial.username,
    hunterRank: "B",
    level: 10,
    totalStudyMinutes: 120,
    totalStudySeconds: 7200,
    todayMinutes: 20,
    todaySeconds: 1200,
    completedTodaySeconds: 1200,
    isOnline: true,
    isStudying: false,
    activeSessionStartedAt: null,
    avatarUrl: null,
    activeAvatar: "default",
    activeFrame: "none",
    activeTitle: null,
    lastSeenAt: null,
    visible: { hours: true, session: true, online: true, rank: true },
    ...partial,
  };
}

function createEmptyFixtures(): FetchFixtureState {
  return {
    friends: [],
    requests: [],
    conversations: [],
    privacy: {
      profileVisibility: "FRIENDS",
      showOnlineStatus: "FRIENDS",
      showCurrentSession: "FRIENDS",
      showStudyHours: "FRIENDS",
      showRank: "FRIENDS",
      showAchievements: "FRIENDS",
      allowFriendRequests: "PUBLIC",
      allowDirectMessages: "GROUPS",
    },
    profileCharacterConfig: { outfit: "scholar", density: 2 },
    savedCustomizations: [],
    conversationMessages: {},
  };
}

function installFetchMock(state: FetchFixtureState) {
  // In-memory stand-in for the /api/servers tables (user-created servers are server-backed).
  const serverRows: Array<Record<string, unknown>> = [];
  let serverSeq = 0;
  const buildServerView = (body: {
    name?: string;
    icon?: string;
    accentHex?: string;
    categories?: unknown[];
    roles?: unknown[];
  }) => {
    serverSeq += 1;
    return {
      id: `srv-test-${serverSeq}`,
      name: body.name ?? "Study server",
      ...(body.icon ? { icon: body.icon } : {}),
      ...(body.accentHex ? { accentHex: body.accentHex } : {}),
      ownerId: 1,
      inviteCode: `TESTCD${String(serverSeq).padStart(2, "2")}`,
      roles: body.roles ?? [],
      categories:
        body.categories && body.categories.length > 0
          ? body.categories
          : [
              {
                id: `cat-${serverSeq}`,
                name: "Text",
                channels: [{ id: `ch-${serverSeq}`, name: "general", kind: "text" }],
              },
            ],
      nicknames: {},
      messages: {},
      memberCount: 1,
      createdAt: Date.now(),
      myRole: "owner",
    };
  };

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();

    const jsonResponse = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });

    if (url === "/api/servers" && method === "GET") {
      return jsonResponse({ servers: serverRows });
    }
    if (url === "/api/servers" && method === "POST") {
      const view = buildServerView(JSON.parse(String(init?.body ?? "{}")));
      serverRows.push(view);
      return jsonResponse({ server: view }, 201);
    }
    if (url === "/api/servers/join" && method === "POST") {
      const view = buildServerView({ name: "Joined server" });
      serverRows.push(view);
      return jsonResponse({ server: view, alreadyMember: false });
    }
    if (url === "/api/servers/import" && method === "POST") {
      return jsonResponse({ servers: [], idMap: {} });
    }
    if (/^\/api\/servers\/[^/]+\/messages/.test(url) && method === "GET") {
      return jsonResponse({ messages: [] });
    }
    if (/^\/api\/servers\/[^/]+\/members/.test(url) && method === "GET") {
      return jsonResponse({ members: [] });
    }
    if (url.startsWith("/api/study-rooms/occupancy")) {
      return jsonResponse({ rooms: [] });
    }

    if (url.startsWith("/api/friends/requests/") && method === "PATCH") {
      const id = Number(url.split("/").pop());
      const parsed = init?.body ? (JSON.parse(String(init.body)) as { action?: string }) : {};
      const reqItem = state.requests.find((r) => r.id === id);
      state.requests = state.requests.filter((r) => r.id !== id);
      if (parsed.action === "ACCEPT" && reqItem) {
        state.friends = [
          ...state.friends,
          makeFriend({
            friendshipId: 900 + id,
            id: reqItem.sender.id,
            name: reqItem.sender.name,
            username: reqItem.sender.username,
            hunterRank: reqItem.sender.hunterRank,
            level: reqItem.sender.level,
            avatarUrl: reqItem.sender.avatarUrl ?? null,
          }),
        ];
      }
      return jsonResponse({ ok: true });
    }

    if (url === "/api/friends/requests") {
      return jsonResponse(state.requests);
    }

    if (url === "/api/friends") {
      return jsonResponse(state.friends);
    }

    if (url === "/api/conversations" && method === "GET") {
      return jsonResponse(state.conversations);
    }

    if (url === "/api/conversations" && method === "POST") {
      const body = init?.body ? (JSON.parse(String(init.body)) as { participantIds?: number[] }) : {};
      const targetId = body.participantIds?.[0];
      const existing = state.conversations.find(
        (c) => !c.isGroup && c.participants.some((p) => p.id === targetId)
      );
      if (existing) {
        return jsonResponse({ id: existing.id, existing: true }, 200);
      }
      const friend = state.friends.find((f) => f.id === targetId);
      const newId = 500 + state.conversations.length + 1;
      const newConv: SocialConversation = {
        id: newId,
        name: friend?.name || friend?.username || "Scholar",
        isGroup: false,
        avatarUrl: friend?.avatarUrl ?? null,
        updatedAt: new Date().toISOString(),
        hasUnread: false,
        lastMessage: null,
        participants: [
          {
            id: TEST_USER.id,
            name: TEST_USER.name,
            username: TEST_USER.username,
            hunterRank: "S",
            avatarUrl: null,
            isOnline: true,
          },
          ...(friend
            ? [
                {
                  id: friend.id,
                  name: friend.name,
                  username: friend.username,
                  hunterRank: friend.hunterRank ?? "E",
                  avatarUrl: friend.avatarUrl ?? null,
                  isOnline: friend.isOnline,
                },
              ]
            : []),
        ],
      };
      state.conversations = [newConv, ...state.conversations];
      return jsonResponse({ id: newId }, 201);
    }

    const msgMatch = url.match(/^\/api\/conversations\/(\d+)\/messages/);
    if (msgMatch) {
      const convId = Number(msgMatch[1]);
      return jsonResponse({
        messages: state.conversationMessages[convId] ?? [],
        hasMore: false,
      });
    }

    const convDetailMatch = url.match(/^\/api\/conversations\/(\d+)(\?.*)?$/);
    if (convDetailMatch) {
      const convId = Number(convDetailMatch[1]);
      const conv = state.conversations.find((c) => c.id === convId);
      if (!conv) return jsonResponse({ error: "Not found" }, 404);
      return jsonResponse({
        conversation: {
          id: conv.id,
          name: conv.name,
          isGroup: conv.isGroup,
          avatarUrl: conv.avatarUrl ?? null,
          participants: conv.participants.map((p) => ({
            id: p.id,
            name: p.name ?? p.username,
            username: p.username,
            avatarUrl: p.avatarUrl ?? null,
            isOnline: p.isOnline ?? false,
            isStudying: false,
            role: "MEMBER",
          })),
        },
        messages: state.conversationMessages[convId] ?? [],
        hasMore: false,
      });
    }

    if (url === "/api/user/privacy" && method === "GET") {
      return jsonResponse(state.privacy);
    }

    if (url === "/api/user/privacy" && method === "PATCH") {
      const patch = init?.body ? (JSON.parse(String(init.body)) as Partial<SocialPrivacySummary>) : {};
      state.privacy = { ...state.privacy, ...patch };
      return jsonResponse({ message: "Updated", data: state.privacy });
    }

    if (url === "/api/user/connections") {
      return jsonResponse({
        connections: [
          { provider: "google", isLinked: true, email: "ali@sylf.app" },
          { provider: "discord", isLinked: false },
        ],
      });
    }

    if (url === "/api/notifications/preferences") {
      return jsonResponse({
        preferences: {
          masterEnabled: true,
          levelRankPromotions: true,
          streakMilestones: true,
          unlockedAchievements: true,
          aiStudyPlans: true,
          questAssignments: true,
          scheduledFocusReminders: true,
          incomingFriendRequests: true,
          directMessages: true,
          groupActivity: true,
        },
      });
    }

    if (url === "/api/profile/customization" && (method === "PATCH" || method === "POST")) {
      const payload = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      state.savedCustomizations.push(payload);
      if (payload.characterConfig && typeof payload.characterConfig === "object") {
        state.profileCharacterConfig = payload.characterConfig as Record<string, unknown>;
      }
      return jsonResponse({
        success: true,
        characterConfig: state.profileCharacterConfig,
        user: {
          ...TEST_USER,
          ...(payload.bio !== undefined ? { bio: payload.bio } : {}),
          ...(payload.avatarUrl !== undefined ? { avatarUrl: payload.avatarUrl } : {}),
          ...(payload.bannerUrl !== undefined ? { bannerUrl: payload.bannerUrl } : {}),
          characterConfig: state.profileCharacterConfig,
        },
      });
    }

    if (url.startsWith("/api/profile/")) {
      const requestedUsername = decodeURIComponent(url.replace("/api/profile/", "").split("?")[0]);
      const isSelfReq = requestedUsername.toLowerCase() === TEST_USER.username.toLowerCase();
      return jsonResponse({
        isSelf: isSelfReq,
        relationship: isSelfReq ? "SELF" : "FRIEND",
        permissions: {
          canSendFriendRequest: false,
          canSendMessage: !isSelfReq,
          canRemoveFriend: !isSelfReq,
          canBlock: !isSelfReq,
          canUnblock: false,
        },
        privacySettings: {
          isProfileVisible: true,
          showRank: true,
          showStudyHours: true,
          showAchievements: true,
        },
        profile: {
          id: isSelfReq ? TEST_USER.id : 201,
          username: requestedUsername,
          name: isSelfReq ? TEST_USER.name : "Elena Vance",
          bio: TEST_USER.bio,
          hunterRank: "RANK D",
          level: 25,
          currentXP: 100,
          xpToNextLevel: 500,
          streakDays: 7,
          totalStudyMinutes: 1200,
          totalStudySeconds: 72000,
          todayStudyMinutes: 45,
          todayStudySeconds: 2700,
          completedTodaySeconds: 2700,
          isOnline: true,
          isStudying: false,
          activeAvatar: "default",
          activeFrame: "none",
          activeTitle: "Scholar",
          characterConfig: state.profileCharacterConfig,
          socialLinks: {},
          connectedAccounts: {},
          stats: {
            endurance: 40,
            tenacity: 55,
            velocity: 60,
            synthesis: 45,
            discipline: 70,
          },
          completedQuestsCount: 12,
          achievementsCount: 4,
          recentAchievements: [],
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      });
    }

    if (url === "/api/cognitive-stats/invest") {
      return jsonResponse({
        stats: { endurance: 40, tenacity: 55, velocity: 60, synthesis: 45, discipline: 70 },
        skillPoints: 2,
        sylph: 500,
        cap: 100,
        abilities: [],
      });
    }

    if (url.startsWith("/api/focus-party")) {
      return jsonResponse({ party: null, partySummary: null, pendingInvites: [] });
    }

    return jsonResponse({});
  });

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

// ─── DOM Polyfills for JSDOM ──────────────────────────────────────────────────

const mockScrollIntoView = vi.fn();

beforeAll(() => {
  if (typeof window !== "undefined") {
    if (!window.matchMedia) {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: vi.fn((query: string) => ({
          matches: query.includes("prefers-color-scheme: dark"),
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });
    }

    if (typeof globalThis.ResizeObserver === "undefined") {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }

    if (typeof HTMLElement !== "undefined") {
      HTMLElement.prototype.scrollIntoView = mockScrollIntoView;
      if (!HTMLElement.prototype.scrollTo) {
        HTMLElement.prototype.scrollTo = function scrollTo(
          optionsOrX?: ScrollToOptions | number,
          y?: number
        ) {
          if (typeof optionsOrX === "object" && optionsOrX !== null) {
            if (typeof optionsOrX.top === "number") this.scrollTop = optionsOrX.top;
            if (typeof optionsOrX.left === "number") this.scrollLeft = optionsOrX.left;
          } else if (typeof y === "number") {
            this.scrollTop = y;
          }
        };
      }
    }

    if (typeof HTMLDialogElement !== "undefined") {
      if (!HTMLDialogElement.prototype.showModal) {
        HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
          this.open = true;
          this.setAttribute("open", "");
        };
      }
      if (!HTMLDialogElement.prototype.close) {
        HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
          this.open = false;
          this.removeAttribute("open");
          this.dispatchEvent(new Event("close"));
        };
      }
    }
  }
});

describe("Social Rooms UI & Interactions", () => {
  let fixtures: FetchFixtureState;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParamsValue = new URLSearchParams();
    window.localStorage.clear();
    clearSocialRoomsStorage(TEST_USER.id);
    fixtures = createEmptyFixtures();
    installFetchMock(fixtures);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("1. renders default Rooms view with Your people, Messages, Find a chat, Your story, dashed empty-server box, and privacy card copy", async () => {
    renderSocialWorkspace();

    expect(await screen.findByRole("heading", { name: "Your people" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Messages" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Find a chat")).toBeInTheDocument();
    expect(screen.getByText("Your story")).toBeInTheDocument();
    expect(
      screen.getByText("You're not in a server yet. Make one, or get someone to invite you.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create a server/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Join with an invite/i })).toBeInTheDocument();
    expect(
      screen.getByText("No friends yet. Add someone by username, or accept a request below.")
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByText("Friends and anyone you share a server with can message you.")
      ).toBeInTheDocument();
    });
  });

  it("2. switches between Classic and Rooms layouts in Your settings -> Appearance", async () => {
    renderSocialWorkspace();

    fireEvent.click(await screen.findByRole("button", { name: "Social preferences" }));
    expect(await screen.findByRole("heading", { name: "Your settings" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
    expect(await screen.findByText("LAYOUT")).toBeInTheDocument();

    // Switch to Classic and close settings to inspect live workspace landmarks
    fireEvent.click(screen.getByRole("button", { name: "Classic" }));
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));

    expect(await screen.findByLabelText("Classic workspace rail")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Rooms dock" })).not.toBeInTheDocument();

    // Re-open settings via Classic rail profile popover -> Social preferences -> Appearance -> switch back to Rooms
    fireEvent.click(screen.getByRole("button", { name: "Open your profile card" }));
    fireEvent.click(await screen.findByRole("button", { name: "Social preferences" }));
    fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
    fireEvent.click(screen.getByRole("button", { name: "Rooms" }));
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));

    expect(screen.queryByLabelText("Classic workspace rail")).not.toBeInTheDocument();
    expect(await screen.findByRole("navigation", { name: "Rooms dock" })).toBeInTheDocument();
  });

  it("3. supports Arrange mode presets, Apart/Joined & Join/Split seam pill, Not showing tray, Dock & Channels inspector, Reset, and Done", async () => {
    renderSocialWorkspace();

    const arrangeBtn = await screen.findByRole("button", { name: "Arrange" });
    fireEvent.click(arrangeBtn);

    const toolbar = await screen.findByRole("toolbar", { name: "Arrange layout" });
    expect(toolbar).toBeInTheDocument();

    // All 4 presets
    const dockLeftBtn = within(toolbar).getByRole("button", { name: "Dock left" });
    fireEvent.click(dockLeftBtn);
    expect(dockLeftBtn).toHaveAttribute("aria-pressed", "true");

    const topBarBtn = within(toolbar).getByRole("button", { name: "Top bar" });
    fireEvent.click(topBarBtn);
    expect(topBarBtn).toHaveAttribute("aria-pressed", "true");

    const chatOnlyBtn = within(toolbar).getByRole("button", { name: "Chat only" });
    fireEvent.click(chatOnlyBtn);
    expect(chatOnlyBtn).toHaveAttribute("aria-pressed", "true");
    const tray = screen.getByLabelText("Hidden widgets");
    expect(within(tray).getByText("Channels")).toBeInTheDocument();

    const dockBelowBtn = within(toolbar).getByRole("button", { name: "Dock below" });
    fireEvent.click(dockBelowBtn);
    expect(dockBelowBtn).toHaveAttribute("aria-pressed", "true");

    // Apart / Joined & Join / Split seam pill
    const joinedBtn = within(toolbar).getByRole("button", { name: "Joined" });
    fireEvent.click(joinedBtn);
    expect(joinedBtn).toHaveAttribute("aria-pressed", "true");
    const splitSeam = screen.getByRole("button", { name: "Split" });
    fireEvent.click(splitSeam);
    expect(within(toolbar).getByRole("button", { name: "Apart" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Join" })).toBeInTheDocument();

    // Not showing tray toggles: Side panel, Search, Now box (also test keyboard Enter activation)
    const sidePanelPill = within(screen.getByLabelText("Hidden widgets"))
      .getByText("Side panel")
      .closest("button")!;
    fireEvent.keyDown(sidePanelPill, { key: "Enter" });

    for (const label of ["Search", "Now box"]) {
      const trayPill = within(screen.getByLabelText("Hidden widgets"))
        .getByText(label)
        .closest("button")!;
      fireEvent.pointerDown(trayPill, { button: 0, clientX: 40, clientY: 700 });
      fireEvent.pointerUp(window, { clientX: 40, clientY: 700 });
    }
    expect(screen.queryByLabelText("Hidden widgets")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open quick search" })).toBeInTheDocument();

    // Channels Compact mode renders icon-only rail without clipped text
    const channelsHandle = screen.getByRole("button", { name: "Inspect or drag Channels" });
    fireEvent.keyDown(channelsHandle, { key: "Enter" });
    const channelsInspector = await screen.findByRole("dialog", { name: "Channels settings" });
    fireEvent.click(within(channelsInspector).getByRole("button", { name: "Compact" }));
    expect(screen.getByLabelText("Messages compact navigation")).toBeInTheDocument();
    fireEvent.click(within(channelsInspector).getByRole("button", { name: "Full" }));
    expect(screen.getByLabelText("Messages and chats")).toBeInTheDocument();

    // Inspect Dock popover: Pop out on hover, Compact, PLACE slot change, Move earlier / Move later
    const dockFrame = document.querySelector('[data-arrange-widget="dock"]') as HTMLElement;
    expect(dockFrame).toBeTruthy();
    fireEvent.pointerDown(dockFrame, { button: 0, clientX: 500, clientY: 700 });
    fireEvent.pointerUp(window, { clientX: 500, clientY: 700 });

    const inspector = await screen.findByRole("dialog", { name: "Dock settings" });
    fireEvent.click(within(inspector).getByRole("button", { name: "Pop out on hover" }));
    fireEvent.click(within(inspector).getByRole("button", { name: "Compact" }));

    // Move Dock to top-middle (which already holds Search) so Move earlier/Move later are enabled
    const placeSelect = within(inspector).getByLabelText("PLACE") as HTMLSelectElement;
    fireEvent.change(placeSelect, { target: { value: "top-middle" } });
    expect(placeSelect.value).toBe("top-middle");

    const moveEarlierBtn = within(inspector).getByRole("button", { name: /Move earlier/i });
    const moveLaterBtn = within(inspector).getByRole("button", { name: /Move later/i });
    expect(moveEarlierBtn).toBeEnabled();
    fireEvent.click(moveEarlierBtn);
    expect(moveEarlierBtn).toBeDisabled();
    expect(moveLaterBtn).toBeEnabled();
    fireEvent.click(moveLaterBtn);
    expect(moveLaterBtn).toBeDisabled();

    // Reset restores defaults
    fireEvent.click(within(toolbar).getByRole("button", { name: "Reset" }));
    expect(within(toolbar).getByRole("button", { name: "Dock below" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(within(screen.getByLabelText("Hidden widgets")).getByText("Side panel")).toBeInTheDocument();

    // Done exits Arrange mode
    fireEvent.click(within(toolbar).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("toolbar", { name: "Arrange layout" })).not.toBeInTheDocument();
  });

  it("4. supports New folder creation, rename, delete, and conversation assignment", async () => {
    fixtures.conversations = [
      {
        id: 42,
        name: "Maya",
        isGroup: false,
        avatarUrl: null,
        updatedAt: new Date().toISOString(),
        hasUnread: false,
        lastMessage: {
          content: "Ready for Pomodoro?",
          senderName: "Maya",
          senderId: 99,
          createdAt: new Date().toISOString(),
        },
        participants: [
          { id: 10, name: "Ali", username: "ali", hunterRank: "S", avatarUrl: null, isOnline: true },
          { id: 99, name: "Maya", username: "maya", hunterRank: "A", avatarUrl: null, isOnline: true },
        ],
      },
    ];

    renderSocialWorkspace();
    const sidebar = await screen.findByLabelText("Messages and chats");
    await within(sidebar).findByText("Maya");

    // Create folder
    fireEvent.click(within(sidebar).getByRole("button", { name: "New folder" }));
    const folderInput = await screen.findByLabelText("Name");
    fireEvent.change(folderInput, { target: { value: "Math Squad" } });
    fireEvent.click(screen.getByRole("button", { name: "Create folder" }));

    expect(await within(sidebar).findByText("Math Squad")).toBeInTheDocument();

    // Assign conversation to folder
    fireEvent.click(within(sidebar).getByRole("button", { name: "Folder options for Maya" }));
    fireEvent.click(await within(sidebar).findByRole("menuitemcheckbox", { name: "Math Squad" }));
    expect(
      within(sidebar).getByText("All direct messages are organized in folders.")
    ).toBeInTheDocument();

    // Rename folder
    fireEvent.click(within(sidebar).getByRole("button", { name: "Folder menu for Math Squad" }));
    fireEvent.click(await within(sidebar).findByRole("menuitem", { name: "Rename folder" }));
    const renameInput = within(sidebar).getByDisplayValue("Math Squad");
    fireEvent.change(renameInput, { target: { value: "STEM" } });
    fireEvent.submit(renameInput.closest("form")!);
    expect(await within(sidebar).findByText("STEM")).toBeInTheDocument();

    // Delete folder (Maya returns to unfoldered Direct Messages)
    fireEvent.click(within(sidebar).getByRole("button", { name: "Folder menu for STEM" }));
    fireEvent.click(await within(sidebar).findByRole("menuitem", { name: "Delete folder" }));
    expect(within(sidebar).queryByText("STEM")).not.toBeInTheDocument();
    expect(within(sidebar).getByText("Maya")).toBeInTheDocument();
  });

  it("5. supports Create a server (Start fresh, From code valid/invalid DSL, Join via invite) and ?invite= prefill", async () => {
    const prefillCode = encodeServerInvite({
      name: "Prefilled Guild",
      roles: [],
      categories: [
        {
          id: "cat-1",
          name: "General",
          channels: [{ id: "ch-1", name: "lobby", kind: "text" }],
        },
      ],
    });
    mockSearchParamsValue = new URLSearchParams(`invite=${encodeURIComponent(prefillCode)}`);

    renderSocialWorkspace();

    // ?invite=<code> opens ServerModal on Join tab prefilled
    const prefillInput = (await screen.findByLabelText("Invite link or code")) as HTMLInputElement;
    expect(prefillInput.value).toBe(prefillCode);
    expect(screen.getByText(/Prefilled Guild/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // Start fresh
    fireEvent.click(await screen.findByRole("button", { name: /Create a server/i }));
    const nameInput = await screen.findByLabelText("Server name");
    fireEvent.change(nameInput, { target: { value: "Bio Lab" } });
    fireEvent.click(screen.getByRole("button", { name: "Create server" }));

    expect(await screen.findByRole("heading", { name: "# general" })).toBeInTheDocument();
    const bioSidebar = screen.getByLabelText("Bio Lab navigation");
    expect(within(bioSidebar).getByText("Bio Lab")).toBeInTheDocument();

    // Return to Your people and test From code (invalid DSL -> valid DSL)
    fireEvent.click(screen.getByRole("button", { name: "Your people and messages" }));
    fireEvent.click(await screen.findByRole("button", { name: "New" }));

    fireEvent.click(screen.getByRole("tab", { name: "From code" }));
    const dslEditor = screen.getByLabelText("Server DSL code");

    // Invalid DSL shows line diagnostic & disables submit
    fireEvent.change(dslEditor, {
      target: { value: "server Broken\n  unknown_keyword foo" },
    });
    expect(screen.getByText(/Line 2:/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create server" })).toBeDisabled();

    // Valid DSL creates categories, channels, roles
    fireEvent.change(dslEditor, {
      target: {
        value: [
          "server Game night",
          "  role Host { colour: amber }",
          "  category Chat {",
          "    text general",
          "    text lfg { icon: controller }",
          "  }",
        ].join("\n"),
      },
    });
    expect(screen.getByText(/1 role · 1 category · 2 channels/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create server" }));

    const gameSidebar = await screen.findByLabelText("Game night navigation");
    expect(within(gameSidebar).getByText("Game night")).toBeInTheDocument();
    expect(within(gameSidebar).getByText("lfg")).toBeInTheDocument();

    // Join via portable invite code
    const inviteCode = encodeServerInvite({
      name: "Physics Guild",
      roles: [],
      categories: [
        {
          id: "cat-rooms",
          name: "Rooms",
          channels: [{ id: "ch-mech", name: "mechanics", kind: "text" }],
        },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Create or join a server" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Join" }));
    const inviteInput = screen.getByLabelText("Invite link or code");
    fireEvent.change(inviteInput, { target: { value: inviteCode } });
    expect(await screen.findByText(/Physics Guild/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    const physicsSidebar = await screen.findByLabelText("Physics Guild navigation");
    expect(within(physicsSidebar).getByText("Physics Guild")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "# mechanics" })).toBeInTheDocument();
  });

  it("6. supports New story (Picture, Text with 6 swatches, Share tabs), appears in Stories strip, opens StoryViewerModal, and deletes", async () => {
    renderSocialWorkspace();

    fireEvent.click(await screen.findByLabelText("Add to your story"));
    expect(await screen.findByRole("heading", { name: "New story" })).toBeInTheDocument();

    // Verify Picture, Text, Share tabs exist
    expect(screen.getByRole("tab", { name: "Picture" })).toBeInTheDocument();
    const textTab = screen.getByRole("tab", { name: "Text" });
    const shareTab = screen.getByRole("tab", { name: "Share" });
    expect(shareTab).toBeInTheDocument();

    // Check Share tab quick event option
    fireEvent.click(shareTab);
    fireEvent.click(screen.getByRole("button", { name: "Quick study session" }));
    expect(screen.getByPlaceholderText("e.g. Late-night calculus sprint")).toBeInTheDocument();

    // Switch to Text tab, check 6 colour swatches, select a swatch & enter text
    fireEvent.click(textTab);
    const swatchGroup = screen.getByRole("radiogroup", { name: "Story background colour" });
    const swatches = within(swatchGroup).getAllByRole("radio");
    expect(swatches).toHaveLength(6);
    fireEvent.click(swatches[2]);

    const storyTextarea = screen.getByPlaceholderText("Type something");
    fireEvent.change(storyTextarea, { target: { value: "Crushing organic chem!" } });
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    // Appears in Stories strip as "You"
    const storyRingBtn = await screen.findByLabelText("View Ali's story");
    expect(storyRingBtn).toBeInTheDocument();

    // Opens StoryViewerModal
    fireEvent.click(storyRingBtn);
    expect(await screen.findByText("Crushing organic chem!")).toBeInTheDocument();

    // Delete works
    fireEvent.click(screen.getByRole("button", { name: "Delete story" }));
    await waitFor(() => {
      expect(screen.queryByLabelText("View Ali's story")).not.toBeInTheDocument();
    });
  });

  it("7. updates Profile card two-tone preset + PREVIEW and Appearance themes/gradients/accent/text-size scoped CSS variables", async () => {
    renderSocialWorkspace();

    fireEvent.click(await screen.findByRole("button", { name: "Social preferences" }));

    // My profile: select two-tone preset updates Top/Bottom #HEX and PREVIEW card
    fireEvent.click(await screen.findByRole("button", { name: "My profile" }));
    const skyEmeraldBtn = await screen.findByRole("button", { name: "Sky & Emerald" });
    fireEvent.click(skyEmeraldBtn);

    expect(screen.getByText("#0EA5E9")).toBeInTheDocument();
    expect(screen.getByText("#22C55E")).toBeInTheDocument();
    expect(screen.getByText("PREVIEW")).toBeInTheDocument();
    expect(screen.getByText("@ali")).toBeInTheDocument();

    // Appearance: Aurora, Grape, Light, accent swatch, Follow Sylf accent reset, TEXT SIZE
    fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
    const rootEl = document.querySelector('[data-social-rooms-root="true"]') as HTMLElement;
    expect(rootEl).toBeTruthy();

    // Picking an accent swatch on default Follow Sylf theme still updates accent CSS vars
    fireEvent.click(await screen.findByRole("button", { name: "Accent #9FF635" }));
    expect(rootEl.style.getPropertyValue("--accent-primary").toUpperCase()).toBe("#9FF635");
    expect(rootEl.style.getPropertyValue("--aloft-accent").toUpperCase()).toBe("#9FF635");
    expect(rootEl.style.getPropertyValue("--accent-foreground").toUpperCase()).toBe("#0B0A10");

    fireEvent.click(screen.getByRole("button", { name: "Aurora" }));
    expect(rootEl.style.getPropertyValue("--social-shell-bg")).toContain("linear-gradient");

    fireEvent.click(screen.getByRole("button", { name: "Grape" }));
    expect(rootEl.style.getPropertyValue("--social-shell-bg")).toContain("#46148D");

    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(rootEl.style.getPropertyValue("--surface-polarity")).toBe("light");
    expect(rootEl.style.getPropertyValue("--app-canvas").toUpperCase()).toBe("#F4F5F8");
    expect(rootEl.style.getPropertyValue("--aloft-plane").toUpperCase()).toBe("#FFFFFF");

    // ACCENT COLOUR -> Follow Sylf resets accent without wiping selected Light theme
    const followSylfButtons = screen.getAllByRole("button", { name: "Follow Sylf" });
    fireEvent.click(followSylfButtons[followSylfButtons.length - 1]);
    expect(rootEl.style.getPropertyValue("--accent-primary").toUpperCase()).toBe("#7F68EC");
    expect(rootEl.style.getPropertyValue("--surface-polarity")).toBe("light");

    const textSlider = screen.getByLabelText("Text size");
    fireEvent.change(textSlider, { target: { value: "1.15" } });
    expect(rootEl.style.getPropertyValue("--social-text-scale")).toBe("1.15");
  });

  it("8. renders populated Your people roster with real PFPs/DecoratedAvatar, live study timer, search/filter, pending requests Accept/Decline, and inline ChatThreadPanel with working Back & container-only scroll", async () => {
    const startedAt = new Date(Date.now() - 125_000).toISOString();
    fixtures.friends = [
      makeFriend({
        friendshipId: 1,
        id: 201,
        name: "Elena Vance",
        username: "elena",
        hunterRank: "A",
        level: 19,
        totalStudyMinutes: 450,
        totalStudySeconds: 27000,
        todayMinutes: 60,
        todaySeconds: 3600,
        completedTodaySeconds: 3600,
        isOnline: true,
        isStudying: true,
        activeSessionStartedAt: startedAt,
      }),
      makeFriend({
        friendshipId: 2,
        id: 202,
        name: "Marcus Chen",
        username: "marcus",
        hunterRank: "B",
        level: 12,
        totalStudyMinutes: 200,
        totalStudySeconds: 12000,
        todayMinutes: 15,
        todaySeconds: 900,
        completedTodaySeconds: 900,
        isOnline: false,
        isStudying: false,
        activeSessionStartedAt: null,
      }),
    ];
    fixtures.requests = [
      {
        id: 301,
        sender: {
          id: 305,
          name: "Sora Lin",
          username: "sora",
          hunterRank: "C",
          level: 8,
          avatarUrl: null,
        },
        createdAt: new Date().toISOString(),
      },
      {
        id: 302,
        sender: {
          id: 306,
          name: "Kai Reed",
          username: "kai",
          hunterRank: "D",
          level: 4,
          avatarUrl: null,
        },
        createdAt: new Date().toISOString(),
      },
    ];

    renderSocialWorkspace();
    const mainStage = await screen.findByRole("main", { name: "Your people" });

    // Live study timer & populated roster (zero TargetPixelCompanion)
    // "Studying now" hero lists studying friends (Elena only); roster cards are everything else.
    const hero = await within(mainStage).findByRole("region", { name: "Studying now" });
    expect(within(hero).getByText("Elena Vance")).toBeInTheDocument();
    expect(within(hero).queryByText("Marcus Chen")).not.toBeInTheDocument();
    const rosterText = (text: string | RegExp) =>
      within(mainStage)
        .queryAllByText(text)
        .filter((el) => !hero.contains(el));
    expect(rosterText("Elena Vance")).toHaveLength(1);
    expect(rosterText("Marcus Chen")).toHaveLength(1);
    expect(within(mainStage).getAllByText(/01:02:/).length).toBeGreaterThan(0);
    expect(screen.queryByTestId("pixel-companion")).not.toBeInTheDocument();

    // Filter by Studying
    fireEvent.click(within(mainStage).getByRole("tab", { name: /Studying/i }));
    expect(rosterText("Elena Vance")).toHaveLength(1);
    expect(rosterText("Marcus Chen")).toHaveLength(0);

    // Filter by All + search query
    fireEvent.click(within(mainStage).getByRole("tab", { name: /^All/i }));
    const searchInput = within(mainStage).getByPlaceholderText("Filter friends...");
    fireEvent.change(searchInput, { target: { value: "marcus" } });
    expect(rosterText("Elena Vance")).toHaveLength(0);
    expect(rosterText("Marcus Chen")).toHaveLength(1);
    fireEvent.change(searchInput, { target: { value: "" } });

    // Pending requests Accept & Decline
    expect(await within(mainStage).findByText("Sora Lin")).toBeInTheDocument();
    expect(within(mainStage).getByText("Kai Reed")).toBeInTheDocument();

    fireEvent.click(
      within(mainStage).getByRole("button", { name: "Accept friend request from Sora Lin" })
    );
    await waitFor(() => {
      expect(within(mainStage).getByText("Sora Lin")).toBeInTheDocument();
    });

    fireEvent.click(
      within(mainStage).getByRole("button", { name: "Decline friend request from Kai Reed" })
    );
    await waitFor(() => {
      expect(within(mainStage).queryByText("Kai Reed")).not.toBeInTheDocument();
    });

    // Message button opens inline ChatThreadPanel without calling scrollIntoView
    mockScrollIntoView.mockClear();
    const elenaCard = rosterText("Elena Vance")[0].closest("article")!;
    fireEvent.click(within(elenaCard).getByRole("button", { name: /Message/i }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Type a message/i)).toBeInTheDocument();
    });
    expect(mockScrollIntoView).not.toHaveBeenCalled();

    // Single Back button in ChatHeader exits cleanly to Your people
    const backButtons = screen.getAllByRole("button", { name: "Back to messages" });
    expect(backButtons).toHaveLength(1);
    fireEvent.click(backButtons[0]);

    expect(await screen.findByRole("main", { name: "Your people" })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Type a message/i)).not.toBeInTheDocument();
  });

  it("9. opens Discord Mini Profile Card from You avatar, opens redesigned PublicProfileModal without double rank prefix, and customizes & saves in ProfileCustomizationStudio", async () => {
    renderSocialWorkspace();

    // You pill exposes Social preferences button
    expect(await screen.findByRole("button", { name: "Social preferences" })).toBeInTheDocument();

    // Clicking You avatar opens Discord Mini Profile Card
    fireEvent.click(screen.getByRole("button", { name: "Open your profile card" }));
    const miniCard = await screen.findByRole("dialog", { name: "Your profile card" });
    expect(within(miniCard).getByRole("button", { name: "View Full Profile" })).toBeInTheDocument();
    expect(within(miniCard).getByRole("button", { name: "Customize Profile" })).toBeInTheDocument();

    // View Full Profile opens redesigned PublicProfileModal (no SCHOLAR STAGE, no "RANK RANK")
    fireEvent.click(within(miniCard).getByRole("button", { name: "View Full Profile" }));
    const profileDialog = await screen.findByRole("dialog", { name: "Ali" });
    expect(await within(profileDialog).findByText("Rank D")).toBeInTheDocument();
    expect(within(profileDialog).queryByText(/RANK RANK/i)).not.toBeInTheDocument();
    expect(within(profileDialog).queryByText(/SCHOLAR STAGE/i)).not.toBeInTheDocument();

    // Open 6-tab ProfileCustomizationStudio via Customize Profile
    fireEvent.click(within(profileDialog).getByRole("button", { name: /Customize Profile/i }));
    expect(await screen.findByRole("heading", { name: "Profile Studio" })).toBeInTheDocument();

    const tablist = screen.getByRole("tablist", { name: "Profile Studio sections" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs).toHaveLength(6);

    // Apply preset, avatar decoration, and profile effect
    fireEvent.click(within(profileDialog).getByRole("button", { name: /Midnight Sakura/i }));
    fireEvent.click(within(tablist).getByRole("tab", { name: "Decorations" }));
    fireEvent.click(await within(profileDialog).findByRole("button", { name: /Aurora Ring/i }));
    fireEvent.click(within(tablist).getByRole("tab", { name: "Effects" }));
    fireEvent.click(await within(profileDialog).findByRole("button", { name: /Shooting Stars/i }));

    // Save via PATCH /api/profile/customization
    const saveBtn = await within(profileDialog).findByRole("button", { name: /Save Changes/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(fixtures.savedCustomizations).toHaveLength(1);
    });
    const savedPayload = fixtures.savedCustomizations[0];
    const savedConfig = savedPayload.characterConfig as {
      outfit?: string;
      profileStyle?: {
        primaryColor?: string;
        cardStyle?: string;
        avatarDecoration?: string;
        profileEffect?: string;
      };
    };
    expect(savedConfig.outfit).toBe("scholar");
    expect(savedConfig.profileStyle?.primaryColor).toBe("#431c39");
    expect(savedConfig.profileStyle?.cardStyle).toBe("velvet");
    expect(savedConfig.profileStyle?.avatarDecoration).toBe("aurora-ring");
    expect(savedConfig.profileStyle?.profileEffect).toBe("shooting-stars");
  });
});
