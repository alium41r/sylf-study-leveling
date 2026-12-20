"use client";

import { useId } from "react";
import { FolderInput, Trash2 } from "lucide-react";
import type { SelectScope, SelectionBarProps } from "./types";
import styles from "./SelectionBar.module.css";

/**
 * Space the page should leave at the bottom of its scroll area while select mode is on, so the last row is never hidden
 * behind the bar. Phones stack three lines of 44px targets; from 768px the bar is one row. The app shell already pads for
 * the bottom navigation, so these are the bar's own height plus a gap.
 */
export const SELECTION_BAR_CLEARANCE = { phone: "11.5rem", wide: "6.5rem" } as const;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function selectionSummary(goalCount: number, questCount: number): string {
  const parts: string[] = [];
  if (goalCount > 0) parts.push(plural(goalCount, "goal", "goals"));
  if (questCount > 0) parts.push(plural(questCount, "quest", "quests"));
  return parts.length > 0 ? parts.join(", ") : "Nothing selected";
}

export function SelectionBar({ goalCount, questCount, openGoalTitle, allSelected, onSelect, onClear, onMove, onDelete, onDone }: SelectionBarProps) {
  const reasonId = useId();
  const total = goalCount + questCount;
  const moveReason = questCount === 0 ? "Select at least one quest to move." : goalCount > 0 ? "Goals cannot be moved. Deselect them to move quests." : null;

  const scope = (value: SelectScope, label: string, title?: string) => (
    <button key={value} type="button" className={styles.chip} title={title} onClick={() => onSelect(value)}>
      {label}
    </button>
  );

  return (
    <div role="toolbar" aria-label="Selection" className={`aloft-surface ${styles.bar}`} data-level="float" data-testid="objectives-selection-bar">
      <div className={styles.top}>
        <p className={styles.count} aria-live="polite" aria-atomic="true" data-instrument="true">
          {selectionSummary(goalCount, questCount)}
        </p>
        <button type="button" className={styles.done} onClick={onDone}>
          Done
        </button>
      </div>

      <div className={styles.scopes} role="group" aria-label="Select">
        {allSelected ? (
          <button type="button" className={styles.chip} onClick={onClear}>
            Clear
          </button>
        ) : (
          scope("everything", "Select all")
        )}
        {scope("goals", "All goals")}
        {openGoalTitle && scope("goal", "This goal's quests", `Quests in ${openGoalTitle}`)}
        {scope("standalone", "Standalone")}
        {scope("finished", "Finished")}
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.action} disabled={moveReason !== null} title={moveReason ?? undefined} aria-describedby={moveReason ? reasonId : undefined} onClick={onMove}>
          <FolderInput size={18} aria-hidden="true" />
          <span>Move</span>
        </button>
        {moveReason && (
          <span id={reasonId} className={styles.reason}>
            {moveReason}
          </span>
        )}
        <button type="button" className={`${styles.action} ${styles.delete}`} disabled={total === 0} onClick={onDelete}>
          <Trash2 size={18} aria-hidden="true" />
          <span>{total > 0 ? `Delete ${total}` : "Delete"}</span>
        </button>
      </div>
    </div>
  );
}
