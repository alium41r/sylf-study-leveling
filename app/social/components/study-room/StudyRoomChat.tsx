"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowDown, MessageCircle, Send, X } from "lucide-react";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import { useVisualViewportKeyboard } from "@/app/hooks/useVisualViewportKeyboard";
import { MAX_ROOM_MESSAGE_LENGTH } from "@/lib/study-rooms/contracts";
import type { FocusPartyMemberView } from "@/lib/focus-party-types";
import { MOTION_SPRING } from "@/lib/motion";
import { groupRoomMessages } from "./groupRoomMessages";
import { useSharedStudyRoomMessages } from "./StudyRoomMessagesContext";
import { useStudyRoomMessages, type StudyRoomChatUser } from "./useStudyRoomMessages";
import styles from "./StudyRoomChat.module.css";

export interface StudyRoomChatProps {
  partyId: number;
  members: FocusPartyMemberView[];
  currentUser: StudyRoomChatUser;
  /** "overlay": invisible floating chat; "panel": translucent glass/Aloft docked container. */
  variant: "overlay" | "panel";
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Max height of the message list (px). Overlay only. Default 280. */
  maxVisibleHeight?: number;
  /** Adapt text/input ink for readability over scenic image backdrops. */
  scenic?: boolean;
  /** Optional minimal header title for docked panel mode. */
  panelTitle?: string;
  /** Optional empty-state prompt when no messages exist yet. */
  emptyMessage?: string;
  /** Optional control (e.g. switch between docked panel and floating overlay). */
  headerAction?: React.ReactNode;
  className?: string;
}

const NEAR_BOTTOM_PX = 48;

function displayName(sender: { name: string | null; username: string }): string {
  return sender.name?.trim() || sender.username;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function Avatar({ name, src }: { name: string; src: string | null }) {
  return (
    <span className={styles.avatar} aria-hidden="true">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className={styles.avatarImage} draggable={false} />
      ) : (
        <span className={styles.avatarFallback}>{name.slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  );
}

export function StudyRoomChat({
  partyId,
  members,
  currentUser,
  variant,
  collapsed: collapsedProp,
  onCollapsedChange,
  maxVisibleHeight = 280,
  scenic = false,
  panelTitle,
  emptyMessage,
  headerAction,
  className,
}: StudyRoomChatProps) {
  const reduceMotion = useReducedMotion();
  const { openProfile } = useProfileModal();
  // Prefer the room-wide shared state; stay functional when rendered standalone.
  const shared = useSharedStudyRoomMessages(partyId);
  const own = useStudyRoomMessages(partyId, currentUser, members, { enabled: shared === null });
  const { messages, send, sending, error, unreadCount, markSeen } = shared ?? own;

  const isOverlay = variant === "overlay";
  const [localCollapsed, setLocalCollapsed] = useState(isOverlay);
  const collapsed = isOverlay ? (collapsedProp ?? localCollapsed) : false;
  const setCollapsed = useCallback(
    (next: boolean) => {
      setLocalCollapsed(next);
      onCollapsedChange?.(next);
    },
    [onCollapsedChange],
  );

  useVisualViewportKeyboard(isOverlay && !collapsed);

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const stickRef = useRef(true);
  const [pendingBelow, setPendingBelow] = useState(0);
  const [draft, setDraft] = useState("");
  const lastCountRef = useRef(0);

  const runs = useMemo(() => groupRoomMessages(messages), [messages]);

  const scrollToBottom = useCallback((smooth: boolean) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reduceMotion ? "smooth" : "auto" });
  }, [reduceMotion]);

  const handleScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX;
    stickRef.current = atBottom;
    if (atBottom) {
      setPendingBelow(0);
      markSeen();
    }
  }, [markSeen]);

  // Follow new messages when at the bottom; otherwise count them for the pill.
  useLayoutEffect(() => {
    const added = messages.length - lastCountRef.current;
    lastCountRef.current = messages.length;
    if (collapsed || added <= 0) return;
    const newest = messages[messages.length - 1];
    if (stickRef.current || newest?.senderId === currentUser.id) {
      stickRef.current = true;
      scrollToBottom(lastCountRef.current - added > 0);
      markSeen();
    } else {
      queueMicrotask(() => setPendingBelow((n) => n + added));
    }
  }, [messages, collapsed, currentUser.id, scrollToBottom, markSeen]);

  // Expanding reveals the latest messages and clears the unread badge.
  useEffect(() => {
    if (collapsed) return;
    stickRef.current = true;
    queueMicrotask(() => {
      scrollToBottom(false);
      markSeen();
      setPendingBelow(0);
    });
  }, [collapsed, scrollToBottom, markSeen]);

  const submit = useCallback(
    async (event?: FormEvent) => {
      event?.preventDefault();
      const text = draft.trim();
      if (!text || sending) return;
      setDraft("");
      const ok = await send(text);
      if (!ok) setDraft(text);
      inputRef.current?.focus();
    },
    [draft, send, sending],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  const rootClass = [styles.root, isOverlay ? styles.overlay : styles.panel, collapsed ? styles.isCollapsed : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  const rootStyle = isOverlay ? ({ "--src-max-height": `${maxVisibleHeight}px` } as CSSProperties) : undefined;
  const enter = reduceMotion
    ? { initial: false as const }
    : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: MOTION_SPRING.snappy };

  const chatButton = (
    <button
      type="button"
      className={styles.chatButton}
      data-timer-obstacle={isOverlay && collapsed ? "room-chat-btn" : undefined}
      onClick={() => setCollapsed(!collapsed)}
      aria-label={collapsed ? "Open chat" : "Collapse chat"}
      aria-expanded={!collapsed}
    >
      {collapsed ? <MessageCircle size={20} aria-hidden="true" /> : <X size={20} aria-hidden="true" />}
      {collapsed && unreadCount > 0 ? (
        <span className={styles.badge} aria-label={`${unreadCount} unread`}>
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      ) : null}
    </button>
  );

  const visibleRuns = collapsed ? runs.slice(-2) : runs;

  const messageList = (
    <div
      ref={listRef}
      className={styles.list}
      onScroll={handleScroll}
      role="log"
      aria-live="polite"
      aria-label="Room chat"
    >
      {visibleRuns.length === 0 && !collapsed && emptyMessage ? (
        <p className={styles.empty}>{emptyMessage}</p>
      ) : null}
      {visibleRuns.map((run) => {
        const isYou = run.senderId === currentUser.id;
        const name = isYou ? "You" : displayName(run.sender);
        const first = run.messages[0];
        const openSender = () => openProfile(run.sender.username);
        return (
          <motion.div key={run.key} className={styles.run} {...enter}>
            <button type="button" className={styles.avatarButton} onClick={openSender} aria-label={`Open ${displayName(run.sender)}'s profile`}>
              <Avatar name={displayName(run.sender)} src={run.sender.avatarUrl} />
            </button>
            <div className={styles.runBody}>
              <div className={styles.meta}>
                <button type="button" className={styles.name} onClick={openSender}>
                  {name}
                </button>
                <time className={styles.time} dateTime={first.createdAt} data-simple-decor>
                  {formatTime(first.createdAt)}
                </time>
              </div>
              {run.messages.map((message) => (
                <p key={message.id} className={message.id < 0 ? `${styles.text} ${styles.pending}` : styles.text}>
                  {message.content}
                </p>
              ))}
            </div>
          </motion.div>
        );
      })}
    </div>
  );

  return (
    <section
      className={rootClass}
      style={rootStyle}
      aria-label="Study room chat"
      data-room-chat={isOverlay ? (collapsed ? "collapsed" : "open") : "panel"}
      data-timer-obstacle={isOverlay && !collapsed ? "room-chat" : undefined}
      data-scenic={scenic ? "true" : undefined}
    >
      {isOverlay && !collapsed && headerAction ? (
        <div className={styles.overlayControls}>{headerAction}</div>
      ) : null}
      {!isOverlay && (panelTitle || headerAction) ? (
        <header className={styles.panelHeader}>
          <span className={styles.panelTitle}>{panelTitle ?? "Room chat"}</span>
          {headerAction}
        </header>
      ) : null}
      {collapsed ? (
        <div className={styles.collapsedRow}>
          {visibleRuns.length > 0 ? (
            <div className={styles.peek} data-timer-obstacle={isOverlay ? "room-chat-peek" : undefined}>
              {messageList}
            </div>
          ) : null}
          {headerAction}
          {chatButton}
        </div>
      ) : (
        <>
          <div className={styles.listWrap}>
            {messageList}
            <AnimatePresence>
              {pendingBelow > 0 ? (
                <motion.button
                  type="button"
                  className={styles.newPill}
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  transition={MOTION_SPRING.snappy}
                  onClick={() => {
                    stickRef.current = true;
                    scrollToBottom(true);
                    setPendingBelow(0);
                    markSeen();
                  }}
                >
                  <ArrowDown size={14} aria-hidden="true" />
                  {pendingBelow} new
                </motion.button>
              ) : null}
            </AnimatePresence>
          </div>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <form className={styles.composer} onSubmit={submit}>
            <input
              ref={inputRef}
              className={styles.input}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              maxLength={MAX_ROOM_MESSAGE_LENGTH}
              placeholder="Message the room"
              aria-label="Message the room"
              enterKeyHint="send"
              autoComplete="off"
            />
            <button type="submit" className={styles.sendButton} disabled={!draft.trim() || sending} aria-label="Send message">
              <Send size={18} aria-hidden="true" />
            </button>
            {isOverlay ? chatButton : null}
          </form>
        </>
      )}
    </section>
  );
}
