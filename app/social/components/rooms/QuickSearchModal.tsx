"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Flame,
  Folder,
  MessageSquare,
  Search,
  Server,
  Settings,
  User,
  Users,
  X,
} from "lucide-react";
import type {
  ChatFolder,
  SocialConversation,
  SocialFriend,
  SocialSettingsTab,
  SocialView,
  StudyServer,
} from "@/lib/social-rooms";
import { ChannelIcon } from "./ChannelsSidebar";
import styles from "./ChannelsStage.module.css";
import modalStyles from "./RoomsModals.module.css";

export interface QuickSearchModalProps {
  open: boolean;
  currentUserId: number | null;
  friends: SocialFriend[];
  conversations: SocialConversation[];
  folders: ChatFolder[];
  servers: StudyServer[];
  enableShortcut?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose: () => void;
  onSelectView: (view: SocialView) => void;
  onSelectFocusParty?: () => void;
  onSelectFriend?: (friend: SocialFriend) => void;
  onSelectFolder?: (folderId: string) => void;
  onOpenSettings: (tab: SocialSettingsTab) => void;
}

interface SearchEntry {
  id: string;
  category:
    | "Navigation"
    | "Friends"
    | "Direct messages"
    | "Groups"
    | "Servers"
    | "Channels"
    | "Folders"
    | "Settings";
  label: string;
  subtitle?: string;
  keywords: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

const SETTINGS_ITEMS: Array<{
  tab: SocialSettingsTab;
  label: string;
  keywords: string;
}> = [
  { tab: "account", label: "Settings · Account", keywords: "account email username password" },
  { tab: "profile", label: "Settings · Profile", keywords: "profile bio avatar banner status" },
  { tab: "connections", label: "Settings · Connections", keywords: "connections steam discord spotify" },
  { tab: "privacy", label: "Settings · Privacy", keywords: "privacy dm messages requests" },
  { tab: "appearance", label: "Settings · Appearance", keywords: "appearance theme gradient accent scale" },
  { tab: "voice", label: "Settings · Voice & Audio", keywords: "voice mic audio deafen mute" },
  { tab: "notifications", label: "Settings · Notifications", keywords: "notifications alerts badges" },
  { tab: "language", label: "Settings · Language & Time", keywords: "language 12h 24h time format" },
  { tab: "about", label: "Settings · About", keywords: "about version help" },
];

export function QuickSearchModal({
  open,
  currentUserId,
  friends,
  conversations,
  folders,
  servers,
  enableShortcut = true,
  onOpenChange,
  onClose,
  onSelectView,
  onSelectFocusParty,
  onSelectFriend,
  onSelectFolder,
  onOpenSettings,
}: QuickSearchModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const pointerDownOutsideRef = useRef(false);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    if (!enableShortcut) return;
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) {
          onOpenChange?.(false);
          onClose();
        } else {
          onOpenChange?.(true);
        }
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, [enableShortcut, open, onClose, onOpenChange]);

  // Sync native <dialog> showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // Ignore if already open or detached in tests
        }
      }
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const entries = useMemo<SearchEntry[]>(() => {
    if (!open) return [];
    const items: SearchEntry[] = [];

    items.push({
      id: "nav-people",
      category: "Navigation",
      label: "Your people",
      subtitle: "Friends, requests & stories",
      keywords: "your people friends home stories",
      icon: <Users size={15} />,
      onSelect: () => onSelectView({ kind: "friends" }),
    });

    if (onSelectFocusParty) {
      items.push({
        id: "nav-party",
        category: "Navigation",
        label: "Focus Room",
        subtitle: "Study together with friends",
        keywords: "focus room party squad voice study together",
        icon: <Flame size={15} />,
        onSelect: () => onSelectFocusParty(),
      });
    }

    for (const conv of conversations) {
      if (conv.isGroup) {
        items.push({
          id: `grp-${conv.id}`,
          category: "Groups",
          label: conv.name || "Study group",
          subtitle: `${conv.participants.length} members`,
          keywords: `group ${conv.name} ${conv.lastMessage?.content ?? ""}`,
          icon: <Users size={15} />,
          onSelect: () => onSelectView({ kind: "dm", conversationId: conv.id }),
        });
      } else {
        const partner =
          conv.participants.find((p) => p.id !== currentUserId) ??
          conv.participants[0];
        const label = partner?.name || partner?.username || conv.name || "Chat";
        items.push({
          id: `dm-${conv.id}`,
          category: "Direct messages",
          label,
          subtitle: partner?.username ? `@${partner.username}` : undefined,
          keywords: `dm chat ${label} ${partner?.username ?? ""} ${conv.lastMessage?.content ?? ""}`,
          icon: <MessageSquare size={15} />,
          onSelect: () => onSelectView({ kind: "dm", conversationId: conv.id }),
        });
      }
    }

    for (const friend of friends) {
      const label = friend.name || friend.username;
      items.push({
        id: `fr-${friend.id}`,
        category: "Friends",
        label,
        subtitle: friend.isStudying
          ? `@${friend.username} · Studying`
          : friend.isOnline
            ? `@${friend.username} · Online`
            : `@${friend.username}`,
        keywords: `friend ${label} ${friend.username}`,
        icon: <User size={15} />,
        onSelect: () => {
          if (onSelectFriend) {
            onSelectFriend(friend);
          } else {
            const existingDm = conversations.find(
              (c) => !c.isGroup && c.participants.some((p) => p.id === friend.id)
            );
            if (existingDm) {
              onSelectView({ kind: "dm", conversationId: existingDm.id });
            } else {
              onSelectView({ kind: "friends" });
            }
          }
        },
      });
    }

    for (const server of servers) {
      const firstChannel = server.categories[0]?.channels[0];
      if (firstChannel) {
        items.push({
          id: `srv-${server.id}`,
          category: "Servers",
          label: server.name,
          subtitle: `${server.categories.reduce((n, c) => n + c.channels.length, 0)} channels`,
          keywords: `server ${server.name}`,
          icon: <Server size={15} />,
          onSelect: () =>
            onSelectView({
              kind: "server",
              serverId: server.id,
              channelId: firstChannel.id,
            }),
        });
      }

      for (const cat of server.categories) {
        for (const ch of cat.channels) {
          items.push({
            id: `ch-${server.id}-${ch.id}`,
            category: "Channels",
            label: ch.kind === "text" ? `#${ch.name}` : ch.name,
            subtitle: `${server.name} · ${cat.name}`,
            keywords: `channel ${ch.name} ${server.name} ${cat.name} ${ch.topic ?? ""}`,
            icon: <ChannelIcon channel={ch} size={15} />,
            onSelect: () =>
              onSelectView({
                kind: "server",
                serverId: server.id,
                channelId: ch.id,
              }),
          });
        }
      }
    }

    for (const folder of folders) {
      items.push({
        id: `fld-${folder.id}`,
        category: "Folders",
        label: folder.name,
        subtitle: `${folder.conversationIds.length} chats`,
        keywords: `folder ${folder.name}`,
        icon: <Folder size={15} style={folder.color ? { color: folder.color } : undefined} />,
        onSelect: () => {
          if (onSelectFolder) {
            onSelectFolder(folder.id);
          } else if (folder.conversationIds[0]) {
            onSelectView({ kind: "dm", conversationId: folder.conversationIds[0] });
          } else if (folder.serverIds[0]) {
            const srv = servers.find((s) => s.id === folder.serverIds[0]);
            const ch = srv?.categories[0]?.channels[0];
            if (srv && ch) {
              onSelectView({ kind: "server", serverId: srv.id, channelId: ch.id });
            }
          }
        },
      });
    }

    for (const s of SETTINGS_ITEMS) {
      items.push({
        id: `set-${s.tab}`,
        category: "Settings",
        label: s.label,
        keywords: `settings ${s.label} ${s.keywords}`,
        icon: <Settings size={15} />,
        onSelect: () => onOpenSettings(s.tab),
      });
    }

    return items;
  }, [
    open,
    conversations,
    currentUserId,
    folders,
    friends,
    onOpenSettings,
    onSelectFocusParty,
    onSelectFolder,
    onSelectFriend,
    onSelectView,
    servers,
  ]);

  const filtered = useMemo(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 24);
    const terms = q.split(/\s+/).filter(Boolean);
    return entries.filter((item) => {
      const hay = `${item.label} ${item.subtitle ?? ""} ${item.keywords}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [open, entries, query]);

  const safeActiveIndex =
    filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-qs-index="${safeActiveIndex}"]`
    );
    el?.scrollIntoView?.({ block: "nearest" });
  }, [open, safeActiveIndex]);

  const closeModal = () => {
    setQuery("");
    setActiveIndex(0);
    onOpenChange?.(false);
    onClose();
  };

  const selectEntry = (entry: SearchEntry) => {
    entry.onSelect();
    closeModal();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = filtered[safeActiveIndex];
      if (chosen) selectEntry(chosen);
    }
  };

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="quick-search-dialog-title"
      className={`${styles.quickDialog} ${modalStyles.quickDialogSheet} ${styles.interfaceText}`}
      onClose={(e) => {
        e.currentTarget.returnValue = "";
        closeModal();
      }}
      onPointerDown={(e) => {
        pointerDownOutsideRef.current =
          e.target === e.currentTarget && isOutsideDialog(e);
      }}
      onPointerUp={(e) => {
        if (
          pointerDownOutsideRef.current &&
          e.target === e.currentTarget &&
          isOutsideDialog(e)
        ) {
          closeModal();
        }
        pointerDownOutsideRef.current = false;
      }}
      onKeyDown={handleKeyDown}
    >
      <h2 id="quick-search-dialog-title" className={styles.srOnly}>
        Quick switcher
      </h2>

      <div className={styles.quickSearchHead}>
        <Search
          size={17}
          style={{ color: "var(--aloft-ink-faint, var(--text-muted))", flexShrink: 0 }}
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          placeholder="Jump to friends, chats, servers, channels, or settings..."
          aria-label="Quick search"
          autoFocus
          className={styles.quickSearchInput}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setActiveIndex(0);
            }}
            className={`${styles.sectionPlusBtn} min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0`}
            aria-label="Clear quick search"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div
        ref={listRef}
        className={styles.quickResults}
        role="listbox"
        aria-label="Quick switcher results"
      >
        {filtered.length === 0 ? (
          <p
            className="text-center py-8 text-[13px]"
            style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
          >
            No matching friends, channels, folders, or settings.
          </p>
        ) : (
          filtered.map((entry, idx) => {
            const active = idx === safeActiveIndex;
            const prevCategory = idx > 0 ? filtered[idx - 1].category : null;
            const showHeader = entry.category !== prevCategory;

            return (
              <React.Fragment key={entry.id}>
                {showHeader && (
                  <div
                    className={styles.sectionHeader}
                    style={{ padding: "8px 10px 4px" }}
                  >
                    <span>{entry.category}</span>
                  </div>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-qs-index={idx}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectEntry(entry)}
                  className={`${styles.quickResultItem} min-h-[44px] md:min-h-0 ${
                    active ? styles.quickResultItemActive : ""
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      style={{
                        color: active
                          ? "var(--aloft-accent-ink, var(--accent-text-light))"
                          : "var(--aloft-ink-faint, var(--text-muted))",
                        flexShrink: 0,
                      }}
                    >
                      {entry.icon}
                    </span>
                    <span className="text-[13.5px] font-medium truncate">
                      {entry.label}
                    </span>
                  </span>
                  {entry.subtitle && (
                    <span
                      className="text-[11.5px] truncate shrink-0 max-w-[45%]"
                      style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                    >
                      {entry.subtitle}
                    </span>
                  )}
                </button>
              </React.Fragment>
            );
          })
        )}
      </div>

      <div className={`${styles.quickFooter} pb-[calc(8px+env(safe-area-inset-bottom,0px))] md:pb-2`}>
        <span className={styles.instrumentReadout}>
          <span className="hidden md:inline">↑↓ Navigate · ↵ Open · Esc Close</span>
          <span className="md:hidden">Tap to jump</span>
        </span>
        <span className={`${styles.instrumentReadout} hidden md:inline`}>⌘K / Ctrl+K</span>
      </div>
    </dialog>
  );
}
