"use client";

import { useCallback, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import { goalStyle } from "./goal-ui";
import { canLink } from "./model";
import type { GoalWithQuests } from "./types";
import shared from "./shared.module.css";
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

/** Goal lists longer than this get a filter box. */
export const FILTER_FROM = 8;

export function filterGoals<T extends { title: string }>(goals: T[], filter: string): T[] {
  const needle = filter.trim().toLowerCase();
  return needle ? goals.filter((goal) => goal.title.toLowerCase().includes(needle)) : goals;
}

export function GoalFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      type="search"
      className={`${shared.input} ${styles.filter}`}
      aria-label="Filter goals"
      placeholder="Filter goals"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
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
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const options = goals.filter((goal) => canLink(goal) || goal.id === currentGoalId);
  const current = options.find((goal) => goal.id === value) ?? null;
  const filtering = options.length > FILTER_FROM;
  const visible = filtering ? filterGoals(options, filter) : options;
  // Standalone stays reachable while filtering, so a quest can always be detached.
  const ids: (number | null)[] = [null, ...visible.map((goal) => goal.id)];
  const index = Math.max(0, ids.indexOf(value));

  // Runs once when the list mounts (stable callback): lands focus on the current choice.
  const focusChoice = useCallback((node: HTMLDivElement | null) => {
    node?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
  }, []);

  const collapse = () => {
    setOpen(false);
    setFilter("");
    requestAnimationFrame(() => triggerRef.current?.focus());
  };
  const choose = (goalId: number | null) => {
    onChange(goalId);
    collapse();
  };
  const onListKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape") return;
    // Escape closes the list, not the sheet around it.
    event.preventDefault();
    event.stopPropagation();
    collapse();
  };

  return (
    <div className={styles.picker} onKeyDown={open ? onListKey : undefined}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.pickerTrigger}
        style={current ? goalStyle(current.color) : undefined}
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${label}: ${current ? current.title : "Standalone"}`}
        onClick={() => (open ? collapse() : setOpen(true))}
      >
        <span className={styles.mark} aria-hidden="true" />
        <span className={styles.pickerValue}>{current ? current.title : "Standalone"}</span>
        <ChevronDown size={18} className={`${styles.rowTail} ${styles.chevron}`} aria-hidden="true" />
      </button>
      <div id={listId} hidden={!open} className={styles.pickerList}>
        {open && filtering && <GoalFilter value={filter} onChange={setFilter} />}
        {open && (
          <div ref={focusChoice} role="radiogroup" aria-label={label} className={styles.rows}>
            <button
              type="button"
              role="radio"
              aria-checked={value === null}
              tabIndex={index === 0 ? 0 : -1}
              className={styles.row}
              onClick={() => choose(null)}
              onKeyDown={(event) => rovingKeys(event, ids.length, index, (next) => onChange(ids[next]))}
            >
              <span className={styles.mark} aria-hidden="true" />
              <span className={styles.rowText}>
                <span className={styles.rowTitle}>Standalone</span>
                <span className={styles.rowNote}>Not part of a goal</span>
              </span>
              {value === null && <Check size={18} className={styles.rowTail} aria-hidden="true" />}
            </button>
            {visible.map((goal, i) => (
              <button
                key={goal.id}
                type="button"
                role="radio"
                aria-checked={value === goal.id}
                tabIndex={index === i + 1 ? 0 : -1}
                className={styles.row}
                style={goalStyle(goal.color)}
                onClick={() => choose(goal.id)}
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
            {visible.length === 0 && <p className={styles.hint}>No goals match.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
