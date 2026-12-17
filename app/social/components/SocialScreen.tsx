"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "next/navigation";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import { AddFriendModal } from "@/app/components/AddFriendModal";
import { FriendRequestsModal } from "@/app/components/FriendRequestsModal";
import { ChatThreadPanel } from "./ChatThreadPanel";
import { FocusPartyProvider, FocusPartySection, useFocusParty } from "./focus-party";
import { useFocusPartyClock } from "./focus-party/FocusPartyContext";
import {
  SocialRoomsProvider,
  useSocialRooms,
  useSocialStudyNow,
} from "./rooms/SocialRoomsContext";
import { RoomsShell } from "./rooms/RoomsShell";
import { ChannelsSidebar } from "./rooms/ChannelsSidebar";
import { YourPeopleStage } from "./rooms/YourPeopleStage";
import { ServerChannelStage } from "./rooms/ServerChannelStage";
import {
  ContextualSidePanel,
  type SidePanelPartySummary,
} from "./rooms/ContextualSidePanel";
import { QuickSearchModal } from "./rooms/QuickSearchModal";
import { NewFolderModal } from "./rooms/NewFolderModal";
import { InviteExportModal, ServerModal } from "./rooms/ServerModal";
import { StoryModal, type StoryDraftInput } from "./rooms/StoryModal";
import { StoryViewerModal } from "./rooms/StoryViewerModal";
import { NewMessageModal, type CreateGroupInput } from "./rooms/NewMessageModal";
import { SocialSettingsModal } from "./rooms/SocialSettingsModal";

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

interface PartyMetaForSidePanel {
  id: number;
  name: string;
  memberCount: number;
  isSessionLive: boolean;
  members?: Array<{
    userId: number;
    name: string | null;
    username: string;
    avatarUrl: string | null;
  }>;
}

function LiveYourPeopleStage({
  needsStudyTicker,
  ...props
}: Omit<React.ComponentProps<typeof YourPeopleStage>, "nowMs"> & {
  needsStudyTicker: boolean;
}) {
  const nowMs = useSocialStudyNow(needsStudyTicker);
  return <YourPeopleStage {...props} nowMs={nowMs} />;
}

function LiveContextualSidePanel({
  needsStudyTicker,
  partyMeta,
  ...props
}: Omit<React.ComponentProps<typeof ContextualSidePanel>, "nowMs" | "partySummary"> & {
  needsStudyTicker: boolean;
  partyMeta: PartyMetaForSidePanel | null;
}) {
  const nowMs = useSocialStudyNow(needsStudyTicker);
  const partyClock = useFocusPartyClock();

  const partySummary = useMemo<SidePanelPartySummary | null>(() => {
    if (!partyMeta) return null;
    return {
      id: partyMeta.id,
      name: partyMeta.name,
      memberCount: partyMeta.memberCount,
      isSessionLive: partyMeta.isSessionLive,
      collectiveSeconds: partyClock.collectiveSeconds,
      members: partyMeta.members?.map((m) => ({
        ...m,
        timerState: partyClock.timerViews[m.userId]?.timerState,
      })),
    };
  }, [partyMeta, partyClock.collectiveSeconds, partyClock.timerViews]);

  return <ContextualSidePanel {...props} partySummary={partySummary} nowMs={nowMs} />;
}

function SocialRoomsWorkspace() {
  const {
    user,
    friends,
    requests,
    conversations,
    dms,
    groups,
    isLoadingData,
    actionLoadingId,
    privacy,
    refreshAll,
    handleRequestAction,
    startDmWithFriend,
    createGroupConversation,
    hasActiveParty,
    arrange,
    arrangeActive,
    setArrangeActive,
    toggleWidget,
    appearance,
    updateAppearance,
    setLayoutMode,
    activeView,
    focusPartyView,
    setActiveView,
    openFriendsView,
    openFocusPartyView,
    openDmView,
    openServerChannelView,
    returnToMobileBrowse,
    activeModal,
    setActiveModal,
    activeSettingsTab,
    setActiveSettingsTab,
    openSettings,
    closeModal,
    quickSearchOpen,
    setQuickSearchOpen,
    pendingInviteCode,
    folders,
    addFolder,
    renameFolder,
    removeFolder,
    toggleFolderCollapsed,
    toggleConvoInFolder,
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
    profileCard,
    updateProfileCard,
    voicePrefs,
    updateVoicePrefs,
    localePrefs,
    updateLocalePrefs,
    updatePrivacy,
  } = useSocialRooms();

  const focusParty = useFocusParty({ subscribeClock: false });
  const { openProfile } = useProfileModal();
  const searchParams = useSearchParams();

  // Shared 1 Hz visible-only ticker: only active when someone is studying or a party session is live
  const isPartySessionLive = Boolean(
    focusParty.session || focusParty.party?.activeSession
  );
  const needsStudyTicker = useMemo(
    () =>
      friends.some((f) => f.isStudying && f.activeSessionStartedAt) ||
      isPartySessionLive,
    [friends, isPartySessionLive]
  );

  // Local Focus Party invite feedback state
  const [invitingFriendId, setInvitingFriendId] = useState<number | null>(null);
  const [invitedFriendIds, setInvitedFriendIds] = useState<number[]>([]);

  // Local reaction toggles for server messages (keyed by messageId -> emoji -> userIds)
  const [reactionsByMessageId, setReactionsByMessageId] = useState<
    Record<string, Record<string, number[]>>
  >({});

  // Initial ?tab=messages|groups|friends deep-link synchronization once conversations hydrate
  const handledTabParamRef = useRef<string | null>(null);
  useEffect(() => {
    const tab = searchParams.get("tab");
    const chat = searchParams.get("chat");
    if (!tab || chat || handledTabParamRef.current === tab) return;

    if (tab === "friends") {
      handledTabParamRef.current = tab;
      openFriendsView();
      return;
    }
    if (tab === "messages" && !isLoadingData) {
      handledTabParamRef.current = tab;
      if (dms.length > 0) {
        openDmView(dms[0].id);
      } else {
        setActiveModal({ kind: "new-dm" });
      }
      return;
    }
    if (tab === "groups" && !isLoadingData) {
      handledTabParamRef.current = tab;
      if (groups.length > 0) {
        openDmView(groups[0].id);
      } else {
        setActiveModal({ kind: "new-dm" });
      }
    }
  }, [
    searchParams,
    isLoadingData,
    dms,
    groups,
    openFriendsView,
    openDmView,
    setActiveModal,
  ]);

  // Keyboard shortcuts: Alt+A toggles Arrange (Rooms mode, not typing), Escape exits Arrange
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === "KeyA") {
        if (isEditableElement(e.target) || activeModal || quickSearchOpen) return;
        if (arrange.mode === "rooms") {
          e.preventDefault();
          setArrangeActive(!arrangeActive);
        }
        return;
      }
      if (e.key === "Escape" && arrangeActive && !activeModal && !quickSearchOpen) {
        e.preventDefault();
        setArrangeActive(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    arrange.mode,
    arrangeActive,
    setArrangeActive,
    activeModal,
    quickSearchOpen,
  ]);

  const handleInviteToParty = useCallback(
    async (friendId: number) => {
      if (invitingFriendId !== null) return;
      setInvitingFriendId(friendId);
      try {
        if (!focusParty.hasActiveParty) {
          const created = await focusParty.createParty();
          if (!created.success) return;
        }
        const res = await focusParty.inviteFriend(friendId);
        if (res.success) {
          setInvitedFriendIds((prev) =>
            prev.includes(friendId) ? prev : [...prev, friendId]
          );
        }
      } finally {
        setInvitingFriendId(null);
      }
    },
    [invitingFriendId, focusParty]
  );

  const handleToggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      const uid = user?.id;
      if (!uid) return;
      setReactionsByMessageId((prev) => {
        const msgMap = { ...(prev[messageId] ?? {}) };
        const users = msgMap[emoji] ?? [];
        const has = users.includes(uid);
        const nextUsers = has ? users.filter((id) => id !== uid) : [...users, uid];
        if (nextUsers.length === 0) {
          delete msgMap[emoji];
        } else {
          msgMap[emoji] = nextUsers;
        }
        return { ...prev, [messageId]: msgMap };
      });
    },
    [user?.id]
  );

  const handleCreateChannel = useCallback(
    (serverId: string, categoryId?: string) => {
      const target = servers.find((s) => s.id === serverId);
      if (!target) return;
      const targetCatId = categoryId || target.categories[0]?.id;
      if (!targetCatId) return;
      const existingCount = target.categories.reduce(
        (sum, c) => sum + c.channels.length,
        0
      );
      const nextId = `ch-room-${Date.now().toString(36)}`;
      addServerChannel(serverId, targetCatId, {
        id: nextId,
        name: `room-${existingCount + 1}`,
        kind: "text",
      });
      openServerChannelView(serverId, nextId);
    },
    [servers, addServerChannel, openServerChannelView]
  );

  const handleCreateCategory = useCallback(
    (serverId: string) => {
      const target = servers.find((s) => s.id === serverId);
      if (!target) return;
      addServerCategory(serverId, {
        id: `cat-${Date.now().toString(36)}`,
        name: `Category ${target.categories.length + 1}`,
        channels: [],
      });
    },
    [servers, addServerCategory]
  );

  const handleShareStory = useCallback(
    (draft: StoryDraftInput) => {
      if (!user) return;
      createStory({
        authorId: user.id,
        authorName: user.name || user.username,
        authorUsername: user.username,
        authorAvatarUrl: user.avatarUrl ?? null,
        kind: draft.kind,
        imageDataUrl: draft.imageDataUrl,
        caption: draft.caption,
        textBody: draft.textBody,
        backgroundHex: draft.backgroundHex,
        eventRef: draft.eventRef,
        audience: draft.audience,
      });
    },
    [user, createStory]
  );

  const handleStartDm = useCallback(
    async (friendId: number) => {
      const id = await startDmWithFriend(friendId);
      return id !== null;
    },
    [startDmWithFriend]
  );

  const handleCreateGroup = useCallback(
    async (input: CreateGroupInput) => {
      const id = await createGroupConversation({
        name: input.name,
        memberIds: input.memberIds,
        avatarUrl: input.avatarUrl ?? undefined,
      });
      return id !== null;
    },
    [createGroupConversation]
  );

  const activeServer = useMemo(() => {
    if (activeView.kind !== "server") return null;
    return servers.find((s) => s.id === activeView.serverId) ?? null;
  }, [activeView, servers]);

  const activeChannel = useMemo(() => {
    if (activeView.kind !== "server" || !activeServer) return null;
    for (const cat of activeServer.categories) {
      const found = cat.channels.find((ch) => ch.id === activeView.channelId);
      if (found) return found;
    }
    return activeServer.categories[0]?.channels[0] ?? null;
  }, [activeView, activeServer]);

  const activeConversation = useMemo(() => {
    if (activeView.kind !== "dm") return null;
    return conversations.find((c) => c.id === activeView.conversationId) ?? null;
  }, [activeView, conversations]);

  const stageTitle = useMemo(() => {
    if (focusPartyView) return "Focus Room";
    if (activeView.kind === "dm") {
      return activeConversation?.name || "Messages";
    }
    if (activeView.kind === "server" && activeServer) {
      return activeChannel ? `# ${activeChannel.name}` : activeServer.name;
    }
    return "Your people";
  }, [focusPartyView, activeView, activeConversation, activeServer, activeChannel]);

  const partyMeta = useMemo<PartyMetaForSidePanel | null>(() => {
    if (!hasActiveParty) return null;
    const summary = focusParty.partySummary;
    const fullParty = focusParty.party;
    const id = summary?.id ?? fullParty?.party?.id;
    const name = summary?.name ?? fullParty?.party?.name ?? "Focus Room";
    if (!id) return null;

    const members = fullParty?.members?.map((m) => ({
      userId: m.userId,
      name: m.name,
      username: m.username,
      avatarUrl: m.avatarUrl ?? null,
    }));

    return {
      id,
      name,
      memberCount: members?.length ?? summary?.memberCount ?? 0,
      isSessionLive: isPartySessionLive,
      members,
    };
  }, [
    hasActiveParty,
    focusParty.partySummary,
    focusParty.party,
    isPartySessionLive,
  ]);

  const currentUserSummary = useMemo(
    () =>
      user
        ? {
            id: user.id,
            name: user.name,
            username: user.username,
            avatarUrl: user.avatarUrl ?? null,
            characterConfig:
              (user as { characterConfig?: Record<string, unknown> | null } | null)
                ?.characterConfig ?? null,
          }
        : null,
    [user]
  );

  const inviteModalServer = useMemo(() => {
    if (activeModal?.kind !== "invite") return null;
    return servers.find((s) => s.id === activeModal.serverId) ?? null;
  }, [activeModal, servers]);

  const partyFriends = useMemo(
    () =>
      friends.map((f) => ({
        id: f.id,
        name: f.name,
        username: f.username,
        hunterRank: f.hunterRank ?? undefined,
        level: f.level ?? undefined,
        companion: f.companion,
        avatarUrl: f.avatarUrl,
        isOnline: f.isOnline,
        isStudying: f.isStudying,
      })),
    [friends]
  );

  const handleStageBack = useCallback(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 767px)").matches
    ) {
      returnToMobileBrowse();
      return;
    }
    openFriendsView();
  }, [returnToMobileBrowse, openFriendsView]);

  const stageNode = useMemo(() => {
    if (focusPartyView) {
      return (
        <div
          className="h-full min-h-0 overflow-y-auto"
          style={{ background: "var(--aloft-plane, var(--surface-1))" }}
        >
          <FocusPartySection friends={partyFriends} />
        </div>
      );
    }

    if (activeView.kind === "dm") {
      return (
        <ChatThreadPanel
          conversationId={String(activeView.conversationId)}
          embedded
          onBack={handleStageBack}
          onToggleSidePanel={() => toggleWidget("sidePanel")}
          onConversationRead={() => void refreshAll(true)}
        />
      );
    }

    if (activeView.kind === "server" && activeServer && activeChannel) {
      return (
        <ServerChannelStage
          server={activeServer}
          channel={activeChannel}
          currentUserId={user?.id ?? null}
          currentUsername={user?.username ?? null}
          friends={friends}
          localePrefs={localePrefs}
          sidePanelOpen={arrange.widgets.sidePanel.visible}
          reactionsByMessageId={reactionsByMessageId}
          onBack={returnToMobileBrowse}
          onSendMessage={sendServerMessage}
          onEditMessage={editServerMessage}
          onDeleteMessage={deleteServerMessage}
          onToggleReaction={handleToggleReaction}
          onInvite={(serverId) => setActiveModal({ kind: "invite", serverId })}
          onExportCode={(serverId) => setActiveModal({ kind: "invite", serverId })}
          onToggleSidePanel={() => toggleWidget("sidePanel")}
          onOpenProfile={openProfile}
        />
      );
    }

    return (
      <LiveYourPeopleStage
        needsStudyTicker={needsStudyTicker}
        currentUser={currentUserSummary}
        friends={friends}
        requests={requests}
        stories={stories}
        servers={servers}
        hasActiveParty={hasActiveParty}
        actionLoadingRequestId={actionLoadingId}
        invitingFriendId={invitingFriendId}
        invitedFriendIds={invitedFriendIds}
        onAddFriend={() => setActiveModal({ kind: "add-friend" })}
        onNewStory={() => setActiveModal({ kind: "new-story", initialTab: "picture" })}
        onViewStory={(storyId) => setActiveModal({ kind: "view-story", storyId })}
        onCreateServer={() => setActiveModal({ kind: "create-server", initialTab: "fresh" })}
        onJoinServerWithInvite={() =>
          setActiveModal({ kind: "create-server", initialTab: "join" })
        }
        onSelectServer={(serverId) => openServerChannelView(serverId)}
        onAcceptRequest={(requestId) => void handleRequestAction(requestId, "ACCEPT")}
        onDeclineRequest={(requestId) => void handleRequestAction(requestId, "REJECT")}
        onMessageFriend={(friendId) => void startDmWithFriend(friendId)}
        onInviteToParty={(friendId) => void handleInviteToParty(friendId)}
        onOpenProfile={openProfile}
      />
    );
  }, [
    focusPartyView,
    partyFriends,
    activeView,
    activeServer,
    activeChannel,
    user?.id,
    user?.username,
    friends,
    localePrefs,
    arrange.widgets.sidePanel.visible,
    reactionsByMessageId,
    sendServerMessage,
    editServerMessage,
    deleteServerMessage,
    handleToggleReaction,
    toggleWidget,
    openProfile,
    handleStageBack,
    returnToMobileBrowse,
    refreshAll,
    currentUserSummary,
    requests,
    stories,
    servers,
    hasActiveParty,
    needsStudyTicker,
    actionLoadingId,
    invitingFriendId,
    invitedFriendIds,
    setActiveModal,
    openServerChannelView,
    handleRequestAction,
    startDmWithFriend,
    handleInviteToParty,
  ]);

  const sidePanelNode = useMemo(
    () => (
      <LiveContextualSidePanel
        needsStudyTicker={needsStudyTicker}
        activeView={activeView}
        isPartyView={focusPartyView}
        currentUser={currentUserSummary}
        friends={friends}
        requests={requests}
        conversations={conversations}
        servers={servers}
        folders={folders}
        hasActiveParty={hasActiveParty}
        partyMeta={partyMeta}
        onClose={() => toggleWidget("sidePanel", false)}
        onOpenProfile={openProfile}
        onMessageFriend={(friendId) => void startDmWithFriend(friendId)}
        onAcceptRequest={(requestId) => void handleRequestAction(requestId, "ACCEPT")}
        onDeclineRequest={(requestId) => void handleRequestAction(requestId, "REJECT")}
        onOpenFocusParty={openFocusPartyView}
        onInviteToParty={(friendId) => void handleInviteToParty(friendId)}
        onInviteServer={(serverId) => setActiveModal({ kind: "invite", serverId })}
        onLeaveServer={leaveOrDeleteServer}
        onToggleConversationInFolder={toggleConvoInFolder}
      />
    ),
    [
      needsStudyTicker,
      activeView,
      focusPartyView,
      currentUserSummary,
      friends,
      requests,
      conversations,
      servers,
      folders,
      hasActiveParty,
      partyMeta,
      toggleWidget,
      openProfile,
      startDmWithFriend,
      handleRequestAction,
      openFocusPartyView,
      handleInviteToParty,
      setActiveModal,
      leaveOrDeleteServer,
      toggleConvoInFolder,
    ]
  );

  const modalsNode = (
    <>
      {activeModal?.kind === "create-folder" && (
        <NewFolderModal
          open
          mode="create"
          onClose={closeModal}
          onSubmit={(name) => {
            addFolder(name);
          }}
        />
      )}

      {activeModal?.kind === "create-server" && (
        <ServerModal
          open
          initialTab={activeModal.initialTab ?? "fresh"}
          initialInvite={pendingInviteCode ?? undefined}
          canRejoinOfficialSylf={officialServerJoined === false}
          onRejoinOfficialSylf={async () => {
            const rejoined = await rejoinOfficialServer();
            if (rejoined) openServerChannelView(rejoined.id);
          }}
          onClose={closeModal}
          onCreateFresh={(name) => {
            const srv = createServerFresh(name);
            openServerChannelView(srv.id);
          }}
          onCreateFromDsl={(source) => {
            const res = createServerFromCode(source);
            if (!res.ok) {
              throw new Error(res.error);
            }
            openServerChannelView(res.server.id);
          }}
          onJoinByInvite={(inviteInput) => {
            const res = joinServerByCode(inviteInput);
            if (!res.ok) {
              throw new Error(res.error);
            }
            openServerChannelView(res.server.id);
          }}
        />
      )}

      {activeModal?.kind === "invite" && inviteModalServer && (
        <InviteExportModal
          open
          server={inviteModalServer}
          onClose={closeModal}
        />
      )}

      {activeModal?.kind === "new-story" && (
        <StoryModal
          open
          initialTab={activeModal.initialTab ?? "picture"}
          servers={servers}
          onClose={closeModal}
          onShare={handleShareStory}
        />
      )}

      {activeModal?.kind === "view-story" && (
        <StoryViewerModal
          open
          stories={stories}
          initialStoryId={activeModal.storyId}
          currentUserId={user?.id ?? 0}
          onClose={closeModal}
          onMarkViewed={markStoryRead}
          onDeleteStory={deleteStory}
        />
      )}

      {activeModal?.kind === "new-dm" && (
        <NewMessageModal
          open
          initialTab="dm"
          friends={friends}
          onClose={closeModal}
          onStartDm={handleStartDm}
          onCreateGroup={handleCreateGroup}
        />
      )}

      <SocialSettingsModal
        isOpen={activeModal?.kind === "settings"}
        onClose={closeModal}
        activeTab={activeSettingsTab}
        onTabChange={(tab) => {
          setActiveSettingsTab(tab);
          setActiveModal({ kind: "settings", tab });
        }}
        layoutMode={arrange.mode}
        onChangeLayoutMode={setLayoutMode}
        onEnterArrange={() => {
          closeModal();
          setArrangeActive(true);
        }}
        appearance={appearance}
        onChangeAppearance={(next) => updateAppearance(next)}
        profileCard={profileCard}
        onChangeProfileCard={(next) => updateProfileCard(next)}
        voicePrefs={voicePrefs}
        onChangeVoicePrefs={(next) => updateVoicePrefs(next)}
        localePrefs={localePrefs}
        onChangeLocalePrefs={(next) => updateLocalePrefs(next)}
        privacy={privacy}
        onPrivacyChange={(next) => {
          void updatePrivacy(next);
        }}
        servers={servers}
        onUpdateServerNickname={updateServerNickname}
        folders={folders}
        stories={stories}
        arrange={arrange}
      />

      <QuickSearchModal
        open={quickSearchOpen}
        currentUserId={user?.id ?? null}
        friends={friends}
        conversations={conversations}
        folders={folders}
        servers={servers}
        enableShortcut={false}
        onOpenChange={setQuickSearchOpen}
        onClose={() => setQuickSearchOpen(false)}
        onSelectView={(view) => setActiveView(view)}
        onSelectFocusParty={openFocusPartyView}
        onSelectFriend={(friend) => void startDmWithFriend(friend.id)}
        onOpenSettings={(tab) => openSettings(tab)}
      />

      {activeModal?.kind === "add-friend" && (
        <AddFriendModal onClose={closeModal} />
      )}

      {activeModal?.kind === "friend-requests" && (
        <FriendRequestsModal
          requests={requests}
          actionLoadingId={actionLoadingId}
          onAction={handleRequestAction}
          onOpenProfile={openProfile}
          onOpenAddFriend={() => setActiveModal({ kind: "add-friend" })}
          onClose={closeModal}
        />
      )}
    </>
  );

  return (
    <RoomsShell
      stageTitle={stageTitle}
      isLoading={isLoadingData}
      channelsNode={({ compact }) => (
        <ChannelsSidebar
          compact={compact}
          activeView={activeView}
          isPartyActive={focusPartyView}
          currentUserId={user?.id ?? null}
          friends={friends}
          pendingRequestCount={requests.length}
          conversations={conversations}
          folders={folders}
          servers={servers}
          activeServer={activeServer}
          hasActiveParty={hasActiveParty}
          isPartySessionLive={isPartySessionLive}
          partyPendingInvitesCount={focusParty.pendingInvites.length}
          allowDirectMessages={privacy?.allowDirectMessages ?? null}
          localePrefs={localePrefs}
          onSelectView={(view) => setActiveView(view)}
          onSelectFocusParty={openFocusPartyView}
          onOpenNewMessage={() => setActiveModal({ kind: "new-dm" })}
          onOpenPrivacySettings={() => openSettings("privacy")}
          onNewFolder={() => setActiveModal({ kind: "create-folder" })}
          onRenameFolder={renameFolder}
          onDeleteFolder={removeFolder}
          onToggleFolderCollapsed={toggleFolderCollapsed}
          onToggleConversationInFolder={toggleConvoInFolder}
          onInviteServer={(serverId) => setActiveModal({ kind: "invite", serverId })}
          onExportServerCode={(serverId) => setActiveModal({ kind: "invite", serverId })}
          onCreateChannel={handleCreateChannel}
          onCreateCategory={handleCreateCategory}
          onOpenServerSettings={() => openSettings("profile")}
          onDeleteOrLeaveServer={leaveOrDeleteServer}
          onToggleCategoryCollapsed={toggleServerCategoryCollapsed}
          onBackToHome={openFriendsView}
        />
      )}
      stageNode={stageNode}
      sidePanelNode={sidePanelNode}
      modalsNode={modalsNode}
    />
  );
}

export function SocialScreen() {
  return (
    <Suspense
      fallback={
        <div className="h-full min-h-0 w-full flex items-center justify-center bg-[var(--app-canvas)] text-[var(--text-muted)]">
          <div className="w-7 h-7 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <FocusPartyProvider>
        <SocialRoomsProvider>
          <SocialRoomsWorkspace />
        </SocialRoomsProvider>
      </FocusPartyProvider>
    </Suspense>
  );
}

export default SocialScreen;
