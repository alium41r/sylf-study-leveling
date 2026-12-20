"use client";

import { useQuestDrop } from "./drag";
import { isFinishedQuest } from "./model";
import { Pane } from "./Pane";
import { QuestList } from "./QuestList";
import { QuickAdd } from "./QuickAdd";
import { WeeklyStrip } from "./WeeklyStrip";
import type { StandalonePaneProps } from "./types";
import styles from "./StandalonePane.module.css";

export function StandalonePane({ quests, weekly, onQuickAdd, onNewQuest, onDropQuests, ...rest }: StandalonePaneProps) {
  const drop = useQuestDrop((ids) => {
    const here = new Set(quests.map((quest) => quest.id));
    const incoming = ids.filter((id) => !here.has(id));
    if (incoming.length > 0) onDropQuests(incoming);
  });

  return (
    <Pane
      id="standalone"
      title="Standalone quests"
      count={quests.filter((quest) => !isFinishedQuest(quest)).length}
      dropActive={drop.active}
      {...drop.handlers}
    >
      <div className={styles.body}>
        {weekly ? <WeeklyStrip weekly={weekly} /> : null}
        <QuickAdd placeholder="Add a quest" label="Add a standalone quest" onAdd={onQuickAdd} onMore={onNewQuest} />
        {quests.length === 0 ? (
          <p className={styles.empty}>Quests that don&apos;t belong to a goal live here.</p>
        ) : (
          <QuestList quests={quests} draggable {...rest} />
        )}
      </div>
    </Pane>
  );
}
