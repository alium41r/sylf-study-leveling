"use client";

import React, { useState, useRef, memo, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { Edit2, Trash2, Check, X, Clock, CornerUpLeft, Copy, Pin, UserPlus } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { MOTION_SPRING, backdropVariants, bottomSheetVariants } from "@/lib/motion";

const MarkdownRenderer = lazy(() => import("@/app/components/MarkdownRenderer"));

export interface PinnedMessageRecord {
  id: string;
  authorName: string;
  content: string;
  createdAt: string | number;
}

export const PINS_STORAGE_PREFIX = "sylf_social_pins_v1:";
export const PINS_UPDATED_EVENT = "sylf-social-pins-updated";

export function readPinnedMessages(scopeKey: string): PinnedMessageRecord[] {
  if (typeof window === "undefined" || !scopeKey) return [];
  try {
    const raw = window.localStorage.getItem(`${PINS_STORAGE_PREFIX}${scopeKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writePinnedMessages(scopeKey: string, pins: PinnedMessageRecord[]): void {
  if (typeof window === "undefined" || !scopeKey) return;
  try {
    window.localStorage.setItem(`${PINS_STORAGE_PREFIX}${scopeKey}`, JSON.stringify(pins));
    window.dispatchEvent(new CustomEvent(PINS_UPDATED_EVENT, { detail: { scopeKey } }));
  } catch {
    // Ignore storage quota errors
  }
}

export function togglePinnedMessage(
  scopeKey: string,
  record: PinnedMessageRecord
): PinnedMessageRecord[] {
  const current = readPinnedMessages(scopeKey);
  const exists = current.some((p) => String(p.id) === String(record.id));
  const next = exists
    ? current.filter((p) => String(p.id) !== String(record.id))
    : [record, ...current];
  writePinnedMessages(scopeKey, next);
  return next;
}

export interface MessageSender {
  id: number;
  name: string | null;
  username: string;
  hunterRank: string;
  level?: number;
  avatarUrl?: string | null;
  activeAvatar?: string;
  activeFrame?: string;
  activeTitle?: string | null;
}

export interface ChatMessage {
  id: number;
  content: string;
  createdAt: string;
  senderId: number;
  sender: MessageSender;
  isOptimistic?: boolean;
}

interface MessageItemProps {
  message: ChatMessage;
  isMe: boolean;
  showHeader: boolean;
  isGroup: boolean;
  isFirstInCluster?: boolean;
  isLastInCluster?: boolean;
  isPinned?: boolean;
  animateEntrance?: boolean;
  onEdit: (messageId: number, newContent: string) => Promise<void>;
  onDelete: (messageId: number) => Promise<void>;
  onOpenProfile: (username: string) => void;
  onReply?: (message: ChatMessage) => void;
  onTogglePin?: (message: ChatMessage) => void;
}

const QUICK_REACTIONS = ["❤️", "👍", "🔥", "😂", "✨", "📚"];

const REPLY_PREFIX_REGEX = /^> \*\*(.+?):\*\* (.+)\n\n([\s\S]+)$/;

function parseReplyQuote(content: string): {
  quoteAuthor: string;
  quotePreview: string;
  body: string;
} | null {
  const match = content.match(REPLY_PREFIX_REGEX);
  if (!match) return null;
  return {
    quoteAuthor: match[1],
    quotePreview: match[2],
    body: match[3],
  };
}

const getRankColorStyles = (rank: string) => {
  switch (rank?.toUpperCase()) {
    case "S":
      return "border-[var(--aloft-critical,var(--status-red))] text-[var(--aloft-critical,var(--status-red))] bg-[var(--aloft-critical-wash,transparent)]";
    case "A":
      return "border-[var(--aloft-caution,var(--status-yellow))] text-[var(--aloft-caution,var(--status-yellow))] bg-[var(--aloft-caution-wash,transparent)]";
    case "B":
      return "border-[var(--aloft-accent-line,var(--accent-primary))] text-[color:var(--aloft-accent-ink,var(--accent-primary))] bg-[var(--aloft-accent-wash,var(--accent-primary-dim))]";
    case "C":
    case "D":
      return "border-[var(--aloft-positive,var(--status-green))] text-[var(--aloft-positive,var(--status-green))] bg-[var(--aloft-positive-wash,transparent)]";
    default:
      return "border-[var(--aloft-line-strong,var(--border-subtle))] text-[var(--aloft-ink-soft,var(--text-secondary))] bg-[var(--aloft-hover,var(--sub-surface))]";
  }
};

/** System lines (e.g. "[GROUP_ADDED] **Ali** added you…") render as centred notes, never bubbles. */
const SYSTEM_PREFIX_REGEX = /^\[(GROUP_[A-Z_]+)\]\s*/;
export function parseSystemMessage(content: string): string | null {
  const match = content.match(SYSTEM_PREFIX_REGEX);
  if (!match) return null;
  return content.slice(match[0].length).replace(/\*\*/g, "").trim();
}

export const MessageItem = memo(function MessageItem({
  message,
  isMe,
  showHeader,
  isGroup,
  isFirstInCluster = true,
  isLastInCluster = true,
  isPinned = false,
  animateEntrance = false,
  onEdit,
  onDelete,
  onOpenProfile,
  onReply,
  onTogglePin,
}: MessageItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(message.content);
  const [isSaving, setIsSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [reactions, setReactions] = useState<{ [emoji: string]: number }>({});
  const [myReactions, setMyReactions] = useState<{ [emoji: string]: boolean }>({});
  const [actionSheetOpen, setActionSheetOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reducedMotion = useReducedMotion() ?? false;

  const handleSaveEdit = async () => {
    if (!editContent.trim() || editContent.trim() === message.content) {
      setIsEditing(false);
      return;
    }
    setIsSaving(true);
    try {
      await onEdit(message.id, editContent.trim());
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleReaction = (emoji: string) => {
    const alreadyReacted = Boolean(myReactions[emoji]);
    setMyReactions((prev) => ({
      ...prev,
      [emoji]: !alreadyReacted,
    }));
    setReactions((prev) => {
      const nextCount = (prev[emoji] || 0) + (alreadyReacted ? -1 : 1);
      if (nextCount <= 0) {
        const rest = { ...prev };
        delete rest[emoji];
        return rest;
      }
      return { ...prev, [emoji]: nextCount };
    });
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setActionSheetOpen(false);
      }, 900);
    } catch {
      setActionSheetOpen(false);
    }
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTouchStart = () => {
    if (isEditing) return;
    clearLongPress();
    longPressTimerRef.current = setTimeout(() => {
      setActionSheetOpen(true);
    }, 420);
  };

  const handleBubbleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isEditing) return;
    if (typeof window === "undefined" || window.innerWidth >= 768) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("a, button")) return;
    setActionSheetOpen(true);
  };

  const parsedReply = parseReplyQuote(message.content);
  const displayContent = parsedReply ? parsedReply.body : message.content;

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  // Compute adaptive corner radiuses based on message cluster position
  const getCornerRadiusClass = () => {
    if (isMe) {
      if (isFirstInCluster && isLastInCluster) return "rounded-[18px] rounded-br-sm";
      if (isFirstInCluster) return "rounded-[18px] rounded-br-[6px]";
      if (isLastInCluster) return "rounded-[18px] rounded-tr-[6px] rounded-br-sm";
      return "rounded-[18px] rounded-r-[6px]";
    } else {
      if (isFirstInCluster && isLastInCluster) return "rounded-[18px] rounded-bl-sm";
      if (isFirstInCluster) return "rounded-[18px] rounded-bl-[6px]";
      if (isLastInCluster) return "rounded-[18px] rounded-tl-[6px] rounded-bl-sm";
      return "rounded-[18px] rounded-l-[6px]";
    }
  };

  const systemText = parseSystemMessage(message.content);
  const senderRank = message.sender?.hunterRank || "E";
  const rankStyle = getRankColorStyles(senderRank);

  if (systemText !== null) {
    return (
      <div
        role="note"
        className="flex items-center justify-center gap-1.5 px-4 py-2 text-center text-[12px] leading-snug text-[var(--aloft-ink-faint,var(--text-muted))] [overflow-wrap:anywhere]"
      >
        <UserPlus aria-hidden className="h-3.5 w-3.5 shrink-0" />
        <span>{systemText}</span>
      </div>
    );
  }

  return (
    <motion.div
      initial={
        animateEntrance && !reducedMotion
          ? { opacity: 0, y: 10, scale: 0.98 }
          : false
      }
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={MOTION_SPRING.snappy}
      className={`group relative flex flex-col ${
        isMe ? "items-end" : "items-start"
      } transition-colors px-1 sm:px-2 ${isFirstInCluster ? "mt-2.5" : "mt-0.5"}`}
    >
      {/* Group Sender Header: Shown only in group chats on first message of cluster */}
      {showHeader && isGroup && !isMe && (
        <div className="flex items-center gap-2 mb-1.5 pl-10">
          <button
            type="button"
            onClick={() => onOpenProfile(message.sender.username)}
            className="flex items-center gap-1.5 hover:opacity-80 transition-opacity cursor-pointer text-left"
          >
            <span className="text-sm font-bold font-['Rajdhani'] text-text-primary">
              {message.sender.name || message.sender.username}
            </span>
            <span data-simple-decor className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono border uppercase tracking-wider ${rankStyle}`}>
              {senderRank}
            </span>
          </button>
        </div>
      )}

      <div
        className={`flex items-end gap-2 max-w-[88%] sm:max-w-[75%] min-w-0 ${
          isMe ? "flex-row-reverse" : "flex-row"
        }`}
      >
        {/* Avatar for Incoming Messages (Only on the last message of the cluster) */}
        {!isMe && (
          <div className="w-8 min-w-8 h-8 shrink-0 relative select-none self-end mb-0.5">
            {isLastInCluster ? (
              <button
                type="button"
                onClick={() => onOpenProfile(message.sender.username)}
                className="w-8 h-8 rounded-lg overflow-hidden relative flex items-center justify-center bg-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))] shadow-sm hover:border-accent-primary/60 transition-colors cursor-pointer group/avatar"
                title={`${message.sender.name || message.sender.username} (Rank ${senderRank})`}
              >
                {message.sender.avatarUrl ? (
                  <img
                    src={message.sender.avatarUrl}
                    alt={message.sender.username}
                    className="w-full h-full object-cover group-hover/avatar:scale-105 transition-transform"
                  />
                ) : (
                  <span className="text-xs font-bold font-['Rajdhani'] text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))]">
                    {(message.sender.name || message.sender.username || "S").charAt(0).toUpperCase()}
                  </span>
                )}
              </button>
            ) : (
              <div className="w-8 min-w-8 h-8" />
            )}
          </div>
        )}

        {/* Message Bubble with Hover Action Toolbar */}
        <div className="relative group/bubble min-w-0 max-w-full">
          {isEditing ? (
            /* Inline Edit Input */
            <div className="p-3 rounded-2xl bg-[var(--aloft-float,var(--surface-raised,var(--bg-panel)))] border border-accent-primary shadow-2xl backdrop-blur-xl flex flex-col gap-2 min-w-[240px] max-w-full">
              <textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="input-field text-[16px] md:text-sm p-2.5 bg-[var(--aloft-sunken,var(--input-bg,var(--surface-2)))] border-[var(--aloft-line,var(--border-subtle))] text-[var(--aloft-ink,var(--text-primary))] rounded-xl resize-none focus:outline-none focus:border-accent-primary/60 font-sans"
                rows={2}
                autoFocus
              />
              <div className="flex items-center justify-end gap-2 text-xs font-['Rajdhani']">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditContent(message.content);
                  }}
                  className="px-3 py-1.5 min-h-11 md:min-h-0 rounded-lg bg-[var(--aloft-sunken,var(--surface-2))] hover:bg-[var(--aloft-hover,var(--sub-surface))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={isSaving || !editContent.trim()}
                  className="px-3.5 py-1.5 min-h-11 md:min-h-0 rounded-lg bg-[var(--aloft-accent,var(--accent-primary))] hover:brightness-110 text-[var(--aloft-accent-on,var(--accent-foreground))] font-bold transition-all shadow-md disabled:opacity-40 cursor-pointer"
                >
                  {isSaving ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
          ) : (
            /* Standard Message Bubble */
            <div
              onClick={handleBubbleClick}
              onTouchStart={handleTouchStart}
              onTouchMove={clearLongPress}
              onTouchEnd={clearLongPress}
              className={`px-3.5 py-2.5 min-w-0 max-w-full [overflow-wrap:anywhere] break-words text-sm leading-[1.45] relative transition-colors duration-200 ${getCornerRadiusClass()} ${
                isMe
                  ? "bg-[var(--aloft-accent,var(--accent-primary))] text-[var(--aloft-accent-on,var(--accent-foreground))] shadow-[0_2px_0_var(--accent-primary-dark,var(--aloft-accent-line,var(--accent-primary)))]"
                  : "bg-[var(--aloft-raised,var(--surface-2))] text-[var(--aloft-ink,var(--text-primary))] border border-[var(--aloft-line,var(--border-subtle))] shadow-[0_3px_0_var(--aloft-line,var(--border-subtle))] hover:border-accent-primary/40"
              }`}
            >
              {parsedReply && (
                <div
                  className={`mb-1.5 px-2 py-1 rounded-lg border-l-2 text-xs ${
                    isMe
                      ? "bg-[color-mix(in_srgb,var(--aloft-accent-on,#fff)_16%,transparent)] border-[var(--aloft-accent-on,var(--accent-foreground))] text-[var(--aloft-accent-on,var(--accent-foreground))]"
                      : "bg-[var(--aloft-sunken,var(--surface-1))] border-[var(--aloft-accent,var(--accent-primary))] text-[var(--aloft-ink-soft,var(--text-secondary))]"
                  }`}
                >
                  <span className="font-bold mr-1.5">{parsedReply.quoteAuthor}:</span>
                  <span className="opacity-85 line-clamp-1">{parsedReply.quotePreview}</span>
                </div>
              )}

              <Suspense fallback={<span>{displayContent}</span>}>
                <MarkdownRenderer
                  content={displayContent}
                  className={`[&_*]:[overflow-wrap:anywhere] ${
                    isMe ? "[&_*]:text-accent-foreground prose-p:my-0.5" : "prose-p:my-0.5 text-text-primary"
                  }`}
                />
              </Suspense>

              {/* Single Precise Timestamp & Delivery State inside bubble */}
              <div
                className={`flex items-center justify-end gap-1.5 mt-1 text-[11px] font-mono select-none leading-none ${
                  isMe ? "text-accent-foreground/75" : "text-text-muted"
                }`}
              >
                {isPinned && (
                  <span data-simple-decor className="inline-flex items-center gap-0.5 font-sans font-semibold text-[10px]">
                    <Pin className="w-2.5 h-2.5" />
                    Pinned
                  </span>
                )}
                <span>{formatTime(message.createdAt)}</span>
                {isMe &&
                  (message.isOptimistic ? (
                    <Clock className="w-2.5 h-2.5 animate-pulse opacity-70" />
                  ) : (
                    <Check className="w-2.5 h-2.5 stroke-[2.5] opacity-80" />
                  ))}
              </div>
            </div>
          )}

          {/* Quick Reactions Bar attached below bubble if any */}
          {Object.keys(reactions).length > 0 && (
            <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? "justify-end" : "justify-start"}`}>
              <AnimatePresence initial={false}>
                {Object.entries(reactions).map(([emoji, count]) => {
                  const reacted = Boolean(myReactions[emoji]);
                  return (
                    <motion.button
                      key={emoji}
                      type="button"
                      initial={reducedMotion ? false : { opacity: 0, scale: 0.82 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={reducedMotion ? undefined : { opacity: 0, scale: 0.82 }}
                      whileTap={reducedMotion ? undefined : { scale: 0.92 }}
                      transition={MOTION_SPRING.snappy}
                      onClick={() => handleToggleReaction(emoji)}
                      className={`px-2 py-0.5 rounded-full border text-xs shadow-sm flex items-center gap-1 backdrop-blur-sm cursor-pointer transition-colors ${
                        reacted
                          ? "bg-[var(--aloft-selected,var(--accent-primary-dim))] border-accent-primary/60 text-[color:var(--aloft-accent-ink,var(--accent-text-light))]"
                          : "bg-[var(--aloft-raised,var(--surface-2,var(--bg-abyss)))] border-[var(--aloft-line,var(--border-subtle))]"
                      }`}
                    >
                      <span>{emoji}</span>
                      <span className="text-[10px] text-[var(--aloft-ink-faint,var(--text-muted))] font-bold font-mono">{count}</span>
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </div>
          )}

          {/* Hover Floating Action Bar (Desktop) */}
          {!isEditing && (
            <div
              className={`hidden md:flex absolute -top-8.5 opacity-0 pointer-events-none group-hover/bubble:opacity-100 group-hover/bubble:pointer-events-auto transition-all duration-150 z-20 items-center gap-0.5 px-2 py-1 rounded-full bg-[var(--aloft-float,var(--surface-raised,var(--bg-panel)))] border border-[var(--aloft-line-strong,var(--border-subtle))] shadow-xl backdrop-blur-xl ${
                isMe ? "right-1" : "left-1"
              }`}
            >
              {/* Quick Reactions */}
              <div data-simple-hide className="flex items-center gap-0.5">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleToggleReaction(emoji)}
                    className={`p-1 hover:bg-[var(--aloft-hover,var(--sub-surface))] rounded transition-colors text-xs cursor-pointer select-none ${
                      myReactions[emoji] ? "bg-[var(--aloft-accent-wash,var(--accent-primary-dim))]" : ""
                    }`}
                    title={`React ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <div data-simple-hide className="w-[1px] h-3 bg-[var(--aloft-line,var(--border-subtle))] mx-1" />

              {onReply && (
                <button
                  type="button"
                  onClick={() => onReply(message)}
                  className="p-1 rounded text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] transition-colors cursor-pointer"
                  title="Reply"
                >
                  <CornerUpLeft className="w-3.5 h-3.5" />
                </button>
              )}

              {onTogglePin && (
                <button
                  data-simple-hide
                  type="button"
                  onClick={() => onTogglePin(message)}
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    isPinned
                      ? "text-[color:var(--aloft-accent-ink,var(--accent-text-light))] bg-[var(--aloft-accent-wash,var(--accent-primary-dim))]"
                      : "text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))]"
                  }`}
                  title={isPinned ? "Unpin message" : "Pin message"}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
              )}

              {isMe && (
                <>
                  {/* Edit button */}
                  <button
                    data-simple-hide
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="p-1 rounded text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[color:var(--aloft-accent-ink,var(--accent-text-light))] hover:bg-[var(--aloft-hover,var(--sub-surface))] transition-colors cursor-pointer"
                    title="Edit message"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>

                  {/* Delete button with confirmation */}
                  {showDeleteConfirm ? (
                    <div className="flex items-center gap-1 ml-0.5">
                      <button
                        type="button"
                        onClick={() => onDelete(message.id)}
                        className="p-1 rounded text-[var(--aloft-critical,var(--status-red))] hover:bg-[var(--aloft-critical-wash,var(--aloft-hover))] cursor-pointer"
                        title="Confirm Delete"
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDeleteConfirm(false)}
                        className="p-1 rounded text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowDeleteConfirm(true)}
                      className="p-1 rounded text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-critical,var(--status-red))] hover:bg-[var(--aloft-critical-wash,var(--aloft-hover))] transition-colors cursor-pointer"
                      title="Delete message"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ─── Touch-First Mobile Message Action Sheet (portaled: entrance transform would trap fixed) ── */}
      {typeof document !== "undefined" &&
        createPortal(
      <AnimatePresence>
        {actionSheetOpen && (
          <motion.div
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="fixed inset-0 z-50 flex items-end justify-center md:hidden bg-[color-mix(in_srgb,#000_50%,transparent)]"
            onClick={() => {
              setActionSheetOpen(false);
              setShowDeleteConfirm(false);
            }}
          >
            <motion.div
              variants={bottomSheetVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-[var(--aloft-float,var(--surface-raised,var(--surface-1)))] border-t border-[var(--aloft-line-strong,var(--border-subtle))] p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-2xl flex flex-col gap-3"
              onClick={(e) => e.stopPropagation()}
            >
            {/* Quick Emoji Reaction Bar */}
            <div data-simple-hide className="flex items-center justify-between gap-1 p-1.5 rounded-2xl bg-[var(--aloft-sunken,var(--surface-2))] border border-[var(--aloft-line,var(--border-subtle))]">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    handleToggleReaction(emoji);
                    setActionSheetOpen(false);
                  }}
                  className={`flex-1 h-11 rounded-xl flex items-center justify-center text-xl transition-colors cursor-pointer ${
                    myReactions[emoji]
                      ? "bg-[var(--aloft-accent-wash,var(--accent-primary-dim))]"
                      : "hover:bg-[var(--aloft-hover,var(--sub-surface))]"
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-1">
              {onReply && (
                <button
                  type="button"
                  onClick={() => {
                    onReply(message);
                    setActionSheetOpen(false);
                  }}
                  className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer text-left"
                >
                  <CornerUpLeft className="w-4 h-4 text-[var(--aloft-ink-faint,var(--text-muted))]" />
                  <span>Reply</span>
                </button>
              )}

              <button
                data-simple-hide
                type="button"
                onClick={handleCopyText}
                className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer text-left"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-[color:var(--aloft-positive,var(--status-green))]" />
                ) : (
                  <Copy className="w-4 h-4 text-[var(--aloft-ink-faint,var(--text-muted))]" />
                )}
                <span>{copied ? "Copied!" : "Copy Text"}</span>
              </button>

              {onTogglePin && (
                <button
                  data-simple-hide
                  type="button"
                  onClick={() => {
                    onTogglePin(message);
                    setActionSheetOpen(false);
                  }}
                  className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer text-left"
                >
                  <Pin className="w-4 h-4 text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))]" />
                  <span>{isPinned ? "Unpin Message" : "Pin Message"}</span>
                </button>
              )}

              {isMe && (
                <>
                  <button
                    data-simple-hide
                    type="button"
                    onClick={() => {
                      setIsEditing(true);
                      setActionSheetOpen(false);
                    }}
                    className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer text-left"
                  >
                    <Edit2 className="w-4 h-4 text-[var(--aloft-ink-faint,var(--text-muted))]" />
                    <span>Edit Message</span>
                  </button>

                  {showDeleteConfirm ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActionSheetOpen(false);
                          void onDelete(message.id);
                        }}
                        className="flex-1 py-2.5 rounded-xl bg-[var(--aloft-critical-wash,var(--aloft-hover))] text-[var(--aloft-critical,var(--status-red))] font-semibold text-sm cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDeleteConfirm(false)}
                        className="px-4 py-2.5 rounded-xl bg-[var(--aloft-sunken,var(--surface-2))] text-[var(--aloft-ink-soft,var(--text-secondary))] text-sm cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowDeleteConfirm(true)}
                      className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl text-sm font-medium text-[var(--aloft-critical,var(--status-red))] hover:bg-[var(--aloft-critical-wash,var(--aloft-hover))] cursor-pointer text-left"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete Message</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>,
          document.body
        )}
    </motion.div>
  );
});
