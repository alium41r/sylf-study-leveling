"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Flame,
  Folder,
  FolderPlus,
  Gamepad2,
  Hash,
  LogOut,
  MoreHorizontal,
  Music,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  SquarePen,
  Timer,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Video,
  Volume2,
  X,
} from "lucide-react";
import type {
  ChatFolder,
  LocalePrefs,
  ServerChannel,
  SocialConversation,
  SocialFriend,
  SocialPrivacyLevelValue,
  SocialView,
  StudyServer,
} from "@/lib/social-rooms";
import { extractProfileStyle } from "@/lib/profile-style";
import { DecoratedAvatar } from "@/app/components/profile/ProfileVisuals";
import { PixelCrest } from "@/app/social/components/comms/CommsParts";
import styles from "./ChannelsStage.module.css";
import { useSuperSimple } from "@/app/components/super-simple";
import { StudyTogetherButton } from "@/app/social/components/study/StudyTogetherButton";
import { RoomOccupantsRow } from "@/app/social/components/study/RoomOccupantsRow";
import { useStudyRoomOccupancy } from "@/app/hooks/useStudyRoomOccupancy";
import { useStudyTogether } from "@/app/hooks/useStudyTogether";
import { studyRoomScopeKey, type StudyRoomOccupancy } from "@/lib/study-rooms/contracts";
import { useSocialRooms } from "./SocialRoomsContext";
import { NewMessageModal, type CreateGroupInput } from "./NewMessageModal";
import { CreateStudyRoomModal, isStudyRoomChannel } from "./CreateStudyRoomModal";

export interface ChannelsSidebarProps {
  compact?: boolean;
  activeView: SocialView;
  isPartyActive?: boolean;
  currentUserId: number | null;
  friends: SocialFriend[];
  pendingRequestCount?: number;
  conversations: SocialConversation[];
  folders: ChatFolder[];
  servers: StudyServer[];
  activeServer?: StudyServer | null;
  hasActiveParty?: boolean;
  isPartySessionLive?: boolean;
  partyPendingInvitesCount?: number;
  allowDirectMessages?: SocialPrivacyLevelValue | null;
  localePrefs?: LocalePrefs;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onSelectView: (view: SocialView) => void;
  onSelectFocusParty?: () => void;
  onOpenNewMessage: () => void;
  onOpenPrivacySettings: () => void;
  onNewFolder: () => void;
  onRenameFolder?: (folderId: string, newName: string) => void;
  onDeleteFolder?: (folderId: string) => void;
  onToggleFolderCollapsed?: (folderId: string) => void;
  onToggleConversationInFolder?: (folderId: string, conversationId: number) => void;
  onInviteServer?: (serverId: string) => void;
  onExportServerCode?: (serverId: string) => void;
  onCreateChannel?: (serverId: string, categoryId?: string) => void;
  onCreateCategory?: (serverId: string) => void;
  onOpenServerSettings?: (serverId: string) => void;
  onDeleteOrLeaveServer?: (serverId: string) => void;
  onToggleCategoryCollapsed?: (serverId: string, categoryId: string) => void;
  onBackToHome?: () => void;
}

export function ChannelIcon({
  channel,
  size = 15,
}: {
  channel: Pick<ServerChannel, "kind" | "icon">;
  size?: number;
}) {
  const key = (channel.icon ?? "").trim().toLowerCase();
  const props = { size, "aria-hidden": true as const, style: { flexShrink: 0 } };

  switch (key) {
    case "controller":
    case "gamepad":
    case "game":
      return <Gamepad2 {...props} />;
    case "book":
    case "books":
    case "study":
    case "notes":
      return <BookOpen {...props} />;
    case "mic":
    case "voice":
    case "audio":
    case "speaker":
      return <Volume2 {...props} />;
    case "focus":
    case "flame":
    case "fire":
      return <Flame {...props} />;
    case "timer":
    case "clock":
      return <Timer {...props} />;
    case "music":
    case "lofi":
      return <Music {...props} />;
    case "code":
    case "dev":
      return <Code2 {...props} />;
    case "sparkles":
    case "sparkle":
    case "ai":
      return <Sparkles {...props} />;
    case "trophy":
    case "quest":
      return <Trophy {...props} />;
    case "calendar":
    case "schedule":
      return <Calendar {...props} />;
    case "video":
    case "cam":
      return <Video {...props} />;
    default:
      if (channel.kind === "voice") return <Volume2 {...props} />;
      if (channel.kind === "focus") return <Flame {...props} />;
      return <Hash {...props} />;
  }
}

export function formatConversationTimestamp(
  iso: string | number | null | undefined,
  localePrefs?: LocalePrefs
): string {
  if (!iso) return "";
  const date = typeof iso === "number" ? new Date(iso) : new Date(iso);
  const time = date.getTime();
  if (!Number.isFinite(time)) return "";

  const now = Date.now();
  const diffMs = Math.max(0, now - time);
  const sameDay = new Date(now).toDateString() === date.toDateString();

  if (localePrefs?.compactTimestamps) {
    const mins = Math.floor(diffMs / 60_000);
    if (mins < 1) return "now";
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h`;
    return date.toLocaleDateString(localePrefs.language || undefined, {
      month: "short",
      day: "numeric",
    });
  }

  if (sameDay) {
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

function getAllowDmCopy(level: SocialPrivacyLevelValue | null | undefined): string {
  switch (level) {
    case "FRIENDS":
      return "Only friends can message you.";
    case "PUBLIC":
      return "Anyone on Sylf can message you.";
    case "PRIVATE":
      return "Nobody can message you.";
    case "GROUPS":
    default:
      return "Friends and anyone you share a server with can message you.";
  }
}

function getDmPartner(
  conv: SocialConversation,
  currentUserId: number | null
) {
  return (
    conv.participants.find((p) => p.id !== currentUserId) ??
    conv.participants[0] ??
    null
  );
}

export function ChannelsSidebar({
  compact = false,
  activeView,
  isPartyActive = false,
  currentUserId,
  friends,
  pendingRequestCount = 0,
  conversations,
  folders,
  servers,
  activeServer: activeServerProp,
  isPartySessionLive = false,
  partyPendingInvitesCount = 0,
  allowDirectMessages,
  localePrefs,
  searchQuery: searchQueryProp,
  onSearchChange,
  onSelectView,
  onSelectFocusParty,
  onOpenNewMessage,
  onOpenPrivacySettings,
  onNewFolder,
  onRenameFolder,
  onDeleteFolder,
  onToggleFolderCollapsed,
  onToggleConversationInFolder,
  onInviteServer,
  onExportServerCode,
  onCreateChannel,
  onCreateCategory,
  onOpenServerSettings,
  onDeleteOrLeaveServer,
  onToggleCategoryCollapsed,
  onBackToHome,
}: ChannelsSidebarProps) {
  const { simple } = useSuperSimple();
  const [localSearch, setLocalSearch] = useState("");
  const search = searchQueryProp ?? localSearch;
  const setSearch = (next: string) => {
    setLocalSearch(next);
    onSearchChange?.(next);
  };

  const [openMenu, setOpenMenu] = useState<
    | { kind: "folder"; id: string }
    | { kind: "conv"; id: number }
    | { kind: "server"; id: string }
    | null
  >(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [localCollapsedFolders, setLocalCollapsedFolders] = useState<Record<string, boolean>>({});
  const [localCollapsedCategories, setLocalCollapsedCategories] = useState<Record<string, boolean>>({});
  const sidebarRef = useRef<HTMLElement | null>(null);

  // Study together: live occupancy, one-tap join, and the modals this sidebar owns.
  const socialRooms = useSocialRooms();
  const { start: startStudy, pendingKey: studyPendingKey, error: studyError } = useStudyTogether();
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [createRoomFor, setCreateRoomFor] = useState<{ categoryId: string | null } | null>(null);

  const conversationIdsKey = conversations.map((c) => c.id).join(",");
  const occupancyServerId =
    activeView.kind === "server" && !compact ? activeView.serverId : null;
  const dmOccupancy = useStudyRoomOccupancy(
    occupancyServerId || conversations.length === 0
      ? null
      : { conversationIds: conversationIdsKey.split(",").map(Number) }
  ).rooms;
  const serverOccupancy = useStudyRoomOccupancy(
    occupancyServerId ? { serverId: occupancyServerId } : null
  ).rooms;

  const occupancyForConversation = (conv: SocialConversation): StudyRoomOccupancy | undefined =>
    dmOccupancy.get(
      studyRoomScopeKey({ kind: conv.isGroup ? "group" : "dm", conversationId: conv.id })
    );

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: PointerEvent) => {
      if (sidebarRef.current && !sidebarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    window.addEventListener("pointerdown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("pointerdown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [openMenu]);

  const friendById = useMemo(() => new Map(friends.map((f) => [f.id, f])), [friends]);

  const resolvedServer = useMemo(() => {
    if (activeServerProp) return activeServerProp;
    if (activeView.kind === "server") {
      return servers.find((s) => s.id === activeView.serverId) ?? null;
    }
    return null;
  }, [activeServerProp, activeView, servers]);

  const isServerMode = activeView.kind === "server" && Boolean(resolvedServer);

  const normalizedQuery = search.trim().toLowerCase();

  const matchesSearch = (conv: SocialConversation) => {
    if (!normalizedQuery) return true;
    const partner = getDmPartner(conv, currentUserId);
    const label = conv.isGroup
      ? conv.name
      : partner?.name || partner?.username || conv.name;
    const snippet = conv.lastMessage?.content ?? "";
    return (
      label.toLowerCase().includes(normalizedQuery) ||
      (partner?.username ?? "").toLowerCase().includes(normalizedQuery) ||
      snippet.toLowerCase().includes(normalizedQuery)
    );
  };

  const dms = useMemo(
    () => conversations.filter((c) => !c.isGroup && matchesSearch(c)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [conversations, normalizedQuery, currentUserId]
  );

  const groups = useMemo(
    () => conversations.filter((c) => c.isGroup && matchesSearch(c)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [conversations, normalizedQuery, currentUserId]
  );

  const conversationById = useMemo(
    () => new Map(conversations.map((c) => [c.id, c])),
    [conversations]
  );

  const folderedConvIds = useMemo(() => {
    const set = new Set<number>();
    for (const f of folders) {
      for (const cid of f.conversationIds) set.add(cid);
    }
    return set;
  }, [folders]);

  const unfolderedDms = useMemo(
    () => (simple ? dms : dms.filter((c) => !folderedConvIds.has(c.id))),
    [dms, folderedConvIds, simple]
  );

  const renderConversationRow = (conv: SocialConversation, inFolder = false) => {
    const isActive =
      !isPartyActive &&
      activeView.kind === "dm" &&
      activeView.conversationId === conv.id;
    const partner = !conv.isGroup ? getDmPartner(conv, currentUserId) : null;
    const friend = partner ? friendById.get(partner.id) : undefined;
    const displayName = conv.isGroup
      ? conv.name || "Study group"
      : partner?.name || partner?.username || conv.name || "Scholar";
    const isOnline = Boolean(friend?.isOnline ?? partner?.isOnline);
    const isStudying = Boolean(friend?.isStudying);
    const snippet = conv.lastMessage?.content
      ? conv.lastMessage.content
      : conv.isGroup
        ? `${conv.participants.length} members`
        : partner?.username
          ? `@${partner.username}`
          : "No messages yet";
    const stamp = formatConversationTimestamp(
      conv.lastMessage?.createdAt ?? conv.updatedAt,
      localePrefs
    );
    const menuOpen = openMenu?.kind === "conv" && openMenu.id === conv.id;
    const room = occupancyForConversation(conv);
    const studyingCount = room?.count ?? 0;
    const roomLive = studyingCount > 0;
    const scope = { kind: conv.isGroup ? ("group" as const) : ("dm" as const), conversationId: conv.id };

    return (
      <div
        key={inFolder ? `fld-conv-${conv.id}` : `conv-${conv.id}`}
        className={`${styles.dmRowWrap} ${isActive ? styles.dmRowWrapActive : ""}`}
      >
        <button
          type="button"
          onClick={() => onSelectView({ kind: "dm", conversationId: conv.id })}
          className={styles.dmRowBtn}
          aria-current={isActive ? "page" : undefined}
        >
          {isActive && <span className={styles.aloftMarker} aria-hidden="true" />}

          <span className={styles.avatarWrap}>
            {conv.isGroup ? (
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: "var(--aloft-radius-sm, 8px)",
                  overflow: "hidden",
                  display: "inline-flex",
                }}
              >
                <PixelCrest seed={conv.name || String(conv.id)} size={30} />
              </span>
            ) : (
              <DecoratedAvatar
                avatarUrl={partner?.avatarUrl ?? conv.avatarUrl}
                name={displayName}
                username={partner?.username}
                size={30}
                style={extractProfileStyle(
                  friend?.characterConfig ?? partner?.characterConfig
                )}
                presence={
                  isStudying ? "studying" : isOnline ? "online" : "offline"
                }
                compact
                fallbackClassName={styles.avatarFallback}
              />
            )}
          </span>

          <span className={styles.dmMeta}>
            <span className={styles.dmTopLine}>
              <span className={styles.dmName}>{displayName}</span>
              {stamp && !simple && (
                <span className={`${styles.dmStamp} ${styles.instrumentReadout}`}>
                  {stamp}
                </span>
              )}
            </span>

            <span className={styles.dmBottomLine}>
              {roomLive ? (
                <span className={styles.studyingChip} data-testid="conv-study-live">
                  <span className={styles.liveDot} aria-hidden="true" />
                  {conv.isGroup ? `${studyingCount} studying` : "Studying together"}
                  {conv.isGroup && room && (
                    <RoomOccupantsRow occupants={room.occupants} total={room.count} max={3} variant="stack" size={14} />
                  )}
                </span>
              ) : (
                isStudying && (
                  <span className={styles.studyingChip}>
                    <span className={styles.liveDot} aria-hidden="true" />
                    Studying
                  </span>
                )
              )}
              {!simple && <span className={styles.dmSnippet}>{snippet}</span>}
              {conv.hasUnread && (
                <span className={styles.unreadPip} aria-label="Unread messages" />
              )}
            </span>
          </span>
        </button>

        {!simple && (
          <span
            className={`${styles.rowJoin} ${roomLive ? styles.rowJoinLive : ""}`}
            data-study-join
          >
            <StudyTogetherButton
              variant="icon"
              count={studyingCount}
              loading={studyPendingKey === studyRoomScopeKey(scope)}
              onClick={() => void startStudy(scope)}
            />
          </span>
        )}

        {folders.length > 0 && onToggleConversationInFolder && (
          <button
            type="button"
            className={styles.rowMenuTrigger}
            aria-label={`Folder options for ${displayName}`}
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenu(menuOpen ? null : { kind: "conv", id: conv.id });
            }}
          >
            <MoreHorizontal size={14} />
          </button>
        )}

        {menuOpen && onToggleConversationInFolder && (
          <div className={styles.tuckedMenu} role="menu">
            <div
              style={{
                padding: "4px 10px",
                fontSize: 11,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                color: "var(--aloft-ink-faint, var(--text-muted))",
              }}
            >
              Assign to folder
            </div>
            {folders.map((folder) => {
              const assigned = folder.conversationIds.includes(conv.id);
              return (
                <button
                  key={folder.id}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={assigned}
                  className={styles.menuItem}
                  onClick={() => {
                    onToggleConversationInFolder(folder.id, conv.id);
                    setOpenMenu(null);
                  }}
                >
                  <span className="truncate">{folder.name}</span>
                  {assigned && (
                    <Check
                      size={14}
                      style={{ color: "var(--aloft-accent-ink, var(--accent-text-light))" }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // ─── Compact / Chat-only 56px Rail ─────────────────────────────────
  if (compact) {
    if (isServerMode && resolvedServer) {
      const allChannels = resolvedServer.categories.flatMap((c) => c.channels);
      return (
        <aside
          ref={sidebarRef}
          className={styles.sidebarCompact}
          aria-label={`${resolvedServer.name} channels`}
        >
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className={styles.compactBtn}
              title="Back to Messages"
              aria-label="Back to Messages"
            >
              <ArrowLeft size={17} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onInviteServer?.(resolvedServer.id)}
            className={styles.compactBtn}
            title={`${resolvedServer.name} — Invite`}
            aria-label={`${resolvedServer.name} — Invite`}
          >
            <span
              className={styles.voiceTitle}
              style={{ fontSize: 15, color: resolvedServer.accentHex ?? "var(--aloft-accent-ink, var(--accent-text-light))" }}
            >
              {resolvedServer.icon || resolvedServer.name.charAt(0).toUpperCase()}
            </span>
          </button>
          <span className={styles.compactDivider} aria-hidden="true" />
          {allChannels.map((ch) => {
            const active =
              activeView.kind === "server" &&
              activeView.serverId === resolvedServer.id &&
              activeView.channelId === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() =>
                  onSelectView({
                    kind: "server",
                    serverId: resolvedServer.id,
                    channelId: ch.id,
                  })
                }
                className={`${styles.compactBtn} ${active ? styles.compactBtnActive : ""}`}
                title={`#${ch.name}`}
                aria-label={`#${ch.name}`}
                aria-current={active ? "page" : undefined}
              >
                {active && <span className={styles.aloftMarker} aria-hidden="true" />}
                <ChannelIcon channel={ch} size={17} />
              </button>
            );
          })}
          {onCreateChannel && (
            <button
              type="button"
              onClick={() =>
                onCreateChannel(resolvedServer.id, resolvedServer.categories[0]?.id)
              }
              className={styles.compactBtn}
              data-simple-hide
              title="Create channel"
              aria-label="Create channel"
            >
              <Plus size={16} />
            </button>
          )}
        </aside>
      );
    }

    return (
      <aside
        ref={sidebarRef}
        className={styles.sidebarCompact}
        aria-label="Messages compact navigation"
      >
        <button
          type="button"
          onClick={onOpenNewMessage}
          className={styles.compactBtn}
          title="New message"
          aria-label="New message"
        >
          <SquarePen size={17} />
        </button>

        <button
          type="button"
          onClick={() => onSelectView({ kind: "friends" })}
          className={`${styles.compactBtn} ${
            !isPartyActive && activeView.kind === "friends" ? styles.compactBtnActive : ""
          }`}
          title={
            pendingRequestCount > 0
              ? `Your people (${pendingRequestCount} pending)`
              : "Your people"
          }
          aria-label="Your people"
          aria-current={!isPartyActive && activeView.kind === "friends" ? "page" : undefined}
        >
          {!isPartyActive && activeView.kind === "friends" && (
            <span className={styles.aloftMarker} aria-hidden="true" />
          )}
          <Users size={17} />
          {pendingRequestCount > 0 && (
            <span className={`${styles.compactBadge} ${styles.instrumentReadout}`}>
              {pendingRequestCount > 9 ? "9+" : pendingRequestCount}
            </span>
          )}
        </button>

        {onSelectFocusParty && (
          <button
            type="button"
            onClick={onSelectFocusParty}
            className={`${styles.compactBtn} ${isPartyActive ? styles.compactBtnActive : ""}`}
            title="Focus Room"
            aria-label="Focus Room"
            aria-current={isPartyActive ? "page" : undefined}
          >
            {isPartyActive && <span className={styles.aloftMarker} aria-hidden="true" />}
            <Flame size={17} />
            {isPartySessionLive && (
              <span
                className={styles.compactDot}
                style={{ background: "var(--aloft-positive-mark, var(--accent-green))" }}
              />
            )}
          </button>
        )}

        {folders.length > 0 && <span className={styles.compactDivider} aria-hidden="true" />}

        {folders.map((folder) => {
          const unreadInside = folder.conversationIds.some(
            (cid) => conversationById.get(cid)?.hasUnread
          );
          return (
            <button
              key={folder.id}
              type="button"
              onClick={() => {
                const firstId = folder.conversationIds[0];
                if (firstId) onSelectView({ kind: "dm", conversationId: firstId });
              }}
              className={styles.compactBtn}
              title={folder.name}
              aria-label={`Folder: ${folder.name}`}
            >
              <Folder
                size={16}
                style={folder.color ? { color: folder.color } : undefined}
              />
              {unreadInside && <span className={styles.compactDot} />}
            </button>
          );
        })}

        {conversations.length > 0 && <span className={styles.compactDivider} aria-hidden="true" />}

        {conversations.map((conv) => {
          const active =
            !isPartyActive &&
            activeView.kind === "dm" &&
            activeView.conversationId === conv.id;
          const partner = !conv.isGroup ? getDmPartner(conv, currentUserId) : null;
          const partnerFriend = partner ? friendById.get(partner.id) : undefined;
          const partnerOnline = Boolean(partnerFriend?.isOnline ?? partner?.isOnline);
          const partnerStudying = Boolean(partnerFriend?.isStudying);
          const displayName = conv.isGroup
            ? conv.name || "Study group"
            : partner?.name || partner?.username || conv.name || "Scholar";
          return (
            <button
              key={conv.id}
              type="button"
              onClick={() => onSelectView({ kind: "dm", conversationId: conv.id })}
              className={`${styles.compactBtn} ${active ? styles.compactBtnActive : ""}`}
              title={displayName}
              aria-label={displayName}
              aria-current={active ? "page" : undefined}
            >
              {active && <span className={styles.aloftMarker} aria-hidden="true" />}
              {conv.isGroup ? (
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "var(--aloft-radius-sm, 7px)",
                    overflow: "hidden",
                    display: "inline-flex",
                  }}
                >
                  <PixelCrest seed={conv.name || String(conv.id)} size={28} />
                </span>
              ) : (
                <DecoratedAvatar
                  avatarUrl={partner?.avatarUrl ?? conv.avatarUrl}
                  name={displayName}
                  username={partner?.username}
                  size={28}
                  style={extractProfileStyle(
                    partnerFriend?.characterConfig ?? partner?.characterConfig
                  )}
                  presence={
                    partnerStudying
                      ? "studying"
                      : partnerOnline
                        ? "online"
                        : "offline"
                  }
                  compact
                  fallbackClassName={styles.avatarFallback}
                />
              )}
              {conv.hasUnread && <span className={styles.compactDot} />}
            </button>
          );
        })}
      </aside>
    );
  }

  // ─── Server Mode Sidebar ───────────────────────────────────────────
  if (isServerMode && resolvedServer) {
    const isOwner = currentUserId !== null && resolvedServer.ownerId === currentUserId;
    const canManage =
      !resolvedServer.isOfficial && socialRooms.canManageServer(resolvedServer.id);
    const hasStudyRooms = resolvedServer.categories.some((c) => c.channels.some(isStudyRoomChannel));
    const serverMenuOpen =
      openMenu?.kind === "server" && openMenu.id === resolvedServer.id;

    return (
      <aside
        ref={sidebarRef}
        className={`${styles.sidebar} ${styles.interfaceText}`}
        aria-label={`${resolvedServer.name} navigation`}
      >
        <div className={styles.serverHeaderWrap}>
          <button
            type="button"
            onClick={() =>
              setOpenMenu(
                serverMenuOpen ? null : { kind: "server", id: resolvedServer.id }
              )
            }
            className={styles.serverHeaderBtn}
            aria-expanded={serverMenuOpen}
          >
            <span className="flex items-center gap-2 min-w-0">
              {resolvedServer.icon && (
                <span aria-hidden="true" style={{ fontSize: 15 }}>
                  {resolvedServer.icon}
                </span>
              )}
              <span className={`${styles.voiceTitle} truncate`} style={{ fontSize: 15 }}>
                {resolvedServer.name}
              </span>
            </span>
            <ChevronDown size={15} style={{ flexShrink: 0 }} />
          </button>

          {serverMenuOpen && (
            <div className={`${styles.tuckedMenu} ${styles.tuckedMenuLeft}`} role="menu">
              {onBackToHome && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={() => {
                      setOpenMenu(null);
                      onBackToHome();
                    }}
                  >
                    <span>Back to Messages</span>
                    <ArrowLeft size={14} />
                  </button>
                  <div className={styles.menuDivider} />
                </>
              )}
              {onInviteServer && (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setOpenMenu(null);
                    onInviteServer(resolvedServer.id);
                  }}
                >
                  <span>Invite people</span>
                  <UserPlus size={14} />
                </button>
              )}
              {onExportServerCode && !resolvedServer.isOfficial && (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setOpenMenu(null);
                    onExportServerCode(resolvedServer.id);
                  }}
                >
                  <span>Export as code</span>
                  <Copy size={14} />
                </button>
              )}
              {onCreateChannel && !resolvedServer.isOfficial && (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setOpenMenu(null);
                    onCreateChannel(resolvedServer.id, resolvedServer.categories[0]?.id);
                  }}
                >
                  <span>Create channel</span>
                  <Plus size={14} />
                </button>
              )}
              {onCreateCategory && !resolvedServer.isOfficial && (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setOpenMenu(null);
                    onCreateCategory(resolvedServer.id);
                  }}
                >
                  <span>Create category</span>
                  <FolderPlus size={14} />
                </button>
              )}
              {onOpenServerSettings && (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenServerSettings(resolvedServer.id);
                  }}
                >
                  <span>Room settings</span>
                  <Settings size={14} />
                </button>
              )}
              {onDeleteOrLeaveServer && (
                <>
                  <div className={styles.menuDivider} />
                  <button
                    type="button"
                    role="menuitem"
                    className={`${styles.menuItem} ${styles.menuItemDanger}`}
                    onClick={() => {
                      setOpenMenu(null);
                      onDeleteOrLeaveServer(resolvedServer.id);
                    }}
                  >
                    <span>
                      {isOwner && !resolvedServer.isOfficial ? "Delete server" : "Leave server"}
                    </span>
                    {isOwner && !resolvedServer.isOfficial ? (
                      <Trash2 size={14} />
                    ) : (
                      <LogOut size={14} />
                    )}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className={styles.sidebarScroll}>
          {resolvedServer.categories.map((cat) => {
            const isCollapsed =
              localCollapsedCategories[cat.id] ?? Boolean(cat.collapsed);
            const isStudyCategory =
              cat.name.trim().toLowerCase() === "study rooms" ||
              (cat.channels.length > 0 && cat.channels.every(isStudyRoomChannel));
            return (
              <div key={cat.id} className={styles.folderGroup}>
                <div className={styles.sectionHeader}>
                  <button
                    type="button"
                    className="flex items-center gap-1 min-w-0 bg-transparent border-0 p-0 text-inherit uppercase tracking-wider font-bold cursor-pointer"
                    onClick={() => {
                      if (onToggleCategoryCollapsed) {
                        onToggleCategoryCollapsed(resolvedServer.id, cat.id);
                      } else {
                        setLocalCollapsedCategories((prev) => ({
                          ...prev,
                          [cat.id]: !isCollapsed,
                        }));
                      }
                    }}
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    <span className="truncate">{cat.name}</span>
                  </button>

                  {isStudyCategory
                    ? canManage && (
                        <button
                          type="button"
                          className={styles.sectionPlusBtn}
                          title={`New study room in ${cat.name}`}
                          aria-label={`New study room in ${cat.name}`}
                          onClick={() => setCreateRoomFor({ categoryId: cat.id })}
                        >
                          <Plus size={13} />
                        </button>
                      )
                    : onCreateChannel && (
                        <button
                          type="button"
                          className={styles.sectionPlusBtn}
                          data-simple-hide
                          title={`Create channel in ${cat.name}`}
                          aria-label={`Create channel in ${cat.name}`}
                          onClick={() => onCreateChannel(resolvedServer.id, cat.id)}
                        >
                          <Plus size={13} />
                        </button>
                      )}
                </div>

                {!isCollapsed &&
                  cat.channels.map((ch) => {
                    const active =
                      activeView.kind === "server" &&
                      activeView.serverId === resolvedServer.id &&
                      activeView.channelId === ch.id;
                    if (isStudyRoomChannel(ch)) {
                      const scope = {
                        kind: "server" as const,
                        serverId: resolvedServer.id,
                        channelId: ch.id,
                      };
                      const key = studyRoomScopeKey(scope);
                      const room = serverOccupancy.get(key);
                      const count = room?.count ?? 0;
                      return (
                        <div key={ch.id} className={styles.studyRoom}>
                          <div className={`${styles.studyRoomHead} ${active ? styles.channelRowActive : ""}`}>
                            <button
                              type="button"
                              onClick={() =>
                                onSelectView({
                                  kind: "server",
                                  serverId: resolvedServer.id,
                                  channelId: ch.id,
                                })
                              }
                              className={`${styles.channelRow} ${styles.studyRoomBtn}`}
                              aria-current={active ? "page" : undefined}
                            >
                              {active && <span className={styles.aloftMarker} aria-hidden="true" />}
                              <ChannelIcon channel={{ kind: "focus", icon: ch.icon ?? "focus" }} size={15} />
                              <span className="truncate">{ch.name}</span>
                              {count > 0 && (
                                <span className={`${styles.studyRoomCount} ${styles.instrumentReadout}`}>
                                  <span className={styles.liveDot} aria-hidden="true" />
                                  {count} studying
                                </span>
                              )}
                            </button>
                            <span
                              className={`${styles.rowJoin} ${count > 0 ? styles.rowJoinLive : ""}`}
                              data-study-join
                            >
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
                        onClick={() =>
                          onSelectView({
                            kind: "server",
                            serverId: resolvedServer.id,
                            channelId: ch.id,
                          })
                        }
                        className={`${styles.channelRow} ${
                          active ? styles.channelRowActive : ""
                        }`}
                        aria-current={active ? "page" : undefined}
                      >
                        {active && <span className={styles.aloftMarker} aria-hidden="true" />}
                        <ChannelIcon channel={ch} size={15} />
                        <span className="truncate">{ch.name}</span>
                      </button>
                    );
                  })}
              </div>
            );
          })}

          {canManage && !hasStudyRooms && (
            <button
              type="button"
              className={styles.createRoomRow}
              onClick={() => setCreateRoomFor({ categoryId: null })}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Create a study room</span>
            </button>
          )}
          {studyError && (
            <p className={styles.studyError} role="alert">
              {studyError}
            </p>
          )}
        </div>

        {createRoomFor && (
          <CreateStudyRoomModal
            server={resolvedServer}
            categoryId={createRoomFor.categoryId}
            onClose={() => setCreateRoomFor(null)}
          />
        )}
      </aside>
    );
  }

  // ─── Home Mode Sidebar ─────────────────────────────────────────────
  const isPeopleActive = !isPartyActive && activeView.kind === "friends";

  return (
    <aside
      ref={sidebarRef}
      className={`${styles.sidebar} ${styles.interfaceText}`}
      aria-label="Messages and chats"
    >
      <div className={styles.sidebarHeader}>
        <h2 className={`${styles.sidebarHeading} ${styles.voiceTitle}`}>Messages</h2>
        <button
          type="button"
          onClick={onOpenNewMessage}
          className={styles.iconBtn}
          title="New message"
          aria-label="New message"
        >
          <SquarePen size={15} />
        </button>
      </div>

      <div className={styles.searchInsetWrap} data-simple-hide>
        <Search size={14} className={styles.searchInsetIcon} aria-hidden="true" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Find a chat"
          aria-label="Find a chat"
          className={styles.searchInset}
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className={styles.searchClearBtn}
            aria-label="Clear search"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className={styles.sidebarScroll}>
        <button
          type="button"
          onClick={() => onSelectView({ kind: "friends" })}
          className={`${styles.navRow} ${isPeopleActive ? styles.navRowActive : ""}`}
          aria-current={isPeopleActive ? "page" : undefined}
        >
          {isPeopleActive && <span className={styles.aloftMarker} aria-hidden="true" />}
          <Users size={16} aria-hidden="true" />
          <span className="flex-1 truncate">Your people</span>
          {pendingRequestCount > 0 && (
            <span className={`${styles.unreadBadge} ${styles.instrumentReadout}`}>
              {pendingRequestCount}
            </span>
          )}
        </button>

        {onSelectFocusParty && !simple && (
          <button
            type="button"
            onClick={onSelectFocusParty}
            className={`${styles.navRow} ${isPartyActive ? styles.navRowActive : ""}`}
            aria-current={isPartyActive ? "page" : undefined}
          >
            {isPartyActive && <span className={styles.aloftMarker} aria-hidden="true" />}
            <Flame size={16} aria-hidden="true" />
            <span className="flex-1 truncate">Focus Room</span>
            {partyPendingInvitesCount > 0 ? (
              <span className={`${styles.unreadBadge} ${styles.instrumentReadout}`}>
                {partyPendingInvitesCount}
              </span>
            ) : isPartySessionLive ? (
              <span className={styles.liveDot} aria-label="People in the room now" />
            ) : null}
          </button>
        )}

        {/* Folders */}
        <div className={styles.sectionHeader} data-simple-hide>
          <span>Folders</span>
          <button
            type="button"
            onClick={onNewFolder}
            className={styles.sectionPlusBtn}
            title="New folder"
            aria-label="New folder"
          >
            <Plus size={14} />
          </button>
        </div>

        {(simple ? [] : folders).map((folder) => {
          const isCollapsed =
            localCollapsedFolders[folder.id] ?? Boolean(folder.collapsed);
          const folderConvs = folder.conversationIds
            .map((cid) => conversationById.get(cid))
            .filter((c): c is SocialConversation => Boolean(c))
            .filter(matchesSearch);
          const unreadCount = folderConvs.filter((c) => c.hasUnread).length;
          const menuOpen = openMenu?.kind === "folder" && openMenu.id === folder.id;
          const isRenaming = renamingFolderId === folder.id;

          return (
            <div key={folder.id} className={styles.folderGroup}>
              <div className={styles.folderRow}>
                {isRenaming ? (
                  <form
                    className="flex items-center gap-1 flex-1 min-w-0"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = renameDraft.trim();
                      if (trimmed && onRenameFolder) {
                        onRenameFolder(folder.id, trimmed);
                      }
                      setRenamingFolderId(null);
                    }}
                  >
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      autoFocus
                      onBlur={() => setRenamingFolderId(null)}
                      className={styles.searchInset}
                      style={{ height: 26, padding: "0 8px", fontSize: 12 }}
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    className={styles.folderToggleBtn}
                    onClick={() => {
                      if (onToggleFolderCollapsed) {
                        onToggleFolderCollapsed(folder.id);
                      } else {
                        setLocalCollapsedFolders((prev) => ({
                          ...prev,
                          [folder.id]: !isCollapsed,
                        }));
                      }
                    }}
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    <Folder
                      size={14}
                      style={folder.color ? { color: folder.color } : undefined}
                    />
                    <span className="truncate flex-1">{folder.name}</span>
                    {isCollapsed && unreadCount > 0 && (
                      <span className={`${styles.unreadBadge} ${styles.instrumentReadout}`}>
                        {unreadCount}
                      </span>
                    )}
                  </button>
                )}

                {(onRenameFolder || onDeleteFolder) && !isRenaming && (
                  <button
                    type="button"
                    className={styles.rowMenuTrigger}
                    aria-label={`Folder menu for ${folder.name}`}
                    aria-expanded={menuOpen}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenu(menuOpen ? null : { kind: "folder", id: folder.id });
                    }}
                  >
                    <MoreHorizontal size={14} />
                  </button>
                )}

                {menuOpen && (
                  <div className={styles.tuckedMenu} role="menu">
                    {onRenameFolder && (
                      <button
                        type="button"
                        role="menuitem"
                        className={styles.menuItem}
                        onClick={() => {
                          setOpenMenu(null);
                          setRenameDraft(folder.name);
                          setRenamingFolderId(folder.id);
                        }}
                      >
                        <span>Rename folder</span>
                        <Pencil size={13} />
                      </button>
                    )}
                    {onDeleteFolder && (
                      <button
                        type="button"
                        role="menuitem"
                        className={`${styles.menuItem} ${styles.menuItemDanger}`}
                        onClick={() => {
                          setOpenMenu(null);
                          onDeleteFolder(folder.id);
                        }}
                      >
                        <span>Delete folder</span>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!isCollapsed && folderConvs.length > 0 && (
                <div className={styles.folderChildren}>
                  {folderConvs.map((c) => renderConversationRow(c, true))}
                </div>
              )}
            </div>
          );
        })}

        {/* Direct Messages */}
        <div className={styles.sectionHeader} data-simple-hide>
          <span>Direct messages</span>
        </div>

        {unfolderedDms.length === 0 ? (
          <p className={styles.emptySidebarCopy}>
            {normalizedQuery
              ? "No matching chats."
              : dms.length === 0
                ? simple
                  ? "No chats yet"
                  : "No chats yet. Start one with the pencil."
                : "All direct messages are organized in folders."}
          </p>
        ) : (
          unfolderedDms.map((dm) => renderConversationRow(dm, false))
        )}

        {/* Groups: private small groups, separate from servers */}
        <div className={styles.sectionHeader} data-simple-hide>
          <span>Groups</span>
          <button
            type="button"
            onClick={() => setGroupModalOpen(true)}
            className={styles.sectionPlusBtn}
            title="New group"
            aria-label="New group"
          >
            <Plus size={14} />
          </button>
        </div>
        {groups.length === 0 ? (
          <button
            type="button"
            className={styles.createRoomRow}
            data-simple-hide
            onClick={() => setGroupModalOpen(true)}
          >
            <Plus size={14} aria-hidden="true" />
            <span>{normalizedQuery ? "No matching groups" : "Start a study group"}</span>
          </button>
        ) : (
          groups.map((grp) => renderConversationRow(grp, false))
        )}
        {studyError && (
          <p className={styles.studyError} role="alert">
            {studyError}
          </p>
        )}
      </div>

      {/* Bottom inset Privacy box */}
      <div className={styles.privacyBox} data-simple-hide>
        <span>{getAllowDmCopy(allowDirectMessages)}</span>
        <button
          type="button"
          onClick={onOpenPrivacySettings}
          className={styles.privacyChangeBtn}
        >
          Change
        </button>
      </div>

      {groupModalOpen && (
        <NewMessageModal
          open
          initialTab="group"
          friends={friends}
          onClose={() => setGroupModalOpen(false)}
          onStartDm={async (friendId) => (await socialRooms.startDmWithFriend(friendId)) !== null}
          onCreateGroup={async (input: CreateGroupInput) =>
            (await socialRooms.createGroupConversation({
              name: input.name,
              memberIds: input.memberIds,
              avatarUrl: input.avatarUrl ?? undefined,
            })) !== null
          }
        />
      )}
    </aside>
  );
}
