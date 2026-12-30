/** Words and sums shared by the story, the Market and the Locker. No rules live here: they are the catalogue's and the server's. */
import { useRef, useState } from "react";
import type { ActionResult, TaskProgress, WorldPaid, WorldProgress } from "@/lib/world/contracts";
import { itemOf, REWARD_PROPS, WEARABLES } from "@/lib/world/market/catalog";
import { PROP_DEFS } from "@/lib/world/props";
import { CHAPTERS } from "@/lib/world/story/chapters";
import { fill } from "@/lib/world/story/progress";
import type { StoryTask } from "@/lib/world/story/types";

export interface Words { name: string; pet: string; promise: string }

export const count = (n: number): string => n.toLocaleString("en-GB");

/** Minutes as a person would say them. */
export function span(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return !h ? `${m} min` : m ? `${h} h ${m} min` : `${h} h`;
}

export interface Task { id: string; label: string; hint: string; have: number; need: number; done: boolean; amount: string; at?: StoryTask["at"] }

/** The written tasks with how far along each one is. */
export function tasksWith(written: readonly StoryTask[], counted: readonly TaskProgress[], words: Words): Task[] {
  return written.map((task) => {
    const have = counted.find((entry) => entry.id === task.id)?.have ?? 0;
    const amount = task.kind === "deed" ? "" : task.kind === "study" ? `${span(have)} of ${span(task.need)}` : `${have} of ${task.need}`;
    return { id: task.id, label: fill(task.label, words), hint: fill(task.hint, words), have, need: task.need, done: have >= task.need, amount, at: task.at };
  });
}

export function chapterTasks(progress: WorldProgress, words: Words): Task[] {
  const chapter = CHAPTERS[progress.chapter - 1];
  return chapter ? tasksWith(chapter.tasks, progress.tasks, words) : [];
}

/** How much of a set of tasks is done, 0 to 1, each task counting the same. */
export const share = (tasks: readonly { have: number; need: number }[]): number =>
  tasks.length ? tasks.reduce((sum, task) => sum + Math.min(1, task.have / task.need), 0) / tasks.length : 0;

export function itemName(sku: string): string {
  const sold = itemOf(sku);
  if (sold) return sold.name;
  if (REWARD_PROPS.includes(sku)) return PROP_DEFS[sku.slice(5) as keyof typeof PROP_DEFS].label;
  return WEARABLES.find((wear) => wear.id === sku)?.name ?? sku;
}

/** What was paid, one line for each thing. */
export function paidLines(paid: WorldPaid): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (paid.xp) lines.push({ label: "XP", value: `+${count(paid.xp)}` });
  if (paid.sylph) lines.push({ label: "Sylph", value: `+${count(paid.sylph)}` });
  for (const [id, amount] of Object.entries(paid.bag)) if (amount) lines.push({ label: id[0].toUpperCase() + id.slice(1), value: `+${count(amount)}` });
  for (const sku of paid.items) lines.push({ label: itemName(sku), value: "Yours" });
  return lines;
}

export function problem(result: Extract<ActionResult, { ok: false }>): string {
  if (result.message) return result.message;
  if (result.code === "busy") return "Still finishing the last one. Try again in a moment.";
  return "That did not go through. Nothing was spent. Check your connection and try again.";
}

/** One request at a time: a second press while the answer is out does nothing, and a refusal stays where it was asked. */
export function useAction() {
  const lock = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  const run = async (key: string, ask: () => Promise<ActionResult>): Promise<Extract<ActionResult, { ok: true }> | null> => {
    if (lock.current) return null;
    lock.current = true;
    setPending(key);
    setError(null);
    try {
      const result = await ask();
      if (result.ok) return result;
      setError({ key, text: problem(result) });
    } catch {
      setError({ key, text: problem({ ok: false, code: "offline", message: "" }) });
    } finally {
      lock.current = false;
      setPending(null);
    }
    return null;
  };
  return { run, pending, errorFor: (key: string) => (error?.key === key ? error.text : null), clear: () => setError(null) };
}

/** Where one mark of the story goes on the map. A task about the pet follows the pet, wherever it has got to. */
export const markAt = (mark: { x: number; z: number; follows: boolean }, pet: { x: number; z: number } | null | undefined): { x: number; z: number } =>
  mark.follows && pet ? pet : mark;
export const followsPet = (task: StoryTask): boolean => task.id === "greet-pet";
