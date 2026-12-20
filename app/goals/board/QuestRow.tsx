"use client";

import Link from "next/link";
import { useSyncExternalStore, type CSSProperties, type DragEvent } from "react";
import { AlertTriangle, Check, Loader2, X } from "lucide-react";
import { formatMinutes, questDueLabel } from "./model";
import { QUEST_DRAG_TYPE, type BoardQuest, type QuestRowProps } from "./types";
import styles from "./QuestRow.module.css";

const FINE_POINTER = "(pointer: fine)";

function subscribeFine(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(FINE_POINTER);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
// Without matchMedia (old test runners) assume a mouse, so drag stays available.
const fineSnapshot = () => (typeof window === "undefined" || !window.matchMedia ? true : window.matchMedia(FINE_POINTER).matches);
const fineServerSnapshot = () => false;

export const isFinished = (quest: BoardQuest) => quest.status === "COMPLETED" || quest.status === "FAILED";

const DIFFICULTY_LABEL: Record<string, string> = { EASY: "Easy", HARD: "Hard", EXPERT: "Expert" };

export function QuestRow({ quest, accent, draggable, today, busyQuestIds, selecting, selection, onComplete, onEditQuest, onToggleQuest }: QuestRowProps) {
  const finePointer = useSyncExternalStore(subscribeFine, fineSnapshot, fineServerSnapshot);
  const optimistic = quest.id < 0;
  const busy = busyQuestIds.has(quest.id);
  const done = quest.status === "COMPLETED";
  const failed = quest.status === "FAILED";
  const open = !done && !failed;
  const late = open && quest.scheduledFor !== "" && today !== "" && quest.scheduledFor < today;
  const selected = selection.questIds.has(quest.id);
  const canDrag = Boolean(draggable) && finePointer && open && !quest.isPlanned && !optimistic && !selecting;
  const style = { "--goal": accent ?? "var(--accent-primary)" } as CSSProperties;

  const meta: string[] = [];
  if (quest.scheduledFor && today) meta.push(questDueLabel(quest.scheduledFor, today));
  if (open && quest.elapsedSeconds > 0) {
    meta.push(`${formatMinutes(Math.max(1, Math.floor(quest.elapsedSeconds / 60)))} of ${formatMinutes(quest.requiredMinutes)}`);
  } else {
    meta.push(formatMinutes(quest.requiredMinutes));
  }
  if (quest.difficulty !== "NORMAL") meta.push(DIFFICULTY_LABEL[quest.difficulty] ?? quest.difficulty);
  if (quest.subject?.name) meta.push(quest.subject.name);
  if (quest.isPlanned) meta.push("In plan");

  const body = (
    <>
      <span className={styles.title}>{quest.title}</span>
      <span className={styles.meta}>
        {late ? <AlertTriangle className={styles.lateIcon} size={14} aria-hidden="true" /> : null}
        {meta.map((part, index) => (
          <span key={`${index}-${part}`} className={index === 0 && late ? styles.lateText : undefined}>{part}</span>
        ))}
      </span>
    </>
  );

  const xp = (
    <span className={styles.xp}>
      <span aria-hidden="true">+{quest.xpReward}</span>
      <span className={styles.srOnly}>{quest.xpReward} XP</span>
    </span>
  );

  const classes = [styles.row, done && styles.done, failed && styles.failed, optimistic && styles.optimistic, selected && styles.selected]
    .filter(Boolean)
    .join(" ");

  if (selecting) {
    return (
      <li className={classes} style={style} data-quest-id={quest.id}>
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          className={styles.selectRow}
          disabled={optimistic}
          onClick={() => onToggleQuest(quest.id)}
        >
          <span className={styles.box} aria-hidden="true">{selected ? <Check size={16} strokeWidth={3} /> : null}</span>
          <span className={styles.middle}>{body}</span>
          {xp}
        </button>
      </li>
    );
  }

  const onDragStart = (event: DragEvent<HTMLLIElement>) => {
    const ids = selection.questIds.has(quest.id) && selection.questIds.size > 0 ? [...selection.questIds] : [quest.id];
    event.dataTransfer.setData(QUEST_DRAG_TYPE, JSON.stringify(ids));
    event.dataTransfer.effectAllowed = "move";
  };

  const ringBusy = busy || optimistic;
  const ringLabel = done ? `Completed "${quest.title}"` : failed ? `Failed "${quest.title}"` : `Complete "${quest.title}"`;

  let middle;
  if (!open) middle = <div className={`${styles.middle} ${styles.plain}`}>{body}</div>;
  else if (quest.isPlanned) {
    middle = <Link href="/planner" className={`${styles.middle} ${styles.press}`}>{body}</Link>;
  } else {
    middle = (
      <button type="button" className={`${styles.middle} ${styles.press}`} disabled={optimistic} onClick={() => onEditQuest(quest)}>
        {body}
      </button>
    );
  }

  return (
    <li
      className={classes}
      style={style}
      data-quest-id={quest.id}
      draggable={canDrag || undefined}
      onDragStart={canDrag ? onDragStart : undefined}
      aria-busy={ringBusy || undefined}
    >
      <span className={styles.ringHit}>
        <button
          type="button"
          className={styles.ring}
          aria-label={ringLabel}
          disabled={!open || ringBusy}
          onClick={() => onComplete(quest.id)}
        >
          {busy ? (
            <Loader2 className={styles.spin} size={16} aria-hidden="true" />
          ) : done ? (
            <Check size={14} strokeWidth={3} aria-hidden="true" />
          ) : failed ? (
            <X size={14} strokeWidth={3} aria-hidden="true" />
          ) : null}
        </button>
      </span>
      {middle}
      {xp}
    </li>
  );
}
