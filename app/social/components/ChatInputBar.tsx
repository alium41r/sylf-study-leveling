"use client";

import React, { useState, useRef, useEffect } from "react";
import { Send, Smile, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface ChatInputBarProps {
  onSendMessage: (content: string) => Promise<void>;
  isSending: boolean;
  disabled?: boolean;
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

export function ChatInputBar({ onSendMessage, isSending, disabled }: ChatInputBarProps) {
  const [content, setContent] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [activeCategory, setActiveCategory] = useState("Smileys");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  // Auto-resize textarea height
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 130)}px`;
    }
  }, [content]);

  // Click outside to close emoji picker
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    if (showEmojiPicker) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showEmojiPicker]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSend = async () => {
    if (!content.trim() || isSending || disabled) return;
    const textToSend = content.trim();
    setContent("");
    setShowEmojiPicker(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    await onSendMessage(textToSend);
    requestAnimationFrame(() => {
      if (!disabled) textareaRef.current?.focus();
    });
  };

  const handleInsertEmoji = (emoji: string) => {
    setContent((prev) => prev + emoji);
    textareaRef.current?.focus();
  };

  return (
    <div className="p-2.5 sm:p-3.5 border-t border-[var(--aloft-line,var(--border-subtle))] shrink-0 relative bg-[var(--aloft-plane,var(--surface-1))]">
      {/* ─── Categorized Emoji Picker Drawer ─────────────────── */}
      <AnimatePresence>
        {showEmojiPicker && (
          <motion.div
            ref={pickerRef}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            className="absolute bottom-full left-2 sm:left-4 mb-2.5 w-[calc(100vw-1.5rem)] max-w-sm sm:max-w-md rounded-2xl bg-[var(--aloft-float,var(--dialog-bg,var(--surface-raised)))] border border-[var(--aloft-line-strong,var(--border-subtle))] shadow-2xl backdrop-blur-2xl z-50 p-3.5 flex flex-col gap-2.5"
          >
            <div className="flex items-center justify-between border-b border-[var(--aloft-line,var(--border-subtle))] pb-2">
              <span className="text-xs font-bold font-['Rajdhani'] uppercase tracking-widest text-[color:var(--aloft-accent-ink,var(--accent-text-light))] flex items-center gap-1.5">
                <Smile className="w-3.5 h-3.5" />
                <span>Select Emoji</span>
              </span>
              <button
                type="button"
                onClick={() => setShowEmojiPicker(false)}
                className="p-1 rounded text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] text-xs transition-colors cursor-pointer"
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
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-['Rajdhani'] font-bold uppercase tracking-wider shrink-0 transition-colors cursor-pointer ${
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
                  className="w-8 h-8 rounded-lg hover:bg-[var(--aloft-hover,var(--sub-surface))] flex items-center justify-center text-lg hover:scale-125 transition-transform cursor-pointer select-none"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Docked Capsule Input Row ─────────────────────────── */}
      <div className="flex items-end gap-1.5 sm:gap-2 bg-[var(--aloft-sunken,var(--input-bg,var(--surface-2)))] border border-[var(--aloft-line,var(--input-border,var(--border-subtle)))] rounded-2xl p-1.5 sm:p-2 focus-within:border-accent-primary focus-within:shadow-[0_0_0_3px_var(--accent-primary-dim)] transition-all">
        {/* Emoji Button */}
        <button
          type="button"
          onClick={() => setShowEmojiPicker((prev) => !prev)}
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl transition-all shrink-0 flex items-center justify-center cursor-pointer ${
            showEmojiPicker
              ? "bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] text-[color:var(--aloft-accent-ink,var(--accent-text-light))] border border-accent-primary/40"
              : "text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-accent-wash,var(--accent-primary-dim))]"
          }`}
          title="Add emoji"
        >
          <Smile className="w-5 h-5" />
        </button>

        {/* Multi-line Auto-expanding Textarea */}
        <textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a message... (Enter to send, Shift+Enter for new line)"
          title="Enter to send · Shift+Enter for a new line"
          rows={1}
          disabled={disabled}
          className="flex-1 bg-transparent text-sm text-[var(--aloft-ink,var(--text-primary))] placeholder:text-[var(--aloft-ink-faint,var(--text-muted))] focus:outline-none resize-none py-2 px-1.5 max-h-[130px] leading-relaxed custom-scrollbar font-sans"
        />

        {/* Send Button — High contrast gradient accent with active scale feedback */}
        <button
          type="button"
          onClick={handleSend}
          disabled={!content.trim() || isSending || disabled}
          className="h-9 sm:h-10 px-3 sm:px-4 rounded-xl bg-[var(--aloft-accent,var(--accent-primary))] hover:brightness-110 active:translate-y-0.5 text-[var(--aloft-accent-on,var(--accent-foreground))] disabled:opacity-30 disabled:hover:brightness-100 transition-all shrink-0 shadow-[0_3px_0_var(--accent-primary-dark,var(--accent-primary))] active:shadow-[0_1px_0_var(--accent-primary-dark,var(--accent-primary))] flex items-center justify-center gap-1.5 cursor-pointer font-['Rajdhani'] font-bold uppercase text-[13px] tracking-[0.04em]"
          title="Send message (Enter)"
        >
          <span className="flex items-center gap-1.5">
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </span>
        </button>
      </div>
    </div>
  );
}
