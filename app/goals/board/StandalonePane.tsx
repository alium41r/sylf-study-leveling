"use client";

import { useState, type DragEvent } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import { Pane } from "./Pane";
import { QuestList } from "./QuestList";
import { QuickAdd } from "./QuickAdd";
import { WeeklyStrip } from "./WeeklyStrip";
import { QUEST_DRAG_TYPE, type StandalonePaneProps } from "./types";
import styles from "./StandalonePane.module.css";

const hasQuests = (event: DragEvent) => Array.from(event.dataTransfer.types).includes(QUEST_DRAG_TYPE);

function parseIds(raw: string): number[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((id): id is number => typeof id === "number" && Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

export function StandalonePane({ quests, weekly, onQuickAdd, onNewQuest, onDropQuests, ...rest }: StandalonePaneProps) {
  const [dropActive, setDropActive] = useState(false);
  const openCount = quests.filter((quest) => quest.status !== "COMPLETED" && quest.status !== "FAILED").length;

  const onDragOver = (event: DragEvent) => {
    if (!hasQuests(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropActive(true);
  };
  const onDragLeave = (event: DragEvent) => {
    // Leaving into a child still counts as inside.
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setDropActive(false);
  };
  const onDrop = (event: DragEvent) => {
    if (!hasQuests(event)) return;
    event.preventDefault();
    setDropActive(false);
    const here = new Set(quests.map((quest) => quest.id));
    const ids = parseIds(event.dataTransfer.getData(QUEST_DRAG_TYPE)).filter((id) => !here.has(id));
    if (ids.length > 0) onDropQuests(ids);
  };

  return (
    <Pane
      id="standalone"
      title="Standalone quests"
      count={openCount}
      dropActive={dropActive}
      action={<Button size="small" icon={<Plus size={16} aria-hidden="true" />} onClick={onNewQuest}>New quest</Button>}
      onDragOver={onDragOver}
      onDragEnter={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className={styles.body}>
        {weekly ? <WeeklyStrip weekly={weekly} /> : null}
        <QuickAdd placeholder="Add a standalone quest" label="Add a standalone quest" onAdd={onQuickAdd} onMore={onNewQuest} />
        {quests.length === 0 ? (
          <p className={styles.empty}>Quests that don&apos;t belong to a goal live here.</p>
        ) : (
          <QuestList quests={quests} draggable {...rest} />
        )}
      </div>
    </Pane>
  );
}
