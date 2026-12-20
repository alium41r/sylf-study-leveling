"use client";

import { CheckSquare, Flag, Swords } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import styles from "./Board.module.css";

export interface BoardSummary {
  /** Hidden on narrow boards so the line stays on one row. */
  goals: string;
  quests: string;
}

interface BoardHeaderProps {
  summary: BoardSummary | null;
  /** First run and error states: nothing to act on yet, so only the title shows. */
  minimal?: boolean;
  selecting: boolean;
  /** Super Simple mode: no Select. */
  simple: boolean;
  onNewGoal: () => void;
  onNewQuest: () => void;
  onToggleSelect: () => void;
}

export function BoardHeader({ summary, minimal = false, selecting, simple, onNewGoal, onNewQuest, onToggleSelect }: BoardHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.heading}>
        <h1 className={styles.title}>Objectives</h1>
        {summary ? (
          <p className={styles.summary} data-simple-hide>
            <span className={styles.summaryGoals}>{summary.goals}, </span>
            <span>{summary.quests}</span>
          </p>
        ) : null}
      </div>

      {minimal ? null : (
        // Narrow boards: Select shrinks to an icon, New quest is left to quick add, New goal keeps its label (CSS only).
        <div className={styles.actions}>
          {!simple ? (
            <Button data-select-toggle className={`${styles.action} ${selecting ? styles.selectOn : ""}`} icon={<CheckSquare size={16} aria-hidden="true" />} aria-pressed={selecting} onClick={onToggleSelect}>
              Select
            </Button>
          ) : null}
          <Button className={`${styles.action} ${styles.newQuest}`} icon={<Swords size={16} aria-hidden="true" />} onClick={onNewQuest}>
            New quest
          </Button>
          <Button className={`${styles.action} ${styles.newGoal}`} variant="emphasis" icon={<Flag size={16} aria-hidden="true" />} onClick={onNewGoal}>
            New goal
          </Button>
        </div>
      )}
    </header>
  );
}
