"use client";

// ============================================================================
// GroupsHub — study groups on the Social page
// ============================================================================
// Groups are squad cards: a banner over a voxel edge, an emblem (the group's
// image or a generated pixel crest), a member stack, live online count and the
// latest message. The first tile always forms a new group.
// ============================================================================

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Plus, Search, Users, X } from "lucide-react";
import styles from "./Comms.module.css";
import { PixelBubble, PixelCrest, cx, initialOf, shortStamp } from "./CommsParts";
import type { CommsConversation } from "./MessagesHub";

interface GroupsHubProps {
  groups: CommsConversation[];
  currentUserId: number | null;
  onCreate: () => void;
  onPrefetch?: (href: string) => void;
}

export function GroupsHub({ groups, currentUserId, onCreate, onPrefetch }: GroupsHubProps) {
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) => (g.name || "").toLowerCase().includes(q) || (g.lastMessage?.content || "").toLowerCase().includes(q)
    );
  }, [groups, query]);

  return (
    <div className={styles.root} data-testid="groups-hub">
      <div className={styles.head}>
        <div className={styles.headTitle}>
          <span className={styles.eyebrow}>
            {groups.length} {groups.length === 1 ? "group" : "groups"}
          </span>
          <h2 className={cx(styles.display, styles.title)}>Groups</h2>
        </div>
        <div className={styles.headTools}>
          {groups.length > 0 && (
            <div className={styles.search}>
              <Search size={15} />
              <input
                type="text"
                className={styles.input}
                placeholder="Search groups..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search groups"
              />
              {query && (
                <button type="button" className={styles.clear} onClick={() => setQuery("")} aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </div>
          )}
          <button type="button" className={styles.btnPrimary} onClick={onCreate} data-testid="create-group-btn">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Plus size={16} strokeWidth={3} />
              Create group
            </span>
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className={styles.empty}>
          <PixelBubble />
          <h3 className={cx(styles.display, styles.emptyTitle)}>No groups yet</h3>
          <p className={styles.emptyText}>
            Form a group with friends to plan sessions, share progress and keep each other going.
          </p>
          <button type="button" className={styles.btnPrimary} onClick={onCreate}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Plus size={16} strokeWidth={3} />
              Form a group
            </span>
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className={styles.noMatch}>No groups match &ldquo;{query}&rdquo;.</p>
      ) : (
        <ul className={styles.grid}>
          {!query && (
            <li>
              <button type="button" className={styles.createTile} onClick={onCreate} style={{ width: "100%", height: "100%" }}>
                <span className={styles.createIcon}>
                  <Plus size={28} strokeWidth={3} />
                </span>
                <span className={cx(styles.display, styles.createTitle)}>New group</span>
                <span className={styles.createHint}>Pick friends, give it a name, get a crest.</span>
              </button>
            </li>
          )}
          {shown.map((group) => {
            const href = `/social/chat/${group.id}`;
            const online = group.participants.filter((p) => p.isOnline).length;
            const stack = group.participants.slice(0, 5);
            const extra = group.participants.length - stack.length;
            const who =
              group.lastMessage &&
              (group.lastMessage.senderId === currentUserId ? "You" : group.lastMessage.senderName || "Someone");
            return (
              <li key={group.id}>
                <Link
                  href={href}
                  className={styles.squadCard}
                  onMouseEnter={() => onPrefetch?.(href)}
                  data-testid={`group-card-${group.id}`}
                  style={{ height: "100%" }}
                >
                  <span className={styles.squadBanner}>
                    <span className={styles.squadEmblem}>
                      {group.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={group.avatarUrl} alt="" />
                      ) : (
                        <PixelCrest seed={`${group.id}:${group.name}`} size={58} />
                      )}
                    </span>
                    {group.hasUnread && (
                      <span className={cx(styles.newChip, styles.squadUnread)}>NEW</span>
                    )}
                  </span>
                  <span className={styles.squadBody}>
                    <span className={cx(styles.display, styles.squadName)}>{group.name}</span>
                    <span className={styles.squadStats}>
                      <span className={styles.stack} aria-hidden="true">
                        {stack.map((p) => (
                          <span key={p.id} className={styles.stackItem}>
                            {p.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={p.avatarUrl} alt="" />
                            ) : (
                              initialOf(p.name || p.username)
                            )}
                          </span>
                        ))}
                        {extra > 0 && <span className={styles.stackItem}>+{extra}</span>}
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Users size={12} />
                        {group.participants.length}
                      </span>
                      {online > 0 && (
                        <span className={styles.online}>
                          <span className={styles.dot} />
                          {online} online
                        </span>
                      )}
                    </span>
                    <span className={cx(styles.squadLast, group.hasUnread && styles.previewUnread)}>
                      {group.lastMessage ? (
                        <>
                          <span className={styles.previewWho}>{who}: </span>
                          {group.lastMessage.content}
                        </>
                      ) : (
                        <em>No messages yet. Break the ice.</em>
                      )}
                    </span>
                    <span className={styles.squadFoot}>
                      <span className={styles.time}>{shortStamp(group.lastMessage?.createdAt ?? group.updatedAt)}</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                        Open
                        <ChevronRight size={14} />
                      </span>
                    </span>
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
