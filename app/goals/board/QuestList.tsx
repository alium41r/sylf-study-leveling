"use client";

import { useId, useState } from "react";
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
  const { selecting } = rowProps;

  const open = quests.filter((quest) => !isFinishedQuest(quest));
  const finished = quests.filter(isFinishedQuest);
  const expanded = showAll || selecting;
  const visibleOpen = expanded ? open : open.slice(0, initial);
  const doneVisible = selecting || doneOpen;
  const visibleCount = visibleOpen.length + (doneVisible ? finished.length : 0);
  const big = visibleCount > LARGE ? ` ${styles.big}` : "";

  if (quests.length === 0) return null;

  const render = (list: typeof quests) =>
    list.map((quest) => <QuestRow key={quest.id} quest={quest} draggable={draggable} {...rowProps} />);

  return (
    <div className={styles.list}>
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
            <button type="button" className={styles.doneHead} aria-expanded={doneOpen} aria-controls={doneId} onClick={() => setDoneOpen((value) => !value)}>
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
