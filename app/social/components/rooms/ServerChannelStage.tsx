"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_SPRING,
  backdropVariants,
  bottomSheetVariants,
} from "@/lib/motion";
import {
  ArrowDown,
  ArrowLeft,
  BarChart2,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  CornerUpLeft,
  Edit2,
  Pin,
  Plus,
  Search,
  SendHorizontal,
  SmilePlus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  SYLF_OWNER_ROLE_ID,
  isOfficialSylfOwnerUsername,
  type LocalePrefs,
  type ServerChannel,
  type ServerMessage,
  type ServerRole,
  type SocialFriend,
  type StudyServer,
} from "@/lib/social-rooms";
import { useSuperSimple } from "@/app/components/super-simple";
import { UserAvatar } from "@/app/components/UserAvatar";
import { StudyRoomLobby } from "@/app/social/components/study/StudyRoomLobby";
import {
  DeleteStudyRoomDialog,
  RenameStudyRoomDialog,
} from "@/app/social/components/study/StudyRoomManageDialogs";
import { useSocialRooms } from "./SocialRoomsContext";
import { markServerChannelRead } from "@/app/hooks/useSocialUnreadIndicator";
import {
  type PinnedMessageRecord,
  PINS_UPDATED_EVENT,
  readPinnedMessages,
  togglePinnedMessage,
  writePinnedMessages,
} from "@/app/social/components/MessageItem";
import { ChannelIcon } from "./ChannelsSidebar";
import styles from "./ChannelsStage.module.css";

export interface ServerChannelStageProps {
  server: StudyServer;
  channel: ServerChannel;
  currentUserId: number | null;
  currentUsername?: string | null;
  friends?: SocialFriend[];
  localePrefs?: LocalePrefs;
  sidePanelOpen?: boolean;
  /** Optional map of authorId -> role for role-colored name badges. */
  memberRoles?: Record<number, ServerRole | undefined>;
  /** Optional external reactions map: messageId -> { emoji -> userIds[] }. */
  reactionsByMessageId?: Record<string, Record<string, number[]>>;
  onBack?: () => void;
  onSendMessage: (
    serverId: string,
    channelId: string,
    content: string,
    replyToId?: string
  ) => void;
  onEditMessage?: (
    serverId: string,
    channelId: string,
    messageId: string,
    nextContent: string
  ) => void;
  onDeleteMessage?: (serverId: string, channelId: string, messageId: string) => void;
  onToggleReaction?: (messageId: string, emoji: string) => void;
  onInvite: (serverId: string) => void;
  onExportCode: (serverId: string) => void;
  onToggleSidePanel?: () => void;
  onOpenProfile?: (username: string) => void;
}

const QUICK_EMOJIS = ["❤️", "👍", "🔥", "😂", "✨", "📚"] as const;
const GROUP_WINDOW_MS = 5 * 60 * 1000;

const QUICK_INSERTS = [
  {
    id: "checkin",
    label: "Share Study Check-in",
    icon: BookOpen,
    template: "📚 **Study Check-in:** Focusing on ",
  },
  {
    id: "code",
    label: "Code / Formula Block",
    icon: Code2,
    template: "```\n\n```",
  },
  {
    id: "poll",
    label: "Quick Poll / Question",
    icon: BarChart2,
    template: "📊 **Quick Poll:** \n- Option A\n- Option B",
  },
] as const;

function getDateSeparatorLabel(timestamp: number, localePrefs?: LocalePrefs): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(localePrefs?.language || undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

function formatMessageTime(timestamp: number, localePrefs?: LocalePrefs): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toLocaleTimeString(localePrefs?.language || undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: (localePrefs?.timeFormat ?? "12h") === "12h",
  });
}

function formatMessageHeaderStamp(timestamp: number, localePrefs?: LocalePrefs): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "";
  const timeStr = formatMessageTime(timestamp, localePrefs);
  if (localePrefs?.compactTimestamps) return timeStr;
  const isToday = new Date().toDateString() === date.toDateString();
  if (isToday) return `Today at ${timeStr}`;
  const dayStr = date.toLocaleDateString(localePrefs?.language || undefined, {
    month: "short",
    day: "numeric",
  });
  return `${dayStr} ${timeStr}`;
}

export function ServerChannelStage(props: ServerChannelStageProps) {
  return (
    <ServerChannelStageInner
      key={`${props.server.id}:${props.channel.id}`}
      {...props}
    />
  );
}

function ServerChannelStageInner({
  server,
  channel,
  currentUserId,
  currentUsername,
  localePrefs,
  sidePanelOpen = false,
  memberRoles,
  reactionsByMessageId,
  onBack,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onInvite,
  onExportCode,
  onToggleSidePanel,
  onOpenProfile,
}: ServerChannelStageProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [localReactions, setLocalReactions] = useState<
    Record<string, Record<string, number[]>>
  >({});
  const [openReactionPickerId, setOpenReactionPickerId] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ServerMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ServerMessage | null>(null);
  const [actionSheetMsg, setActionSheetMsg] = useState<ServerMessage | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const [quickInsertOpen, setQuickInsertOpen] = useState(false);
  const [composerEmojiOpen, setComposerEmojiOpen] = useState(false);
  const [pinsExpanded, setPinsExpanded] = useState(false);

  const pinScopeKey = `srv:${server.id}:${channel.id}`;
  const [pinnedMessages, setPinnedMessages] = useState<PinnedMessageRecord[]>(() =>
    readPinnedMessages(pinScopeKey)
  );

  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [unreadWhileScrolled, setUnreadWhileScrolled] = useState(0);
  const reducedMotion = useReducedMotion() ?? false;
  const { simple } = useSuperSimple();
  const [initialMessageIds] = useState<Set<string>>(
    () => new Set((server.messages[channel.id] ?? []).map((m) => m.id))
  );

  const feedRef = useRef<HTMLDivElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevMsgCountRef = useRef(server.messages[channel.id]?.length ?? 0);
  const isNearBottomRef = useRef(true);

  const isPartyChannel = channel.kind === "voice" || channel.kind === "focus";

  useEffect(() => {
    if (currentUserId === null) return;
    markServerChannelRead(currentUserId, server.id, channel.id);
  }, [currentUserId, server.id, channel.id]);

  const roomsCtx = useSocialRooms();
  const canManageRoom = server.isOfficial
    ? currentUserId !== null && server.ownerId === currentUserId
    : roomsCtx.canManageServer(server.id);
  const [roomDialog, setRoomDialog] = useState<"rename" | "delete" | null>(null);
  const closeRoomDialog = useCallback(() => setRoomDialog(null), []);
  // The official server's layout is fixed, so its rooms can't be renamed or deleted here.
  const renameRoom = canManageRoom && !server.isOfficial ? () => setRoomDialog("rename") : undefined;
  const deleteRoom = canManageRoom && !server.isOfficial ? () => setRoomDialog("delete") : undefined;

  const messages: ServerMessage[] = useMemo(
    () => server.messages[channel.id] ?? [],
    [server.messages, channel.id]
  );

  const messagesById = useMemo(() => {
    const map = new Map<string, ServerMessage>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.authorName.toLowerCase().includes(q) ||
        m.authorUsername.toLowerCase().includes(q)
    );
  }, [messages, searchQuery]);

  // Sync pinned messages across components
  useEffect(() => {
    const syncPins = () => setPinnedMessages(readPinnedMessages(pinScopeKey));
    syncPins();
    const handleCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ scopeKey?: string }>).detail;
      if (!detail?.scopeKey || detail.scopeKey === pinScopeKey) {
        syncPins();
      }
    };
    window.addEventListener(PINS_UPDATED_EVENT, handleCustom);
    window.addEventListener("storage", syncPins);
    return () => {
      window.removeEventListener(PINS_UPDATED_EVENT, handleCustom);
      window.removeEventListener("storage", syncPins);
    };
  }, [pinScopeKey]);

  const pinnedIdSet = useMemo(
    () => new Set(pinnedMessages.map((p) => String(p.id))),
    [pinnedMessages]
  );

  // Auto-resize composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxH = typeof window !== "undefined" && window.innerWidth < 768 ? 104 : 140;
    el.style.height = `${Math.min(el.scrollHeight, maxH)}px`;
  }, [draft]);

  useEffect(() => {
    if (isPartyChannel || searchQuery) return;
    const delta = messages.length - prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;
    if (isNearBottomRef.current) {
      feedEndRef.current?.scrollIntoView({ block: "end" });
      setUnreadWhileScrolled(0);
    } else if (delta > 0) {
      setUnreadWhileScrolled((prev) => prev + delta);
    }
  }, [messages.length, channel.id, isPartyChannel, searchQuery]);

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distance <= 100;
    const scrolledFarUp = distance > 160;
    setIsScrolledUp(scrolledFarUp);
    if (!scrolledFarUp) setUnreadWhileScrolled(0);
  };

  const scrollToLatest = () => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    setUnreadWhileScrolled(0);
    setIsScrolledUp(false);
  };

  const scrollToMessage = (messageId: string) => {
    const el = document.getElementById(`srv-msg-${messageId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMsgId(messageId);
    setTimeout(() => setHighlightedMsgId((cur) => (cur === messageId ? null : cur)), 1500);
  };

  // Smoothly scroll the message feed to the latest message when the mobile keyboard opens
  useEffect(() => {
    if (isPartyChannel) return;
    const onKeyboardChange = (e: Event) => {
      const detail = (e as CustomEvent<{ isOpen?: boolean }>).detail;
      if (!detail?.isOpen) return;
      const el = feedRef.current;
      if (!el || !isNearBottomRef.current) return;
      requestAnimationFrame(() => {
        el.scrollTo({
          top: el.scrollHeight,
          behavior: reducedMotion ? "auto" : "smooth",
        });
      });
    };
    window.addEventListener("sylf-keyboard-change", onKeyboardChange);
    return () => window.removeEventListener("sylf-keyboard-change", onKeyboardChange);
  }, [isPartyChannel, reducedMotion]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (editingMessage && onEditMessage) {
      onEditMessage(server.id, channel.id, editingMessage.id, trimmed);
      setEditingMessage(null);
    } else {
      isNearBottomRef.current = true;
      onSendMessage(server.id, channel.id, trimmed, replyingTo?.id);
      setReplyingTo(null);
    }
    setDraft("");
    setQuickInsertOpen(false);
    setComposerEmojiOpen(false);
    // Synchronously preserve focus on the textarea inside the submit/tap gesture
    // so iOS Safari and Android Chrome keep the virtual keyboard open cleanly.
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.focus({ preventScroll: true });
    }
  };

  const handleTogglePin = useCallback(
    (msg: ServerMessage) => {
      const authorName =
        server.nicknames[msg.authorId] || msg.authorName || msg.authorUsername;
      const next = togglePinnedMessage(pinScopeKey, {
        id: msg.id,
        authorName,
        content: msg.content,
        createdAt: msg.createdAt,
      });
      setPinnedMessages(next);
    },
    [pinScopeKey, server.nicknames]
  );

  const handleUnpinById = useCallback(
    (id: string) => {
      const next = pinnedMessages.filter((p) => String(p.id) !== String(id));
      writePinnedMessages(pinScopeKey, next);
      setPinnedMessages(next);
    },
    [pinScopeKey, pinnedMessages]
  );

  const handleCopyText = async (msg: ServerMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => {
        setCopiedId(null);
        setActionSheetMsg(null);
      }, 900);
    } catch {
      setActionSheetMsg(null);
    }
  };

  const startReply = (msg: ServerMessage) => {
    setEditingMessage(null);
    setReplyingTo(msg);
    setActionSheetMsg(null);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const startEdit = (msg: ServerMessage) => {
    setReplyingTo(null);
    setEditingMessage(msg);
    setDraft(msg.content);
    setActionSheetMsg(null);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const clearLongPress = () => {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };

  const handleToggleReaction = (messageId: string, emoji: string) => {
    if (onToggleReaction) {
      onToggleReaction(messageId, emoji);
      setOpenReactionPickerId(null);
      return;
    }
    const actorId = currentUserId ?? 0;
    setLocalReactions((prev) => {
      const msgMap = { ...(prev[messageId] ?? {}) };
      const users = msgMap[emoji] ?? [];
      msgMap[emoji] = users.includes(actorId)
        ? users.filter((id) => id !== actorId)
        : [...users, actorId];
      if (msgMap[emoji].length === 0) delete msgMap[emoji];
      return { ...prev, [messageId]: msgMap };
    });
    setOpenReactionPickerId(null);
  };

  const viewerIsOfficialOwner =
    Boolean(server.isOfficial) &&
    (isOfficialSylfOwnerUsername(currentUsername) ||
      (currentUserId !== null && currentUserId === server.ownerId));
  const isReadOnlyChannel = Boolean(channel.ownerOnly) && !viewerIsOfficialOwner;

  const resolveRoleForAuthor = (
    authorId: number,
    authorUsername?: string
  ): ServerRole | undefined => {
    if (memberRoles?.[authorId]) return memberRoles[authorId];
    if (server.isOfficial) {
      if (isOfficialSylfOwnerUsername(authorUsername) || authorId === server.ownerId) {
        return server.roles.find((r) => r.id === SYLF_OWNER_ROLE_ID) ?? server.roles[0];
      }
      return undefined;
    }
    if (authorId === server.ownerId) return server.roles[0];
    return undefined;
  };

  const effectiveReactions = reactionsByMessageId ?? localReactions;

  return (
    <motion.section
      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf }}
      className={`${styles.stageRoot} ${styles.interfaceText}`}
      aria-labelledby="server-channel-heading"
    >
      {/* Channel Header */}
      <header className={styles.stageHeader}>
        <div className={styles.stageTitleGroup}>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className={styles.iconBtn}
              aria-label="Back to channels"
              title="Back"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <ChannelIcon channel={channel} size={18} />
          <h1
            id="server-channel-heading"
            aria-label={channel.kind === "text" ? `# ${channel.name}` : channel.name}
            className={`${styles.stageTitle} ${styles.voiceTitle} truncate`}
          >
            {channel.name}
          </h1>
          {channel.topic && (
            <span data-simple-hide className={styles.stageTopic} title={channel.topic}>
              {channel.topic}
            </span>
          )}
        </div>

        <div data-simple-hide className={styles.stageActions}>
          {!isPartyChannel && (
            <button
              type="button"
              onClick={() => {
                setSearchOpen((prev) => !prev);
                if (searchOpen) setSearchQuery("");
              }}
              className={`${styles.iconBtn} ${searchOpen ? styles.iconBtnActive : ""}`}
              title="Search channel messages"
              aria-label="Search channel messages"
              aria-pressed={searchOpen}
            >
              <Search size={15} />
            </button>
          )}

          <button
            type="button"
            onClick={() => onInvite(server.id)}
            className={`${styles.btnSecondary} ${styles.desktopOnlyAction}`}
            style={{ height: 32, padding: "0 11px", fontSize: 12.5 }}
          >
            <UserPlus size={14} />
            <span>Invite</span>
          </button>

          {!server.isOfficial && (
            <button
              type="button"
              onClick={() => onExportCode(server.id)}
              className={`${styles.btnSecondary} ${styles.desktopOnlyAction}`}
              style={{ height: 32, padding: "0 11px", fontSize: 12.5 }}
            >
              <Code2 size={14} />
              <span>Export code</span>
            </button>
          )}

          {onToggleSidePanel && (
            <button
              type="button"
              onClick={onToggleSidePanel}
              className={`${styles.iconBtn} ${sidePanelOpen ? styles.iconBtnActive : ""}`}
              title="Toggle members panel"
              aria-label="Toggle members panel"
              aria-pressed={sidePanelOpen}
            >
              <Users size={15} />
            </button>
          )}
        </div>
      </header>

      {/* Voice / Focus channel -> per-room study lobby */}
      {isPartyChannel ? (
        <div className={styles.stageBody}>
          <StudyRoomLobby
            scope={{ kind: "server", serverId: server.id, channelId: channel.id }}
            title={channel.name}
            topic={channel.topic}
            canManage={canManageRoom}
            onRename={renameRoom}
            onDelete={deleteRoom}
          />
          <RenameStudyRoomDialog
            open={roomDialog === "rename"}
            currentName={channel.name}
            onSubmit={(name) => roomsCtx.renameServerChannel(server.id, channel.id, name)}
            onClose={closeRoomDialog}
          />
          <DeleteStudyRoomDialog
            open={roomDialog === "delete"}
            roomName={channel.name}
            onConfirm={() => roomsCtx.deleteServerChannel(server.id, channel.id)}
            onClose={closeRoomDialog}
          />
        </div>
      ) : (
        <>
          {/* In-channel search bar */}
          <AnimatePresence initial={false}>
            {searchOpen && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, height: 0, y: -4 }}
                animate={{ opacity: 1, height: "auto", y: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0, height: 0, y: -4 }}
                transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf }}
                style={{ overflow: "hidden" }}
                className={styles.channelSearchBar}
              >
                <div className="relative flex-1 max-w-sm">
                  <Search size={14} className={styles.searchInsetIcon} aria-hidden="true" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search #${channel.name}...`}
                    aria-label={`Search ${channel.name}`}
                    autoFocus
                    className={styles.searchInset}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className={styles.searchClearBtn}
                      aria-label="Clear channel search"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                {searchQuery && (
                  <span
                    className={`${styles.instrumentReadout} text-[12px]`}
                    style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                  >
                    {filteredMessages.length} match
                    {filteredMessages.length === 1 ? "" : "es"}
                  </span>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Pinned Messages Banner */}
          {pinnedMessages.length > 0 && (
            <div data-simple-hide className={styles.pinnedBanner}>
              <button
                type="button"
                onClick={() => setPinsExpanded((prev) => !prev)}
                className={styles.pinnedBannerTrigger}
              >
                <span className="flex items-center gap-1.5">
                  <Pin size={13} style={{ color: "var(--aloft-accent-ink, var(--accent-text-light, var(--accent-primary)))" }} />
                  <span>{pinnedMessages.length} pinned</span>
                </span>
                {pinsExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              <AnimatePresence initial={false}>
                {pinsExpanded && (
                  <motion.div
                    initial={reducedMotion ? false : { opacity: 0, height: 0, y: -4 }}
                    animate={{ opacity: 1, height: "auto", y: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, height: 0, y: -4 }}
                    transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf }}
                    style={{ overflow: "hidden" }}
                    className={styles.pinnedBannerList}
                  >
                    {pinnedMessages.map((pin) => (
                      <div key={pin.id} className={styles.pinnedBannerItem}>
                        <button
                          type="button"
                          onClick={() => {
                            scrollToMessage(String(pin.id));
                            setPinsExpanded(false);
                          }}
                          className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer truncate"
                          style={{ color: "var(--aloft-ink, var(--text-primary))" }}
                        >
                          <strong className="mr-1.5">{pin.authorName}:</strong>
                          <span style={{ color: "var(--aloft-ink-soft, var(--text-secondary))" }}>
                            {pin.content}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUnpinById(String(pin.id))}
                          className={styles.sectionPlusBtn}
                          aria-label="Unpin message"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Grouped Message Feed */}
          <div
            ref={feedRef}
            onScroll={handleFeedScroll}
            className={styles.messagesFeed}
            role="log"
            aria-label={`#${channel.name} messages`}
          >
            <div data-simple-hide className={styles.channelIntro}>
              <div className="flex items-center gap-2">
                <ChannelIcon channel={channel} size={20} />
                <h2 className={styles.voiceTitle} style={{ fontSize: 18 }}>
                  Welcome to #{channel.name}
                </h2>
              </div>
              <p
                className="text-[13px]"
                style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
              >
                {channel.topic
                  ? channel.topic
                  : `This is the start of the #${channel.name} channel in ${server.name}.`}
              </p>
            </div>

            {filteredMessages.length === 0 ? (
              <p
                className="text-[13px] py-4"
                style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
              >
                {searchQuery
                  ? "No messages match your search."
                  : simple
                  ? "Say hi 👋"
                  : "No messages yet. Say hello below."}
              </p>
            ) : (
              filteredMessages.map((msg, idx) => {
                const prev = idx > 0 ? filteredMessages[idx - 1] : null;
                const isNewDay =
                  !prev ||
                  new Date(prev.createdAt).toDateString() !==
                    new Date(msg.createdAt).toDateString();
                const isGrouped =
                  Boolean(prev) &&
                  !isNewDay &&
                  prev!.authorId === msg.authorId &&
                  msg.createdAt - prev!.createdAt < GROUP_WINDOW_MS;
                const displayName =
                  server.nicknames[msg.authorId] ||
                  msg.authorName ||
                  msg.authorUsername;
                const role = resolveRoleForAuthor(msg.authorId, msg.authorUsername);
                const msgReactions = effectiveReactions[msg.id] ?? {};
                const reactionEntries = Object.entries(msgReactions).filter(
                  ([, users]) => users.length > 0
                );
                const isOwn = currentUserId !== null && msg.authorId === currentUserId;
                const canDeleteMsg = isOwn || viewerIsOfficialOwner;
                const pickerOpen = openReactionPickerId === msg.id;
                const isPinned = pinnedIdSet.has(String(msg.id));
                const repliedMsg = msg.replyToId
                  ? messagesById.get(msg.replyToId)
                  : undefined;
                const repliedAuthor = repliedMsg
                  ? server.nicknames[repliedMsg.authorId] ||
                    repliedMsg.authorName ||
                    repliedMsg.authorUsername
                  : "";

                return (
                  <React.Fragment key={msg.id}>
                    {isNewDay && (
                      <div className={styles.dateDivider}>
                        <span className={styles.dateDividerLine} />
                        <span className={styles.dateDividerPill}>
                          {getDateSeparatorLabel(msg.createdAt, localePrefs)}
                        </span>
                        <span className={styles.dateDividerLine} />
                      </div>
                    )}

                    <motion.div
                      id={`srv-msg-${msg.id}`}
                      initial={
                        !initialMessageIds.has(msg.id) && !reducedMotion
                          ? { opacity: 0, y: 10, scale: 0.98 }
                          : false
                      }
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={MOTION_SPRING.snappy}
                      onTouchStart={() => {
                        clearLongPress();
                        longPressRef.current = setTimeout(() => {
                          setActionSheetMsg(msg);
                        }, 420);
                      }}
                      onTouchMove={clearLongPress}
                      onTouchEnd={clearLongPress}
                      onClick={(e) => {
                        if (typeof window === "undefined" || window.innerWidth >= 768) return;
                        const target = e.target as HTMLElement | null;
                        if (target?.closest("a, button")) return;
                        setActionSheetMsg(msg);
                      }}
                      className={`${styles.messageRow} ${
                        isGrouped ? styles.messageRowGrouped : styles.messageGroupStart
                      } ${highlightedMsgId === msg.id ? styles.messageFlashHighlight : ""}`}
                    >
                      {/* Hover Actions (Desktop) */}
                      <div className={styles.messageActionsHover}>
                        <button
                          data-simple-hide
                          type="button"
                          onClick={() =>
                            setOpenReactionPickerId(pickerOpen ? null : msg.id)
                          }
                          className={styles.sectionPlusBtn}
                          aria-label="Add reaction"
                          title="Add reaction"
                        >
                          <SmilePlus size={14} />
                        </button>

                        {pickerOpen && (
                          <div data-simple-hide className="flex items-center gap-0.5 px-1">
                            {QUICK_EMOJIS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => handleToggleReaction(msg.id, emoji)}
                                className={styles.sectionPlusBtn}
                                aria-label={`React with ${emoji}`}
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => startReply(msg)}
                          className={styles.sectionPlusBtn}
                          aria-label="Reply"
                          title="Reply"
                        >
                          <CornerUpLeft size={14} />
                        </button>

                        <button
                          data-simple-hide
                          type="button"
                          onClick={() => handleTogglePin(msg)}
                          className={styles.sectionPlusBtn}
                          aria-label={isPinned ? "Unpin message" : "Pin message"}
                          title={isPinned ? "Unpin message" : "Pin message"}
                          style={
                            isPinned
                              ? {
                                  color:
                                    "var(--aloft-accent-ink, var(--accent-text-light, var(--accent-primary)))",
                                }
                              : undefined
                          }
                        >
                          <Pin size={14} />
                        </button>

                        {isOwn && onEditMessage && (
                          <button
                            data-simple-hide
                            type="button"
                            onClick={() => startEdit(msg)}
                            className={styles.sectionPlusBtn}
                            aria-label="Edit message"
                            title="Edit message"
                          >
                            <Edit2 size={14} />
                          </button>
                        )}

                        {canDeleteMsg && onDeleteMessage && (
                          <button
                            type="button"
                            onClick={() =>
                              onDeleteMessage(server.id, channel.id, msg.id)
                            }
                            className={styles.sectionPlusBtn}
                            aria-label="Delete message"
                            title="Delete message"
                            style={{ color: "var(--aloft-critical, var(--status-red))" }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>

                      {isGrouped ? (
                        <span className={`${styles.messageHoverTime} ${styles.instrumentReadout}`}>
                          {formatMessageTime(msg.createdAt, localePrefs)}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(msg.authorUsername)}
                          className={styles.messageAvatarBtn}
                          aria-label={`View ${displayName} profile`}
                        >
                          <UserAvatar
                            src={msg.authorAvatarUrl}
                            name={displayName}
                            username={msg.authorUsername}
                            size={36}
                            fallbackClassName={styles.avatarFallback}
                          />
                        </button>
                      )}

                      <div className="flex-1 min-w-0">
                        {repliedMsg && (
                          <button
                            type="button"
                            onClick={() => scrollToMessage(repliedMsg.id)}
                            className={styles.replyQuote}
                          >
                            <CornerUpLeft size={12} className="shrink-0" />
                            <span className={styles.replyQuoteAuthor}>@{repliedAuthor}</span>
                            <span className={styles.replyQuoteText}>{repliedMsg.content}</span>
                          </button>
                        )}

                        {!isGrouped && (
                          <div className="flex items-baseline gap-2 flex-wrap mb-0.5">
                            <button
                              type="button"
                              onClick={() => onOpenProfile?.(msg.authorUsername)}
                              className="bg-transparent border-0 p-0 font-semibold text-[13.5px] cursor-pointer hover:underline"
                              style={{
                                color: role?.colour ?? "var(--aloft-ink, var(--text-primary))",
                              }}
                            >
                              {displayName}
                            </button>

                            {role && (
                              <span
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                                style={{
                                  border: `1px solid ${role.colour}`,
                                  color: role.colour,
                                }}
                              >
                                {role.name}
                              </span>
                            )}

                            <span
                              className={`${styles.instrumentReadout} text-[11px]`}
                              style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                            >
                              {formatMessageHeaderStamp(msg.createdAt, localePrefs)}
                            </span>

                            {isPinned && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold"
                                style={{
                                  color:
                                    "var(--aloft-accent-ink, var(--accent-text-light, var(--accent-primary)))",
                                }}
                              >
                                <Pin size={10} />
                                Pinned
                              </span>
                            )}
                          </div>
                        )}

                        <p
                          className="m-0 text-[13.5px] leading-[1.45] whitespace-pre-wrap break-words"
                          style={{ color: "var(--aloft-ink, var(--text-primary))" }}
                        >
                          {msg.content}
                          {msg.editedAt && (
                            <span
                              className="ml-1.5 text-[10.5px]"
                              style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                            >
                              (edited)
                            </span>
                          )}
                        </p>

                        {reactionEntries.length > 0 && (
                          <div className={styles.reactionRow}>
                            <AnimatePresence initial={false}>
                              {reactionEntries.map(([emoji, users]) => {
                                const reacted = users.includes(currentUserId ?? 0);
                                return (
                                  <motion.button
                                    key={emoji}
                                    type="button"
                                    initial={reducedMotion ? false : { opacity: 0, scale: 0.82 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={reducedMotion ? undefined : { opacity: 0, scale: 0.82 }}
                                    whileTap={reducedMotion ? undefined : { scale: 0.92 }}
                                    transition={MOTION_SPRING.snappy}
                                    onClick={() => handleToggleReaction(msg.id, emoji)}
                                    className={`${styles.reactionPill} ${
                                      reacted ? styles.reactionPillActive : ""
                                    }`}
                                    aria-pressed={reacted}
                                  >
                                    <span>{emoji}</span>
                                    <span className={styles.instrumentReadout}>
                                      {users.length}
                                    </span>
                                  </motion.button>
                                );
                              })}
                            </AnimatePresence>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  </React.Fragment>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Floating Scroll-to-Bottom Pill */}
          <AnimatePresence>
            {isScrolledUp && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
                transition={MOTION_SPRING.popover}
                className={styles.scrollBottomWrap}
              >
                <button
                  type="button"
                  onClick={scrollToLatest}
                  className={styles.scrollBottomPill}
                >
                  <ArrowDown size={14} />
                  <span>Jump to latest</span>
                  {unreadWhileScrolled > 0 && (
                    <span className={styles.scrollBottomBadge}>
                      {unreadWhileScrolled}
                    </span>
                  )}
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Composer */}
          {isReadOnlyChannel ? (
            <div
              className={styles.composerWrap}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
              }}
            >
              <p
                className="text-[12.5px] py-2 px-3 rounded-xl border border-[var(--aloft-line,var(--sub-border))] bg-[var(--aloft-sunken,var(--surface-2))] w-full"
                style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
              >
                Only the Sylf Owner (@{server.ownerUsername ?? "d4rk"}) can post in #{channel.name}.
              </p>
            </div>
          ) : (
          <div className={styles.composerWrap}>
            <AnimatePresence initial={false}>
              {(replyingTo || editingMessage) && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, height: 0, y: 6 }}
                  animate={{ opacity: 1, height: "auto", y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, height: 0, y: 6 }}
                  transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf }}
                  style={{ overflow: "hidden" }}
                >
                  <div className={styles.composerBanner}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      {editingMessage ? (
                        <>
                          <Edit2 size={13} className="shrink-0" />
                          <span className="font-semibold">Editing message</span>
                        </>
                      ) : (
                        <>
                          <CornerUpLeft size={13} className="shrink-0" />
                          <span>Replying to</span>
                          <strong className="truncate">
                            {server.nicknames[replyingTo!.authorId] ||
                              replyingTo!.authorName ||
                              replyingTo!.authorUsername}
                            :
                          </strong>
                          <span className="truncate opacity-80">{replyingTo!.content}</span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingTo(null);
                        if (editingMessage) {
                          setEditingMessage(null);
                          setDraft("");
                        }
                      }}
                      className={styles.sectionPlusBtn}
                      aria-label="Cancel"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {quickInsertOpen && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, scale: 0.94, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, scale: 0.94, y: 8 }}
                  transition={MOTION_SPRING.popover}
                  style={{ transformOrigin: "bottom left" }}
                  className={styles.quickInsertPopover}
                >
                  {QUICK_INSERTS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setDraft((prev) =>
                            prev.trim() ? `${prev}\n${item.template}` : item.template
                          );
                          setQuickInsertOpen(false);
                          textareaRef.current?.focus();
                        }}
                        className={styles.quickInsertItem}
                      >
                        <Icon
                          size={15}
                          style={{
                            color:
                              "var(--aloft-accent-ink, var(--accent-text-light, var(--accent-primary)))",
                          }}
                        />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {composerEmojiOpen && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, scale: 0.94, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, scale: 0.94, y: 8 }}
                  transition={MOTION_SPRING.popover}
                  className={styles.quickInsertPopover}
                  style={{ left: "auto", right: 12, width: "auto", transformOrigin: "bottom right" }}
                >
                  <div className="flex items-center gap-1 p-1">
                    {QUICK_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          setDraft((prev) => prev + emoji);
                          setComposerEmojiOpen(false);
                          textareaRef.current?.focus();
                        }}
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-lg hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer border-0 bg-transparent"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <form
              onSubmit={handleSubmit}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("button, a, input, textarea")) {
                  return;
                }
                textareaRef.current?.focus();
              }}
              className={styles.composerForm}
            >
              <button
                data-simple-hide
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuickInsertOpen((p) => !p);
                  setComposerEmojiOpen(false);
                }}
                className={styles.composerIconBtn}
                aria-label="Quick insert"
                title="Quick insert"
              >
                <Plus size={18} />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                enterKeyHint="send"
                autoComplete="off"
                autoCorrect="on"
                placeholder={simple ? "Message" : `Message #${channel.name}`}
                aria-label={`Message #${channel.name}`}
                className={styles.composerInput}
              />

              <button
                data-simple-hide
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setComposerEmojiOpen((p) => !p);
                  setQuickInsertOpen(false);
                }}
                className={styles.composerIconBtn}
                aria-label="Insert emoji"
                title="Insert emoji"
              >
                <SmilePlus size={18} />
              </button>

              <motion.button
                type="submit"
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                disabled={!draft.trim()}
                whileTap={draft.trim() && !reducedMotion ? { scale: 0.92 } : undefined}
                transition={MOTION_SPRING.snappy}
                className={`${styles.btnAccent} ${styles.composerSendBtn} transition-all duration-150`}
                aria-label="Send message"
              >
                <SendHorizontal size={14} />
              </motion.button>
            </form>
          </div>
          )}

          {/* Mobile Touch-First Message Action Sheet */}
          <AnimatePresence>
            {actionSheetMsg && (
              <motion.div
                variants={backdropVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="fixed inset-0 z-50 flex items-end justify-center md:hidden bg-black/50 backdrop-blur-[2px]"
                onClick={() => {
                  setActionSheetMsg(null);
                  setConfirmDeleteId(null);
                }}
              >
                <motion.div
                  variants={bottomSheetVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="w-full max-w-md rounded-t-2xl bg-[var(--aloft-float,var(--surface-raised,var(--surface-1)))] border-t border-[var(--aloft-line-strong,var(--border-subtle))] p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-2xl flex flex-col gap-3"
                  onClick={(e) => e.stopPropagation()}
                >
                <div data-simple-hide className="flex items-center justify-between gap-1 p-1.5 rounded-2xl bg-[var(--aloft-sunken,var(--surface-2))] border border-[var(--aloft-line,var(--border-subtle))]">
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        handleToggleReaction(actionSheetMsg.id, emoji);
                        setActionSheetMsg(null);
                      }}
                      className="flex-1 h-10 rounded-xl flex items-center justify-center text-xl hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => startReply(actionSheetMsg)}
                    className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer text-left"
                  >
                    <CornerUpLeft className="w-4 h-4 text-[var(--aloft-ink-faint,var(--text-muted))]" />
                    <span>Reply</span>
                  </button>

                  <button
                    data-simple-hide
                    type="button"
                    onClick={() => handleCopyText(actionSheetMsg)}
                    className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer text-left"
                  >
                    {copiedId === actionSheetMsg.id ? (
                      <Check className="w-4 h-4 text-[color:var(--aloft-positive,var(--status-green,#10b981))]" />
                    ) : (
                      <Copy className="w-4 h-4 text-[var(--aloft-ink-faint,var(--text-muted))]" />
                    )}
                    <span>{copiedId === actionSheetMsg.id ? "Copied!" : "Copy Text"}</span>
                  </button>

                  <button
                    data-simple-hide
                    type="button"
                    onClick={() => {
                      handleTogglePin(actionSheetMsg);
                      setActionSheetMsg(null);
                    }}
                    className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer text-left"
                  >
                    <Pin className="w-4 h-4 text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))]" />
                    <span>
                      {pinnedIdSet.has(String(actionSheetMsg.id))
                        ? "Unpin Message"
                        : "Pin Message"}
                    </span>
                  </button>

                  {currentUserId !== null &&
                    actionSheetMsg.authorId === currentUserId &&
                    onEditMessage && (
                      <button
                        data-simple-hide
                        type="button"
                        onClick={() => startEdit(actionSheetMsg)}
                        className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer text-left"
                      >
                        <Edit2 className="w-4 h-4 text-[var(--aloft-ink-faint,var(--text-muted))]" />
                        <span>Edit Message</span>
                      </button>
                    )}

                  {((currentUserId !== null && actionSheetMsg.authorId === currentUserId) ||
                    viewerIsOfficialOwner) &&
                    onDeleteMessage &&
                    (confirmDeleteId === actionSheetMsg.id ? (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteMessage(server.id, channel.id, actionSheetMsg.id);
                            setConfirmDeleteId(null);
                            setActionSheetMsg(null);
                          }}
                          className="flex-1 py-2.5 rounded-xl bg-rose-500/15 text-[var(--aloft-critical,var(--status-red,#f43f5e))] font-semibold text-sm cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-4 py-2.5 rounded-xl bg-[var(--aloft-sunken,var(--surface-2))] text-[var(--aloft-ink-soft,var(--text-secondary))] text-sm cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(actionSheetMsg.id)}
                        className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-critical,var(--status-red,#f43f5e))] hover:bg-rose-500/10 cursor-pointer text-left"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Delete Message</span>
                      </button>
                    ))}
                </div>
              </motion.div>
            </motion.div>
          )}
          </AnimatePresence>
        </>
      )}
    </motion.section>
  );
}
