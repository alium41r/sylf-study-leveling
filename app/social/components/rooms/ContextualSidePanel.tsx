"use client";

import React, { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Check,
  Copy,
  Crown,
  Flame,
  Folder,
  LogOut,
  MessageSquare,
  Pin,
  Sparkles,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { tapPress } from "@/lib/motion";
import type {
  ChatFolder,
  SocialConversation,
  SocialFriend,
  SocialFriendRequest,
  SocialView,
  StudyServer,
} from "@/lib/social-rooms";
import { extractProfileStyle } from "@/lib/profile-style";
import { DecoratedAvatar } from "@/app/components/profile/ProfileVisuals";
import { PixelCrest } from "@/app/social/components/comms/CommsParts";
import { formatStudyHHMMSS } from "./YourPeopleStage";
import styles from "./ChannelsStage.module.css";

export interface SidePanelPartyMemberSummary {
  userId: number;
  name: string | null;
  username: string;
  avatarUrl?: string | null;
  characterConfig?: Record<string, unknown> | null;
  timerState?: string;
}

export interface SidePanelPartySummary {
  id: number;
  name: string;
  memberCount: number;
  isSessionLive?: boolean;
  collectiveSeconds?: number;
  members?: SidePanelPartyMemberSummary[];
}

export interface ContextualSidePanelProps {
  activeView: SocialView;
  isPartyView?: boolean;
  currentUser: {
    id: number;
    name?: string | null;
    username?: string | null;
    avatarUrl?: string | null;
    characterConfig?: Record<string, unknown> | null;
  } | null;
  friends: SocialFriend[];
  requests: SocialFriendRequest[];
  conversations: SocialConversation[];
  servers: StudyServer[];
  folders?: ChatFolder[];
  hasActiveParty?: boolean;
  partySummary?: SidePanelPartySummary | null;
  nowMs?: number;
  onClose?: () => void;
  onOpenProfile?: (username: string) => void;
  onMessageFriend?: (friendId: number) => void;
  onAcceptRequest?: (requestId: number) => void;
  onDeclineRequest?: (requestId: number) => void;
  onOpenFocusParty?: () => void;
  onInviteToParty?: (friendId: number) => void;
  onInviteServer?: (serverId: string) => void;
  onLeaveServer?: (serverId: string) => void;
  onToggleConversationInFolder?: (folderId: string, conversationId: number) => void;
}

function getLiveSeconds(friend: SocialFriend, nowMs: number): number {
  if (friend.isStudying && friend.activeSessionStartedAt) {
    const started = new Date(friend.activeSessionStartedAt).getTime();
    if (Number.isFinite(started)) {
      return (
        (friend.completedTodaySeconds ?? friend.todaySeconds) +
        Math.max(0, Math.floor((nowMs - started) / 1000))
      );
    }
  }
  return friend.todaySeconds;
}

export interface SocialPinnedMessage {
  id: string;
  authorName: string;
  content: string;
  createdAt: string | number;
}

const PINS_STORAGE_PREFIX = "sylf_social_pins_v1:";
const PINS_UPDATED_EVENT = "sylf-social-pins-updated";
const EMPTY_PINS: SocialPinnedMessage[] = [];
let cachedPinKey = "";
let cachedPinRaw: string | null = null;
let cachedPinList: SocialPinnedMessage[] = EMPTY_PINS;

function getPinnedMessagesSnapshot(scopeKey: string | null): SocialPinnedMessage[] {
  if (!scopeKey || typeof window === "undefined") return EMPTY_PINS;
  const storageKey = `${PINS_STORAGE_PREFIX}${scopeKey}`;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (storageKey === cachedPinKey && raw === cachedPinRaw) {
      return cachedPinList;
    }
    cachedPinKey = storageKey;
    cachedPinRaw = raw;
    if (!raw) {
      cachedPinList = EMPTY_PINS;
      return EMPTY_PINS;
    }
    const parsed = JSON.parse(raw);
    cachedPinList = Array.isArray(parsed) ? parsed : EMPTY_PINS;
    return cachedPinList;
  } catch {
    return EMPTY_PINS;
  }
}

function removePinnedMessage(scopeKey: string, id: string): void {
  const current = getPinnedMessagesSnapshot(scopeKey);
  const next = current.filter((item) => item.id !== id);
  if (typeof window !== "undefined") {
    try {
      if (next.length === 0) {
        window.localStorage.removeItem(`${PINS_STORAGE_PREFIX}${scopeKey}`);
      } else {
        window.localStorage.setItem(`${PINS_STORAGE_PREFIX}${scopeKey}`, JSON.stringify(next));
      }
      window.dispatchEvent(
        new CustomEvent(PINS_UPDATED_EVENT, { detail: { scopeKey } })
      );
    } catch {
      // Ignore storage errors
    }
  }
}

export function ContextualSidePanel({
  activeView,
  isPartyView = false,
  currentUser,
  friends,
  requests,
  conversations,
  servers,
  folders = [],
  hasActiveParty = false,
  partySummary = null,
  nowMs: nowMsProp,
  onClose,
  onOpenProfile,
  onMessageFriend,
  onAcceptRequest,
  onDeclineRequest,
  onOpenFocusParty,
  onInviteToParty,
  onInviteServer,
  onLeaveServer,
  onToggleConversationInFolder,
}: ContextualSidePanelProps) {
  const reducedMotion = useReducedMotion() ?? false;
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [fallbackNowMs] = useState(() => Date.now());
  const nowMs = nowMsProp ?? fallbackNowMs;

  const pinScopeKey = useMemo(() => {
    if (isPartyView) return null;
    if (activeView.kind === "dm") return `dm:${activeView.conversationId}`;
    if (activeView.kind === "server") {
      return `srv:${activeView.serverId}:${activeView.channelId}`;
    }
    return null;
  }, [activeView, isPartyView]);

  const subscribePins = useCallback(
    (onStoreChange: () => void) => {
      if (!pinScopeKey || typeof window === "undefined") return () => {};

      const handlePinsUpdated = (e: Event) => {
        const detail = (e as CustomEvent<{ scopeKey?: string }>).detail;
        if (!detail?.scopeKey || detail.scopeKey === pinScopeKey) {
          onStoreChange();
        }
      };

      const handleStorage = (e: StorageEvent) => {
        if (e.key === `${PINS_STORAGE_PREFIX}${pinScopeKey}`) {
          onStoreChange();
        }
      };

      window.addEventListener(PINS_UPDATED_EVENT, handlePinsUpdated);
      window.addEventListener("storage", handleStorage);
      return () => {
        window.removeEventListener(PINS_UPDATED_EVENT, handlePinsUpdated);
        window.removeEventListener("storage", handleStorage);
      };
    },
    [pinScopeKey]
  );

  const pinnedMessages = useSyncExternalStore(
    subscribePins,
    () => getPinnedMessagesSnapshot(pinScopeKey),
    () => EMPTY_PINS
  );

  const handleUnpin = (id: string) => {
    if (!pinScopeKey) return;
    removePinnedMessage(pinScopeKey, id);
  };

  const panelKind: "party" | "people" | "chat" | "server" = isPartyView
    ? "party"
    : activeView.kind === "dm"
      ? "chat"
      : activeView.kind === "server"
        ? "server"
        : "people";

  const activeConversation = useMemo(() => {
    if (activeView.kind !== "dm") return null;
    return conversations.find((c) => c.id === activeView.conversationId) ?? null;
  }, [activeView, conversations]);

  const activeServer = useMemo(() => {
    if (activeView.kind !== "server") return null;
    return servers.find((s) => s.id === activeView.serverId) ?? null;
  }, [activeView, servers]);

  const activeNowFriends = useMemo(
    () =>
      friends
        .filter((f) => f.isStudying || f.isOnline)
        .sort((a, b) => Number(b.isStudying) - Number(a.isStudying)),
    [friends]
  );

  const friendById = useMemo(() => new Map(friends.map((f) => [f.id, f])), [friends]);

  const panelTitle =
    panelKind === "party"
      ? "Focus Room"
      : panelKind === "chat"
        ? activeConversation?.isGroup
          ? "Group details"
          : "Chat details"
        : panelKind === "server"
          ? "Members"
          : "Activity";

  const handleCopyInvite = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <aside
      className={`${styles.sidePanel} ${styles.interfaceText} overflow-x-hidden`}
      aria-label={panelTitle}
    >
      <header className={styles.sidePanelHead}>
        <div className="flex items-center gap-2 min-w-0">
          {panelKind === "party" ? (
            <Flame size={16} />
          ) : (
            <Users size={16} />
          )}
          <h2 className={`${styles.voiceTitle} truncate`} style={{ fontSize: 15 }}>
            {panelTitle}
          </h2>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`${styles.iconBtn} min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 md:w-7 md:h-7`}
            aria-label="Close side panel"
            title="Close panel"
          >
            <X size={15} />
          </button>
        )}
      </header>

      <div className={`${styles.sidePanelBody} overflow-x-hidden pb-[calc(1rem+env(safe-area-inset-bottom,0px))]`}>
        {/* ─── PEOPLE VIEW ─────────────────────────────────────────── */}
        {panelKind === "people" && (
          <>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-0.5">
                <span className={styles.sectionEyebrow}>Online &amp; studying now</span>
                <span
                  className={`${styles.instrumentReadout} text-[11px] tabular-nums`}
                  style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                >
                  {activeNowFriends.length}
                </span>
              </div>

              {activeNowFriends.length === 0 ? (
                <div className={styles.sideCard}>
                  <p
                    className="text-[12.5px]"
                    style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                  >
                    No friends are online right now.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {activeNowFriends.map((friend) => {
                    const display = friend.name || friend.username;
                    return (
                      <motion.div
                        key={friend.id}
                        className={styles.sideCard}
                        style={{ padding: "8px 10px" }}
                        whileHover={reducedMotion ? undefined : { y: -1 }}
                        transition={{ duration: 0.14 }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProfile?.(friend.username)}
                            className="flex items-center gap-2.5 flex-1 min-w-0 min-h-[44px] md:min-h-0 bg-transparent border-0 p-0 text-left cursor-pointer"
                          >
                            <DecoratedAvatar
                              avatarUrl={friend.avatarUrl}
                              name={display}
                              username={friend.username}
                              size={30}
                              style={extractProfileStyle(friend.characterConfig)}
                              presence={friend.isStudying ? "studying" : "online"}
                              compact
                              fallbackClassName={styles.avatarFallback}
                            />
                            <span className="min-w-0 flex-1 flex flex-col">
                              <span className="text-[12.5px] font-semibold leading-tight truncate">
                                {display}
                              </span>
                              <span
                                className={`${styles.instrumentReadout} text-[11px] leading-tight tabular-nums`}
                                style={{
                                  color: friend.isStudying
                                    ? "var(--aloft-positive, var(--status-green))"
                                    : "var(--aloft-ink-faint, var(--text-muted))",
                                }}
                              >
                                {friend.isStudying
                                  ? `Studying · ${formatStudyHHMMSS(getLiveSeconds(friend, nowMs))}`
                                  : "Online"}
                              </span>
                            </span>
                          </button>

                          {onMessageFriend && (
                            <motion.button
                              type="button"
                              whileTap={reducedMotion ? undefined : tapPress}
                              onClick={() => onMessageFriend(friend.id)}
                              className={`${styles.iconBtn} min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 md:w-7 md:h-7 shrink-0`}
                              title={`Message ${display}`}
                              aria-label={`Message ${display}`}
                            >
                              <MessageSquare size={13} />
                            </motion.button>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>

            {requests.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className={styles.sectionEyebrow}>Pending requests</span>
                  <span className={`${styles.unreadBadge} ${styles.instrumentReadout}`}>
                    {requests.length}
                  </span>
                </div>
                {requests.slice(0, 4).map((req) => {
                  const display = req.sender.name || req.sender.username;
                  return (
                    <div key={req.id} className={styles.sideCard} style={{ padding: "8px 10px" }}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold truncate">
                          {display}
                        </span>
                        <div className="flex items-center gap-1">
                          {onAcceptRequest && (
                            <button
                              type="button"
                              onClick={() => onAcceptRequest(req.id)}
                              className={styles.iconBtn}
                              style={{
                                width: 26,
                                height: 26,
                                color: "var(--aloft-positive, var(--status-green))",
                              }}
                              aria-label={`Accept ${display}`}
                            >
                              <Check size={13} />
                            </button>
                          )}
                          {onDeclineRequest && (
                            <button
                              type="button"
                              onClick={() => onDeclineRequest(req.id)}
                              className={styles.iconBtn}
                              style={{ width: 26, height: 26 }}
                              aria-label={`Decline ${display}`}
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(hasActiveParty || partySummary) && (
              <div className={styles.sideCard}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                    <Flame size={14} style={{ color: "var(--aloft-accent-ink, var(--accent-text-light))" }} />
                    <span>{partySummary?.name || "Focus Room"}</span>
                  </span>
                  {partySummary?.isSessionLive && (
                    <span className={styles.liveDot} aria-label="Live session" />
                  )}
                </div>
                {partySummary && (
                  <p
                    className={`${styles.instrumentReadout} text-[11.5px]`}
                    style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                  >
                    {partySummary.memberCount} in the room
                    {typeof partySummary.collectiveSeconds === "number"
                      ? ` · ${formatStudyHHMMSS(partySummary.collectiveSeconds)}`
                      : ""}
                  </p>
                )}
                {onOpenFocusParty && (
                  <button
                    type="button"
                    onClick={onOpenFocusParty}
                    className={styles.btnSecondary}
                    style={{ height: 30, fontSize: 12 }}
                  >
                    Open Focus Room
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {/* ─── CHAT / DM / GROUP VIEW ──────────────────────────────── */}
        {panelKind === "chat" && activeConversation && (
          <>
            <div className={styles.sideCard}>
              <div className="flex items-center gap-3">
                {activeConversation.isGroup ? (
                  <span
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: "var(--aloft-radius-sm, 10px)",
                      overflow: "hidden",
                      display: "inline-flex",
                      flexShrink: 0,
                    }}
                  >
                    <PixelCrest
                      seed={activeConversation.name || String(activeConversation.id)}
                      size={40}
                    />
                  </span>
                ) : (
                  (() => {
                    const partner =
                      activeConversation.participants.find(
                        (p) => p.id !== currentUser?.id
                      ) ?? activeConversation.participants[0];
                    const partnerFriend = partner
                      ? friendById.get(partner.id)
                      : undefined;
                    const partnerOnline = Boolean(
                      partnerFriend?.isOnline ?? partner?.isOnline
                    );
                    const name =
                      partner?.name || partner?.username || activeConversation.name;
                    return (
                      <DecoratedAvatar
                        avatarUrl={partner?.avatarUrl ?? activeConversation.avatarUrl}
                        name={name}
                        username={partner?.username}
                        size={40}
                        style={extractProfileStyle(
                          partnerFriend?.characterConfig ?? partner?.characterConfig
                        )}
                        presence={
                          partnerFriend?.isStudying
                            ? "studying"
                            : partnerOnline
                              ? "online"
                              : "offline"
                        }
                        compact
                        fallbackClassName={styles.avatarFallback}
                      />
                    );
                  })()
                )}

                <div className="min-w-0 flex flex-col">
                  <span className="text-[13.5px] font-semibold truncate">
                    {activeConversation.isGroup
                      ? activeConversation.name
                      : activeConversation.participants.find(
                          (p) => p.id !== currentUser?.id
                        )?.name ||
                        activeConversation.participants.find(
                          (p) => p.id !== currentUser?.id
                        )?.username ||
                        activeConversation.name}
                  </span>
                  <span
                    className={`${styles.instrumentReadout} text-[11px]`}
                    style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                  >
                    {activeConversation.participants.length} member
                    {activeConversation.participants.length === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
            </div>

            {/* Pinned Messages */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-0.5">
                <span className={`${styles.sectionEyebrow} flex items-center gap-1.5`}>
                  <Pin size={11} />
                  <span>Pinned messages</span>
                </span>
                <span
                  className={`${styles.instrumentReadout} text-[11px] tabular-nums`}
                  style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                >
                  {pinnedMessages.length}
                </span>
              </div>

              {pinnedMessages.length === 0 ? (
                <div className={styles.sideCard}>
                  <p
                    className="text-[12px]"
                    style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                  >
                    No pinned messages yet.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {pinnedMessages.map((pin) => (
                    <motion.div
                      key={pin.id}
                      className={styles.sideCard}
                      style={{ padding: "8px 10px" }}
                      whileHover={reducedMotion ? undefined : { y: -1 }}
                      transition={{ duration: 0.14 }}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <span className="block text-[12px] font-semibold leading-snug truncate">
                            {pin.authorName}
                          </span>
                          <p
                            className="text-[12px] leading-snug line-clamp-2 break-words mt-0.5"
                            style={{ color: "var(--aloft-ink-soft, var(--text-secondary))" }}
                          >
                            {pin.content}
                          </p>
                        </div>
                        <motion.button
                          type="button"
                          whileTap={reducedMotion ? undefined : tapPress}
                          onClick={() => handleUnpin(pin.id)}
                          className={`${styles.iconBtn} min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 md:w-6 md:h-6 shrink-0`}
                          aria-label={`Unpin message from ${pin.authorName}`}
                          title="Unpin message"
                        >
                          <X size={13} />
                        </motion.button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>

            {/* Grouped Members: Studying Now, Online, Offline */}
            {(() => {
              const studyingList: typeof activeConversation.participants = [];
              const onlineList: typeof activeConversation.participants = [];
              const offlineList: typeof activeConversation.participants = [];

              for (const p of activeConversation.participants) {
                const friend = friendById.get(p.id);
                if (friend?.isStudying) studyingList.push(p);
                else if (friend?.isOnline ?? p.isOnline) onlineList.push(p);
                else offlineList.push(p);
              }

              const groups = [
                { key: "studying", label: "Studying Now", items: studyingList, status: "studying" as const },
                { key: "online", label: "Online", items: onlineList, status: "online" as const },
                { key: "offline", label: "Offline", items: offlineList, status: "offline" as const },
              ].filter((g) => g.items.length > 0);

              return groups.map((group) => (
                <div key={group.key} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className={styles.sectionEyebrow}>{group.label}</span>
                    <span
                      className={`${styles.instrumentReadout} text-[11px] tabular-nums`}
                      style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                    >
                      {group.items.length}
                    </span>
                  </div>

                  {group.items.map((p) => {
                    const friend = friendById.get(p.id);
                    const display = p.name || p.username;
                    const statusLabel =
                      group.status === "studying"
                        ? friend
                          ? `Studying · ${formatStudyHHMMSS(getLiveSeconds(friend, nowMs))}`
                          : "Studying"
                        : group.status === "online"
                          ? "Online"
                          : `@${p.username}`;

                    return (
                      <motion.div
                        key={p.id}
                        className={styles.sideCard}
                        style={{ padding: "7px 10px" }}
                        whileHover={reducedMotion ? undefined : { y: -1 }}
                        transition={{ duration: 0.14 }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProfile?.(p.username)}
                            className="flex items-center gap-2.5 flex-1 min-w-0 min-h-[44px] md:min-h-0 bg-transparent border-0 p-0 text-left cursor-pointer"
                          >
                            <DecoratedAvatar
                              avatarUrl={p.avatarUrl}
                              name={display}
                              username={p.username}
                              size={30}
                              style={extractProfileStyle(
                                friend?.characterConfig ?? p.characterConfig
                              )}
                              presence={group.status}
                              compact
                              fallbackClassName={styles.avatarFallback}
                            />
                            <span className="min-w-0 flex-1 flex flex-col">
                              <span className="text-[12.5px] font-semibold leading-tight truncate">
                                {display}
                              </span>
                              <span
                                className={`${styles.instrumentReadout} text-[11px] leading-tight truncate tabular-nums`}
                                style={{
                                  color:
                                    group.status === "studying"
                                      ? "var(--aloft-positive, var(--status-green))"
                                      : "var(--aloft-ink-faint, var(--text-muted))",
                                }}
                              >
                                {statusLabel}
                              </span>
                            </span>
                          </button>

                          {hasActiveParty && onInviteToParty && p.id !== currentUser?.id && (
                            <motion.button
                              type="button"
                              whileTap={reducedMotion ? undefined : tapPress}
                              onClick={() => onInviteToParty(p.id)}
                              className={`${styles.iconBtn} min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 md:w-[26px] md:h-[26px] shrink-0`}
                              title="Invite to Focus Room"
                              aria-label={`Invite ${display} to Focus Room`}
                            >
                              <Sparkles size={12} />
                            </motion.button>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              ));
            })()}

            {folders.length > 0 && onToggleConversationInFolder && (
              <div className="flex flex-col gap-2">
                <span className={styles.sectionEyebrow}>Quick actions · Folders</span>
                <div className={styles.sideCard}>
                  {folders.map((folder) => {
                    const assigned = folder.conversationIds.includes(
                      activeConversation.id
                    );
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() =>
                          onToggleConversationInFolder(folder.id, activeConversation.id)
                        }
                        className={styles.menuItem}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Folder size={13} />
                          <span className="truncate">{folder.name}</span>
                        </span>
                        {assigned && (
                          <Check
                            size={13}
                            style={{
                              color: "var(--aloft-accent-ink, var(--accent-text-light))",
                            }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {/* ─── SERVER VIEW ─────────────────────────────────────────── */}
        {panelKind === "server" && activeServer && (
          <>
            <div className={styles.sideCard}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold truncate">
                  {activeServer.name}
                </span>
                {onInviteServer && (
                  <button
                    type="button"
                    onClick={() => onInviteServer(activeServer.id)}
                    className={styles.iconBtn}
                    style={{ width: 28, height: 28 }}
                    title="Invite people"
                    aria-label="Invite people"
                  >
                    <UserPlus size={13} />
                  </button>
                )}
              </div>
              <div
                className={`${styles.instrumentReadout} grid grid-cols-2 gap-2 text-[11px]`}
                style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
              >
                <span>
                  {activeServer.categories.reduce(
                    (sum, cat) => sum + cat.channels.length,
                    0
                  )}{" "}
                  channels
                </span>
                <span>{activeServer.roles.length} roles</span>
                <span>{activeServer.categories.length} categories</span>
                <span>
                  {Object.values(activeServer.messages).reduce(
                    (sum, msgs) => sum + msgs.length,
                    0
                  )}{" "}
                  messages
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopyInvite(activeServer.inviteCode)}
                className={styles.btnSecondary}
                style={{ height: 30, fontSize: 12 }}
              >
                {copiedInvite ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedInvite ? "Invite copied" : "Copy invite code"}</span>
              </button>
              {activeServer.isOfficial && onLeaveServer && (
                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    onLeaveServer(activeServer.id);
                  }}
                  className={styles.btnSecondary}
                  style={{
                    height: 30,
                    fontSize: 12,
                    color: "var(--aloft-critical, var(--status-red))",
                  }}
                >
                  <LogOut size={13} />
                  <span>Leave Sylf server</span>
                </button>
              )}
            </div>

            {/* Pinned Messages */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className={`${styles.sectionEyebrow} flex items-center gap-1.5`}>
                  <Pin size={11} />
                  <span>Pinned messages</span>
                </span>
                <span
                  className={`${styles.instrumentReadout} text-[11px]`}
                  style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                >
                  {pinnedMessages.length}
                </span>
              </div>

              {pinnedMessages.length === 0 ? (
                <div className={styles.sideCard}>
                  <p
                    className="text-[12px]"
                    style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                  >
                    No pinned messages yet.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {pinnedMessages.map((pin) => (
                    <div
                      key={pin.id}
                      className={styles.sideCard}
                      style={{ padding: "8px 10px" }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="block text-[12px] font-semibold truncate">
                            {pin.authorName}
                          </span>
                          <p
                            className="text-[12px] leading-snug line-clamp-2 break-words mt-0.5"
                            style={{ color: "var(--aloft-ink-soft, var(--text-secondary))" }}
                          >
                            {pin.content}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUnpin(pin.id)}
                          className={`${styles.iconBtn} min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 md:w-6 md:h-6 shrink-0`}
                          aria-label={`Unpin message from ${pin.authorName}`}
                          title="Unpin message"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Grouped Members: Owner, Studying Now, Online, Offline/Members */}
            {(() => {
              const primaryRoleColor = activeServer.roles[0]?.colour;
              type ServerMemberRow = {
                id: number;
                name: string;
                username: string;
                avatarUrl?: string | null;
                characterConfig?: Record<string, unknown> | null;
                status: "studying" | "online" | "offline";
                studySeconds?: number;
                roleColor?: string;
                roleLabel?: string;
                isOwnerRole?: boolean;
              };

              const rows: ServerMemberRow[] = [];

              if (activeServer.members && activeServer.members.length > 0) {
                const roleMap = new Map(activeServer.roles.map((r) => [r.id, r]));
                for (const m of activeServer.members) {
                  const friend = friendById.get(m.id);
                  const role = roleMap.get(m.roleId);
                  const isOwnerRole = role?.name.toLowerCase() === "owner";
                  rows.push({
                    id: m.id,
                    name: activeServer.nicknames[m.id] || m.name || m.username,
                    username: m.username,
                    avatarUrl: m.avatarUrl,
                    characterConfig: m.characterConfig ?? friend?.characterConfig,
                    status: friend?.isStudying
                      ? "studying"
                      : m.isOnline || friend?.isOnline
                        ? "online"
                        : "offline",
                    studySeconds: friend?.isStudying
                      ? getLiveSeconds(friend, nowMs)
                      : undefined,
                    roleColor: isOwnerRole ? role?.colour : undefined,
                    roleLabel: isOwnerRole ? role?.name : undefined,
                    isOwnerRole,
                  });
                }
              } else {
                const seen = new Set<number>();
                if (currentUser && currentUser.username) {
                  seen.add(currentUser.id);
                  rows.push({
                    id: currentUser.id,
                    name:
                      activeServer.nicknames[currentUser.id] ||
                      currentUser.name ||
                      currentUser.username,
                    username: currentUser.username,
                    avatarUrl: currentUser.avatarUrl,
                    characterConfig: currentUser.characterConfig,
                    status: "online",
                    roleColor: primaryRoleColor,
                  });
                }

                for (const f of friends) {
                  if (seen.has(f.id)) continue;
                  seen.add(f.id);
                  rows.push({
                    id: f.id,
                    name: activeServer.nicknames[f.id] || f.name || f.username,
                    username: f.username,
                    avatarUrl: f.avatarUrl,
                    characterConfig: f.characterConfig,
                    status: f.isStudying
                      ? "studying"
                      : f.isOnline
                        ? "online"
                        : "offline",
                    studySeconds: f.isStudying ? getLiveSeconds(f, nowMs) : undefined,
                  });
                }
              }

              const ownerItems = rows.filter((r) => r.isOwnerRole);
              const nonOwners = rows.filter((r) => !r.isOwnerRole);

              const groups = [
                ...(ownerItems.length > 0
                  ? [{ key: "owner", label: "Owner", items: ownerItems }]
                  : []),
                {
                  key: "studying",
                  label: "Studying Now",
                  items: nonOwners.filter((r) => r.status === "studying"),
                },
                {
                  key: "online",
                  label: "Online",
                  items: nonOwners.filter((r) => r.status === "online"),
                },
                {
                  key: "offline",
                  label: activeServer.isOfficial ? "Members" : "Offline",
                  items: nonOwners.filter((r) => r.status === "offline"),
                },
              ].filter((g) => g.items.length > 0);

              return groups.map((group) => (
                <div key={group.key} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className={styles.sectionEyebrow}>{group.label}</span>
                    <span
                      className={`${styles.instrumentReadout} text-[11px] tabular-nums`}
                      style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                    >
                      {group.items.length}
                    </span>
                  </div>
                  {group.items.map((m) => (
                    <motion.div
                      key={m.id}
                      className={styles.sideCard}
                      style={{ padding: "7px 10px" }}
                      whileHover={reducedMotion ? undefined : { y: -1 }}
                      transition={{ duration: 0.14 }}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProfile?.(m.username)}
                        className="flex items-center gap-2.5 w-full min-w-0 min-h-[44px] md:min-h-0 bg-transparent border-0 p-0 text-left cursor-pointer"
                      >
                        <DecoratedAvatar
                          avatarUrl={m.avatarUrl}
                          name={m.name}
                          username={m.username}
                          size={30}
                          style={extractProfileStyle(m.characterConfig)}
                          presence={m.status}
                          compact
                          fallbackClassName={styles.avatarFallback}
                        />
                        <span className="min-w-0 flex-1 flex flex-col">
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span
                              className="text-[12.5px] font-semibold leading-tight truncate"
                              style={m.roleColor ? { color: m.roleColor } : undefined}
                            >
                              {m.name}
                            </span>
                            {m.roleLabel && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[9.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full shrink-0"
                                style={{
                                  color: m.roleColor,
                                  border: `1px solid ${m.roleColor}`,
                                }}
                              >
                                <Crown size={9} aria-hidden="true" />
                                {m.roleLabel}
                              </span>
                            )}
                          </span>
                          <span
                            className={`${styles.instrumentReadout} text-[11px] leading-tight truncate tabular-nums`}
                            style={{
                              color:
                                m.status === "studying"
                                  ? "var(--aloft-positive, var(--status-green))"
                                  : "var(--aloft-ink-faint, var(--text-muted))",
                            }}
                          >
                            {m.status === "studying" && typeof m.studySeconds === "number"
                              ? `Studying · ${formatStudyHHMMSS(m.studySeconds)}`
                              : m.status === "online"
                                ? "Online"
                                : `@${m.username}`}
                          </span>
                        </span>
                      </button>
                    </motion.div>
                  ))}
                </div>
              ));
            })()}
          </>
        )}

        {/* ─── FOCUS PARTY VIEW ────────────────────────────────────── */}
        {panelKind === "party" && (
          <div className="flex flex-col gap-3">
            <div className={styles.sideCard}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold truncate">
                  {partySummary?.name || "Focus Room"}
                </span>
                {partySummary?.isSessionLive && (
                  <span className={styles.studyingChip}>
                    <span className={styles.liveDot} aria-hidden="true" />
                    Live
                  </span>
                )}
              </div>
              {partySummary ? (
                <div
                  className={`${styles.instrumentReadout} flex items-center justify-between text-[12px]`}
                  style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                >
                  <span>{partySummary.memberCount} / 4 members</span>
                  {typeof partySummary.collectiveSeconds === "number" && (
                    <span>{formatStudyHHMMSS(partySummary.collectiveSeconds)}</span>
                  )}
                </div>
              ) : (
                <p
                  className="text-[12.5px]"
                  style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                >
                  Open a room or join a friend&apos;s to study together in real time.
                </p>
              )}
            </div>

            {partySummary?.members && partySummary.members.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className={styles.sectionEyebrow}>Members</span>
                {partySummary.members.map((member) => {
                  const display = member.name || member.username;
                  return (
                    <div
                      key={member.userId}
                      className={styles.sideCard}
                      style={{ padding: "8px 10px" }}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProfile?.(member.username)}
                        className="flex items-center justify-between gap-2 w-full min-h-[44px] md:min-h-0 bg-transparent border-0 p-0 text-left cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <DecoratedAvatar
                            avatarUrl={member.avatarUrl}
                            name={display}
                            username={member.username}
                            size={28}
                            style={extractProfileStyle(
                              friendById.get(member.userId)?.characterConfig ??
                                member.characterConfig
                            )}
                            presence={
                              member.timerState === "FOCUSING"
                                ? "studying"
                                : "online"
                            }
                            compact
                            fallbackClassName={styles.avatarFallback}
                          />
                          <span className="text-[12.5px] font-semibold truncate">
                            {display}
                          </span>
                        </span>
                        {member.timerState && (
                          <span
                            className={`${styles.instrumentReadout} text-[10.5px]`}
                            style={{
                              color:
                                member.timerState === "FOCUSING"
                                  ? "var(--aloft-positive, var(--status-green))"
                                  : "var(--aloft-ink-faint, var(--text-muted))",
                            }}
                          >
                            {member.timerState}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
