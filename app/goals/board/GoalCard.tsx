"use client";

import { Check } from "lucide-react";
import { useQuestDrop } from "./drag";
import { GoalDeadline, goalStyle } from "./goal-ui";
import { canLink } from "./model";
import { QuestTrack } from "./QuestTrack";
import type { GoalWithQuests } from "./types";
import styles from "./GoalCard.module.css";

interface GoalCardProps {
  goal: GoalWithQuests;
  open: boolean;
  today: string;
  selecting: boolean;
  selected: boolean;
  onOpen: (id: number) => void;
  onToggle: (id: number) => void;
  onDropQuests: (questIds: number[], goalId: number) => void;
}

export function GoalCard({ goal, open, today, selecting, selected, onOpen, onToggle, onDropQuests }: GoalCardProps) {
  const finished = goal.status !== "ACTIVE";
  const drop = useQuestDrop((ids) => onDropQuests(ids, goal.id), canLink(goal) && !selecting);

  const body = (
    <>
      <span className={styles.mark} aria-hidden="true" />
      <span className={styles.main}>
        <span className={styles.title}>{goal.title}</span>
        <GoalDeadline goal={goal} today={today} empty="No deadline" />
        <QuestTrack quests={goal.quests} size="small" />
      </span>
      {/* The track above is the one accessible readout of progress; this is its visual twin. */}
      <span className={`${styles.trail} ${selecting ? "" : styles.count}`} aria-hidden="true">
        {selecting ? <span className={styles.box}>{selected ? <Check size={16} strokeWidth={3} /> : null}</span> : `${goal.completed}/${goal.total}`}
      </span>
    </>
  );

  const className = [styles.card, open && !selected && styles.open, finished && styles.finished, drop.active && styles.dragOver, selected && styles.selected]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={styles.wrap} style={goalStyle(goal.color)} {...drop.handlers}>
      {selecting ? (
        <button type="button" role="checkbox" aria-checked={selected} className={className} onClick={() => onToggle(goal.id)}>
          {body}
        </button>
      ) : (
        <button type="button" aria-current={open ? "true" : undefined} className={className} onClick={() => onOpen(goal.id)}>
          {body}
        </button>
      )}
    </div>
  );
}
