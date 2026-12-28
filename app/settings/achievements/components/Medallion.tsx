"use client";

import type { ReactNode } from "react";
import {
  Award,
  BookOpen,
  CalendarCheck,
  Check,
  Compass,
  Flame,
  Layers,
  Image as ImageIcon,
  Package,
  ScrollText,
  Clock,
  Timer,
  TrendingUp,
  Users,
  Zap,
  Crown,
} from "lucide-react";
import { SylphIcon } from "@/app/components/icons";
import type {
  AchievementCategory,
  AchievementMetric,
  EnrichedAchievement,
  RewardDef,
} from "@/lib/achievements-catalog";
import { Ring } from "../../components/hub";
import { progressRatio, stateOf } from "./achievementsLogic";
import styles from "./achievements.module.css";

export const CATEGORY_ICONS: Record<AchievementCategory, ReactNode> = {
  Study: <BookOpen />,
  Subjects: <Layers />,
  Streaks: <Flame />,
  Rank: <Crown />,
  Quests: <ScrollText />,
  Planning: <CalendarCheck />,
  Social: <Users />,
  Exploration: <Compass />,
};

const METRIC_ICONS: Record<AchievementMetric, ReactNode> = {
  sessions: <Timer size={16} />,
  studyMinutes: <Clock size={16} />,
  streakWeeks: <Flame size={16} />,
  level: <TrendingUp size={16} />,
  friends: <Users size={16} />,
  quests: <ScrollText size={16} />,
  subjects: <Layers size={16} />,
  plans: <CalendarCheck size={16} />,
  partySessions: <Users size={16} />,
  backgrounds: <ImageIcon size={16} />,
  items: <Package size={16} />,
  sylphSpent: <SylphIcon size={16} />,
};

const METRIC_UNITS: Partial<Record<AchievementMetric, string>> = {
  studyMinutes: "min",
  streakWeeks: "wk",
  level: "lv",
};

export function MetricUnit({ metric }: { metric: AchievementMetric }) {
  return (
    <span className={styles.leftUnit}>
      <span aria-hidden="true" style={{ display: "inline-flex" }}>
        {METRIC_ICONS[metric]}
      </span>
      {METRIC_UNITS[metric] ?? ""}
    </span>
  );
}

export function Reward({ reward }: { reward: RewardDef }) {
  const name = reward.type === "SYLPH" ? "Sylph" : "XP";
  return (
    <span
      className={styles.reward}
      role="img"
      aria-label={`${reward.amount.toLocaleString()} ${name}`}
    >
      {reward.type === "SYLPH" ? (
        <SylphIcon size={16} className="shrink-0" />
      ) : (
        <Zap size={16} aria-hidden="true" />
      )}
      {reward.amount.toLocaleString()} {name}
    </span>
  );
}

export function describeProgress(entry: EnrichedAchievement): string {
  const state = stateOf(entry);
  if (state === "claimed") return "claimed";
  if (state === "ready") return "ready";
  return `${Math.floor(progressRatio(entry) * 100)}%`;
}

/** The progress ring with the category icon (or a check once claimed). */
export function MedallionFace({
  entry,
  size,
  celebrate,
}: {
  entry: EnrichedAchievement;
  size: number | string;
  celebrate?: boolean;
}) {
  const state = stateOf(entry);
  return (
    <span
      className={`${styles.badge} ${celebrate ? styles.celebrate : ""}`}
      data-state={state}
      style={{ width: typeof size === "number" ? `${size}px` : size }}
    >
      <Ring
        value={progressRatio(entry)}
        max={1}
        size="100%"
        stroke={state === "claimed" ? 7 : 8}
        label={`${entry.title} progress`}
      >
        <span className={styles.disc}>
          {state === "claimed" ? <Check strokeWidth={3} /> : CATEGORY_ICONS[entry.category] ?? <Award />}
        </span>
      </Ring>
      {state === "ready" && <span className={styles.dot} aria-hidden="true" />}
    </span>
  );
}

export function Medallion({
  entry,
  celebrate,
  onOpen,
}: {
  entry: EnrichedAchievement;
  celebrate: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <li className={styles.cell}>
      <button
        type="button"
        className={styles.medallion}
        aria-label={`${entry.title}: ${describeProgress(entry)}`}
        onClick={() => onOpen(entry.id)}
      >
        <MedallionFace entry={entry} size="min(100%, 92px)" celebrate={celebrate} />
        <span className={styles.medTitle}>{entry.title}</span>
      </button>
    </li>
  );
}
