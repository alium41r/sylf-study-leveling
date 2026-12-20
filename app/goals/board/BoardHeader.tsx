"use client";

import { useState } from "react";
import { CheckSquare, Flag, Plus, Swords } from "lucide-react";
import { Button, IconButton } from "@/app/components/aloft/ui";
import { HubSheet } from "@/app/settings/components/hub/HubSheet";
import styles from "./Board.module.css";

export interface BoardHeaderProps {
  summary: string | null;
  selecting: boolean;
  /** Super Simple mode: no Select. */
  simple: boolean;
  onNewGoal: () => void;
  onNewQuest: () => void;
  onToggleSelect: () => void;
}

export function BoardHeader({ summary, selecting, simple, onNewGoal, onNewQuest, onToggleSelect }: BoardHeaderProps) {
  const [choosing, setChoosing] = useState(false);
  const choose = (action: () => void) => {
    setChoosing(false);
    action();
  };

  return (
    <header className={styles.header}>
      <div className={styles.heading}>
        <h1 className={styles.title}>Objectives</h1>
        {summary ? (
          <p className={styles.summary} data-simple-hide>
            {summary}
          </p>
        ) : null}
      </div>

      <div className={styles.actions}>
        {!simple ? (
          <>
            <Button
              className={`${styles.wideOnly} ${selecting ? styles.selectOn : ""}`}
              icon={<CheckSquare size={16} aria-hidden="true" />}
              aria-pressed={selecting}
              onClick={onToggleSelect}
            >
              Select
            </Button>
            <IconButton
              className={`${styles.phoneOnly} ${selecting ? styles.selectOn : ""}`}
              label="Select items"
              aria-pressed={selecting}
              icon={<CheckSquare size={18} aria-hidden="true" />}
              onClick={onToggleSelect}
            />
          </>
        ) : null}

        <Button className={styles.wideOnly} icon={<Plus size={16} aria-hidden="true" />} onClick={onNewQuest}>
          New quest
        </Button>
        <Button className={styles.wideOnly} variant="emphasis" icon={<Plus size={16} aria-hidden="true" />} onClick={onNewGoal}>
          New goal
        </Button>
        <Button
          className={styles.phoneOnly}
          variant="emphasis"
          icon={<Plus size={16} aria-hidden="true" />}
          aria-haspopup="dialog"
          onClick={() => setChoosing(true)}
        >
          New
        </Button>
      </div>

      <HubSheet open={choosing} onClose={() => setChoosing(false)} title="Create">
        <div className={styles.choices}>
          <Button className={styles.choice} icon={<Flag size={16} aria-hidden="true" />} onClick={() => choose(onNewGoal)}>
            Goal
          </Button>
          <Button className={styles.choice} icon={<Swords size={16} aria-hidden="true" />} onClick={() => choose(onNewQuest)}>
            Quest
          </Button>
        </div>
      </HubSheet>
    </header>
  );
}
