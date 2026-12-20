"use client";

import type { CSSProperties, KeyboardEvent } from "react";
import { Check } from "lucide-react";
import { resolveGoalColor } from "@/lib/goal-theme";
import type { GoalWithQuests } from "./types";
import styles from "./sheets.module.css";

/** Arrow-key roving for a radiogroup: one tab stop, arrows move and select. */
export function rovingKeys(event: KeyboardEvent<HTMLElement>, count: number, index: number, select: (next: number) => void) {
  const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
  const back = event.key === "ArrowLeft" || event.key === "ArrowUp";
  if (!forward && !back && event.key !== "Home" && event.key !== "End") return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1 : (index + (forward ? 1 : -1) + count) % count;
  select(next);
  const group = event.currentTarget.closest('[role="radiogroup"]');
  requestAnimationFrame(() => group?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus());
}

/** Goals a quest can be filed under: active and not owned by the Planner. */
export function linkableGoals(goals: GoalWithQuests[]): GoalWithQuests[] {
  return goals.filter((goal) => goal.status === "ACTIVE" && !goal.isPlanned);
}

export function goalStyle(color: string): CSSProperties {
  return { "--goal": resolveGoalColor(color).base } as CSSProperties;
}

interface GoalPickerProps {
  goals: GoalWithQuests[];
  value: number | null;
  onChange: (goalId: number | null) => void;
  /** The quest's goal when editing: kept in the list even if it is finished or planned, so the form never loses it silently. */
  currentGoalId?: number | null;
  label?: string;
}

export function GoalPicker({ goals, value, onChange, currentGoalId = null, label = "Goal" }: GoalPickerProps) {
  const options = goals.filter((goal) => (goal.status === "ACTIVE" && !goal.isPlanned) || goal.id === currentGoalId);
  const ids: (number | null)[] = [null, ...options.map((goal) => goal.id)];
  const index = Math.max(0, ids.indexOf(value));
  return (
    <div role="radiogroup" aria-label={label} className={styles.rows}>
      <button
        type="button"
        role="radio"
        aria-checked={value === null}
        tabIndex={index === 0 ? 0 : -1}
        className={styles.row}
        onClick={() => onChange(null)}
        onKeyDown={(event) => rovingKeys(event, ids.length, index, (next) => onChange(ids[next]))}
      >
        <span className={styles.mark} aria-hidden="true" />
        <span className={styles.rowText}>
          <span className={styles.rowTitle}>Standalone</span>
          <span className={styles.rowNote}>Not part of a goal</span>
        </span>
        {value === null && <Check size={18} className={styles.rowTail} aria-hidden="true" />}
      </button>
      {options.map((goal, i) => (
        <button
          key={goal.id}
          type="button"
          role="radio"
          aria-checked={value === goal.id}
          tabIndex={index === i + 1 ? 0 : -1}
          className={styles.row}
          style={goalStyle(goal.color)}
          onClick={() => onChange(goal.id)}
          onKeyDown={(event) => rovingKeys(event, ids.length, index, (next) => onChange(ids[next]))}
        >
          <span className={styles.mark} aria-hidden="true" />
          <span className={styles.rowText}>
            <span className={styles.rowTitle}>{goal.title}</span>
            {goal.status !== "ACTIVE" && <span className={styles.rowNote}>{goal.status === "COMPLETED" ? "Finished" : "Failed"}</span>}
          </span>
          {value === goal.id && <Check size={18} className={styles.rowTail} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}
