"use client";

import { useState, type CSSProperties, type DragEvent } from "react";
import { AlertTriangle, Check, Square, SquareCheck, X } from "lucide-react";
import { daysUntil, formatGoalDeadline, resolveGoalColor } from "@/lib/goal-theme";
import { QuestTrack } from "./QuestTrack";
import { QUEST_DRAG_TYPE, type GoalWithQuests } from "./types";
import styles from "./GoalCard.module.css";

export interface GoalCardProps {
  goal: GoalWithQuests;
  open: boolean;
  today: string;
  selecting: boolean;
  selected: boolean;
  onOpen: (id: number) => void;
  onToggle: (id: number) => void;
  onDropQuests: (questIds: number[], goalId: number) => void;
}

function readDraggedIds(event: DragEvent): number[] {
  try {
    const parsed: unknown = JSON.parse(event.dataTransfer.getData(QUEST_DRAG_TYPE));
    return Array.isArray(parsed) ? parsed.filter((v): v is number => typeof v === "number") : [];
  } catch {
    return [];
  }
}

export function GoalCard({ goal, open, today, selecting, selected, onOpen, onToggle, onDropQuests }: GoalCardProps) {
  const [dragOver, setDragOver] = useState(false);
  const finished = goal.status !== "ACTIVE";
  const canDrop = !goal.isPlanned && !finished && !selecting;
  const theme = resolveGoalColor(goal.color);
  const now = today || undefined;
  const overdue = !finished && goal.targetDate !== null && daysUntil(goal.targetDate, now) < 0;
  const deadline = goal.targetDate ? formatGoalDeadline(goal.targetDate, now) : null;

  const dropProps = canDrop
    ? {
        onDragOver: (event: DragEvent) => {
          if (!event.dataTransfer.types.includes(QUEST_DRAG_TYPE)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setDragOver(true);
        },
        onDragLeave: () => setDragOver(false),
        onDrop: (event: DragEvent) => {
          setDragOver(false);
          const ids = readDraggedIds(event);
          if (ids.length === 0) return;
          event.preventDefault();
          onDropQuests(ids, goal.id);
        },
      }
    : {};

  const body = (
    <>
      <span className={styles.mark} aria-hidden="true" />
      <span className={styles.main}>
        <span className={styles.title}>{goal.title}</span>
        <span className={styles.meta}>
          {finished ? (
            <span className={styles.status}>{goal.status === "COMPLETED" ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}{goal.status === "COMPLETED" ? "Finished" : "Failed"}</span>
          ) : deadline ? (
            <span className={`${styles.status} ${overdue ? styles.overdue : ""}`}>
              {overdue ? <AlertTriangle size={14} aria-hidden="true" /> : null}
              {deadline}
            </span>
          ) : (
            <span className={styles.status}>No deadline</span>
          )}
        </span>
        <QuestTrack quests={goal.quests} size="small" />
      </span>
      <span className={styles.count} aria-label={`${goal.completed} of ${goal.total} quests`}>{goal.completed}/{goal.total}</span>
      {selecting ? (
        <span className={styles.box} aria-hidden="true">{selected ? <SquareCheck size={24} /> : <Square size={24} />}</span>
      ) : null}
    </>
  );

  const className = [styles.card, open && !selecting ? styles.open : "", finished ? styles.finished : "", dragOver ? styles.dragOver : "", selected ? styles.selected : ""]
    .filter(Boolean)
    .join(" ");
  const style = { "--goal": theme.base } as CSSProperties;

  return (
    <div className={styles.wrap} style={style} {...dropProps}>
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
