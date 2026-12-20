"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { isFinishedQuest } from "./model";
import { QuestRow } from "./QuestRow";
import type { QuestListProps } from "./types";
import styles from "./QuestList.module.css";

const LARGE = 60;

export function QuestList({ quests, initial = 6, draggable, ...rowProps }: QuestListProps) {
  const [showAll, setShowAll] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const doneId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const focusedQuest = useRef<number | null>(null);
  const shownOpen = useRef<number[]>([]);
  const { selecting } = rowProps;

  const open = quests.filter((quest) => !isFinishedQuest(quest));
  const finished = quests.filter(isFinishedQuest);
  const expanded = showAll || selecting;
  const visibleOpen = expanded ? open : open.slice(0, initial);
  const doneVisible = selecting || doneOpen;
  const visibleCount = visibleOpen.length + (doneVisible ? finished.length : 0);
  const big = visibleCount > LARGE ? ` ${styles.big}` : "";

  // A completed row leaves the open list and takes focus with it. Hand focus on only if it was still in that row.
  useEffect(() => {
    const before = shownOpen.current;
    const now = visibleOpen.map((quest) => quest.id);
    shownOpen.current = now;
    const left = focusedQuest.current;
    if (left === null || now.includes(left) || !before.includes(left)) return;
    focusedQuest.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const next = before.slice(before.indexOf(left) + 1).find((id) => now.includes(id));
    const target = next !== undefined ? rootRef.current?.querySelector(`[data-quest-id="${next}"] [data-quest-ring]`) : rootRef.current?.querySelector("[data-done-toggle]");
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
  });

  if (quests.length === 0) return null;

  const render = (list: typeof quests) =>
    list.map((quest) => <QuestRow key={quest.id} quest={quest} draggable={draggable} {...rowProps} />);

  return (
    <div
      ref={rootRef}
      className={styles.list}
      onFocus={(event) => {
        const row = event.target.closest("[data-quest-id]");
        focusedQuest.current = row ? Number(row.getAttribute("data-quest-id")) : null;
      }}
      onBlur={(event) => {
        const to = event.relatedTarget;
        const from = event.target;
        const stillThere = from instanceof HTMLButtonElement && from.isConnected && !from.disabled;
        if (to instanceof Node ? !event.currentTarget.contains(to) : stillThere) focusedQuest.current = null;
      }}
    >
      {visibleOpen.length > 0 ? <ul className={`${styles.rows}${big}`}>{render(visibleOpen)}</ul> : null}
      {!selecting && open.length > initial ? (
        <button type="button" className={styles.more} aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
          {showAll ? "Show less" : `Show all ${open.length}`}
        </button>
      ) : null}
      {finished.length > 0 ? (
        <div className={styles.done}>
          {selecting ? (
            <p className={styles.doneHead}>Done ({finished.length})</p>
          ) : (
            <button type="button" data-done-toggle className={styles.doneHead} aria-expanded={doneOpen} aria-controls={doneId} onClick={() => setDoneOpen((value) => !value)}>
              <ChevronDown className={styles.chevron} size={16} aria-hidden="true" />
              <span>Done ({finished.length})</span>
            </button>
          )}
          <ul id={doneId} className={`${styles.rows}${big}`} hidden={!doneVisible}>{render(finished)}</ul>
        </div>
      ) : null}
    </div>
  );
}
