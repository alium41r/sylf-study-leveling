"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Code2,
  Search,
  SendHorizontal,
  SmilePlus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type {
  LocalePrefs,
  ServerChannel,
  ServerMessage,
  ServerRole,
  SocialFriend,
  StudyServer,
} from "@/lib/social-rooms";
import { UserAvatar } from "@/app/components/UserAvatar";
import { FocusPartySection } from "@/app/social/components/focus-party/FocusPartySection";
import { ChannelIcon } from "./ChannelsSidebar";
import styles from "./ChannelsStage.module.css";

export interface ServerChannelStageProps {
  server: StudyServer;
  channel: ServerChannel;
  currentUserId: number | null;
  friends?: SocialFriend[];
  localePrefs?: LocalePrefs;
  sidePanelOpen?: boolean;
  /** Optional map of authorId -> role for role-colored name badges. */
  memberRoles?: Record<number, ServerRole | undefined>;
  /** Optional external reactions map: messageId -> { emoji -> userIds[] }. */
  reactionsByMessageId?: Record<string, Record<string, number[]>>;
  onSendMessage: (serverId: string, channelId: string, content: string) => void;
  onDeleteMessage?: (serverId: string, channelId: string, messageId: string) => void;
  onToggleReaction?: (messageId: string, emoji: string) => void;
  onInvite: (serverId: string) => void;
  onExportCode: (serverId: string) => void;
  onToggleSidePanel?: () => void;
  onOpenProfile?: (username: string) => void;
}

const QUICK_EMOJIS = ["👍", "🔥", "✨", "📚", "💜"] as const;
const GROUP_WINDOW_MS = 5 * 60 * 1000;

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

export function ServerChannelStage({
  server,
  channel,
  currentUserId,
  friends = [],
  localePrefs,
  sidePanelOpen = false,
  memberRoles,
  reactionsByMessageId,
  onSendMessage,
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
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const isPartyChannel = channel.kind === "voice" || channel.kind === "focus";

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

  const messages: ServerMessage[] = useMemo(
    () => server.messages[channel.id] ?? [],
    [server.messages, channel.id]
  );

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

  useEffect(() => {
    if (!isPartyChannel && !searchQuery) {
      feedEndRef.current?.scrollIntoView({ block: "end" });
    }
  }, [messages.length, channel.id, isPartyChannel, searchQuery]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(server.id, channel.id, trimmed);
    setDraft("");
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

  const resolveRoleForAuthor = (authorId: number): ServerRole | undefined => {
    if (memberRoles?.[authorId]) return memberRoles[authorId];
    if (authorId === server.ownerId) return server.roles[0];
    return undefined;
  };

  const effectiveReactions = reactionsByMessageId ?? localReactions;

  return (
    <section
      className={`${styles.stageRoot} ${styles.interfaceText}`}
      aria-labelledby="server-channel-heading"
    >
      {/* Channel Header */}
      <header className={styles.stageHeader}>
        <div className={styles.stageTitleGroup}>
          <ChannelIcon channel={channel} size={18} />
          <h1
            id="server-channel-heading"
            aria-label={channel.kind === "text" ? `# ${channel.name}` : channel.name}
            className={`${styles.stageTitle} ${styles.voiceTitle} truncate`}
          >
            {channel.name}
          </h1>
          {channel.topic && (
            <span className={styles.stageTopic} title={channel.topic}>
              {channel.topic}
            </span>
          )}
        </div>

        <div className={styles.stageActions}>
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
            className={styles.btnSecondary}
            style={{ height: 32, padding: "0 11px", fontSize: 12.5 }}
          >
            <UserPlus size={14} />
            <span>Invite</span>
          </button>

          <button
            type="button"
            onClick={() => onExportCode(server.id)}
            className={styles.btnSecondary}
            style={{ height: 32, padding: "0 11px", fontSize: 12.5 }}
          >
            <Code2 size={14} />
            <span>Export code</span>
          </button>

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

      {/* Voice / Focus Channel -> Embed FocusPartySection */}
      {isPartyChannel ? (
        <div className={styles.stageBody}>
          <FocusPartySection friends={partyFriends} />
        </div>
      ) : (
        <>
          {/* In-channel search bar */}
          {searchOpen && (
            <div className={styles.channelSearchBar}>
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
            </div>
          )}

          {/* Grouped Message Feed */}
          <div className={styles.messagesFeed} role="log" aria-label={`#${channel.name} messages`}>
            <div className={styles.channelIntro}>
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
                  : "No messages yet. Say hello below."}
              </p>
            ) : (
              filteredMessages.map((msg, idx) => {
                const prev = idx > 0 ? filteredMessages[idx - 1] : null;
                const isGrouped =
                  Boolean(prev) &&
                  prev!.authorId === msg.authorId &&
                  msg.createdAt - prev!.createdAt < GROUP_WINDOW_MS;
                const displayName =
                  server.nicknames[msg.authorId] ||
                  msg.authorName ||
                  msg.authorUsername;
                const role = resolveRoleForAuthor(msg.authorId);
                const msgReactions = effectiveReactions[msg.id] ?? {};
                const reactionEntries = Object.entries(msgReactions).filter(
                  ([, users]) => users.length > 0
                );
                const isOwn = currentUserId !== null && msg.authorId === currentUserId;
                const pickerOpen = openReactionPickerId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`${styles.messageRow} ${
                      !isGrouped ? styles.messageGroupStart : ""
                    }`}
                  >
                    {/* Hover Actions */}
                    <div className={styles.messageActionsHover}>
                      <button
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
                        <div className="flex items-center gap-0.5 px-1">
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

                      {isOwn && onDeleteMessage && (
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
                        className="bg-transparent border-0 p-0 cursor-pointer shrink-0 mt-0.5"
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
                        </div>
                      )}

                      <p
                        className="text-[13.5px] leading-relaxed whitespace-pre-wrap break-words"
                        style={{ color: "var(--aloft-ink, var(--text-primary))" }}
                      >
                        {msg.content}
                      </p>

                      {reactionEntries.length > 0 && (
                        <div className={styles.reactionRow}>
                          {reactionEntries.map(([emoji, users]) => {
                            const reacted = users.includes(currentUserId ?? 0);
                            return (
                              <button
                                key={emoji}
                                type="button"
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
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Composer */}
          <div className={styles.composerWrap}>
            <form onSubmit={handleSubmit} className={styles.composerForm}>
              <textarea
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                placeholder={`Message #${channel.name}`}
                aria-label={`Message #${channel.name}`}
                className={styles.composerInput}
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className={styles.btnAccent}
                style={{ height: 32, padding: "0 12px" }}
                aria-label="Send message"
              >
                <SendHorizontal size={14} />
              </button>
            </form>
          </div>
        </>
      )}
    </section>
  );
}
