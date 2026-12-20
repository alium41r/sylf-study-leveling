import type { CSSProperties } from "react";
import { AlertTriangle, Check, X } from "lucide-react";
import { formatGoalDeadline, resolveGoalColor } from "@/lib/goal-theme";
import type { GoalWithQuests } from "./types";
import styles from "./goal-ui.module.css";

/** A goal's colour is data: it travels as --goal and only ever tints marks, tracks and borders. */
export function goalStyle(color: string): CSSProperties {
  return { "--goal": resolveGoalColor(color).base } as CSSProperties;
}

/** Finished or failed, else the deadline countdown, else `empty`. The one place a goal's time status is worded. */
export function GoalDeadline({ goal, today, empty }: { goal: GoalWithQuests; today: string; empty?: string }) {
  if (goal.status !== "ACTIVE") {
    const done = goal.status === "COMPLETED";
    return (
      <span className={styles.status}>
        {done ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
        {done ? "Finished" : "Failed"}
      </span>
    );
  }
  if (!goal.targetDate) return empty ? <span className={styles.status}>{empty}</span> : null;
  return (
    <span className={`${styles.status} ${goal.isOverdue ? styles.overdue : ""}`}>
      {goal.isOverdue ? <AlertTriangle size={14} aria-hidden="true" /> : null}
      {formatGoalDeadline(goal.targetDate, today || undefined)}
    </span>
  );
}
