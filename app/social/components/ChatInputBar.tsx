"use client";

import React, { useState, useRef, useEffect } from "react";
import { Send, Smile, X, Plus, BookOpen, Code2, BarChart2, CornerUpLeft } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useSuperSimple } from "@/app/components/super-simple";
import { MOTION_DURATION, MOTION_EASE, MOTION_SPRING } from "@/lib/motion";

interface ChatInputBarProps {
  onSendMessage: (content: string) => Promise<void>;
  isSending: boolean;
  disabled?: boolean;
  placeholder?: string;
  replyingTo?: { id: number; senderName: string; preview: string } | null;
  onCancelReply?: () => void;
}

const EMOJI_CATEGORIES = [
  {
    name: "Smileys",
    emojis: ["😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "😇", "🙂", "😉", "😌", "😍", "🥰", "😘", "😋", "😜", "😎", "🤓", "🧐", "🤔", "🤫", "😴", "🤯", "🥳"],
  },
  {
    name: "Gestures & Energy",
    emojis: ["👍", "👎", "👏", "🙌", "👐", "🤲", "🤝", "🙏", "✌️", "🤞", "🤟", "🤘", "👌", "🤌", "👈", "👉", "👆", "👇", "🔥", "✨", "💯", "💥", "⚡", "🌟"],
  },
  {
    name: "Study & Gaming",
    emojis: ["📖", "📚", "📝", "✍️", "🎯", "🎮", "🕹️", "⚔️", "🛡️", "👑", "🏆", "🥇", "⭐", "💎", "🔮", "🧠", "💡", "🧪", "🔬", "💻", "☕", "⌛", "⏰", "📊"],
  },
  {
    name: "Hearts & Symbols",
    emojis: ["❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "💖", "💘", "💔", "💫", "☀️", "🌙", "⭐", "🚀", "🛸", "🤖", "👾", "🎉", "🎊", "💬", "💭", "💤"],
  },
];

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

export function ChatInputBar({
  onSendMessage,
  isSending,
  disabled,
  placeholder,
  replyingTo,
  onCancelReply,
}: ChatInputBarProps) {
  const [content, setContent] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showQuickInsert, setShowQuickInsert] = useState(false);
  const [activeCategory, setActiveCategory] = useState("Smileys");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const quickInsertRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion() ?? false;
  const { simple } = useSuperSimple();
  const canSend = Boolean(content.trim()) && !isSending && !disabled;

  // Focus textarea when replyingTo is set
  useEffect(() => {
    if (replyingTo) {
      textareaRef.current?.focus();
    }
  }, [replyingTo]);

  // Auto-resize textarea height (up to 4 lines on mobile, 130px on desktop)
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      const maxH = typeof window !== "undefined" && window.innerWidth < 768 ? 104 : 130;
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, maxH)}px`;
    }
  }, [content]);

  // Click outside to close emoji picker or quick insert popover
  useEffect(() => {
    const handleClickOutside = (e: PointerEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
      if (quickInsertRef.current && !quickInsertRef.current.contains(e.target as Node)) {
        setShowQuickInsert(false);
      }
    };
    if (showEmojiPicker || showQuickInsert) {
      document.addEventListener("pointerdown", handleClickOutside);
    }
    return () => document.removeEventListener("pointerdown", handleClickOutside);
  }, [showEmojiPicker, showQuickInsert]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSend = () => {
    if (!content.trim() || isSending || disabled) return;
    const textToSend = content.trim();
    const inputEl = textareaRef.current;

    // Clear draft and keep focus SYNCHRONOUSLY inside the tap/key gesture so iOS Safari
    // and Android Chrome never dismiss the virtual keyboard between messages.
    setContent("");
    setShowEmojiPicker(false);
    setShowQuickInsert(false);
    if (inputEl) {
      inputEl.style.height = "auto";
      if (!disabled) {
        inputEl.focus({ preventScroll: true });
      }
    }

    void Promise.resolve(onSendMessage(textToSend)).finally(() => {
      if (!disabled && textareaRef.current && document.activeElement !== textareaRef.current) {
        // Fallback refocus if another node stole focus on desktop
        if (typeof window !== "undefined" && window.innerWidth >= 768) {
          textareaRef.current.focus({ preventScroll: true });
        }
      }
    });
  };

  const handleInsertEmoji = (emoji: string) => {
    setContent((prev) => prev + emoji);
    textareaRef.current?.focus();
  };

  const handleInsertTemplate = (template: string) => {
    setContent((prev) => (prev.trim() ? `${prev}\n${template}` : template));
    setShowQuickInsert(false);
    textareaRef.current?.focus();
  };

  return (
    <div className="px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] [[data-keyboard-open='true']_&]:pb-1.5 transition-[padding] duration-200 ease-out md:p-3.5 border-t border-[var(--aloft-line,var(--border-subtle))] shrink-0 relative bg-[var(--aloft-plane,var(--surface-1))]">
      {/* ─── Reply Preview Banner ─────────────────────────────── */}
      <AnimatePresence initial={false}>
        {replyingTo && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, height: 0, y: 6 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, height: 0, y: 6 }}
            transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf }}
            style={{ overflow: "hidden" }}
          >
            <div className="mb-2 px-3 py-1.5 rounded-xl bg-[var(--aloft-raised,var(--surface-2))] border border-[var(--aloft-line,var(--border-subtle))] border-l-[3px] border-l-[var(--aloft-accent,var(--accent-primary))] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <CornerUpLeft className="w-3.5 h-3.5 text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))] shrink-0" />
                <span className="text-[var(--aloft-ink-faint,var(--text-muted))] shrink-0">Replying to</span>
                <span className="font-bold text-[var(--aloft-ink,var(--text-primary))] shrink-0">
                  {replyingTo.senderName}:
                </span>
                <span className="truncate text-[var(--aloft-ink-soft,var(--text-secondary))]">
                  {replyingTo.preview}
                </span>
              </div>
              {onCancelReply && (
                <button
                  type="button"
                  onClick={onCancelReply}
                  aria-label="Cancel reply"
                  className="flex h-9 w-9 -my-1.5 -mr-1.5 items-center justify-center rounded-full text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Quick Insert Popover ─────────────────────────────── */}
      <AnimatePresence>
        {showQuickInsert && (
          <motion.div
            ref={quickInsertRef}
            initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: 8, scale: 0.94 }}
            transition={MOTION_SPRING.popover}
            style={{ transformOrigin: "bottom left" }}
            className="absolute bottom-full left-2.5 sm:left-4 mb-2 w-[min(280px,calc(100%-1rem))] rounded-2xl bg-[var(--aloft-float,var(--dialog-bg,var(--surface-raised,var(--surface-1))))] border border-[var(--aloft-line-strong,var(--border-subtle))] shadow-2xl backdrop-blur-2xl z-50 p-1.5 flex flex-col gap-0.5"
          >
            {QUICK_INSERTS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleInsertTemplate(item.template)}
                  className="flex items-center gap-2.5 w-full px-3 py-3 min-h-11 rounded-xl text-left text-sm md:text-xs font-medium text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] transition-colors cursor-pointer"
                >
                  <Icon className="w-4 h-4 text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))] shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Categorized Emoji Picker Drawer ─────────────────── */}
      <AnimatePresence>
        {showEmojiPicker && (
          <motion.div
            ref={pickerRef}
            initial={reducedMotion ? false : { opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: 10, scale: 0.94 }}
            transition={MOTION_SPRING.popover}
            style={{ transformOrigin: "bottom left" }}
            className="absolute bottom-full left-2 sm:left-4 mb-2.5 w-[calc(100%-1rem)] max-w-sm sm:max-w-md rounded-2xl bg-[var(--aloft-float,var(--dialog-bg,var(--surface-raised)))] border border-[var(--aloft-line-strong,var(--border-subtle))] shadow-2xl backdrop-blur-2xl z-50 p-3.5 flex flex-col gap-2.5"
          >
            <div className="flex items-center justify-between border-b border-[var(--aloft-line,var(--border-subtle))] pb-2">
              <span className="text-xs font-bold font-['Rajdhani'] uppercase tracking-widest text-[color:var(--aloft-accent-ink,var(--accent-text-light))] flex items-center gap-1.5">
                <Smile className="w-3.5 h-3.5" />
                <span>Select Emoji</span>
              </span>
              <button
                type="button"
                onClick={() => setShowEmojiPicker(false)}
                className="flex h-10 w-10 -my-2 -mr-2 items-center justify-center rounded-full text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] text-xs transition-colors cursor-pointer"
                aria-label="Close emoji picker"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Category Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none">
              {EMOJI_CATEGORIES.map((cat) => (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => setActiveCategory(cat.name)}
                  className={`px-3 py-2 min-h-10 md:min-h-0 md:py-1 rounded-lg text-[11px] font-['Rajdhani'] font-bold uppercase tracking-wider shrink-0 transition-colors cursor-pointer ${
                    activeCategory === cat.name
                      ? "bg-[var(--aloft-accent,var(--accent-primary))] text-[var(--aloft-accent-on,var(--accent-foreground))] shadow-sm"
                      : "bg-[var(--aloft-hover,var(--sub-surface))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))]"
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {/* Emoji Grid */}
            <div className="grid grid-cols-8 gap-1 max-h-44 overflow-y-auto custom-scrollbar p-1">
              {EMOJI_CATEGORIES.find((c) => c.name === activeCategory)?.emojis.map((emoji, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleInsertEmoji(emoji)}
                  className="w-full h-10 md:h-8 rounded-lg hover:bg-[var(--aloft-hover,var(--sub-surface))] flex items-center justify-center text-lg transition-colors cursor-pointer select-none"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Docked Capsule Input Row ─────────────────────────── */}
      <div className="flex items-end gap-1 sm:gap-2 bg-[var(--aloft-sunken,var(--input-bg,var(--surface-2)))] border border-[var(--aloft-line,var(--input-border,var(--border-subtle)))] rounded-[24px] md:rounded-2xl p-1.5 sm:p-2 focus-within:border-accent-primary focus-within:shadow-[0_0_0_3px_var(--accent-primary-dim)] transition-all">
        {/* + Quick Insert Button */}
        <button
          data-simple-hide
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setShowQuickInsert((prev) => !prev);
            setShowEmojiPicker(false);
          }}
          className={`w-11 h-11 md:w-10 md:h-10 rounded-full md:rounded-xl transition-all shrink-0 flex items-center justify-center cursor-pointer ${
            showQuickInsert
              ? "bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] text-[color:var(--aloft-accent-ink,var(--accent-text-light))] border border-accent-primary/40"
              : "text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-accent-wash,var(--accent-primary-dim))]"
          }`}
          title="Quick insert"
          aria-label="Quick insert"
        >
          <Plus className="w-5 h-5" />
        </button>

        {/* Multi-line Auto-expanding Textarea */}
        <textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={simple ? "Message" : placeholder || "Type a message..."}
          title={simple ? undefined : "Enter to send · Shift+Enter for a new line"}
          rows={1}
          disabled={disabled}
          enterKeyHint="send"
          autoComplete="off"
          autoCorrect="on"
          className="flex-1 bg-transparent text-[16px] md:text-sm text-[var(--aloft-ink,var(--text-primary))] placeholder:text-[var(--aloft-ink-faint,var(--text-muted))] focus:outline-none resize-none py-2 px-1.5 max-h-[104px] md:max-h-[130px] leading-relaxed custom-scrollbar font-sans"
        />

        {/* Emoji Button */}
        <button
          data-simple-hide
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setShowEmojiPicker((prev) => !prev);
            setShowQuickInsert(false);
          }}
          className={`w-11 h-11 md:w-10 md:h-10 rounded-full md:rounded-xl transition-all shrink-0 flex items-center justify-center cursor-pointer ${
            showEmojiPicker
              ? "bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] text-[color:var(--aloft-accent-ink,var(--accent-text-light))] border border-accent-primary/40"
              : "text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-accent-wash,var(--accent-primary-dim))]"
          }`}
          title="Add emoji"
          aria-label="Add emoji"
        >
          <Smile className="w-5 h-5" />
        </button>

        {/* Send Button — High contrast gradient accent with active scale feedback.
            preventDefault on pointerdown/mousedown keeps focus locked on the textarea
            so the mobile virtual keyboard never closes when sending a message. */}
        <motion.button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleSend}
          disabled={!canSend}
          whileTap={canSend && !reducedMotion ? { scale: 0.92 } : undefined}
          transition={MOTION_SPRING.snappy}
          className="h-11 min-w-11 md:h-10 px-3 sm:px-4 rounded-full md:rounded-xl bg-[var(--aloft-accent,var(--accent-primary))] hover:brightness-110 text-[var(--aloft-accent-on,var(--accent-foreground))] disabled:opacity-30 disabled:hover:brightness-100 transition-all duration-150 shrink-0 shadow-[0_2px_0_var(--accent-primary-dark,var(--aloft-accent-line,var(--accent-primary)))] flex items-center justify-center gap-1.5 cursor-pointer font-['Rajdhani'] font-bold uppercase text-[13px] tracking-[0.04em]"
          title="Send message (Enter)"
          aria-label="Send message"
        >
          <span className="flex items-center gap-1.5">
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </span>
        </motion.button>
      </div>
    </div>
  );
}
