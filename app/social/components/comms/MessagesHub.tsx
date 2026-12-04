"use client";

// ============================================================================
// MessagesHub — direct messages on the Social page
// ============================================================================
// A friends dock across the top (who's online or studying, one tap to open a
// DM) above a thread list with unread notches, companion avatars, rank chips
// and a live "Studying" tag for friends who are focusing right now.
// ============================================================================

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { MessageSquarePlus, Search, X } from "lucide-react";
import type { SelectedPixelCompanion } from "@/lib/pixel-companion-contract";
import { PartyCharacter } from "../focus-party/PartyVisuals";
import styles from "./Comms.module.css";
import { CommsAvatar, PixelBubble, cx, shortStamp } from "./CommsParts";

export interface CommsParticipant {
  id: number;
  name: string | null;
  username: string;
  hunterRank: string;
  level?: number;
  avatarUrl?: string | null;
  companion?: SelectedPixelCompanion;
  isOnline: boolean;
}

export interface CommsConversation {
  id: number;
  name: string;
  avatarUrl?: string | null;
  isGroup: boolean;
  hasUnread: boolean;
  participants: CommsParticipant[];
  lastMessage: { content: string; senderName: string; senderId: number; createdAt: string } | null;
  updatedAt: string;
}

export interface CommsFriend {
  id: number;
  name: string | null;
  username: string;
  companion?: SelectedPixelCompanion;
  isOnline: boolean;
  isStudying: boolean;
}

interface MessagesHubProps {
  conversations: CommsConversation[];
  friends: CommsFriend[];
  currentUserId: number | null;
  onMessageFriend: (friendId: number) => void;
  onBrowseFriends: () => void;
  onPrefetch?: (href: string) => void;
}

export function MessagesHub({
  conversations,
  friends,
  currentUserId,
  onMessageFriend,
  onBrowseFriends,
  onPrefetch,
}: MessagesHubProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const friendById = useMemo(() => new Map(friends.map((f) => [f.id, f])), [friends]);
  const dock = useMemo(
    () =>
      friends
        .filter((f) => f.isOnline || f.isStudying)
        .sort((a, b) => Number(b.isStudying) - Number(a.isStudying))
        .slice(0, 16),
    [friends]
  );

  const unreadCount = conversations.filter((c) => c.hasUnread).length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter((dm) => {
      if (filter === "unread" && !dm.hasUnread) return false;
      if (!q) return true;
      const other = dm.participants.find((p) => p.id !== currentUserId) || dm.participants[0];
      const name = (other?.name || other?.username || dm.name || "").toLowerCase();
      return name.includes(q) || (dm.lastMessage?.content || "").toLowerCase().includes(q);
    });
  }, [conversations, filter, query, currentUserId]);

  return (
    <div className={styles.root} data-testid="messages-hub">
      <div className={styles.head}>
        <div className={styles.headTitle}>
          <span className={styles.eyebrow}>Direct messages</span>
          <h2 className={cx(styles.display, styles.title)}>Messages</h2>
        </div>
        {conversations.length > 0 && (
          <div className={styles.headTools}>
            <div className={styles.segment} role="tablist" aria-label="Filter conversations">
              <button
                type="button"
                role="tab"
                aria-selected={filter === "all"}
                className={cx(styles.segmentBtn, filter === "all" && styles.segmentActive)}
                onClick={() => setFilter("all")}
              >
                All {conversations.length}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === "unread"}
                className={cx(styles.segmentBtn, filter === "unread" && styles.segmentActive)}
                onClick={() => setFilter("unread")}
              >
                Unread {unreadCount}
              </button>
            </div>
            <div className={styles.search}>
              <Search size={15} />
              <input
                type="text"
                className={styles.input}
                placeholder="Search conversations..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search conversations"
              />
              {query && (
                <button type="button" className={styles.clear} onClick={() => setQuery("")} aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {dock.length > 0 && (
        <section className={styles.dock} aria-label="Friends online now">
          <div className={styles.dockHead}>
            <span className={styles.eyebrow}>Online now · {dock.length}</span>
            <span className={styles.muted} style={{ fontSize: 12, fontWeight: 700 }}>
              Tap to message
            </span>
          </div>
          <div className={styles.dockList}>
            {dock.map((f) => (
              <button
                key={f.id}
                type="button"
                className={styles.dockItem}
                onClick={() => onMessageFriend(f.id)}
                aria-label={`Message ${f.name || f.username}`}
              >
                <span className={styles.dockPortrait}>
                  <PartyCharacter companion={f.companion} name={f.name || f.username} size={52} label={`${f.username} companion`} />
                </span>
                <span className={styles.dockName}>{f.name || f.username}</span>
                <span className={cx(styles.dockStatus, f.isStudying && styles.dockStatusFocus)}>
                  <span className={styles.dot} />
                  {f.isStudying ? "Studying" : "Online"}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {conversations.length === 0 ? (
        <div className={styles.empty}>
          <PixelBubble />
          <h3 className={cx(styles.display, styles.emptyTitle)}>No messages yet</h3>
          <p className={styles.emptyText}>Open a chat from a friend&apos;s card, or tap someone in the online dock.</p>
          <button type="button" className={styles.btnPrimary} onClick={onBrowseFriends}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <MessageSquarePlus size={16} />
              Browse friends
            </span>
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className={styles.noMatch}>
          {query ? <>No conversations match &ldquo;{query}&rdquo;.</> : "You're all caught up."}
        </p>
      ) : (
        <ul className={styles.list}>
          {shown.map((dm) => {
            const other = dm.participants.find((p) => p.id !== currentUserId) || dm.participants[0];
            const name = other?.name || other?.username || dm.name;
            const href = `/social/chat/${dm.id}`;
            const studying = other ? friendById.get(other.id)?.isStudying : false;
            return (
              <li key={dm.id}>
                <Link
                  href={href}
                  className={cx(styles.thread, dm.hasUnread && styles.threadUnread)}
                  onMouseEnter={() => onPrefetch?.(href)}
                  data-testid={`dm-thread-${dm.id}`}
                >
                  <CommsAvatar avatarUrl={other?.avatarUrl} companion={other?.companion} name={name} online={other?.isOnline} />
                  <span className={styles.threadBody}>
                    <span className={styles.threadNameRow}>
                      <span className={styles.threadName}>{name}</span>
                      {other?.hunterRank && <span className={styles.rank}>{other.hunterRank}</span>}
                      {studying && (
                        <span className={cx(styles.tag, styles.tagFocus)}>
                          <span className={styles.dot} />
                          Studying
                        </span>
                      )}
                    </span>
                    <span className={cx(styles.preview, dm.hasUnread && styles.previewUnread)} style={{ display: "block" }}>
                      {dm.lastMessage ? (
                        <>
                          {dm.lastMessage.senderId === currentUserId && <span className={styles.previewWho}>You: </span>}
                          {dm.lastMessage.content}
                        </>
                      ) : (
                        <em>Say hi. No messages yet.</em>
                      )}
                    </span>
                  </span>
                  <span className={styles.meta}>
                    <span className={styles.time}>{shortStamp(dm.lastMessage?.createdAt ?? dm.updatedAt)}</span>
                    {dm.hasUnread && <span className={styles.newChip}>NEW</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
