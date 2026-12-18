"use client";

import { useSuperSimple } from "@/app/components/super-simple";
import React from "react";
import Link from "next/link";
import { ArrowLeft, Search, Info, X, Users } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { MOTION_DURATION, MOTION_EASE } from "@/lib/motion";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import { StudyTogetherButton } from "@/app/social/components/study/StudyTogetherButton";
import { useStudyTogether } from "@/app/hooks/useStudyTogether";
import { useStudyRoomOccupancy } from "@/app/hooks/useStudyRoomOccupancy";
import { studyRoomScopeKey, type StudyRoomScope } from "@/lib/study-rooms/contracts";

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
  onOpenProfile?: (username: string) => void;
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
  onOpenProfile,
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
  const reducedMotion = useReducedMotion() ?? false;
  const { simple } = useSuperSimple();

  const studyScope: StudyRoomScope = conversation.isGroup
    ? { kind: "group", conversationId: conversation.id }
    : { kind: "dm", conversationId: conversation.id };
  const { start: startStudy, pendingKey, error: studyError } = useStudyTogether();
  const { rooms } = useStudyRoomOccupancy({ conversationIds: [conversation.id] });
  const studyKey = studyRoomScopeKey(studyScope);
  const studyRoom = rooms.get(studyKey);
  const studyCount = studyRoom?.count ?? 0;

  return (
    <div
      className="min-h-[52px] px-2.5 pb-2 pt-[max(0.375rem,env(safe-area-inset-top,0px))] md:px-4 md:py-3 rounded-none md:rounded-2xl border-0 border-b md:border md:border-b-4 border-[var(--aloft-line,var(--border-subtle))] md:border-b-[color:color-mix(in_oklab,var(--accent-primary-dark,var(--aloft-accent,var(--accent-primary)))_72%,var(--aloft-ink,#000))] shadow-none md:shadow-card backdrop-blur-2xl flex flex-col gap-1.5 md:gap-2 relative z-30 shrink-0 overflow-hidden"
      style={{
        background:
          "linear-gradient(180deg, color-mix(in oklab, var(--aloft-accent, var(--accent-primary)) 14%, var(--aloft-plane, var(--surface-1, #ffffff))), var(--aloft-plane, var(--surface-1, #ffffff)))",
      }}
    >
      <div className="flex items-center justify-between gap-2 md:gap-3">
        {/* Left: Back Action & Identity Info */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to messages"
              title="Back"
              className="w-10 h-10 md:w-auto md:h-auto md:p-2.5 rounded-xl bg-transparent md:bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-soft,var(--text-secondary))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-all border-0 md:border md:border-[var(--aloft-line,var(--border-subtle))] shrink-0 flex items-center justify-center cursor-pointer md:shadow-sm"
            >
              <ArrowLeft className="w-5 h-5 md:w-4 md:h-4" />
            </button>
          ) : (
            <Link
              href={conversation.isGroup ? "/social?tab=groups" : "/social?tab=messages"}
              className="w-10 h-10 md:w-auto md:h-auto md:p-2.5 rounded-xl bg-transparent md:bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-soft,var(--text-secondary))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-all border-0 md:border md:border-[var(--aloft-line,var(--border-subtle))] shrink-0 flex items-center justify-center cursor-pointer md:shadow-sm"
              title="Back to Social Hub"
            >
              <ArrowLeft className="w-5 h-5 md:w-4 md:h-4" />
            </Link>
          )}

          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            {/* Avatar button: opens partner profile in 1:1 DMs, or details in Groups */}
            <button
              type="button"
              onClick={() => {
                if (!conversation.isGroup && otherParticipant?.username && onOpenProfile) {
                  onOpenProfile(otherParticipant.username);
                } else if (!simple) {
                  onOpenDetails();
                }
              }}
              aria-label={
                !conversation.isGroup && otherParticipant
                  ? `View ${displayName} profile`
                  : `View ${displayName} details`
              }
              className="relative shrink-0 p-0 border-0 bg-transparent rounded-xl cursor-pointer group focus:outline-none"
            >
              {conversation.isGroup ? (
                <div className="w-9 h-9 md:w-10 md:h-10 rounded-xl bg-gradient-to-br from-accent-primary/25 to-accent-primary/10 border border-accent-primary/40 flex items-center justify-center text-[color:var(--aloft-accent-ink,var(--accent-text-light))] font-bold shadow-inner overflow-hidden">
                  {conversation.avatarUrl ? (
                    <img
                      src={conversation.avatarUrl}
                      alt={displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Users className="w-4 h-4 md:w-5 md:h-5 text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))]" />
                  )}
                </div>
              ) : (
                <div className="relative">
                  <div className="w-9 h-9 md:w-10 md:h-10 rounded-xl overflow-hidden shadow-md flex items-center justify-center bg-[var(--aloft-sunken,var(--surface-2,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))] shrink-0">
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
            </button>

            {/* Clickable Title & Presence (Opens Details) */}
            <button
              type="button"
              onClick={simple ? undefined : onOpenDetails}
              className="min-w-0 flex-1 text-left p-1 rounded-xl hover:bg-[var(--aloft-hover,var(--sub-surface))] transition-all group cursor-pointer"
            >
              <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
                <h1 className="font-bold text-base md:text-xl leading-none font-['Rajdhani'] text-[var(--aloft-ink,var(--text-primary))] truncate group-hover:text-[color:var(--aloft-accent-ink,var(--accent-text-light))] transition-colors">
                  {displayName}
                </h1>
                {!conversation.isGroup && otherParticipant?.hunterRank && (
                  <span data-simple-decor className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono border uppercase tracking-wider shrink-0 ${rankStyle}`}>
                    {otherParticipant.hunterRank}
                  </span>
                )}
                {!conversation.isGroup && otherParticipant?.level && (
                  <span data-simple-decor className="text-[10px] font-mono text-[var(--aloft-ink-faint,var(--text-muted))] hidden sm:inline shrink-0">
                    Lv. {otherParticipant.level}
                  </span>
                )}
              </div>

              <div data-simple-text="secondary" className="text-[11px] font-bold font-['Rajdhani'] text-[var(--aloft-ink-faint,var(--text-muted))] truncate flex items-center gap-1.5 mt-0.5 md:mt-1">
                {studyError ? (
                  <span role="alert" className="text-[color:var(--aloft-critical,var(--status-red,#ef4444))] truncate">
                    {studyError}
                  </span>
                ) : studyCount > 0 ? (
                  <span className="text-[color:var(--aloft-positive,var(--status-green,#10b981))] flex items-center gap-1 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-[color:var(--aloft-positive,var(--status-green,#10b981))] inline-block" />
                    {studyCount} studying
                  </span>
                ) : conversation.isGroup ? (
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
            </button>
          </div>
        </div>

        {/* Right Tools: Search & Details Drawer Toggle */}
        <div className="flex items-center gap-0.5 md:gap-1.5 shrink-0">
          <StudyTogetherButton
            onClick={() => void startStudy(studyScope)}
            loading={pendingKey === studyKey}
            count={studyCount}
          />
          <button
            type="button"
            data-simple-hide
            onClick={onToggleSearch}
            className={`w-10 h-10 md:w-auto md:h-auto md:p-2.5 rounded-xl transition-all border flex items-center justify-center cursor-pointer ${
              isSearchOpen
                ? "bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] text-[color:var(--aloft-accent-ink,var(--accent-text-light))] border-accent-primary/50 shadow-[0_0_12px_var(--accent-primary-dim)]"
                : "bg-transparent md:bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] border-transparent md:border-[var(--aloft-line,var(--border-subtle))]"
            }`}
            title="Search in conversation"
            aria-label="Search in conversation"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-simple-hide
            onClick={onOpenDetails}
            className="w-10 h-10 md:w-auto md:h-auto md:p-2.5 rounded-xl bg-transparent md:bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-all border border-transparent md:border-[var(--aloft-line,var(--border-subtle))] flex items-center justify-center cursor-pointer"
            title="Chat Details & Settings"
            aria-label="Chat Details & Settings"
          >
            <Info className="w-4 h-4" />
          </button>

          {onToggleSidePanel && (
            <button
              type="button"
              data-simple-hide
              onClick={onToggleSidePanel}
              aria-label="Toggle members panel"
              title="Members"
              className="w-10 h-10 md:w-auto md:h-auto md:p-2.5 rounded-xl bg-transparent md:bg-[var(--aloft-hover,var(--sub-surface))] hover:bg-[var(--aloft-press,var(--sub-surface))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-all border border-transparent md:border-[var(--aloft-line,var(--border-subtle))] flex items-center justify-center cursor-pointer"
            >
              <Users className="w-4 h-4" />
            </button>
          )}

          {!embedded && (
            <div className="hidden md:inline-flex">
              <ImmersiveModeButton variant="chat-header" />
            </div>
          )}
        </div>
      </div>

      {/* Expandable In-Chat Search Bar */}
      <AnimatePresence initial={false}>
        {isSearchOpen && (
          <motion.div
            data-simple-hide
            initial={reducedMotion ? false : { opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, height: 0, y: -4 }}
            transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf }}
            style={{ overflow: "hidden" }}
          >
            <div className="pt-2 border-t border-[var(--aloft-line,var(--border-subtle))] flex items-center gap-2">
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
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
