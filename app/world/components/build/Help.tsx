"use client";

import { SHORTCUTS, type Command } from "@/lib/world/ui/shortcuts";
import { Key, Sheet } from "../kit";
import styles from "../../build.module.css";

const WORDS: Partial<Record<string, string>> = {
  rotate: "Rotate", pick: "Pick up the material under the pointer", snap: "Change the snapping step", delete: "Remove the selection",
  undo: "Undo", redo: "Redo", "action:remove": "Remove tool", "action:select": "Select tool", brush: "Brush smaller or larger",
};
const idOf = (command: Command) => (command.type === "action" ? `action:${command.action}` : command.type);

/** The interface's own keys, then the session's, each said once. */
function keys(): [string, string][] {
  const rows = new Map<string, string[]>();
  for (const { key, mod, shift, command } of SHORTCUTS) {
    const words = WORDS[idOf(command)];
    if (!words) continue;
    const name = `${shift ? "Shift " : ""}${mod ? "Ctrl/⌘ " : ""}${key.length > 1 ? key[0].toUpperCase() + key.slice(1) : key.toUpperCase()}`;
    rows.set(words, [...(rows.get(words) ?? []), name]);
  }
  return [
    ["1 to 7", "Take a slot from the hotbar"],
    ["Shift 1 to 4", "Build, Terrain, Objects, Blueprints"],
    ["C", "Open or close the shelf"],
    ["F", "Frame what you are working on"],
    ["H", "Hide or show the interface"],
    ["B", "Leave Build Mode"],
    ...[...rows].map(([words, names]): [string, string] => [names.join(" or "), words]),
  ];
}

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Keys and help" side="right" onClose={onClose}>
      <p>Click or drag on your island to build. Right drag turns the view, and the wheel moves closer.</p>
      <dl className={styles.keys}>
        {keys().map(([name, words]) => (
          <div key={words}>
            <dt><Key>{name}</Key></dt>
            <dd>{words}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}
