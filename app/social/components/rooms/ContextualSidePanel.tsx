"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Flame,
  Folder,
  MessageSquare,
  Sparkles,
  UserPlus,
  Users,
  X,
} from "lucide-react";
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
  onToggleConversationInFolder,
}: ContextualSidePanelProps) {
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [fallbackNowMs] = useState(() => Date.now());
  const nowMs = nowMsProp ?? fallbackNowMs;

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
      className={`${styles.sidePanel} ${styles.interfaceText}`}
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
            className={styles.iconBtn}
            style={{ width: 28, height: 28 }}
            aria-label="Close side panel"
            title="Close panel"
          >
            <X size={14} />
          </button>
        )}
      </header>

      <div className={styles.sidePanelBody}>
        {/* ─── PEOPLE VIEW ─────────────────────────────────────────── */}
        {panelKind === "people" && (
          <>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className={styles.sectionEyebrow}>Online &amp; studying now</span>
                <span
                  className={`${styles.instrumentReadout} text-[11px]`}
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
                      <div key={friend.id} className={styles.sideCard} style={{ padding: "8px 10px" }}>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProfile?.(friend.username)}
                            className="flex items-center gap-2 min-w-0 bg-transparent border-0 p-0 text-left cursor-pointer"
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
                            <span className="min-w-0 flex flex-col">
                              <span className="text-[12.5px] font-semibold truncate">
                                {display}
                              </span>
                              <span
                                className={`${styles.instrumentReadout} text-[11px]`}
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
                            <button
                              type="button"
                              onClick={() => onMessageFriend(friend.id)}
                              className={styles.iconBtn}
                              style={{ width: 28, height: 28 }}
                              title={`Message ${display}`}
                              aria-label={`Message ${display}`}
                            >
                              <MessageSquare size={13} />
                            </button>
                          )}
                        </div>
                      </div>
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

            <div className="flex flex-col gap-2">
              <span className={styles.sectionEyebrow}>Members</span>
              {activeConversation.participants.map((p) => {
                const friend = friendById.get(p.id);
                const studying = Boolean(friend?.isStudying);
                const online = Boolean(friend?.isOnline ?? p.isOnline);
                const display = p.name || p.username;

                return (
                  <div key={p.id} className={styles.sideCard} style={{ padding: "8px 10px" }}>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProfile?.(p.username)}
                        className="flex items-center gap-2 min-w-0 bg-transparent border-0 p-0 text-left cursor-pointer"
                      >
                        <DecoratedAvatar
                          avatarUrl={p.avatarUrl}
                          name={display}
                          username={p.username}
                          size={28}
                          style={extractProfileStyle(
                            friend?.characterConfig ?? p.characterConfig
                          )}
                          presence={
                            studying ? "studying" : online ? "online" : "offline"
                          }
                          compact
                          fallbackClassName={styles.avatarFallback}
                        />
                        <span className="min-w-0 flex flex-col">
                          <span className="text-[12.5px] font-semibold truncate">
                            {display}
                          </span>
                          <span
                            className="text-[11px] truncate"
                            style={{
                              color: studying
                                ? "var(--aloft-positive, var(--status-green))"
                                : "var(--aloft-ink-faint, var(--text-muted))",
                            }}
                          >
                            {studying ? "Studying" : online ? "Online" : `@${p.username}`}
                          </span>
                        </span>
                      </button>

                      {hasActiveParty && onInviteToParty && p.id !== currentUser?.id && (
                        <button
                          type="button"
                          onClick={() => onInviteToParty(p.id)}
                          className={styles.iconBtn}
                          style={{ width: 26, height: 26 }}
                          title="Invite to Focus Room"
                          aria-label={`Invite ${display} to Focus Room`}
                        >
                          <Sparkles size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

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
            </div>

            {/* Roles & Members */}
            {activeServer.roles.map((role, idx) => {
              const roleMembers = idx === 0 && currentUser
                ? [
                    {
                      id: currentUser.id,
                      name:
                        activeServer.nicknames[currentUser.id] ||
                        currentUser.name ||
                        currentUser.username ||
                        "You",
                      username: currentUser.username || "you",
                      avatarUrl: currentUser.avatarUrl,
                      online: true,
                    },
                  ]
                : [];
              return (
                <div key={role.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-[10.5px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
                      style={{
                        border: `1px solid ${role.colour}`,
                        color: role.colour,
                      }}
                    >
                      {role.name}
                    </span>
                    <span
                      className={`${styles.instrumentReadout} text-[11px]`}
                      style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                    >
                      {roleMembers.length}
                    </span>
                  </div>
                  {roleMembers.map((m) => (
                    <div key={m.id} className={styles.sideCard} style={{ padding: "7px 10px" }}>
                      <button
                        type="button"
                        onClick={() => onOpenProfile?.(m.username)}
                        className="flex items-center gap-2 min-w-0 bg-transparent border-0 p-0 text-left cursor-pointer"
                      >
                        <DecoratedAvatar
                          avatarUrl={m.avatarUrl}
                          name={m.name}
                          username={m.username}
                          size={26}
                          style={extractProfileStyle(currentUser?.characterConfig)}
                          presence="online"
                          compact
                          fallbackClassName={styles.avatarFallback}
                        />
                        <span
                          className="text-[12.5px] font-semibold truncate"
                          style={{ color: role.colour }}
                        >
                          {m.name}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              );
            })}

            {friends.filter((f) => f.isOnline || f.isStudying).length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className={styles.sectionEyebrow}>Online friends</span>
                {friends
                  .filter((f) => f.isOnline || f.isStudying)
                  .slice(0, 8)
                  .map((f) => {
                    const display =
                      activeServer.nicknames[f.id] || f.name || f.username;
                    return (
                      <div key={f.id} className={styles.sideCard} style={{ padding: "7px 10px" }}>
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(f.username)}
                          className="flex items-center gap-2 min-w-0 bg-transparent border-0 p-0 text-left cursor-pointer"
                        >
                          <DecoratedAvatar
                            avatarUrl={f.avatarUrl}
                            name={display}
                            username={f.username}
                            size={26}
                            style={extractProfileStyle(f.characterConfig)}
                            presence={f.isStudying ? "studying" : "online"}
                            compact
                            fallbackClassName={styles.avatarFallback}
                          />
                          <span className="text-[12.5px] font-medium truncate">
                            {display}
                          </span>
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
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
                        className="flex items-center justify-between gap-2 w-full bg-transparent border-0 p-0 text-left cursor-pointer"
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
