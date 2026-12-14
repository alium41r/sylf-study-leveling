"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Search, Info, X, Users } from "lucide-react";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";

export interface ParticipantProfile {
  id: number;
  name: string | null;
  username: string;
  hunterRank: string;
  level: number;
  avatarUrl?: string | null;
  activeAvatar?: string;
  activeFrame?: string;
  activeTitle?: string | null;
  characterConfig?: unknown;
  bio?: string | null;
  bannerUrl?: string | null;
  createdAt?: string;
  isOnline: boolean;
  lastSeenAt?: string | null;
}

export interface ConversationDetail {
  id: number;
  name: string | null;
  avatarUrl?: string | null;
  isGroup: boolean;
  createdBy?: number | null;
  createdAt?: string;
  participants: ParticipantProfile[];
}

interface ChatHeaderProps {
  conversation: ConversationDetail;
  currentUserId: number;
  onOpenDetails: () => void;
  isSearchOpen: boolean;
  onToggleSearch: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onBack?: () => void;
  embedded?: boolean;
  onToggleSidePanel?: () => void;
}

const getRankColorStyles = (rank: string) => {
  switch (rank?.toUpperCase()) {
    case "S":
      return "border-rose-500/50 text-rose-700 dark:text-rose-400 bg-rose-500/10 shadow-[0_0_10px_rgba(244,63,94,0.2)]";
    case "A":
      return "border-amber-500/50 text-amber-700 dark:text-amber-400 bg-amber-500/10 shadow-[0_0_10px_rgba(245,158,11,0.18)]";
    case "B":
      return "border-purple-500/50 text-purple-700 dark:text-purple-300 bg-purple-500/10";
    case "C":
      return "border-sky-500/50 text-sky-700 dark:text-sky-300 bg-sky-500/10";
    case "D":
      return "border-emerald-500/50 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10";
    default:
      return "border-[var(--aloft-line-strong,var(--border-subtle))] text-[var(--aloft-ink-soft,var(--text-secondary))] bg-[var(--aloft-hover,var(--sub-surface))]";
  }
};

export function ChatHeader({
  conversation,
  currentUserId,
  onOpenDetails,
  isSearchOpen,
  onToggleSearch,
  searchQuery,
  onSearchChange,
  onBack,
  embedded = false,
  onToggleSidePanel,
}: ChatHeaderProps) {
  const otherParticipant = !conversation.isGroup
    ? conversation.participants.find((p) => p.id !== currentUserId)
    : null;

  const displayName = conversation.isGroup
    ? conversation.name || "Group Chat"
    : otherParticipant?.name || otherParticipant?.username || "Scholar";

  const onlineCount = conversation.participants.filter((p) => p.isOnline).length;
  const isOtherOnline = otherParticipant?.isOnline ?? false;
  const rankStyle = getRankColorStyles(otherParticipant?.hunterRank || "E");

  return (
    <div
      className="px-2.5 py-2 md:px-4 md:py-3 rounded-xl md:rounded-2xl border border-[var(--aloft-line,var(--border-subtle))] shadow-card backdrop-blur-2xl flex flex-col gap-1.5 md:gap-2 relative z-30 shrink-0 overflow-hidden"
      style={{
        background:
          "linear-gradient(180deg, color-mix(in oklab, var(--aloft-accent, var(--accent-primary)) 14%, var(--aloft-plane, var(--surface-1, #ffffff))), var(--aloft-plane, var(--surface-1, #ffffff)))",
        borderBottom:
          "4px solid color-mix(in oklab, var(--accent-primary-dark, var(--aloft-accent, var(--accent-primary))) 72%, var(--aloft-ink, #000))",
      }}
    >
      <div className="flex items-center justify-between gap-3">
        {/* Left: Back Action & Identity Info */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to messages"
              title="Back"
              className="p-2 sm:p-2.5 rounded-xl bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-soft,var(--text-secondary))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-all border border-[var(--aloft-line,var(--border-subtle))] shrink-0 flex items-center justify-center cursor-pointer shadow-sm"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <Link
              href={conversation.isGroup ? "/social?tab=groups" : "/social?tab=messages"}
              className="p-2 sm:p-2.5 rounded-xl bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-soft,var(--text-secondary))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-all border border-[var(--aloft-line,var(--border-subtle))] shrink-0 flex items-center justify-center cursor-pointer shadow-sm"
              title="Back to Social Hub"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
          )}

          {/* Clickable Header Identity Area (Opens Details) */}
          <button
            type="button"
            onClick={onOpenDetails}
            className="flex items-center gap-2.5 sm:gap-3 text-left min-w-0 p-1 rounded-xl hover:bg-[var(--aloft-hover,var(--sub-surface))] transition-all group cursor-pointer"
          >
            {/* Avatar with Online Presence Dot */}
            <div className="relative shrink-0">
              {conversation.isGroup ? (
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-accent-primary/25 to-accent-primary/10 border border-accent-primary/40 flex items-center justify-center text-[color:var(--aloft-accent-ink,var(--accent-text-light))] font-bold shadow-inner overflow-hidden">
                  {conversation.avatarUrl ? (
                    <img
                      src={conversation.avatarUrl}
                      alt={displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Users className="w-5 h-5 text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))]" />
                  )}
                </div>
              ) : (
                <div className="relative">
                  <div className="w-10 h-10 rounded-xl overflow-hidden shadow-md flex items-center justify-center bg-[var(--aloft-sunken,var(--surface-2,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))] shrink-0">
                    {otherParticipant?.avatarUrl ? (
                      <img
                        src={otherParticipant.avatarUrl}
                        alt={displayName}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <span className="text-sm font-bold font-['Rajdhani'] text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))]">
                        {(otherParticipant?.name || otherParticipant?.username || "S").charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  {/* Presence indicator */}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] ${
                      isOtherOnline
                        ? "bg-[var(--aloft-positive,var(--status-green,#34d399))] shadow-[0_0_8px_rgba(52,211,153,0.6)]"
                        : "bg-zinc-500"
                    }`}
                  />
                </div>
              )}
            </div>

            {/* Name and Presence text */}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-bold text-lg sm:text-xl leading-none font-['Rajdhani'] text-[var(--aloft-ink,var(--text-primary))] truncate group-hover:text-[color:var(--aloft-accent-ink,var(--accent-text-light))] transition-colors">
                  {displayName}
                </h1>
                {!conversation.isGroup && otherParticipant?.hunterRank && (
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono border uppercase tracking-wider ${rankStyle}`}>
                    {otherParticipant.hunterRank}
                  </span>
                )}
                {!conversation.isGroup && otherParticipant?.level && (
                  <span className="text-[10px] font-mono text-[var(--aloft-ink-faint,var(--text-muted))] hidden sm:inline">
                    Lv. {otherParticipant.level}
                  </span>
                )}
              </div>

              <div className="text-[11px] font-bold font-['Rajdhani'] text-[var(--aloft-ink-faint,var(--text-muted))] truncate flex items-center gap-1.5 mt-1">
                {conversation.isGroup ? (
                  <span>
                    {conversation.participants.length} members ·{" "}
                    <span className="text-[color:var(--aloft-positive,var(--status-green,#10b981))] font-semibold">{onlineCount} online</span>
                  </span>
                ) : isOtherOnline ? (
                  <span className="text-[color:var(--aloft-positive,var(--status-green,#10b981))] flex items-center gap-1 font-semibold uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-[2px] bg-[color:var(--aloft-positive,var(--status-green,#10b981))] inline-block" />
                    Active now
                  </span>
                ) : (
                  <span>Offline</span>
                )}
              </div>
            </div>
          </button>
        </div>

        {/* Right Tools: Search & Details Drawer Toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleSearch}
            className={`p-2 sm:p-2.5 rounded-xl transition-all border cursor-pointer ${
              isSearchOpen
                ? "bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] text-[color:var(--aloft-accent-ink,var(--accent-text-light))] border-accent-primary/50 shadow-[0_0_12px_var(--accent-primary-dim)]"
                : "bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] border-[var(--aloft-line,var(--border-subtle))]"
            }`}
            title="Search in conversation"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenDetails}
            className="p-2 sm:p-2.5 rounded-xl bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-all border border-[var(--aloft-line,var(--border-subtle))] cursor-pointer"
            title="Chat Details & Settings"
          >
            <Info className="w-4 h-4" />
          </button>

          {onToggleSidePanel && (
            <button
              type="button"
              onClick={onToggleSidePanel}
              aria-label="Toggle members panel"
              title="Members"
              className="p-2 sm:p-2.5 rounded-xl bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-all border border-[var(--aloft-line,var(--border-subtle))] cursor-pointer"
            >
              <Users className="w-4 h-4" />
            </button>
          )}

          {!embedded && <ImmersiveModeButton variant="chat-header" />}
        </div>
      </div>

      {/* Expandable In-Chat Search Bar */}
      {isSearchOpen && (
        <div className="pt-2 border-t border-[var(--aloft-line,var(--border-subtle))] flex items-center gap-2 animate-fade-in-down">
          <Search className="w-3.5 h-3.5 text-[var(--aloft-ink-faint,var(--text-muted))] ml-1.5 shrink-0" />
          <input
            type="text"
            placeholder="Search messages in this conversation..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="input-field py-1 px-2 text-xs flex-1 bg-[var(--aloft-sunken,var(--input-bg,var(--surface-2)))] border-[var(--aloft-line,var(--border-subtle))] rounded-lg text-[var(--aloft-ink,var(--text-primary))] placeholder:text-[var(--aloft-ink-faint,var(--text-muted))] focus:border-accent-primary/60"
            autoFocus
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="p-1 rounded text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] text-xs hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
