import { useState, type DragEvent } from "react";
import { QUEST_DRAG_TYPE } from "./types";

const hasQuests = (event: DragEvent) => Array.from(event.dataTransfer.types).includes(QUEST_DRAG_TYPE);

function readIds(event: DragEvent): number[] {
  try {
    const value: unknown = JSON.parse(event.dataTransfer.getData(QUEST_DRAG_TYPE));
    return Array.isArray(value) ? value.filter((id): id is number => typeof id === "number" && Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

export function writeDraggedIds(event: DragEvent, ids: number[]) {
  event.dataTransfer.setData(QUEST_DRAG_TYPE, JSON.stringify(ids));
  event.dataTransfer.effectAllowed = "move";
}

/** Drop target for dragged quests. `handlers` is empty while `enabled` is false; `active` drives the outline. */
export function useQuestDrop(onDrop: (ids: number[]) => void, enabled = true) {
  const [active, setActive] = useState(false);
  const over = (event: DragEvent) => {
    if (!hasQuests(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setActive(true);
  };
  const handlers = enabled
    ? {
        onDragOver: over,
        onDragEnter: over,
        onDragLeave: (event: DragEvent) => {
          // Leaving into a child still counts as inside.
          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
          setActive(false);
        },
        onDrop: (event: DragEvent) => {
          if (!hasQuests(event)) return;
          event.preventDefault();
          setActive(false);
          const ids = readIds(event);
          if (ids.length > 0) onDrop(ids);
        },
      }
    : {};
  return { active: enabled && active, handlers };
}
