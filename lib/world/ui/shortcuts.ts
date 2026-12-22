/** Build Mode's keys. Kept apart from the session so the interface can list them without loading any of the building code. */
import type { BuildUi } from "../contracts";

export type Command =
  | { type: "category"; category: BuildUi["category"] }
  | { type: "action"; action: BuildUi["action"] }
  | { type: "brush"; by: number }
  | { type: "undo" | "redo" | "rotate" | "pick" | "snap" | "delete" | "cancel" };
export interface Shortcut { key: string; mod?: boolean; shift?: boolean; command: Command }

export const SHORTCUTS: readonly Shortcut[] = [
  { key: "r", command: { type: "rotate" } },
  { key: "q", command: { type: "pick" } },
  { key: "x", command: { type: "action", action: "remove" } },
  { key: "v", command: { type: "action", action: "select" } },
  { key: "g", command: { type: "snap" } },
  { key: "[", command: { type: "brush", by: -0.5 } },
  { key: "]", command: { type: "brush", by: 0.5 } },
  { key: "z", mod: true, command: { type: "undo" } },
  { key: "z", mod: true, shift: true, command: { type: "redo" } },
  { key: "delete", command: { type: "delete" } },
  { key: "backspace", command: { type: "delete" } },
  { key: "escape", command: { type: "cancel" } },
];

export function matchShortcut(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): Command | null {
  const key = event.key.toLowerCase();
  const mod = event.ctrlKey || event.metaKey;
  return SHORTCUTS.find((entry) => entry.key === key && !!entry.mod === mod && (!entry.mod || !!entry.shift === event.shiftKey))?.command ?? null;
}
