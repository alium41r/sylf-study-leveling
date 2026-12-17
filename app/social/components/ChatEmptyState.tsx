"use client";

import React from "react";
import { MessageSquare } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { MOTION_DURATION, MOTION_EASE, tapPress } from "@/lib/motion";
import { useSuperSimple } from "@/app/components/super-simple";
import { QuestEmblemIcon, ObjectiveTargetIcon, FocusClockIcon, SylvieIcon } from "@/app/components/icons";

interface ChatEmptyStateProps {
  isGroup: boolean;
  displayName: string;
  onSelectPrompt: (prompt: string) => void;
}

const STARTER_PROMPTS = [
  { text: "Hey! Ready to study?", icon: SylvieIcon },
  { text: "Starting a deep focus session now.", icon: FocusClockIcon },
  { text: "What goals are you working on today?", icon: ObjectiveTargetIcon },
  { text: "Let's crush today's quests!", icon: QuestEmblemIcon },
];

export function ChatEmptyState({ isGroup, displayName, onSelectPrompt }: ChatEmptyStateProps) {
  const reducedMotion = useReducedMotion() ?? false;
  const { simple } = useSuperSimple();

  if (simple) {
    return (
      <div className="flex-1 flex items-center justify-center text-center p-8 select-none my-auto">
        <p className="text-lg font-semibold text-[var(--aloft-ink-soft,var(--text-secondary))]">Say hi 👋</p>
      </div>
    );
  }

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION_DURATION.normal, ease: MOTION_EASE.sylf }}
      className="flex-1 flex flex-col items-center justify-center text-center p-6 sm:p-8 select-none my-auto"
    >
      {/* Holographic transmission beacon */}
      <div className="relative group mb-4">
        <div className="absolute -inset-4 rounded-full bg-accent-primary/20 blur-xl opacity-70 pointer-events-none" />
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-accent-primary/25 to-accent-primary/5 border border-accent-primary/30 flex items-center justify-center text-[color:var(--aloft-accent-ink,var(--accent-text-light))] shadow-lg relative z-10">
          <MessageSquare className="w-7 h-7 text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))]" />
        </div>
      </div>

      <div className="space-y-1.5 max-w-sm mb-6">
        <h3 className="text-lg sm:text-xl font-bold font-['Rajdhani'] text-[var(--aloft-ink,var(--text-primary))] tracking-wide">
          {isGroup ? displayName : `Direct Channel: ${displayName}`}
        </h3>
        <p className="text-xs text-[var(--aloft-ink-faint,var(--text-muted))] font-['Rajdhani'] leading-relaxed">
          {isGroup
            ? "Welcome to the group channel. Share updates, coordinate study sessions, or break the ice below."
            : "Direct encrypted frequency established. Tap a quick starter or send a message to begin."}
        </p>
      </div>

      {/* Quick Starter Prompts */}
      <div className="flex flex-wrap gap-2 justify-center max-w-md">
        {STARTER_PROMPTS.map((item, idx) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={idx}
              type="button"
              whileTap={reducedMotion ? undefined : tapPress}
              onClick={() => onSelectPrompt(item.text)}
              className="px-3.5 py-2 rounded-xl bg-[var(--aloft-raised,var(--surface-2,var(--bg-abyss)))] hover:bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] border border-[var(--aloft-line,var(--border-subtle))] hover:border-accent-primary/40 text-xs font-['Rajdhani'] font-semibold text-[var(--aloft-ink-soft,var(--text-secondary))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-colors flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5 text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))] shrink-0" />
              <span>{item.text}</span>
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}
