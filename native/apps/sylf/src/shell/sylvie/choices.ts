// The student's choices for their messages to Sylvie (owner, 19 November 2026): how hard she thinks, and what she should make in her reply.
//
// How hard she thinks is a device preference, kept like the workspace consent (`spaces/workspace/sylvie/consent.ts`: SharedPreferences on
// Android, localStorage on desktop). It is Instant unless the student picks more (owner, 20 December 2026; there is no Auto, owner,
// 19 November 2026), and it is sent with every message; a store that cannot be read means Instant. Medium and High are meant for the Pro
// plans later; there is no lock on them yet. What to make belongs to one Sylvie window's conversation (the same in her window and on the canvas): it stays on for
// every message until the student clears it or switches conversation, and is kept only while the app runs. Both are sent through
// `useSylvieConversation` and the Focus tool; the backend package and the server check them again against the same allowlists.
import { useSyncExternalStore } from "react";
import { nativePreferences } from "@sylf/native-platform";
import type { SylvieSkill, SylvieThinking } from "@sylf/backend";
import type { IconName } from "@sylf/design-system";

export type ThinkingChoice = SylvieThinking;
/** What a device starts on, and what anything unreadable means. */
export const DEFAULT_THINKING: ThinkingChoice = "instant";
export const THINKING_CHOICES: readonly { value: ThinkingChoice; label: string; detail: string }[] = [
  { value: "instant", label: "Instant", detail: "Answers straight away, without thinking first. Uses the least AI credit." },
  { value: "low", label: "Low", detail: "Thinks briefly before answering." },
  { value: "medium", label: "Medium", detail: "Thinks before answering. A bit slower." },
  { value: "high", label: "High", detail: "Thinks hard before answering. Slowest, best for tricky problems." },
];
/** What she can make, in the order the menu lists them. The same names as the server's allowlist. */
export const SKILL_CHOICES: readonly { value: SylvieSkill; label: string; icon: IconName }[] = [
  { value: "diagram", label: "Diagram", icon: "shapes" },
  { value: "plot", label: "Graph", icon: "pen" },
  { value: "table", label: "Table", icon: "grid" },
  { value: "chart", label: "Chart", icon: "progress" },
  { value: "steps", label: "Steps", icon: "numberList" },
  { value: "flashcards", label: "Flashcards", icon: "layers" },
  { value: "quiz", label: "Quiz", icon: "check" },
  { value: "checklist", label: "Checklist", icon: "checkList" },
];
/** The most she is asked to make at once (the server allows the same). */
export const SKILL_LIMIT = 6;
const THINKING_KEY = "sylf.sylvie.thinking.v2";
/** Before Instant: "low" here meant no thinking, which is Instant now. */
const OLD_THINKING_KEY = "sylf.sylvie.thinking.v1";

interface Preferences { getItem(key: string): string | null; setItem(key: string, value: string): void }
const isThinking = (value: unknown): value is ThinkingChoice => THINKING_CHOICES.some((choice) => choice.value === value);

/** The thinking preference over a store. Anything unreadable is Instant; a Medium or High picked before Instant existed is kept. */
export function createThinkingPreference(storage: Preferences | null) {
  let current: ThinkingChoice = DEFAULT_THINKING;
  try {
    const raw = storage?.getItem(THINKING_KEY), old = storage?.getItem(OLD_THINKING_KEY);
    if (isThinking(raw)) current = raw;
    else if (old === "medium" || old === "high") current = old;
  } catch { /* Instant. */ }
  const listeners = new Set<() => void>();
  return {
    get: (): ThinkingChoice => current,
    /** The level sent with every message. */
    level: (): SylvieThinking => current,
    set(next: ThinkingChoice) {
      if (!isThinking(next) || next === current) return;
      current = next;
      try { storage?.setItem(THINKING_KEY, next); } catch { /* Kept for this run. */ }
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

const NONE: readonly SylvieSkill[] = [];
/** What to make, by Sylvie window. Each list is replaced, never changed in place, so a screen sees every change. */
export function createSkillChoices() {
  const chosen = new Map<string, readonly SylvieSkill[]>();
  const listeners = new Set<() => void>();
  const write = (windowId: string, next: readonly SylvieSkill[]) => {
    if (next.length) chosen.set(windowId, next); else chosen.delete(windowId);
    listeners.forEach((listener) => listener());
  };
  return {
    get: (windowId: string | null | undefined): readonly SylvieSkill[] => (windowId ? chosen.get(windowId) ?? NONE : NONE),
    /** Turns one on or off. Past the limit, nothing more is turned on. */
    toggle(windowId: string, skill: SylvieSkill) {
      if (!SKILL_CHOICES.some((choice) => choice.value === skill)) return;
      const now = chosen.get(windowId) ?? NONE;
      if (now.includes(skill)) write(windowId, now.filter((item) => item !== skill));
      else if (now.length < SKILL_LIMIT) write(windowId, [...now, skill]);
    },
    clear(windowId: string) { if (chosen.has(windowId)) write(windowId, NONE); },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

const deviceStorage = (): Preferences | null => {
  try {
    const native = nativePreferences();
    if (native) return native;
    if (typeof localStorage !== "undefined") return { getItem: (key) => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) };
  } catch { /* No storage: Instant, kept for this run. */ }
  return null;
};

export const sylvieThinking = createThinkingPreference(deviceStorage());
export const sylvieSkills = createSkillChoices();
export const useSylvieThinking = () => useSyncExternalStore(sylvieThinking.subscribe, sylvieThinking.get, sylvieThinking.get);
export function useSylvieSkills(windowId: string | null | undefined) {
  const read = () => sylvieSkills.get(windowId);
  return useSyncExternalStore(sylvieSkills.subscribe, read, read);
}
/** A short summary of the choices for a button: "Diagram +1 · High", or null when nothing is chosen beyond the default. */
export function choicesSummary(thinking: ThinkingChoice, skills: readonly SylvieSkill[]): string | null {
  const first = SKILL_CHOICES.find((choice) => choice.value === skills[0])?.label;
  const made = first ? `${first}${skills.length > 1 ? ` +${skills.length - 1}` : ""}` : null;
  const level = thinking === DEFAULT_THINKING ? null : THINKING_CHOICES.find((choice) => choice.value === thinking)!.label;
  return [made, level].filter(Boolean).join(" · ") || null;
}
