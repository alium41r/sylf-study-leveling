"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Flame,
  FolderPlus,
  LogOut,
  MessageCircle,
  MessageSquare,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  SquarePen,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
} from "framer-motion";
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_SPRING,
  backdropVariants,
  bottomSheetVariants,
  tabContentVariants,
} from "@/lib/motion";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import { DecoratedAvatar } from "@/app/components/profile/ProfileVisuals";
import { extractProfileStyle } from "@/lib/profile-style";
import type {
  LocalePrefs,
  PresenceStatus,
  SocialConversation,
  SocialFriend,
  StudyServer,
} from "@/lib/social-rooms";
import { useFocusParty } from "../focus-party";
import { ChannelIcon } from "./ChannelsSidebar";
import { NewMessageModal, type CreateGroupInput } from "./NewMessageModal";
import { CreateStudyRoomModal, isStudyRoomChannel } from "./CreateStudyRoomModal";
import { StudyTogetherButton } from "@/app/social/components/study/StudyTogetherButton";
import { RoomOccupantsRow } from "@/app/social/components/study/RoomOccupantsRow";
import { useStudyRoomOccupancy } from "@/app/hooks/useStudyRoomOccupancy";
import { useStudyTogether } from "@/app/hooks/useStudyTogether";
import { studyRoomScopeKey } from "@/lib/study-rooms/contracts";
import { useSocialRooms, useSocialStudyNow } from "./SocialRoomsContext";
import { formatStudyHHMMSS } from "./YourPeopleStage";
import { SylfMark } from "./RoomsWidgets";
import styles from "./MobileSocialHub.module.css";
import { useSuperSimple } from "@/app/components/super-simple";

type BrowseTab = "chats" | "friends";
type FriendFilter = "ALL" | "STUDYING" | "ONLINE";

const STATUS_OPTIONS: Array<{ id: PresenceStatus; label: string; color: string }> = [
  { id: "online", label: "Online", color: "#22c55e" },
  { id: "studying", label: "Studying", color: "var(--sr-accent)" },
  { id: "idle", label: "Idle", color: "#f59e0b" },
  { id: "dnd", label: "Do Not Disturb", color: "#ef4444" },
  { id: "invisible", label: "Invisible", color: "var(--sr-ink-faint)" },
];

function statusColor(status: PresenceStatus): string {
  return STATUS_OPTIONS.find((s) => s.id === status)?.color ?? "#22c55e";
}

function getServerInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return (name.trim().slice(0, 2) || "SY").toUpperCase();
}

function formatCompactTimestamp(iso: string | undefined, localePrefs?: LocalePrefs): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  const now = new Date();
  if (now.toDateString() === date.toDateString()) {
    return date.toLocaleTimeString(localePrefs?.language || undefined, {
      hour: "numeric",
      minute: "2-digit",
      hour12: (localePrefs?.timeFormat ?? "12h") === "12h",
    });
  }
  return date.toLocaleDateString(localePrefs?.language || undefined, {
    month: "short",
    day: "numeric",
  });
}

function getLiveFriendSeconds(friend: SocialFriend, nowMs: number): number {
  if (friend.isStudying && friend.activeSessionStartedAt) {
    const started = new Date(friend.activeSessionStartedAt).getTime();
    if (Number.isFinite(started)) {
      const elapsed = Math.max(0, Math.floor((nowMs - started) / 1000));
      return (friend.completedTodaySeconds ?? friend.todaySeconds) + elapsed;
    }
  }
  return friend.todaySeconds;
}

export interface MobileSocialHubProps {
  isLoading?: boolean;
}

export function MobileSocialHub({ isLoading = false }: MobileSocialHubProps = {}) {
  const { simple } = useSuperSimple();
  const {
    user,
    friends,
    requests,
    conversations,
    servers,
    stories,
    folders,
    hasActiveParty,
    activeView,
    focusPartyView,
    browseSpace,
    setBrowseSpace,
    openDmView,
    openServerChannelView,
    openFocusPartyView,
    setQuickSearchOpen,
    setActiveModal,
    openSettings,
    startDmWithFriend,
    createGroupConversation,
    canManageServer,
    addServerChannel,
    addServerCategory,
    toggleServerCategoryCollapsed,
    leaveOrDeleteServer,
    updateServerNickname,
    profileCard,
    updateProfileCard,
    localePrefs,
  } = useSocialRooms();

  const { openProfile } = useProfileModal();
  const focusParty = useFocusParty({ subscribeClock: false });

  const needsStudyTicker = useMemo(
    () => friends.some((f) => f.isStudying && f.activeSessionStartedAt),
    [friends]
  );
  const nowMs = useSocialStudyNow(needsStudyTicker);

  const [tab, setTab] = useState<BrowseTab>("chats");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [friendFilter, setFriendFilter] = useState<FriendFilter>("ALL");

  // Sheets / Popovers
  const [statusSheetOpen, setStatusSheetOpen] = useState(false);
  const [statusDraft, setStatusDraft] = useState(profileCard.customStatusText ?? "");
  const [serverActionsOpen, setServerActionsOpen] = useState(false);
  const [nicknamePromptOpen, setNicknamePromptOpen] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState("");
  const [invitingFriendId, setInvitingFriendId] = useState<number | null>(null);
  const [invitedFriendIds, setInvitedFriendIds] = useState<number[]>([]);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [createRoomFor, setCreateRoomFor] = useState<{ categoryId: string | null } | null>(null);
  const { start: startStudy, pendingKey: studyPendingKey, error: studyError } = useStudyTogether();

  const unreadDmCount = useMemo(
    () => conversations.filter((c) => c.hasUnread).length,
    [conversations]
  );
  const dmRailBadge = unreadDmCount + requests.length;

  const activeServer: StudyServer | null = useMemo(() => {
    if (browseSpace.kind !== "server") return null;
    return servers.find((s) => s.id === browseSpace.serverId) ?? null;
  }, [browseSpace, servers]);

  const canManage = Boolean(
    activeServer && !activeServer.isOfficial && canManageServer(activeServer.id)
  );
  const isStudyCategory = (cat: { name: string; channels: { kind: string }[] }) =>
    cat.name.trim().toLowerCase() === "study rooms" ||
    (cat.channels.length > 0 && cat.channels.every((c) => c.kind === "focus" || c.kind === "voice"));

  const conversationIds = useMemo(() => conversations.map((c) => c.id), [conversations]);
  const inServerSpace = browseSpace.kind === "server" && Boolean(activeServer);
  const dmOccupancy = useStudyRoomOccupancy(
    !inServerSpace && conversationIds.length > 0 ? { conversationIds } : null
  ).rooms;
  const serverOccupancy = useStudyRoomOccupancy(
    inServerSpace && activeServer ? { serverId: activeServer.id } : null
  ).rooms;

  const userCharConfig =
    (user as { characterConfig?: Record<string, unknown> | null } | null)?.characterConfig ?? null;

  const studyingFriends = useMemo(
    () => friends.filter((f) => f.isStudying),
    [friends]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const activeFolder = selectedFolderId && !simple
      ? folders.find((f) => f.id === selectedFolderId) ?? null
      : null;

    return conversations.filter((c) => {
      if (activeFolder && !activeFolder.conversationIds.includes(c.id)) {
        return false;
      }
      if (!q) return true;
      const partner = !c.isGroup
        ? c.participants.find((p) => p.id !== user?.id) ?? c.participants[0]
        : null;
      const haystack = `${c.name} ${partner?.username ?? ""} ${partner?.name ?? ""} ${
        c.lastMessage?.content ?? ""
      }`.toLowerCase();
      return haystack.includes(q);
    });
  }, [conversations, folders, selectedFolderId, searchQuery, user?.id, simple]);

  const filteredDms = useMemo(
    () => filteredConversations.filter((c) => !c.isGroup),
    [filteredConversations]
  );
  const filteredGroups = useMemo(
    () => filteredConversations.filter((c) => c.isGroup),
    [filteredConversations]
  );

  const filteredFriends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return friends
      .filter((f) => {
        if (friendFilter === "STUDYING" && !f.isStudying) return false;
        if (friendFilter === "ONLINE" && !f.isOnline && !f.isStudying) return false;
        if (!q) return true;
        return `${f.name ?? ""} ${f.username}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (a.isStudying !== b.isStudying) return a.isStudying ? -1 : 1;
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return (a.name || a.username).localeCompare(b.name || b.username);
      });
  }, [friends, friendFilter, searchQuery]);

  const handleInviteFriend = async (friendId: number) => {
    if (invitingFriendId !== null) return;
    setInvitingFriendId(friendId);
    try {
      if (!focusParty.hasActiveParty) {
        const created = await focusParty.createParty();
        if (!created.success) return;
      }
      const res = await focusParty.inviteFriend(friendId);
      if (res.success) {
        setInvitedFriendIds((prev) => (prev.includes(friendId) ? prev : [...prev, friendId]));
      }
    } finally {
      setInvitingFriendId(null);
    }
  };

  const handleCreateChannel = async (serverId: string, categoryId?: string) => {
    const target = servers.find((s) => s.id === serverId);
    if (!target) return;
    const targetCatId = categoryId || target.categories[0]?.id;
    if (!targetCatId) return;
    const count = target.categories.reduce((sum, c) => sum + c.channels.length, 0);
    const nextId = `ch-room-${Date.now().toString(36)}`;
    const createdId = await addServerChannel(serverId, targetCatId, {
      id: nextId,
      name: `room-${count + 1}`,
      kind: "text",
    });
    if (createdId) openServerChannelView(serverId, createdId);
  };

  const handleCreateCategory = (serverId: string) => {
    const target = servers.find((s) => s.id === serverId);
    if (!target) return;
    addServerCategory(serverId, {
      id: `cat-${Date.now().toString(36)}`,
      name: `Category ${target.categories.length + 1}`,
      channels: [],
    });
  };

  const renderConversationRow = (convo: SocialConversation) => {
    const partner = !convo.isGroup
      ? convo.participants.find((p) => p.id !== user?.id) ?? convo.participants[0] ?? null
      : null;
    const displayName = convo.isGroup
      ? convo.name
      : partner?.name || partner?.username || convo.name;
    const avatarUrl = convo.isGroup ? convo.avatarUrl : partner?.avatarUrl ?? convo.avatarUrl;
    const charConfig = partner?.characterConfig ?? null;
    const isOnline = convo.isGroup
      ? convo.participants.some((p) => p.id !== user?.id && p.isOnline)
      : Boolean(partner?.isOnline);
    const friendMatch = partner ? friends.find((f) => f.id === partner.id) : null;
    const isStudying = Boolean(friendMatch?.isStudying);

    const scope = {
      kind: convo.isGroup ? ("group" as const) : ("dm" as const),
      conversationId: convo.id,
    };
    const room = dmOccupancy.get(studyRoomScopeKey(scope));
    const studyingCount = room?.count ?? 0;

    const preview = convo.lastMessage
      ? convo.isGroup
        ? `${convo.lastMessage.senderName}: ${convo.lastMessage.content}`
        : convo.lastMessage.content
      : "No messages yet";

    return (
      <div
        key={convo.id}
        role="button"
        tabIndex={0}
        className={`${styles.dmRow} ${convo.hasUnread ? styles.dmRowUnread : ""}`}
        onClick={() => openDmView(convo.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openDmView(convo.id);
          }
        }}
      >
        <button
          type="button"
          className={styles.avatarBtn}
          aria-label={`View ${displayName} profile`}
          onClick={(e) => {
            e.stopPropagation();
            if (partner?.username) {
              openProfile(partner.username);
            } else {
              openDmView(convo.id);
            }
          }}
        >
          <DecoratedAvatar
            avatarUrl={avatarUrl}
            name={displayName}
            username={partner?.username}
            size={44}
            style={extractProfileStyle(charConfig)}
            presence={isStudying ? "studying" : isOnline ? "online" : "offline"}
            compact
          />
        </button>

        <div className={styles.dmMeta}>
          <div className={styles.dmTopLine}>
            <span className={styles.dmName}>{displayName}</span>
            <span className={styles.dmTime} data-simple-hide>
              {formatCompactTimestamp(
                convo.lastMessage?.createdAt ?? convo.updatedAt,
                localePrefs
              )}
            </span>
          </div>
          <div className={styles.dmBottomLine}>
            {studyingCount > 0 ? (
              <span className={styles.liveStudy}>
                <span className={styles.liveStudyDot} aria-hidden="true" />
                {convo.isGroup ? `${studyingCount} studying` : "Studying together"}
                {convo.isGroup && room && (
                  <RoomOccupantsRow occupants={room.occupants} total={room.count} max={3} variant="stack" size={16} />
                )}
              </span>
            ) : (
              <span className={styles.dmPreview} data-simple-hide>{preview}</span>
            )}
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              {convo.isGroup && studyingCount === 0 && (
                <span className={styles.groupPill}>
                  {convo.participants.length}
                </span>
              )}
              {convo.hasUnread && <span className={styles.unreadDot}>1</span>}
            </span>
          </div>
        </div>

        {studyingCount > 0 && !simple && (
          <span className={styles.rowJoin} onClick={(e) => e.stopPropagation()}>
            <StudyTogetherButton
              variant="icon"
              count={studyingCount}
              loading={studyPendingKey === studyRoomScopeKey(scope)}
              onClick={() => void startStudy(scope)}
            />
          </span>
        )}
      </div>
    );
  };

  const showLoadingSkeleton =
    isLoading && conversations.length === 0 && friends.length === 0;

  return (
    <MotionConfig reducedMotion="user">
    <div className={styles.hubRoot}>
      {/* ─── Left Vertical Rail ──────────────────────────────────────────── */}
      <nav aria-label="Servers and Direct Messages" className={styles.rail}>
        <div
          className={`${styles.railItemWrap} ${
            browseSpace.kind === "dms" && !focusPartyView ? styles.railItemActive : ""
          }`}
        >
          {browseSpace.kind === "dms" && !focusPartyView && (
            <motion.span
              layoutId="mobile-rail-active-pill"
              transition={MOTION_SPRING.pill}
              aria-hidden="true"
              className={styles.railPill}
            />
          )}
          <motion.button
            type="button"
            aria-label="Direct Messages"
            className={styles.railBtn}
            whileTap={{ scale: 0.92 }}
            transition={MOTION_SPRING.snappy}
            onClick={() => setBrowseSpace({ kind: "dms" })}
          >
            <MessageCircle size={20} />
            {dmRailBadge > 0 && (
              <span className={styles.railBadge}>
                {dmRailBadge > 99 ? "99+" : dmRailBadge}
              </span>
            )}
          </motion.button>
        </div>

        <div
          data-simple-hide
          className={`${styles.railItemWrap} ${focusPartyView ? styles.railItemActive : ""}`}
        >
          {focusPartyView && (
            <motion.span
              layoutId="mobile-rail-active-pill"
              transition={MOTION_SPRING.pill}
              aria-hidden="true"
              className={styles.railPill}
            />
          )}
          <motion.button
            type="button"
            aria-label="Focus Room"
            className={`${styles.railBtn} ${hasActiveParty ? styles.railBtnFocusActive : ""}`}
            whileTap={{ scale: 0.92 }}
            transition={MOTION_SPRING.snappy}
            onClick={openFocusPartyView}
          >
            <Flame size={20} />
          </motion.button>
        </div>

        <div aria-hidden="true" className={styles.railDivider} />

        <div className={styles.railServersList}>
          {servers.map((srv) => {
            const isSelected =
              browseSpace.kind === "server" &&
              browseSpace.serverId === srv.id &&
              !focusPartyView;
            return (
              <div
                key={srv.id}
                className={`${styles.railItemWrap} ${
                  isSelected ? styles.railItemActive : ""
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="mobile-rail-active-pill"
                    transition={MOTION_SPRING.pill}
                    aria-hidden="true"
                    className={styles.railPill}
                  />
                )}
                <motion.button
                  type="button"
                  aria-label={srv.name}
                  className={styles.railBtn}
                  whileTap={{ scale: 0.92 }}
                  transition={MOTION_SPRING.snappy}
                  style={
                    !isSelected && srv.accentHex
                      ? {
                          background: `color-mix(in oklab, ${srv.accentHex} 22%, var(--sr-raised))`,
                          borderColor: `color-mix(in oklab, ${srv.accentHex} 45%, var(--sr-line))`,
                        }
                      : undefined
                  }
                  onClick={() => setBrowseSpace({ kind: "server", serverId: srv.id })}
                >
                  {srv.isOfficial || srv.icon === "sylf" ? (
                    <SylfMark size={20} />
                  ) : srv.icon ? (
                    <span style={{ fontSize: 18, lineHeight: 1 }}>{srv.icon}</span>
                  ) : (
                    <span>{getServerInitials(srv.name)}</span>
                  )}
                </motion.button>
              </div>
            );
          })}

          <div className={styles.railItemWrap}>
            <motion.button
              type="button"
              aria-label="Create or join server"
              className={`${styles.railBtn} ${styles.railBtnAdd}`}
              whileTap={{ scale: 0.92 }}
              transition={MOTION_SPRING.snappy}
              onClick={() => setActiveModal({ kind: "create-server", initialTab: "fresh" })}
            >
              <Plus size={20} />
            </motion.button>
          </div>
        </div>
      </nav>

      {/* ─── Right Browse Panel ──────────────────────────────────────────── */}
      <section className={styles.browsePane} aria-label="Browse messages and channels">
        <AnimatePresence mode="wait" initial={false}>
        {browseSpace.kind === "dms" || !activeServer ? (
          <motion.div
            key="browse-dms"
            className={styles.browsePaneInner}
            initial={{ opacity: 0, y: 6 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf },
            }}
            exit={{
              opacity: 0,
              y: -4,
              transition: { duration: MOTION_DURATION.micro, ease: "easeIn" },
            }}
          >
            {/* DMs / Private Messages Header */}
            <header className={styles.dmHeader}>
              <div className={styles.dmHeaderLeft}>
                <button
                  type="button"
                  className={styles.selfChip}
                  aria-label="Set presence status"
                  onClick={() => {
                    setStatusDraft(profileCard.customStatusText ?? "");
                    setStatusSheetOpen(true);
                  }}
                >
                  <DecoratedAvatar
                    avatarUrl={user?.avatarUrl}
                    name={user?.name}
                    username={user?.username}
                    size={32}
                    style={extractProfileStyle(userCharConfig)}
                    compact
                  />
                  <span
                    className={styles.presenceDot}
                    style={{ background: statusColor(profileCard.status) }}
                  />
                </button>
                <h1 className={styles.dmTitle}>Messages</h1>
              </div>

              <div className={styles.dmHeaderActions}>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Quick search"
                  onClick={() => setQuickSearchOpen(true)}
                >
                  <Search size={18} />
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Add friend"
                  onClick={() => setActiveModal({ kind: "add-friend" })}
                >
                  <UserPlus size={18} />
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="New message or group"
                  onClick={() => setActiveModal({ kind: "new-dm" })}
                >
                  <SquarePen size={18} />
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Social settings"
                  onClick={() => openSettings("account")}
                >
                  <Settings size={18} />
                </button>
              </div>
            </header>

            {/* Search Filter Input */}
            <div className={styles.searchRow} data-simple-hide>
              <div className={styles.searchInputWrap}>
                <Search size={15} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search DMs & friends..."
                  aria-label="Search DMs and friends"
                  className={styles.searchInput}
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery("")}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "var(--sr-ink-soft)",
                      padding: 2,
                      cursor: "pointer",
                      display: "inline-flex",
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Pending Friend Requests Banner */}
            {requests.length > 0 && (
              <button
                type="button"
                className={styles.requestsBanner}
                onClick={() => setActiveModal({ kind: "friend-requests" })}
              >
                <span className={styles.requestsBannerText}>
                  {requests.length} pending friend{" "}
                  {requests.length === 1 ? "request" : "requests"}
                </span>
                <ChevronRight size={16} style={{ color: "var(--sr-accent-ink)" }} />
              </button>
            )}

            {/* Horizontal Stories & Active Studying Strip */}
            <div
              className={styles.storiesStrip}
              data-simple-hide
              data-horizontal-scroll="true"
              aria-label="Stories and studying friends"
            >
              {showLoadingSkeleton ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <div key={`story-skel-${idx}`} className={styles.storyItem} aria-hidden="true">
                    <div className={`${styles.skeletonCircle} sylf-shimmer ${styles.skeletonPulse}`} />
                    <div className={`${styles.skeletonStoryLabel} sylf-shimmer ${styles.skeletonPulse}`} />
                  </div>
                ))
              ) : (
                <>
              <button
                type="button"
                className={styles.storyItem}
                onClick={() => setActiveModal({ kind: "new-story", initialTab: "picture" })}
              >
                <div className={`${styles.storyRing} ${styles.storyRingSelf}`}>
                  <DecoratedAvatar
                    avatarUrl={user?.avatarUrl}
                    name={user?.name}
                    username={user?.username}
                    size={42}
                    style={extractProfileStyle(userCharConfig)}
                    compact
                  />
                  <span className={styles.storyPlusBadge}>
                    <Plus size={11} />
                  </span>
                </div>
                <span className={styles.storyLabel}>Your Story</span>
              </button>

              {stories.map((story) => (
                <button
                  key={story.id}
                  type="button"
                  className={styles.storyItem}
                  onClick={() => setActiveModal({ kind: "view-story", storyId: story.id })}
                >
                  <div
                    className={`${styles.storyRing} ${
                      story.viewedByMe ? styles.storyRingViewed : ""
                    }`}
                  >
                    <DecoratedAvatar
                      avatarUrl={story.authorAvatarUrl}
                      name={story.authorName}
                      username={story.authorUsername}
                      size={42}
                      style={extractProfileStyle(null)}
                      compact
                    />
                  </div>
                  <span className={styles.storyLabel}>{story.authorName}</span>
                </button>
              ))}

              {studyingFriends.map((friend) => (
                <button
                  key={`study-${friend.id}`}
                  type="button"
                  className={styles.storyItem}
                  onClick={() => openProfile(friend.username)}
                >
                  <div className={styles.storyRing}>
                    <DecoratedAvatar
                      avatarUrl={friend.avatarUrl}
                      name={friend.name}
                      username={friend.username}
                      size={42}
                      style={extractProfileStyle(friend.characterConfig)}
                      compact
                    />
                    <span className={styles.storyStudyPill}>Live</span>
                  </div>
                  <span className={styles.storyLabel}>
                    {friend.name || friend.username}
                  </span>
                </button>
              ))}
                </>
              )}
            </div>

            {/* Segmented Control: Chats vs Friends */}
            <div className={styles.segmentedWrap}>
              <div className={styles.segmented} role="tablist" aria-label="Messages view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "chats"}
                  className={`${styles.segmentBtn} ${
                    tab === "chats" ? styles.segmentBtnActive : ""
                  }`}
                  onClick={() => setTab("chats")}
                >
                  {tab === "chats" && (
                    <motion.span
                      layoutId="mobile-hub-segment-pill"
                      transition={MOTION_SPRING.pill}
                      className={styles.segmentActiveBg}
                      aria-hidden="true"
                    />
                  )}
                  <span>Chats</span>
                  {unreadDmCount > 0 && (
                    <span className={styles.unreadDot}>{unreadDmCount}</span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "friends"}
                  className={`${styles.segmentBtn} ${
                    tab === "friends" ? styles.segmentBtnActive : ""
                  }`}
                  onClick={() => setTab("friends")}
                >
                  {tab === "friends" && (
                    <motion.span
                      layoutId="mobile-hub-segment-pill"
                      transition={MOTION_SPRING.pill}
                      className={styles.segmentActiveBg}
                      aria-hidden="true"
                    />
                  )}
                  <Users size={14} />
                  <span>Friends ({friends.length})</span>
                </button>
              </div>
            </div>

            <AnimatePresence mode="wait" initial={false}>
            {tab === "chats" ? (
              <motion.div
                key="tab-chats"
                className={styles.tabBody}
                variants={tabContentVariants}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                {/* Chat Folders filter pills + Folder button */}
                <div className={styles.chipsRow} data-simple-hide data-horizontal-scroll="true">
                  <button
                    type="button"
                    className={`${styles.chip} ${
                      selectedFolderId === null ? styles.chipActive : ""
                    }`}
                    onClick={() => setSelectedFolderId(null)}
                  >
                    All
                  </button>
                  {folders.map((folder) => (
                    <button
                      key={folder.id}
                      type="button"
                      className={`${styles.chip} ${
                        selectedFolderId === folder.id ? styles.chipActive : ""
                      }`}
                      onClick={() =>
                        setSelectedFolderId((prev) =>
                          prev === folder.id ? null : folder.id
                        )
                      }
                    >
                      <span>{folder.name}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className={styles.chip}
                    onClick={() => setActiveModal({ kind: "create-folder" })}
                  >
                    <FolderPlus size={12} />
                    <span>+ Folder</span>
                  </button>
                </div>

                <div className={styles.scrollFeed}>
                  {showLoadingSkeleton ? (
                    Array.from({ length: 6 }).map((_, idx) => (
                      <div key={`row-skel-${idx}`} className={styles.skeletonRow} aria-hidden="true">
                        <div className={`${styles.skeletonAvatar} sylf-shimmer ${styles.skeletonPulse}`} />
                        <div className={styles.skeletonMeta}>
                          <div className={styles.dmTopLine}>
                            <div
                              className={`${styles.skeletonLinePrimary} sylf-shimmer ${styles.skeletonPulse}`}
                              style={{ width: `${52 + ((idx * 17) % 28)}%` }}
                            />
                            <div className={`${styles.skeletonTime} sylf-shimmer ${styles.skeletonPulse}`} />
                          </div>
                          <div
                            className={`${styles.skeletonLineSecondary} sylf-shimmer ${styles.skeletonPulse}`}
                            style={{ width: `${65 + ((idx * 13) % 25)}%` }}
                          />
                        </div>
                      </div>
                    ))
                  ) : (
                    <>
                      {studyError && (
                        <p className={styles.studyError} role="alert">
                          {studyError}
                        </p>
                      )}
                      <div className={styles.stickyHeader}>
                        <span>Direct messages</span>
                      </div>
                      {filteredDms.length === 0 ? (
                        <div className={styles.emptyState}>
                          {searchQuery
                            ? "No matches"
                            : simple
                              ? "No chats yet"
                              : "No chats yet. Tap the compose icon above to start one."}
                        </div>
                      ) : (
                        filteredDms.map(renderConversationRow)
                      )}
                      <div className={styles.stickyHeader}>
                        <span>Groups</span>
                        <button
                          type="button"
                          className={styles.stickyHeaderBtn}
                          aria-label="New group"
                          onClick={() => setGroupModalOpen(true)}
                        >
                          <Plus size={16} />
                        </button>
                      </div>
                      {filteredGroups.length === 0 ? (
                        <button
                          type="button"
                          className={styles.createRoomRow}
                          onClick={() => setGroupModalOpen(true)}
                        >
                          <Plus size={16} aria-hidden="true" />
                          <span>{searchQuery ? "No matching groups" : "Start a study group"}</span>
                        </button>
                      ) : (
                        filteredGroups.map(renderConversationRow)
                      )}
                    </>
                  )}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="tab-friends"
                className={styles.tabBody}
                variants={tabContentVariants}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                {/* Friends Filter Chips */}
                <div className={styles.chipsRow} data-simple-hide data-horizontal-scroll="true">
                  <button
                    type="button"
                    className={`${styles.chip} ${
                      friendFilter === "ALL" ? styles.chipActive : ""
                    }`}
                    onClick={() => setFriendFilter("ALL")}
                  >
                    All ({friends.length})
                  </button>
                  <button
                    type="button"
                    className={`${styles.chip} ${
                      friendFilter === "STUDYING" ? styles.chipActive : ""
                    }`}
                    onClick={() => setFriendFilter("STUDYING")}
                  >
                    Studying ({studyingFriends.length})
                  </button>
                  <button
                    type="button"
                    className={`${styles.chip} ${
                      friendFilter === "ONLINE" ? styles.chipActive : ""
                    }`}
                    onClick={() => setFriendFilter("ONLINE")}
                  >
                    Online ({friends.filter((f) => f.isOnline || f.isStudying).length})
                  </button>
                </div>

                <div className={styles.scrollFeed}>
                  {filteredFriends.length === 0 ? (
                    <div className={styles.emptyState}>
                      {searchQuery
                        ? "No matches"
                        : simple
                          ? "No friends yet"
                          : "No friends in this filter yet."}
                    </div>
                  ) : (
                    filteredFriends.map((friend) => {
                      const liveSec = getLiveFriendSeconds(friend, nowMs);
                      const isInvited = invitedFriendIds.includes(friend.id);
                      const isInviting = invitingFriendId === friend.id;
                      return (
                        <div key={friend.id} className={styles.friendRow}>
                          <button
                            type="button"
                            className={styles.friendIdentity}
                            onClick={() => openProfile(friend.username)}
                          >
                            <DecoratedAvatar
                              avatarUrl={friend.avatarUrl}
                              name={friend.name}
                              username={friend.username}
                              size={42}
                              style={extractProfileStyle(friend.characterConfig)}
                              presence={
                                friend.isStudying
                                  ? "studying"
                                  : friend.isOnline
                                    ? "online"
                                    : "offline"
                              }
                              compact
                            />
                            <div className={styles.dmMeta}>
                              <span className={styles.dmName}>
                                {friend.name || friend.username}
                              </span>
                              <span className={styles.dmPreview} data-simple-hide>
                                {friend.isStudying
                                  ? `Studying · ${formatStudyHHMMSS(liveSec)}`
                                  : friend.isOnline
                                    ? `Online · ${formatStudyHHMMSS(liveSec)} today`
                                    : `@${friend.username}`}
                              </span>
                            </div>
                          </button>

                          <div className={styles.friendActions}>
                            <button
                              type="button"
                              className={styles.friendActionBtn}
                              aria-label={`Message ${friend.name || friend.username}`}
                              onClick={() => void startDmWithFriend(friend.id)}
                            >
                              <MessageSquare size={14} />
                              <span>Message</span>
                            </button>
                            <button
                              type="button"
                              className={`${styles.friendActionBtn} ${styles.friendActionBtnPrimary}`}
                              data-simple-hide
                              disabled={isInviting || isInvited}
                              aria-label={`Invite ${friend.name || friend.username} to study`}
                              onClick={() => void handleInviteFriend(friend.id)}
                            >
                              {isInvited ? <Check size={14} /> : <Sparkles size={14} />}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}
            </AnimatePresence>
          </motion.div>
        ) : (
          <motion.div
            key={`browse-server-${activeServer.id}`}
            className={styles.browsePaneInner}
            initial={{ opacity: 0, y: 6 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf },
            }}
            exit={{
              opacity: 0,
              y: -4,
              transition: { duration: MOTION_DURATION.micro, ease: "easeIn" },
            }}
          >
            {/* Server Banner / Header */}
            <header
              className={styles.serverBanner}
              style={{
                background: activeServer.accentHex
                  ? `linear-gradient(135deg, color-mix(in oklab, ${activeServer.accentHex} 28%, var(--sr-raised)), var(--sr-plane))`
                  : `linear-gradient(135deg, var(--sr-accent-wash), var(--sr-plane))`,
              }}
            >
              <button
                type="button"
                className={styles.serverBannerInfo}
                onClick={() => setServerActionsOpen(true)}
                aria-label={`${activeServer.name} server options`}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  textAlign: "left",
                  cursor: "pointer",
                  flex: 1,
                }}
              >
                <h1 className={styles.serverName} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  {activeServer.isOfficial || activeServer.icon === "sylf" ? (
                    <SylfMark size={18} />
                  ) : activeServer.icon ? (
                    <span>{activeServer.icon}</span>
                  ) : null}
                  <span className="truncate">{activeServer.name}</span>
                  {activeServer.isOfficial && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: "0.06em",
                        textTransform: "uppercase",
                        padding: "2px 6px",
                        borderRadius: 999,
                        background: "var(--sr-accent-wash)",
                        border: "1px solid var(--sr-accent-line)",
                        color: "var(--sr-accent-ink)",
                        flexShrink: 0,
                      }}
                    >
                      Official
                    </span>
                  )}
                </h1>
                <span className={styles.serverMeta}>
                  {(() => {
                    const memberCount = activeServer.memberCount ?? friends.length + 1;
                    const onlineCount =
                      activeServer.onlineCount ??
                      friends.filter((f) => f.isOnline || f.isStudying).length + 1;
                    return (
                      <>
                        <span>
                          {memberCount} {memberCount === 1 ? "Member" : "Members"}
                        </span>
                        <span aria-hidden="true" className={styles.metaDot}>
                          ·
                        </span>
                        <span>{onlineCount} Online</span>
                        {!activeServer.isOfficial && studyingFriends.length > 0 && (
                          <>
                            <span aria-hidden="true" className={styles.metaDot}>
                              ·
                            </span>
                            <span>{studyingFriends.length} Studying</span>
                          </>
                        )}
                      </>
                    );
                  })()}
                </span>
              </button>

              <button
                type="button"
                className={styles.iconBtn}
                aria-label="Server actions"
                onClick={() => setServerActionsOpen(true)}
              >
                <MoreVertical size={19} />
              </button>
            </header>

            {/* Server Quick Action Bar */}
            <div className={styles.serverActionBar}>
              <button
                type="button"
                className={styles.serverSearchBtn}
                onClick={() => setQuickSearchOpen(true)}
              >
                <Search size={15} />
                <span>Search</span>
              </button>
              <button
                type="button"
                className={styles.serverPillBtn}
                aria-label="Invite to server"
                onClick={() =>
                  setActiveModal({ kind: "invite", serverId: activeServer.id })
                }
              >
                <UserPlus size={15} />
                <span>Invite</span>
              </button>
              {activeServer.isOfficial ? (
                <button
                  type="button"
                  className={styles.serverPillBtn}
                  onClick={() => setServerActionsOpen(true)}
                  aria-label="Leave or manage Sylf server"
                >
                  <LogOut size={15} />
                  <span>Leave</span>
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.serverPillBtn}
                  onClick={() => void handleCreateChannel(activeServer.id)}
                >
                  <Plus size={15} />
                  <span>Channel</span>
                </button>
              )}
            </div>

            {/* Collapsible Categories & Channels */}
            <div className={styles.scrollFeed}>
              {studyError && (
                <p className={styles.studyError} role="alert">
                  {studyError}
                </p>
              )}
              {activeServer.categories.map((cat) => (
                <div key={cat.id} className={styles.categorySection}>
                  <div className={styles.categoryHeader}>
                    <button
                      type="button"
                      className={styles.categoryToggle}
                      onClick={() =>
                        toggleServerCategoryCollapsed(activeServer.id, cat.id)
                      }
                    >
                      <motion.span
                        animate={{ rotate: cat.collapsed ? -90 : 0 }}
                        transition={MOTION_SPRING.snappy}
                        style={{ display: "inline-flex" }}
                      >
                        <ChevronDown size={13} />
                      </motion.span>
                      <span>{cat.name}</span>
                    </button>
                    {!activeServer.isOfficial &&
                      (isStudyCategory(cat) ? (
                        canManage && (
                          <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={`New study room in ${cat.name}`}
                            onClick={() => setCreateRoomFor({ categoryId: cat.id })}
                          >
                            <Plus size={16} />
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          className={styles.iconBtn}
                          aria-label={`Add channel to ${cat.name}`}
                          onClick={() => void handleCreateChannel(activeServer.id, cat.id)}
                        >
                          <Plus size={16} />
                        </button>
                      ))}
                  </div>

                  <AnimatePresence initial={false}>
                    {!cat.collapsed && (
                      <motion.div
                        key={`cat-channels-${cat.id}`}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{
                          height: "auto",
                          opacity: 1,
                          transition: {
                            duration: MOTION_DURATION.fast,
                            ease: MOTION_EASE.sylf,
                          },
                        }}
                        exit={{
                          height: 0,
                          opacity: 0,
                          transition: {
                            duration: MOTION_DURATION.micro,
                            ease: "easeIn",
                          },
                        }}
                        style={{ overflow: "hidden" }}
                      >
                        {cat.channels.map((ch) => {
                          const isChannelActive =
                            activeView.kind === "server" &&
                            activeView.serverId === activeServer.id &&
                            activeView.channelId === ch.id;
                          const msgs = activeServer.messages[ch.id] ?? [];
                          const lastMsg = msgs[msgs.length - 1];
                          if (isStudyRoomChannel(ch)) {
                            const scope = {
                              kind: "server" as const,
                              serverId: activeServer.id,
                              channelId: ch.id,
                            };
                            const key = studyRoomScopeKey(scope);
                            const room = serverOccupancy.get(key);
                            const count = room?.count ?? 0;
                            return (
                              <div key={ch.id} className={styles.studyRoom}>
                                <div className={styles.studyRoomHead}>
                                  <button
                                    type="button"
                                    className={`${styles.channelRow} ${styles.studyRoomBtn} ${
                                      isChannelActive ? styles.channelRowActive : ""
                                    }`}
                                    onClick={() => openServerChannelView(activeServer.id, ch.id)}
                                  >
                                    <ChannelIcon channel={{ kind: "focus", icon: ch.icon ?? "focus" }} size={17} />
                                    <div className={styles.channelTextWrap}>
                                      <span className={styles.channelName}>{ch.name}</span>
                                      <span className={styles.channelTopic}>
                                        {count > 0 ? `${count} studying` : "Empty · tap to open"}
                                      </span>
                                    </div>
                                  </button>
                                  <span className={styles.rowJoin}>
                                    <StudyTogetherButton
                                      variant="icon"
                                      count={count}
                                      loading={studyPendingKey === key}
                                      onClick={() => void startStudy(scope)}
                                    />
                                  </span>
                                </div>
                                {room && count > 0 && (
                                  <div className={styles.studyRoomOccupants}>
                                    <RoomOccupantsRow occupants={room.occupants} total={room.count} max={6} />
                                  </div>
                                )}
                              </div>
                            );
                          }
                          return (
                            <button
                              key={ch.id}
                              type="button"
                              className={`${styles.channelRow} ${
                                isChannelActive ? styles.channelRowActive : ""
                              }`}
                              onClick={() =>
                                openServerChannelView(activeServer.id, ch.id)
                              }
                            >
                              <ChannelIcon channel={ch} size={17} />
                              <div className={styles.channelTextWrap}>
                                <span className={styles.channelName}>{ch.name}</span>
                                {(ch.topic || lastMsg) && (
                                  <span className={styles.channelTopic}>
                                    {lastMsg
                                      ? `${lastMsg.authorName}: ${lastMsg.content}`
                                      : ch.topic}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ))}
              {canManage && !activeServer.categories.some((c) => c.channels.some(isStudyRoomChannel)) && (
                <button
                  type="button"
                  className={styles.createRoomRow}
                  onClick={() => setCreateRoomFor({ categoryId: null })}
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>Create a study room</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </section>

      {groupModalOpen && (
        <NewMessageModal
          open
          initialTab="group"
          friends={friends}
          onClose={() => setGroupModalOpen(false)}
          onStartDm={async (friendId) => (await startDmWithFriend(friendId)) !== null}
          onCreateGroup={async (input: CreateGroupInput) =>
            (await createGroupConversation({
              name: input.name,
              memberIds: input.memberIds,
              avatarUrl: input.avatarUrl ?? undefined,
            })) !== null
          }
        />
      )}
      {createRoomFor && activeServer && (
        <CreateStudyRoomModal
          server={activeServer}
          categoryId={createRoomFor.categoryId}
          onClose={() => setCreateRoomFor(null)}
        />
      )}

      {/* ─── Self Status Popover Sheet ───────────────────────────────────── */}
      <AnimatePresence>
      {statusSheetOpen && (
        <>
          <motion.div
            key="status-backdrop"
            aria-hidden="true"
            className={styles.sheetBackdrop}
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={() => setStatusSheetOpen(false)}
          />
          <motion.div
            key="status-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Set presence status"
            className={styles.bottomSheet}
            variants={bottomSheetVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <div className={styles.sheetHandle} />
            <h2 className={styles.sheetTitle}>Your Status</h2>
            <div className={styles.searchInputWrap}>
              <input
                type="text"
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value)}
                placeholder="Set a custom status..."
                className={styles.searchInput}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    updateProfileCard({ customStatusText: statusDraft.trim() });
                    setStatusSheetOpen(false);
                  }
                }}
              />
              {statusDraft !== profileCard.customStatusText && (
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() => {
                    updateProfileCard({ customStatusText: statusDraft.trim() });
                    setStatusSheetOpen(false);
                  }}
                >
                  Save
                </button>
              )}
            </div>
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={styles.sheetItem}
                onClick={() => {
                  updateProfileCard({
                    status: opt.id,
                    customStatusText: statusDraft.trim(),
                  });
                  setStatusSheetOpen(false);
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    background: opt.color,
                    flexShrink: 0,
                  }}
                />
                <span style={{ flex: 1 }}>{opt.label}</span>
                {profileCard.status === opt.id && (
                  <Check size={16} style={{ color: "var(--sr-accent-ink)" }} />
                )}
              </button>
            ))}
          </motion.div>
        </>
      )}
      </AnimatePresence>

      {/* ─── Server Actions Sheet ────────────────────────────────────────── */}
      <AnimatePresence>
      {serverActionsOpen && activeServer && (
        <>
          <motion.div
            key="server-actions-backdrop"
            aria-hidden="true"
            className={styles.sheetBackdrop}
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={() => setServerActionsOpen(false)}
          />
          <motion.div
            key="server-actions-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Server actions"
            className={styles.bottomSheet}
            variants={bottomSheetVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <div className={styles.sheetHandle} />
            <h2 className={styles.sheetTitle}>{activeServer.name}</h2>
            {activeServer.isOfficial && (
              <p
                style={{
                  margin: "-4px 0 8px",
                  fontSize: 12,
                  color: "var(--sr-ink-faint)",
                  textAlign: "center",
                }}
              >
                Official community server · Owner @{activeServer.ownerUsername ?? "d4rk"}
              </p>
            )}

            <button
              type="button"
              className={styles.sheetItem}
              onClick={() => {
                setServerActionsOpen(false);
                setActiveModal({ kind: "invite", serverId: activeServer.id });
              }}
            >
              <UserPlus size={16} />
              <span>Invite People</span>
            </button>

            {!activeServer.isOfficial && (
              <>
                <button
                  type="button"
                  className={styles.sheetItem}
                  onClick={() => {
                    setServerActionsOpen(false);
                    setActiveModal({ kind: "invite", serverId: activeServer.id });
                  }}
                >
                  <Code2 size={16} />
                  <span>Export Server Code</span>
                </button>

                <button
                  type="button"
                  className={styles.sheetItem}
                  onClick={() => {
                    setServerActionsOpen(false);
                    void handleCreateChannel(activeServer.id);
                  }}
                >
                  <Plus size={16} />
                  <span>Add Channel</span>
                </button>

                <button
                  type="button"
                  className={styles.sheetItem}
                  onClick={() => {
                    setServerActionsOpen(false);
                    handleCreateCategory(activeServer.id);
                  }}
                >
                  <FolderPlus size={16} />
                  <span>Add Category</span>
                </button>

                <button
                  type="button"
                  className={styles.sheetItem}
                  onClick={() => {
                    setServerActionsOpen(false);
                    setNicknameDraft(
                      (user ? activeServer.nicknames[user.id] : "") ?? ""
                    );
                    setNicknamePromptOpen(true);
                  }}
                >
                  <Pencil size={16} />
                  <span>Edit Nickname</span>
                </button>
              </>
            )}

            <button
              type="button"
              className={`${styles.sheetItem} ${styles.sheetItemDanger}`}
              onClick={() => {
                setServerActionsOpen(false);
                leaveOrDeleteServer(activeServer.id);
              }}
            >
              <LogOut size={16} />
              <span>
                {!activeServer.isOfficial && user && activeServer.ownerId === user.id
                  ? "Delete Server"
                  : activeServer.isOfficial
                    ? "Leave Sylf Server"
                    : "Leave Server"}
              </span>
            </button>
          </motion.div>
        </>
      )}
      </AnimatePresence>

      {/* ─── Edit Server Nickname Sheet ──────────────────────────────────── */}
      <AnimatePresence>
      {nicknamePromptOpen && activeServer && (
        <>
          <motion.div
            key="nickname-backdrop"
            aria-hidden="true"
            className={styles.sheetBackdrop}
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={() => setNicknamePromptOpen(false)}
          />
          <motion.div
            key="nickname-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Edit server nickname"
            className={styles.bottomSheet}
            variants={bottomSheetVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <div className={styles.sheetHandle} />
            <h2 className={styles.sheetTitle}>Edit Nickname in {activeServer.name}</h2>
            <div className={styles.searchInputWrap}>
              <input
                type="text"
                value={nicknameDraft}
                onChange={(e) => setNicknameDraft(e.target.value)}
                placeholder={user?.name || user?.username || "Server nickname"}
                className={styles.searchInput}
                autoFocus
              />
            </div>
            <button
              type="button"
              className={styles.sheetItem}
              style={{
                justifyContent: "center",
                background: "var(--sr-accent)",
                color: "var(--sr-accent-on)",
                borderColor: "var(--sr-accent-line)",
              }}
              onClick={() => {
                updateServerNickname(activeServer.id, nicknameDraft);
                setNicknamePromptOpen(false);
              }}
            >
              Save Nickname
            </button>
          </motion.div>
        </>
      )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
