"use client";

import { useEffect, useId, useRef } from "react";
import { FolderInput, Trash2 } from "lucide-react";
import { BodyPortal } from "./BodyPortal";
import { countLabel } from "./model";
import type { SelectScope, SelectionBarProps } from "./types";
import shared from "./shared.module.css";
import styles from "./SelectionBar.module.css";

/**
 * Space the page should leave at the bottom of its scroll area while select mode is on, so the last row is never hidden
 * behind the bar. Phones stack three lines of 44px targets; from 768px the bar is one row. The app shell already pads for
 * the bottom navigation, so these are the bar's own height plus a gap.
 */
export const SELECTION_BAR_CLEARANCE = { phone: "11.5rem", wide: "6rem" } as const;

export function SelectionBar({ goalCount, questCount, openGoalTitle, allSelected, onSelect, onClear, onMove, onDelete, onDone }: SelectionBarProps) {
  const reasonId = useId();
  const countRef = useRef<HTMLParagraphElement>(null);
  // Entering select mode moves focus into the bar, which is portaled to the end of the page.
  useEffect(() => countRef.current?.focus({ preventScroll: true }), []);
  const total = goalCount + questCount;
  const moveReason = questCount === 0 ? "Select at least one quest to move." : goalCount > 0 ? "Goals cannot be moved. Deselect them to move quests." : null;

  const scope = (value: SelectScope, label: string, title?: string) => (
    <button key={value} type="button" className={styles.chip} title={title} onClick={() => onSelect(value)}>
      {label}
    </button>
  );

  return (
    <BodyPortal>
      <div role="toolbar" aria-label="Selection" className={`aloft-surface ${styles.bar}`} data-level="float" data-testid="objectives-selection-bar">
        <div className={styles.top}>
          <p ref={countRef} tabIndex={-1} className={styles.count} aria-live="polite" aria-atomic="true" data-instrument="true">
            {countLabel(goalCount, questCount, ", ") || "Nothing selected"}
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
            <span id={reasonId} className="sr-only">
              {moveReason}
            </span>
          )}
          <button type="button" className={`${styles.action} ${shared.critical}`} disabled={total === 0} onClick={onDelete}>
            <Trash2 size={18} aria-hidden="true" />
            <span>{total > 0 ? `Delete ${total}` : "Delete"}</span>
          </button>
        </div>
      </div>
    </BodyPortal>
  );
}
