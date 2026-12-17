"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth, type UserStats } from "@/app/components/AuthProvider";
import { useRealtimePresence } from "@/app/hooks/useRealtimePresence";
import { usePostgresChanges } from "@/app/hooks/usePostgresChanges";
import { fetchCachedJSON } from "@/lib/client-data-cache";
import { apiFetch, fetchWithTimeout } from "@/lib/api-transport";
import { useFocusParty } from "../focus-party";
import {
  addStory,
  appendChannelMessage,
  applyPreset,
  clampChannelsWidth,
  compileSocialAppearanceVars,
  createDefaultAppearanceState,
  createDefaultArrangeState,
  createFolder,
  createFreshServer,
  createServerFromDsl,
  deleteFolder,
  editChannelMessage,
  joinServerByInvite,
  loadAppearanceState,
  loadArrangeState,
  loadFolders,
  loadLocalePrefs,
  loadProfileCardPrefs,
  loadServers,
  loadStories,
  loadVoicePrefs,
  markStoryViewed as markStoryViewedStore,
  moveWidgetToSlot,
  saveAppearanceState,
  saveArrangeState,
  saveFolders,
  saveLocalePrefs,
  saveProfileCardPrefs,
  saveServers,
  saveStories,
  saveVoicePrefs,
  setServerNickname,
  stepWidgetOrder,
  toggleConversationInFolder,
  togglePanelsJoined,
  toggleServerInFolder as toggleServerInFolderStore,
  toggleWidgetVisible,
  updateWidgetConfig,
  SYLF_OFFICIAL_SERVER_ID,
  isOfficialSylfInviteInput,
  isOfficialSylfServer,
  type ArrangeState,
  type ChatFolder,
  type LayoutMode,
  type LocalePrefs,
  type MobileBrowseSpace,
  type MobileScreenStage,
  type PanelMode,
  type PresetId,
  type ProfileCardPrefs,
  type ServerCategory,
  type ServerChannel,
  type SlotId,
  type SocialAppearanceState,
  type SocialConversation,
  type SocialFriend,
  type SocialFriendRequest,
  type SocialModalState,
  type SocialPrivacySummary,
  type SocialSettingsTab,
  type SocialView,
  type StoryItem,
  type StudyServer,
  type VoicePrefs,
  type WidgetConfig,
  type WidgetId,
} from "@/lib/social-rooms";

// ─── Shared 1 Hz Visible-Only Study Ticker ──────────────────────────────────

type StudyTickerStore = {
  subscribe: (listener: (now: number) => void) => () => void;
};

const StudyTickerContext = createContext<StudyTickerStore | null>(null);

function isSocialDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" &&
    (document.hidden === true || document.visibilityState === "hidden")
  );
}

function useSharedStudyTicker(): StudyTickerStore {
  const listenersRef = useRef(new Set<(now: number) => void>());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const syncTimer = useCallback(() => {
    if (listenersRef.current.size > 0 && !isSocialDocumentHidden()) {
      if (intervalRef.current === null) {
        intervalRef.current = setInterval(() => {
          if (isSocialDocumentHidden() || listenersRef.current.size === 0) {
            stopTimer();
            return;
          }
          const now = Date.now();
          for (const listener of listenersRef.current) {
            listener(now);
          }
        }, 1000);
      }
    } else {
      stopTimer();
    }
  }, [stopTimer]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      syncTimer();
      if (!isSocialDocumentHidden() && listenersRef.current.size > 0) {
        const now = Date.now();
        for (const listener of listenersRef.current) {
          listener(now);
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stopTimer();
    };
  }, [syncTimer, stopTimer]);

  return useMemo<StudyTickerStore>(
    () => ({
      subscribe: (listener) => {
        listenersRef.current.add(listener);
        syncTimer();
        return () => {
          listenersRef.current.delete(listener);
          syncTimer();
        };
      },
    }),
    [syncTimer]
  );
}

/**
 * Subscribe to the shared 1 Hz visible-only study ticker.
 * Registers zero timers when `enabled` is false or document is hidden.
 */
export function useSocialStudyNow(enabled = true): number {
  const ticker = useContext(StudyTickerContext);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled || !ticker) return;
    return ticker.subscribe(setNow);
  }, [enabled, ticker]);

  return now;
}

function usePrefersDarkScheme(): boolean {
  return useSyncExternalStore(
    useCallback((onStoreChange) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
      }
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    }, []),
    () =>
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
        : true,
    () => true
  );
}

function useDocumentVisible(): boolean {
  return useSyncExternalStore(
    useCallback((onStoreChange) => {
      if (typeof document === "undefined") return () => {};
      document.addEventListener("visibilitychange", onStoreChange);
      return () => document.removeEventListener("visibilitychange", onStoreChange);
    }, []),
    () => !isSocialDocumentHidden(),
    () => true
  );
}

// ─── Context Contract ───────────────────────────────────────────────────────

export interface SocialRoomsContextValue {
  // Auth & User
  user: UserStats | null;
  authLoading: boolean;
  refreshStats: () => Promise<void>;
  mutateUser: (user: Partial<UserStats> | null) => void;
  logout: () => Promise<void>;

  // Live Social Data
  friends: SocialFriend[];
  requests: SocialFriendRequest[];
  conversations: SocialConversation[];
  dms: SocialConversation[];
  groups: SocialConversation[];
  studyingFriendsCount: number;
  onlineFriendsCount: number;
  isLoadingData: boolean;
  actionLoadingId: number | null;
  isPageVisible: boolean;
  presenceConnected: boolean;
  pushConnected: boolean;
  privacy: SocialPrivacySummary | null;
  refreshAll: (forceFresh?: boolean) => Promise<void>;
  refreshPrivacy: () => Promise<void>;
  updatePrivacy: (patch: Partial<SocialPrivacySummary>) => Promise<boolean>;
  handleRequestAction: (requestId: number, action: "ACCEPT" | "REJECT") => Promise<void>;
  startDmWithFriend: (friendId: number) => Promise<number | null>;
  createGroupConversation: (input: {
    name: string;
    memberIds: number[];
    avatarUrl?: string;
  }) => Promise<number | null>;

  // Focus Party Live Bridge
  hasActiveParty: boolean;
  activePartyName: string | null;
  activePartyMemberCount: number;
  pendingPartyInvitesCount: number;

  // Layout & Arrange State
  arrange: ArrangeState;
  arrangeActive: boolean;
  setArrangeActive: (active: boolean) => void;
  inspectedWidget: WidgetId | null;
  setInspectedWidget: (id: WidgetId | null) => void;
  setLayoutMode: (mode: LayoutMode) => void;
  setPanelsMode: (panels: PanelMode) => void;
  togglePanels: () => void;
  setChannelsWidth: (width: number) => void;
  moveWidget: (widgetId: WidgetId, slot: SlotId, order?: number) => void;
  stepWidget: (widgetId: WidgetId, delta: -1 | 1) => void;
  toggleWidget: (widgetId: WidgetId, force?: boolean) => void;
  patchWidget: (widgetId: WidgetId, patch: Partial<WidgetConfig>) => void;
  applyLayoutPreset: (presetId: PresetId) => void;
  resetArrange: () => void;

  // Appearance
  appearance: SocialAppearanceState;
  appearanceVars: Record<string, string>;
  systemDark: boolean;
  updateAppearance: (
    updater:
      | Partial<SocialAppearanceState>
      | ((prev: SocialAppearanceState) => SocialAppearanceState)
  ) => void;
  resetAppearance: () => void;

  // Navigation & Modals
  activeView: SocialView;
  focusPartyView: boolean;
  setActiveView: (view: SocialView) => void;
  openFriendsView: () => void;
  openFocusPartyView: () => void;
  openDmView: (conversationId: number) => void;
  openServerChannelView: (serverId: string, channelId?: string) => void;
  activeModal: SocialModalState;
  setActiveModal: (modal: SocialModalState) => void;
  activeSettingsTab: SocialSettingsTab;
  setActiveSettingsTab: (tab: SocialSettingsTab) => void;
  openSettings: (tab?: SocialSettingsTab) => void;
  closeModal: () => void;
  quickSearchOpen: boolean;
  setQuickSearchOpen: (open: boolean) => void;
  mobileDrawerOpen: boolean;
  setMobileDrawerOpen: (open: boolean) => void;
  mobileScreen: MobileScreenStage;
  setMobileScreen: (stage: MobileScreenStage) => void;
  browseSpace: MobileBrowseSpace;
  setBrowseSpace: (space: MobileBrowseSpace) => void;
  returnToMobileBrowse: () => void;
  swipeTargetView: SocialView | null;
  hasSwipeableChat: boolean;
  prepareMobileSwipeChat: () => void;
  openSwipeTargetChat: () => void;
  pendingInviteCode: string | null;
  setPendingInviteCode: (code: string | null) => void;

  // Local Stores: Folders, Stories, Servers, Profile Card, Voice, Locale
  folders: ChatFolder[];
  addFolder: (name: string, opts?: { icon?: string; color?: string }) => void;
  renameFolder: (folderId: string, name: string) => void;
  removeFolder: (folderId: string) => void;
  toggleFolderCollapsed: (folderId: string) => void;
  toggleConvoInFolder: (folderId: string, conversationId: number) => void;
  toggleServerInFolder: (folderId: string, serverId: string) => void;

  stories: StoryItem[];
  createStory: (
    input: Omit<StoryItem, "id" | "createdAt" | "expiresAt"> & {
      createdAt?: number;
      expiresAt?: number;
    }
  ) => void;
  markStoryRead: (storyId: string) => void;
  deleteStory: (storyId: string) => void;

  servers: StudyServer[];
  officialServerJoined: boolean | null;
  rejoinOfficialServer: () => Promise<StudyServer | null>;
  createServerFresh: (name: string, opts?: { icon?: string; accentHex?: string }) => StudyServer;
  createServerFromCode: (
    source: string
  ) => { ok: true; server: StudyServer } | { ok: false; error: string };
  joinServerByCode: (
    rawInvite: string
  ) => { ok: true; server: StudyServer; alreadyJoined: boolean } | { ok: false; error: string };
  leaveOrDeleteServer: (serverId: string) => void;
  sendServerMessage: (serverId: string, channelId: string, content: string, replyToId?: string) => void;
  editServerMessage: (serverId: string, channelId: string, messageId: string, nextContent: string) => void;
  deleteServerMessage: (serverId: string, channelId: string, messageId: string) => void;
  updateServerNickname: (serverId: string, nickname: string) => void;
  addServerChannel: (serverId: string, categoryId: string, channel: ServerChannel) => void;
  addServerCategory: (serverId: string, category: ServerCategory) => void;
  toggleServerCategoryCollapsed: (serverId: string, categoryId: string) => void;
  updateServerDetails: (
    serverId: string,
    patch: Partial<Pick<StudyServer, "name" | "icon" | "accentHex">>
  ) => void;

  profileCard: ProfileCardPrefs;
  updateProfileCard: (
    updater:
      | Partial<ProfileCardPrefs>
      | ((prev: ProfileCardPrefs) => ProfileCardPrefs)
  ) => void;

  voicePrefs: VoicePrefs;
  updateVoicePrefs: (
    updater: Partial<VoicePrefs> | ((prev: VoicePrefs) => VoicePrefs)
  ) => void;

  localePrefs: LocalePrefs;
  updateLocalePrefs: (
    updater: Partial<LocalePrefs> | ((prev: LocalePrefs) => LocalePrefs)
  ) => void;
}

const SocialRoomsContext = createContext<SocialRoomsContextValue | null>(null);

export function SocialRoomsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userIdKey = user?.id ?? "guest";
  return (
    <SocialRoomsProviderInner key={String(userIdKey)}>
      {children}
    </SocialRoomsProviderInner>
  );
}

function SocialRoomsProviderInner({ children }: { children: ReactNode }) {
  const { user, isLoading: authLoading, refreshStats, mutateUser, logout } = useAuth();
  const userIdKey = user?.id ?? "guest";
  const router = useRouter();
  const searchParams = useSearchParams();
  const focusParty = useFocusParty({ subscribeClock: false });

  const systemDark = usePrefersDarkScheme();
  const isPageVisible = useDocumentVisible();

  // ─── Local Persisted Stores (hydrated cleanly per keyed userIdKey) ───────
  const [arrange, setArrange] = useState<ArrangeState>(() => loadArrangeState(userIdKey));
  const [appearance, setAppearance] = useState<SocialAppearanceState>(() =>
    loadAppearanceState(userIdKey)
  );
  const [folders, setFolders] = useState<ChatFolder[]>(() => loadFolders(userIdKey));
  const [stories, setStories] = useState<StoryItem[]>(() => loadStories(userIdKey));
  const [localServers, setLocalServers] = useState<StudyServer[]>(() => loadServers(userIdKey));
  const [officialServer, setOfficialServer] = useState<StudyServer | null>(null);
  const [officialServerJoined, setOfficialServerJoined] = useState<boolean | null>(null);
  const [officialCollapsedCategories, setOfficialCollapsedCategories] = useState<
    Record<string, boolean>
  >({});

  const servers = useMemo<StudyServer[]>(() => {
    const custom = localServers.filter((s) => s.id !== SYLF_OFFICIAL_SERVER_ID);
    if (!officialServer) return custom;
    const withCollapsed: StudyServer = {
      ...officialServer,
      categories: officialServer.categories.map((cat) => ({
        ...cat,
        collapsed: Boolean(officialCollapsedCategories[cat.id]),
      })),
    };
    return [withCollapsed, ...custom];
  }, [officialServer, officialCollapsedCategories, localServers]);
  const [profileCard, setProfileCard] = useState<ProfileCardPrefs>(() =>
    loadProfileCardPrefs(userIdKey)
  );
  const [voicePrefs, setVoicePrefs] = useState<VoicePrefs>(() => loadVoicePrefs(userIdKey));
  const [localePrefs, setLocalePrefs] = useState<LocalePrefs>(() => loadLocalePrefs(userIdKey));

  const tabParam = searchParams.get("tab");
  const chatParam = searchParams.get("chat");
  const inviteParam = searchParams.get("invite");
  const currentQueryKey = `${tabParam ?? ""}|${chatParam ?? ""}|${inviteParam ?? ""}`;

  // ─── UI & Modal State ───────────────────────────────────────────────────
  const [activeView, setActiveViewState] = useState<SocialView>(() => {
    if (chatParam) {
      const parsedId = Number(chatParam);
      if (Number.isSafeInteger(parsedId) && parsedId > 0) {
        return { kind: "dm", conversationId: parsedId };
      }
    }
    return { kind: "friends" };
  });
  const [focusPartyView, setFocusPartyView] = useState<boolean>(() => !chatParam && tabParam === "party");
  const [activeModal, setActiveModal] = useState<SocialModalState>(() => {
    if (inviteParam) return { kind: "create-server", initialTab: "join" };
    if (tabParam === "requests") return { kind: "friend-requests" };
    return null;
  });
  const [activeSettingsTab, setActiveSettingsTab] = useState<SocialSettingsTab>("account");
  const [arrangeActive, setArrangeActiveState] = useState(false);
  const [inspectedWidget, setInspectedWidget] = useState<WidgetId | null>(null);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileScreen, setMobileScreen] = useState<MobileScreenStage>(() => {
    if (chatParam) {
      const parsedId = Number(chatParam);
      if (Number.isSafeInteger(parsedId) && parsedId > 0) return "chat";
    }
    if (tabParam === "party") return "chat";
    return "browse";
  });
  const [browseSpace, setBrowseSpace] = useState<MobileBrowseSpace>({ kind: "dms" });
  const [lastDmConversationId, setLastDmConversationId] = useState<number | null>(() => {
    if (chatParam) {
      const parsedId = Number(chatParam);
      if (Number.isSafeInteger(parsedId) && parsedId > 0) return parsedId;
    }
    return null;
  });
  const [lastChannelByServer, setLastChannelByServer] = useState<Record<string, string>>({});
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => inviteParam);

  const lastSyncedQueryKeyRef = useRef<string>(currentQueryKey);

  useEffect(() => {
    if (currentQueryKey === lastSyncedQueryKeyRef.current) return;
    lastSyncedQueryKeyRef.current = currentQueryKey;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (inviteParam) {
        setPendingInviteCode(inviteParam);
        setActiveModal({ kind: "create-server", initialTab: "join" });
      }
      if (chatParam) {
        const parsedId = Number(chatParam);
        if (Number.isSafeInteger(parsedId) && parsedId > 0) {
          setFocusPartyView(false);
          setBrowseSpace({ kind: "dms" });
          setMobileScreen("chat");
          setActiveViewState((prev) =>
            prev.kind === "dm" && prev.conversationId === parsedId
              ? prev
              : { kind: "dm", conversationId: parsedId }
          );
          return;
        }
      }
      if (tabParam === "party") {
        setFocusPartyView(true);
        setMobileScreen("chat");
        setActiveViewState((prev) => (prev.kind === "friends" ? prev : { kind: "friends" }));
        return;
      }
      if (tabParam === "requests") {
        setActiveModal({ kind: "friend-requests" });
        return;
      }
      // Browser navigation to /social or /social?tab=friends|messages (no ?chat=) exits active DM/party
      setFocusPartyView(false);
      setMobileScreen("browse");
      setActiveViewState((prev) => (prev.kind === "dm" ? { kind: "friends" } : prev));
    });

    return () => {
      cancelled = true;
    };
  }, [currentQueryKey, tabParam, chatParam, inviteParam]);

  // Global Cmd/Ctrl + K quick switcher shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // ─── Live Social Data (Friends, Requests, Conversations, Privacy) ───────
  const [friends, setFriends] = useState<SocialFriend[]>([]);
  const [requests, setRequests] = useState<SocialFriendRequest[]>([]);
  const [conversations, setConversations] = useState<SocialConversation[]>([]);
  const [privacy, setPrivacy] = useState<SocialPrivacySummary | null>(null);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(() => Boolean(user?.id));
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);

  const studyTicker = useSharedStudyTicker();

  const loadFriends = useCallback(
    async (forceFresh = false) => {
      const apply = (data: SocialFriend[] | null) => {
        if (data) setFriends(Array.isArray(data) ? data : []);
      };
      const data = await fetchCachedJSON<SocialFriend[]>(
        "/api/friends",
        {},
        {
          ttlMs: 10_000,
          staleMs: 120_000,
          storageKey: `social:friends:${user?.id ?? 0}`,
          forceFresh,
          onUpdate: apply,
        }
      );
      apply(data);
    },
    [user?.id]
  );

  const loadRequests = useCallback(
    async (forceFresh = false) => {
      const apply = (data: SocialFriendRequest[] | null) => {
        if (data) setRequests(Array.isArray(data) ? data : []);
      };
      const data = await fetchCachedJSON<SocialFriendRequest[]>(
        "/api/friends/requests",
        {},
        {
          ttlMs: 20_000,
          staleMs: 120_000,
          storageKey: `social:requests:${user?.id ?? 0}`,
          forceFresh,
          onUpdate: apply,
        }
      );
      apply(data);
    },
    [user?.id]
  );

  const loadConversations = useCallback(
    async (forceFresh = false) => {
      const apply = (data: SocialConversation[] | null) => {
        if (data) setConversations(Array.isArray(data) ? data : []);
      };
      const data = await fetchCachedJSON<SocialConversation[]>(
        "/api/conversations",
        {},
        {
          ttlMs: 10_000,
          staleMs: 120_000,
          storageKey: `social:convos:${user?.id ?? 0}`,
          forceFresh,
          onUpdate: apply,
        }
      );
      apply(data);
    },
    [user?.id]
  );

  const refreshPrivacy = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetchWithTimeout(apiFetch as typeof fetch, "/api/user/privacy", {
        cache: "no-store",
      });
      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok || !contentType.includes("application/json")) {
        return;
      }
      const data = (await res.json()) as SocialPrivacySummary;
      setPrivacy(data);
    } catch {
      // Silently degrade on network/mock fallback
    }
  }, [user?.id]);

  const updatePrivacy = useCallback(
    async (patch: Partial<SocialPrivacySummary>): Promise<boolean> => {
      setPrivacy((prev) => (prev ? { ...prev, ...patch } : prev));
      try {
        const res = await fetchWithTimeout(apiFetch as typeof fetch, "/api/user/privacy", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const contentType = res.headers.get("content-type") ?? "";
        if (!res.ok || !contentType.includes("application/json")) return false;
        const json = (await res.json()) as { data?: SocialPrivacySummary };
        if (json.data) setPrivacy(json.data);
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const loadOfficialServer = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetchWithTimeout(apiFetch as typeof fetch, "/api/social/sylf-server", {
        cache: "no-store",
      });
      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok || !contentType.includes("application/json")) return;
      const data = (await res.json()) as {
        joined?: boolean;
        server?: StudyServer | null;
      };
      if (typeof data.joined === "boolean") {
        setOfficialServerJoined(data.joined);
        setOfficialServer(data.joined && data.server ? data.server : null);
      }
    } catch {
      // Silently degrade on network/mock fallback
    }
  }, [user?.id]);

  const presence = useRealtimePresence();

  const loadersRef = useRef({
    loadFriends,
    loadRequests,
    loadConversations,
    loadOfficialServer,
  });
  useEffect(() => {
    loadersRef.current = {
      loadFriends,
      loadRequests,
      loadConversations,
      loadOfficialServer,
    };
  }, [loadFriends, loadRequests, loadConversations, loadOfficialServer]);

  const { connected: pushConnected } = usePostgresChanges(
    [
      { event: "INSERT", table: "Friendship" },
      { event: "DELETE", table: "Friendship" },
      { event: "INSERT", table: "FriendRequest" },
      { event: "UPDATE", table: "FriendRequest" },
      { event: "DELETE", table: "FriendRequest" },
      { event: "INSERT", table: "Message" },
      { event: "INSERT", table: "Conversation" },
      { event: "UPDATE", table: "Conversation" },
      { event: "DELETE", table: "Conversation" },
      { event: "INSERT", table: "ConversationParticipant" },
      { event: "DELETE", table: "ConversationParticipant" },
      { event: "INSERT", table: "StudySession" },
      { event: "UPDATE", table: "StudySession" },
      { event: "DELETE", table: "StudySession" },
    ],
    (payload) => {
      switch (payload.table) {
        case "Message":
          void loadersRef.current.loadConversations(true);
          void loadersRef.current.loadOfficialServer();
          break;
        case "Conversation":
        case "ConversationParticipant":
          void loadersRef.current.loadConversations(true);
          break;
        case "Friendship":
          void loadersRef.current.loadFriends(true);
          void loadersRef.current.loadConversations(true);
          break;
        case "FriendRequest":
          void loadersRef.current.loadRequests(true);
          break;
        case "StudySession":
          void loadersRef.current.loadFriends(true);
          break;
      }
    }
  );

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    const loadInitial = async () => {
      await Promise.resolve();
      if (cancelled) return;
      try {
        await Promise.all([
          loadFriends(),
          loadRequests(),
          loadConversations(),
          loadOfficialServer(),
          refreshPrivacy(),
        ]);
      } catch (err) {
        console.error("[SocialRooms] initial data fetch failed", err);
      } finally {
        if (!cancelled) setIsLoadingData(false);
      }
    };
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [user?.id, loadFriends, loadRequests, loadConversations, loadOfficialServer, refreshPrivacy]);

  // Visibility-aware polling safety net
  useEffect(() => {
    if (!user?.id) return;
    const rosterMs = pushConnected ? 60_000 : 15_000;
    const requestsMs = pushConnected ? 120_000 : 30_000;

    let friendsInterval: ReturnType<typeof setInterval> | null = null;
    let requestsInterval: ReturnType<typeof setInterval> | null = null;
    let convosInterval: ReturnType<typeof setInterval> | null = null;
    let hiddenAt: number | null = isSocialDocumentHidden() ? Date.now() : null;

    const stopPolling = () => {
      if (friendsInterval !== null) {
        clearInterval(friendsInterval);
        friendsInterval = null;
      }
      if (requestsInterval !== null) {
        clearInterval(requestsInterval);
        requestsInterval = null;
      }
      if (convosInterval !== null) {
        clearInterval(convosInterval);
        convosInterval = null;
      }
    };

    const startPolling = () => {
      if (isSocialDocumentHidden() || friendsInterval !== null) return;
      friendsInterval = setInterval(() => {
        if (isSocialDocumentHidden()) {
          stopPolling();
          return;
        }
        void loadFriends();
      }, rosterMs);
      requestsInterval = setInterval(() => {
        if (isSocialDocumentHidden()) {
          stopPolling();
          return;
        }
        void loadRequests();
      }, requestsMs);
      convosInterval = setInterval(() => {
        if (isSocialDocumentHidden()) {
          stopPolling();
          return;
        }
        void loadConversations();
        void loadOfficialServer();
      }, rosterMs);
    };

    const handleVisibilityChange = () => {
      if (isSocialDocumentHidden()) {
        hiddenAt = Date.now();
        stopPolling();
        return;
      }
      const awayMs = hiddenAt !== null ? Date.now() - hiddenAt : 0;
      hiddenAt = null;
      if (awayMs >= rosterMs) {
        void loadFriends();
        void loadConversations();
        void loadOfficialServer();
      }
      if (awayMs >= requestsMs) {
        void loadRequests();
      }
      startPolling();
    };

    startPolling();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [user?.id, pushConnected, loadFriends, loadRequests, loadConversations, loadOfficialServer]);

  const refreshAll = useCallback(
    async (forceFresh = true) => {
      await Promise.all([
        loadFriends(forceFresh),
        loadRequests(forceFresh),
        loadConversations(forceFresh),
        loadOfficialServer(),
        refreshPrivacy(),
      ]);
    },
    [loadFriends, loadRequests, loadConversations, loadOfficialServer, refreshPrivacy]
  );

  const friendsLive = useMemo(() => {
    if (!presence.enabled) return friends;
    return friends.map((f) => ({
      ...f,
      isOnline: f.isOnline || presence.onlineUserIds.has(f.id),
    }));
  }, [friends, presence.enabled, presence.onlineUserIds]);

  const conversationsLive = useMemo(() => {
    if (!presence.enabled) return conversations;
    return conversations.map((c) => ({
      ...c,
      participants: c.participants.map((p) => ({
        ...p,
        isOnline: p.isOnline || presence.onlineUserIds.has(p.id),
      })),
    }));
  }, [conversations, presence.enabled, presence.onlineUserIds]);

  const dms = useMemo(() => conversationsLive.filter((c) => !c.isGroup), [conversationsLive]);
  const groups = useMemo(() => conversationsLive.filter((c) => c.isGroup), [conversationsLive]);

  const studyingFriendsCount = useMemo(
    () => friendsLive.filter((f) => f.isStudying).length,
    [friendsLive]
  );
  const onlineFriendsCount = useMemo(
    () => friendsLive.filter((f) => f.isOnline).length,
    [friendsLive]
  );

  // ─── Friend & Conversation Actions ──────────────────────────────────────
  const handleRequestAction = useCallback(
    async (requestId: number, action: "ACCEPT" | "REJECT") => {
      setActionLoadingId(requestId);
      try {
        const res = await fetchWithTimeout(
          apiFetch as typeof fetch,
          `/api/friends/requests/${requestId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action }),
          }
        );
        if (res.ok) {
          setRequests((prev) => prev.filter((req) => req.id !== requestId));
          if (action === "ACCEPT") {
            await loadFriends(true);
          }
        }
      } catch (err) {
        console.error("[SocialRooms] request action failed", err);
      } finally {
        setActionLoadingId(null);
      }
    },
    [loadFriends]
  );

  const syncUrlForView = useCallback(
    (view: SocialView, party: boolean) => {
      if (party) {
        router.replace("/social?tab=party", { scroll: false });
      } else if (view.kind === "dm") {
        router.replace(`/social?chat=${view.conversationId}`, { scroll: false });
      } else {
        router.replace("/social", { scroll: false });
      }
    },
    [router]
  );

  const setActiveView = useCallback(
    (view: SocialView) => {
      setFocusPartyView(false);
      setActiveViewState(view);
      setMobileDrawerOpen(false);
      if (view.kind === "dm") {
        setBrowseSpace({ kind: "dms" });
        setLastDmConversationId(view.conversationId);
        setMobileScreen("chat");
      } else if (view.kind === "server") {
        setBrowseSpace({ kind: "server", serverId: view.serverId });
        setLastChannelByServer((prev) =>
          prev[view.serverId] === view.channelId
            ? prev
            : { ...prev, [view.serverId]: view.channelId }
        );
        setMobileScreen("chat");
      } else {
        setMobileScreen("browse");
      }
      syncUrlForView(view, false);
    },
    [syncUrlForView]
  );

  const openFriendsView = useCallback(() => {
    setActiveView({ kind: "friends" });
  }, [setActiveView]);

  const openFocusPartyView = useCallback(() => {
    setFocusPartyView(true);
    setActiveViewState({ kind: "friends" });
    setMobileDrawerOpen(false);
    setMobileScreen("chat");
    syncUrlForView({ kind: "friends" }, true);
  }, [syncUrlForView]);

  const returnToMobileBrowse = useCallback(() => {
    setFocusPartyView(false);
    setMobileScreen("browse");
    setMobileDrawerOpen(false);
  }, []);

  const openDmView = useCallback(
    (conversationId: number) => {
      setActiveView({ kind: "dm", conversationId });
    },
    [setActiveView]
  );

  const openServerChannelView = useCallback(
    (serverId: string, channelId?: string) => {
      const targetServer = servers.find((s) => s.id === serverId);
      const resolvedChannelId =
        channelId ||
        targetServer?.categories[0]?.channels[0]?.id ||
        "ch-general-1";
      setActiveView({ kind: "server", serverId, channelId: resolvedChannelId });
    },
    [servers, setActiveView]
  );

  const swipeTargetView = useMemo<SocialView | null>(() => {
    if (browseSpace.kind === "server") {
      const server = servers.find((s) => s.id === browseSpace.serverId);
      if (!server) return null;
      const allChannelIds = new Set(
        server.categories.flatMap((cat) => cat.channels.map((ch) => ch.id))
      );
      let channelId: string | undefined;
      if (
        activeView.kind === "server" &&
        activeView.serverId === server.id &&
        allChannelIds.has(activeView.channelId)
      ) {
        channelId = activeView.channelId;
      } else if (
        lastChannelByServer[server.id] &&
        allChannelIds.has(lastChannelByServer[server.id])
      ) {
        channelId = lastChannelByServer[server.id];
      } else {
        channelId = server.categories.find((c) => c.channels.length > 0)?.channels[0]?.id;
      }
      return channelId ? { kind: "server", serverId: server.id, channelId } : null;
    }

    if (
      activeView.kind === "dm" &&
      conversationsLive.some((c) => c.id === activeView.conversationId)
    ) {
      return { kind: "dm", conversationId: activeView.conversationId };
    }
    if (
      lastDmConversationId !== null &&
      conversationsLive.some((c) => c.id === lastDmConversationId)
    ) {
      return { kind: "dm", conversationId: lastDmConversationId };
    }
    if (conversationsLive.length > 0) {
      return { kind: "dm", conversationId: conversationsLive[0].id };
    }
    return null;
  }, [
    browseSpace,
    servers,
    activeView,
    lastChannelByServer,
    conversationsLive,
    lastDmConversationId,
  ]);

  const hasSwipeableChat = swipeTargetView !== null;

  const prepareMobileSwipeChat = useCallback(() => {
    if (!swipeTargetView) return;
    setFocusPartyView(false);
    setActiveViewState((prev) => {
      if (
        prev.kind === "dm" &&
        swipeTargetView.kind === "dm" &&
        prev.conversationId === swipeTargetView.conversationId
      ) {
        return prev;
      }
      if (
        prev.kind === "server" &&
        swipeTargetView.kind === "server" &&
        prev.serverId === swipeTargetView.serverId &&
        prev.channelId === swipeTargetView.channelId
      ) {
        return prev;
      }
      return swipeTargetView;
    });
  }, [swipeTargetView]);

  const openSwipeTargetChat = useCallback(() => {
    if (!swipeTargetView) return;
    if (swipeTargetView.kind === "server") {
      openServerChannelView(swipeTargetView.serverId, swipeTargetView.channelId);
    } else if (swipeTargetView.kind === "dm") {
      openDmView(swipeTargetView.conversationId);
    }
  }, [swipeTargetView, openServerChannelView, openDmView]);

  const startDmWithFriend = useCallback(
    async (friendId: number): Promise<number | null> => {
      try {
        const res = await fetchWithTimeout(apiFetch as typeof fetch, "/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participantIds: [friendId] }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { id?: number };
        if (typeof data.id === "number") {
          await loadConversations(true);
          openDmView(data.id);
          return data.id;
        }
      } catch (err) {
        console.error("[SocialRooms] startDmWithFriend failed", err);
      }
      return null;
    },
    [loadConversations, openDmView]
  );

  const createGroupConversation = useCallback(
    async (input: {
      name: string;
      memberIds: number[];
      avatarUrl?: string;
    }): Promise<number | null> => {
      if (!input.name.trim() || input.memberIds.length === 0) return null;
      try {
        const res = await fetchWithTimeout(apiFetch as typeof fetch, "/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            participantIds: input.memberIds,
            name: input.name.trim(),
            avatarUrl: input.avatarUrl,
            isGroup: true,
          }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { id?: number };
        if (typeof data.id === "number") {
          await loadConversations(true);
          openDmView(data.id);
          return data.id;
        }
      } catch (err) {
        console.error("[SocialRooms] createGroupConversation failed", err);
      }
      return null;
    },
    [loadConversations, openDmView]
  );

  // ─── Layout / Arrange Mutators ──────────────────────────────────────────
  const commitArrange = useCallback(
    (updater: (prev: ArrangeState) => ArrangeState) => {
      setArrange((prev) => saveArrangeState(userIdKey, updater(prev)));
    },
    [userIdKey]
  );

  const setArrangeActive = useCallback(
    (active: boolean) => {
      setArrangeActiveState(active);
      if (active) {
        commitArrange((prev) => (prev.mode === "classic" ? { ...prev, mode: "rooms" } : prev));
      } else {
        setInspectedWidget(null);
      }
    },
    [commitArrange]
  );

  const setLayoutMode = useCallback(
    (mode: LayoutMode) => {
      commitArrange((prev) => ({ ...prev, mode }));
    },
    [commitArrange]
  );

  const setPanelsMode = useCallback(
    (panels: PanelMode) => {
      commitArrange((prev) => togglePanelsJoined(prev, panels));
    },
    [commitArrange]
  );

  const togglePanels = useCallback(() => {
    commitArrange((prev) => togglePanelsJoined(prev));
  }, [commitArrange]);

  const setChannelsWidth = useCallback(
    (width: number) => {
      commitArrange((prev) => ({ ...prev, channelsWidth: clampChannelsWidth(width) }));
    },
    [commitArrange]
  );

  const moveWidget = useCallback(
    (widgetId: WidgetId, slot: SlotId, order?: number) => {
      commitArrange((prev) => moveWidgetToSlot(prev, widgetId, slot, order));
    },
    [commitArrange]
  );

  const stepWidget = useCallback(
    (widgetId: WidgetId, delta: -1 | 1) => {
      commitArrange((prev) => stepWidgetOrder(prev, widgetId, delta));
    },
    [commitArrange]
  );

  const toggleWidget = useCallback(
    (widgetId: WidgetId, force?: boolean) => {
      commitArrange((prev) => toggleWidgetVisible(prev, widgetId, force));
    },
    [commitArrange]
  );

  const patchWidget = useCallback(
    (widgetId: WidgetId, patch: Partial<WidgetConfig>) => {
      commitArrange((prev) => updateWidgetConfig(prev, widgetId, patch));
    },
    [commitArrange]
  );

  const applyLayoutPreset = useCallback(
    (presetId: PresetId) => {
      commitArrange((prev) => applyPreset(prev, presetId));
    },
    [commitArrange]
  );

  const resetArrange = useCallback(() => {
    commitArrange(() => createDefaultArrangeState());
    setInspectedWidget(null);
  }, [commitArrange]);

  // ─── Appearance Mutators ────────────────────────────────────────────────
  const updateAppearance = useCallback(
    (
      updater:
        | Partial<SocialAppearanceState>
        | ((prev: SocialAppearanceState) => SocialAppearanceState)
    ) => {
      setAppearance((prev) => {
        const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
        return saveAppearanceState(userIdKey, next);
      });
    },
    [userIdKey]
  );

  const resetAppearance = useCallback(() => {
    const def = createDefaultAppearanceState();
    setAppearance(saveAppearanceState(userIdKey, def));
  }, [userIdKey]);

  const appearanceVars = useMemo(
    () => compileSocialAppearanceVars(appearance, systemDark),
    [appearance, systemDark]
  );

  // ─── Modal Helpers ──────────────────────────────────────────────────────
  const openSettings = useCallback((tab: SocialSettingsTab = "account") => {
    setActiveSettingsTab(tab);
    setActiveModal({ kind: "settings", tab });
  }, []);

  const closeModal = useCallback(() => {
    setActiveModal(null);
    setPendingInviteCode(null);
    if (tabParam === "requests" || inviteParam) {
      router.replace("/social", { scroll: false });
    }
  }, [tabParam, inviteParam, router]);

  // ─── Local Stores Mutators ──────────────────────────────────────────────
  const addFolder = useCallback(
    (name: string, opts?: { icon?: string; color?: string }) => {
      setFolders(createFolder(userIdKey, name, opts));
    },
    [userIdKey]
  );

  const renameFolder = useCallback(
    (folderId: string, name: string) => {
      const trimmed = name.trim().slice(0, 40);
      if (!trimmed) return;
      setFolders((prev) =>
        saveFolders(
          userIdKey,
          prev.map((f) => (f.id === folderId ? { ...f, name: trimmed } : f))
        )
      );
    },
    [userIdKey]
  );

  const removeFolder = useCallback(
    (folderId: string) => {
      setFolders(deleteFolder(userIdKey, folderId));
    },
    [userIdKey]
  );

  const toggleFolderCollapsed = useCallback(
    (folderId: string) => {
      setFolders((prev) =>
        saveFolders(
          userIdKey,
          prev.map((f) => (f.id === folderId ? { ...f, collapsed: !f.collapsed } : f))
        )
      );
    },
    [userIdKey]
  );

  const toggleConvoInFolder = useCallback(
    (folderId: string, conversationId: number) => {
      setFolders(toggleConversationInFolder(userIdKey, folderId, conversationId));
    },
    [userIdKey]
  );

  const toggleServerInFolder = useCallback(
    (folderId: string, serverId: string) => {
      setFolders(toggleServerInFolderStore(userIdKey, folderId, serverId));
    },
    [userIdKey]
  );

  const createStory = useCallback(
    (
      input: Omit<StoryItem, "id" | "createdAt" | "expiresAt"> & {
        createdAt?: number;
        expiresAt?: number;
      }
    ) => {
      setStories(addStory(userIdKey, input));
    },
    [userIdKey]
  );

  const markStoryRead = useCallback(
    (storyId: string) => {
      setStories(markStoryViewedStore(userIdKey, storyId));
    },
    [userIdKey]
  );

  const deleteStory = useCallback(
    (storyId: string) => {
      setStories((prev) =>
        saveStories(
          userIdKey,
          prev.filter((s) => s.id !== storyId)
        )
      );
    },
    [userIdKey]
  );

  const rejoinOfficialServer = useCallback(async (): Promise<StudyServer | null> => {
    try {
      const res = await fetchWithTimeout(
        apiFetch as typeof fetch,
        "/api/social/sylf-server/membership",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "join" }),
        }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        joined?: boolean;
        server?: StudyServer | null;
      };
      if (data.joined && data.server) {
        setOfficialServerJoined(true);
        setOfficialServer(data.server);
        return data.server;
      }
    } catch (err) {
      console.error("[SocialRooms] failed to rejoin official Sylf server", err);
    }
    return null;
  }, []);

  const createServerFresh = useCallback(
    (name: string, opts?: { icon?: string; accentHex?: string }): StudyServer => {
      const server = createFreshServer(user?.id ?? 0, name, opts);
      setLocalServers((prev) => saveServers(userIdKey, [...prev, server]));
      return server;
    },
    [user?.id, userIdKey]
  );

  const createServerFromCode = useCallback(
    (source: string): { ok: true; server: StudyServer } | { ok: false; error: string } => {
      const res = createServerFromDsl(user?.id ?? 0, source);
      if (!res.ok) {
        return {
          ok: false,
          error: res.diagnostics[0]?.message || "Invalid server blueprint.",
        };
      }
      setLocalServers((prev) => saveServers(userIdKey, [...prev, res.server]));
      return { ok: true, server: res.server };
    },
    [user?.id, userIdKey]
  );

  const joinServerByCode = useCallback(
    (
      rawInvite: string
    ): { ok: true; server: StudyServer; alreadyJoined: boolean } | { ok: false; error: string } => {
      if (isOfficialSylfInviteInput(rawInvite)) {
        if (officialServer) {
          return { ok: true, server: officialServer, alreadyJoined: true };
        }
        void rejoinOfficialServer();
        const placeholder = createFreshServer(user?.id ?? 0, "Sylf");
        return {
          ok: true,
          server: { ...placeholder, id: SYLF_OFFICIAL_SERVER_ID, isOfficial: true },
          alreadyJoined: false,
        };
      }
      const res = joinServerByInvite(user?.id ?? 0, rawInvite);
      if (res.ok) {
        setLocalServers(loadServers(userIdKey));
      }
      return res;
    },
    [user?.id, userIdKey, officialServer, rejoinOfficialServer]
  );

  const leaveOrDeleteServer = useCallback(
    (serverId: string) => {
      if (isOfficialSylfServer(serverId)) {
        setOfficialServer(null);
        setOfficialServerJoined(false);
        if (activeView.kind === "server" && activeView.serverId === serverId) {
          openFriendsView();
        }
        setBrowseSpace((prev) =>
          prev.kind === "server" && prev.serverId === serverId ? { kind: "dms" } : prev
        );
        void fetchWithTimeout(
          apiFetch as typeof fetch,
          "/api/social/sylf-server/membership",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "leave" }),
          }
        ).catch((err) => {
          console.error("[SocialRooms] failed to leave official Sylf server", err);
          void loadOfficialServer();
        });
        return;
      }

      setLocalServers((prev) =>
        saveServers(
          userIdKey,
          prev.filter((s) => s.id !== serverId)
        )
      );
      if (activeView.kind === "server" && activeView.serverId === serverId) {
        openFriendsView();
      }
      setBrowseSpace((prev) =>
        prev.kind === "server" && prev.serverId === serverId ? { kind: "dms" } : prev
      );
    },
    [userIdKey, activeView, openFriendsView, loadOfficialServer]
  );

  const sendServerMessage = useCallback(
    (serverId: string, channelId: string, content: string, replyToId?: string) => {
      const trimmed = content.trim();
      if (!trimmed || !user) return;
      if (isOfficialSylfServer(serverId)) {
        const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const optimistic: StudyServer["messages"][string][number] = {
          id: tempId,
          channelId,
          authorId: user.id,
          authorName: user.name || user.username,
          authorUsername: user.username,
          authorAvatarUrl: user.avatarUrl ?? null,
          content: trimmed,
          ...(replyToId ? { replyToId } : {}),
          createdAt: Date.now(),
        };
        setOfficialServer((prev) => {
          if (!prev) return prev;
          const prevList = prev.messages[channelId] ?? [];
          return {
            ...prev,
            messages: {
              ...prev.messages,
              [channelId]: [...prevList, optimistic],
            },
          };
        });
        void fetchWithTimeout(
          apiFetch as typeof fetch,
          "/api/social/sylf-server/messages",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ channelId, content: trimmed, replyToId }),
          }
        )
          .then(async (res) => {
            if (!res.ok) {
              setOfficialServer((prev) => {
                if (!prev) return prev;
                const prevList = prev.messages[channelId] ?? [];
                return {
                  ...prev,
                  messages: {
                    ...prev.messages,
                    [channelId]: prevList.filter((m) => m.id !== tempId),
                  },
                };
              });
              return;
            }
            const data = (await res.json()) as {
              message?: StudyServer["messages"][string][number];
            };
            if (!data.message) return;
            const saved = data.message;
            setOfficialServer((prev) => {
              if (!prev) return prev;
              const prevList = prev.messages[channelId] ?? [];
              const withoutDupes = prevList.filter(
                (m) => m.id !== tempId && m.id !== saved.id
              );
              return {
                ...prev,
                messages: {
                  ...prev.messages,
                  [channelId]: [...withoutDupes, saved],
                },
              };
            });
          })
          .catch(() => {
            setOfficialServer((prev) => {
              if (!prev) return prev;
              const prevList = prev.messages[channelId] ?? [];
              return {
                ...prev,
                messages: {
                  ...prev.messages,
                  [channelId]: prevList.filter((m) => m.id !== tempId),
                },
              };
            });
          });
        return;
      }

      const updated = appendChannelMessage(userIdKey, serverId, channelId, {
        authorId: user.id,
        authorName: user.name || user.username,
        authorUsername: user.username,
        authorAvatarUrl: user.avatarUrl ?? null,
        content: trimmed,
        replyToId,
      });
      setLocalServers(updated);
    },
    [user, userIdKey]
  );

  const editServerMessage = useCallback(
    (serverId: string, channelId: string, messageId: string, nextContent: string) => {
      const trimmed = nextContent.trim();
      if (!trimmed) return;
      if (isOfficialSylfServer(serverId)) {
        setOfficialServer((prev) => {
          if (!prev) return prev;
          const prevList = prev.messages[channelId] ?? [];
          return {
            ...prev,
            messages: {
              ...prev.messages,
              [channelId]: prevList.map((m) =>
                m.id === messageId ? { ...m, content: trimmed, editedAt: Date.now() } : m
              ),
            },
          };
        });
        void fetchWithTimeout(
          apiFetch as typeof fetch,
          "/api/social/sylf-server/messages",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ channelId, messageId, content: trimmed }),
          }
        ).catch(() => {
          void loadOfficialServer();
        });
        return;
      }
      const updated = editChannelMessage(userIdKey, serverId, channelId, messageId, trimmed);
      setLocalServers(updated);
    },
    [userIdKey, loadOfficialServer]
  );

  const deleteServerMessage = useCallback(
    (serverId: string, channelId: string, messageId: string) => {
      if (isOfficialSylfServer(serverId)) {
        setOfficialServer((prev) => {
          if (!prev) return prev;
          const list = prev.messages[channelId] ?? [];
          return {
            ...prev,
            messages: {
              ...prev.messages,
              [channelId]: list.filter((m) => m.id !== messageId),
            },
          };
        });
        void fetchWithTimeout(
          apiFetch as typeof fetch,
          "/api/social/sylf-server/messages",
          {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ channelId, messageId }),
          }
        ).catch(() => {
          void loadOfficialServer();
        });
        return;
      }
      setLocalServers((prev) =>
        saveServers(
          userIdKey,
          prev.map((srv) => {
            if (srv.id !== serverId) return srv;
            const list = srv.messages[channelId] ?? [];
            return {
              ...srv,
              messages: {
                ...srv.messages,
                [channelId]: list.filter((m) => m.id !== messageId),
              },
            };
          })
        )
      );
    },
    [userIdKey, loadOfficialServer]
  );

  const updateServerNickname = useCallback(
    (serverId: string, nickname: string) => {
      if (!user || isOfficialSylfServer(serverId)) return;
      setLocalServers(setServerNickname(userIdKey, serverId, user.id, nickname));
    },
    [user, userIdKey]
  );

  const addServerChannel = useCallback(
    (serverId: string, categoryId: string, channel: ServerChannel) => {
      if (isOfficialSylfServer(serverId)) return;
      setLocalServers((prev) =>
        saveServers(
          userIdKey,
          prev.map((srv) => {
            if (srv.id !== serverId) return srv;
            return {
              ...srv,
              categories: srv.categories.map((cat) =>
                cat.id === categoryId
                  ? { ...cat, channels: [...cat.channels, channel] }
                  : cat
              ),
            };
          })
        )
      );
    },
    [userIdKey]
  );

  const addServerCategory = useCallback(
    (serverId: string, category: ServerCategory) => {
      if (isOfficialSylfServer(serverId)) return;
      setLocalServers((prev) =>
        saveServers(
          userIdKey,
          prev.map((srv) =>
            srv.id === serverId
              ? { ...srv, categories: [...srv.categories, category] }
              : srv
          )
        )
      );
    },
    [userIdKey]
  );

  const toggleServerCategoryCollapsed = useCallback(
    (serverId: string, categoryId: string) => {
      if (isOfficialSylfServer(serverId)) {
        setOfficialCollapsedCategories((prev) => ({
          ...prev,
          [categoryId]: !prev[categoryId],
        }));
        return;
      }
      setLocalServers((prev) =>
        saveServers(
          userIdKey,
          prev.map((srv) =>
            srv.id === serverId
              ? {
                  ...srv,
                  categories: srv.categories.map((cat) =>
                    cat.id === categoryId ? { ...cat, collapsed: !cat.collapsed } : cat
                  ),
                }
              : srv
          )
        )
      );
    },
    [userIdKey]
  );

  const updateServerDetails = useCallback(
    (
      serverId: string,
      patch: Partial<Pick<StudyServer, "name" | "icon" | "accentHex">>
    ) => {
      if (isOfficialSylfServer(serverId)) return;
      setLocalServers((prev) =>
        saveServers(
          userIdKey,
          prev.map((srv) => (srv.id === serverId ? { ...srv, ...patch } : srv))
        )
      );
    },
    [userIdKey]
  );

  const updateProfileCard = useCallback(
    (
      updater:
        | Partial<ProfileCardPrefs>
        | ((prev: ProfileCardPrefs) => ProfileCardPrefs)
    ) => {
      setProfileCard((prev) => {
        const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
        return saveProfileCardPrefs(userIdKey, next);
      });
    },
    [userIdKey]
  );

  const updateVoicePrefs = useCallback(
    (updater: Partial<VoicePrefs> | ((prev: VoicePrefs) => VoicePrefs)) => {
      setVoicePrefs((prev) => {
        const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
        return saveVoicePrefs(userIdKey, next);
      });
    },
    [userIdKey]
  );

  const updateLocalePrefs = useCallback(
    (updater: Partial<LocalePrefs> | ((prev: LocalePrefs) => LocalePrefs)) => {
      setLocalePrefs((prev) => {
        const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
        return saveLocalePrefs(userIdKey, next);
      });
    },
    [userIdKey]
  );

  const activePartyMemberCount = useMemo(() => {
    if (!focusParty.hasActiveParty) return 0;
    return (
      focusParty.party?.members?.length ??
      focusParty.partySummary?.memberCount ??
      Object.keys(focusParty.timerViews).length
    );
  }, [focusParty.hasActiveParty, focusParty.party, focusParty.partySummary, focusParty.timerViews]);

  const value = useMemo<SocialRoomsContextValue>(
    () => ({
      user,
      authLoading,
      refreshStats,
      mutateUser,
      logout,
      friends: friendsLive,
      requests,
      conversations: conversationsLive,
      dms,
      groups,
      studyingFriendsCount,
      onlineFriendsCount,
      isLoadingData,
      actionLoadingId,
      isPageVisible,
      presenceConnected: presence.connected,
      pushConnected,
      privacy,
      refreshAll,
      refreshPrivacy,
      updatePrivacy,
      handleRequestAction,
      startDmWithFriend,
      createGroupConversation,
      hasActiveParty: focusParty.hasActiveParty,
      activePartyName: focusParty.partySummary?.name ?? focusParty.party?.party?.name ?? null,
      activePartyMemberCount,
      pendingPartyInvitesCount: focusParty.pendingInvites.length,
      arrange,
      arrangeActive,
      setArrangeActive,
      inspectedWidget,
      setInspectedWidget,
      setLayoutMode,
      setPanelsMode,
      togglePanels,
      setChannelsWidth,
      moveWidget,
      stepWidget,
      toggleWidget,
      patchWidget,
      applyLayoutPreset,
      resetArrange,
      appearance,
      appearanceVars,
      systemDark,
      updateAppearance,
      resetAppearance,
      activeView,
      focusPartyView,
      setActiveView,
      openFriendsView,
      openFocusPartyView,
      openDmView,
      openServerChannelView,
      activeModal,
      setActiveModal,
      activeSettingsTab,
      setActiveSettingsTab,
      openSettings,
      closeModal,
      quickSearchOpen,
      setQuickSearchOpen,
      mobileDrawerOpen,
      setMobileDrawerOpen,
      mobileScreen,
      setMobileScreen,
      browseSpace,
      setBrowseSpace,
      returnToMobileBrowse,
      swipeTargetView,
      hasSwipeableChat,
      prepareMobileSwipeChat,
      openSwipeTargetChat,
      pendingInviteCode,
      setPendingInviteCode,
      folders,
      addFolder,
      renameFolder,
      removeFolder,
      toggleFolderCollapsed,
      toggleConvoInFolder,
      toggleServerInFolder,
      stories,
      createStory,
      markStoryRead,
      deleteStory,
      servers,
      officialServerJoined,
      rejoinOfficialServer,
      createServerFresh,
      createServerFromCode,
      joinServerByCode,
      leaveOrDeleteServer,
      sendServerMessage,
      editServerMessage,
      deleteServerMessage,
      updateServerNickname,
      addServerChannel,
      addServerCategory,
      toggleServerCategoryCollapsed,
      updateServerDetails,
      profileCard,
      updateProfileCard,
      voicePrefs,
      updateVoicePrefs,
      localePrefs,
      updateLocalePrefs,
    }),
    [
      user,
      authLoading,
      refreshStats,
      mutateUser,
      logout,
      friendsLive,
      requests,
      conversationsLive,
      dms,
      groups,
      studyingFriendsCount,
      onlineFriendsCount,
      isLoadingData,
      actionLoadingId,
      isPageVisible,
      presence.connected,
      pushConnected,
      privacy,
      refreshAll,
      refreshPrivacy,
      updatePrivacy,
      handleRequestAction,
      startDmWithFriend,
      createGroupConversation,
      focusParty.hasActiveParty,
      focusParty.partySummary?.name,
      focusParty.party?.party?.name,
      activePartyMemberCount,
      focusParty.pendingInvites.length,
      arrange,
      arrangeActive,
      setArrangeActive,
      inspectedWidget,
      setLayoutMode,
      setPanelsMode,
      togglePanels,
      setChannelsWidth,
      moveWidget,
      stepWidget,
      toggleWidget,
      patchWidget,
      applyLayoutPreset,
      resetArrange,
      appearance,
      appearanceVars,
      systemDark,
      updateAppearance,
      resetAppearance,
      activeView,
      focusPartyView,
      setActiveView,
      openFriendsView,
      openFocusPartyView,
      openDmView,
      openServerChannelView,
      activeModal,
      activeSettingsTab,
      openSettings,
      closeModal,
      quickSearchOpen,
      mobileDrawerOpen,
      mobileScreen,
      browseSpace,
      returnToMobileBrowse,
      swipeTargetView,
      hasSwipeableChat,
      prepareMobileSwipeChat,
      openSwipeTargetChat,
      pendingInviteCode,
      folders,
      addFolder,
      renameFolder,
      removeFolder,
      toggleFolderCollapsed,
      toggleConvoInFolder,
      toggleServerInFolder,
      stories,
      createStory,
      markStoryRead,
      deleteStory,
      servers,
      officialServerJoined,
      rejoinOfficialServer,
      createServerFresh,
      createServerFromCode,
      joinServerByCode,
      leaveOrDeleteServer,
      sendServerMessage,
      editServerMessage,
      deleteServerMessage,
      updateServerNickname,
      addServerChannel,
      addServerCategory,
      toggleServerCategoryCollapsed,
      updateServerDetails,
      profileCard,
      updateProfileCard,
      voicePrefs,
      updateVoicePrefs,
      localePrefs,
      updateLocalePrefs,
    ]
  );

  return (
    <StudyTickerContext.Provider value={studyTicker}>
      <SocialRoomsContext.Provider value={value}>
        {children}
      </SocialRoomsContext.Provider>
    </StudyTickerContext.Provider>
  );
}

export function useSocialRooms(): SocialRoomsContextValue {
  const ctx = useContext(SocialRoomsContext);
  if (!ctx) {
    throw new Error("useSocialRooms must be used within a SocialRoomsProvider");
  }
  return ctx;
}
