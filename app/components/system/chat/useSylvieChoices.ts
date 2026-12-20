"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DEFAULT_THINKING, THINKING_STORAGE_KEY, readThinkingChoice, storedThinking, toggleSkill, type ThinkingChoice } from "@/lib/ai/sylvie/rich/choices";
import type { SylvieSkill } from "@/lib/ai/sylvie/turn-options";

// How hard she thinks is one browser preference, shared by every Sylvie surface on the page and kept in localStorage (Instant when it
// cannot be read). What to include belongs to one conversation and is cleared when the conversation changes (`resetKey`).
const listeners = new Set<() => void>();
let current: ThinkingChoice | null = null;

function readStored(): ThinkingChoice {
  if (current) return current;
  try { current = storedThinking((key) => globalThis.localStorage?.getItem(key)); } catch { current = DEFAULT_THINKING; }
  return current;
}
function writeThinking(next: ThinkingChoice) {
  if (next === readStored()) return;
  current = next;
  try { globalThis.localStorage?.setItem(THINKING_STORAGE_KEY, next); } catch { /* Kept for this visit. */ }
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changing the level is followed here too.
  const onStorage = (event: StorageEvent) => { if (event.key === THINKING_STORAGE_KEY) { current = readThinkingChoice(event.newValue); listener(); } };
  globalThis.addEventListener?.("storage", onStorage);
  return () => { listeners.delete(listener); globalThis.removeEventListener?.("storage", onStorage); };
}
const serverThinking = () => DEFAULT_THINKING;

export function useSylvieChoices(resetKey: string | number) {
  const thinking = useSyncExternalStore(subscribe, readStored, serverThinking);
  const [skills, setSkills] = useState<readonly SylvieSkill[]>([]);
  const previous = useRef(resetKey);
  // A conversation switch is a boundary: its choices of what to include go with it, before paint.
  useLayoutEffect(() => { if (previous.current !== resetKey) { previous.current = resetKey; setSkills([]); } }, [resetKey]);
  const toggle = useCallback((skill: SylvieSkill) => setSkills((now) => toggleSkill(now, skill)), []);
  const clear = useCallback(() => setSkills([]), []);
  return useMemo(() => ({ thinking, setThinking: writeThinking, skills, toggleSkill: toggle, clearSkills: clear }), [thinking, skills, toggle, clear]);
}
export type SylvieChoices = ReturnType<typeof useSylvieChoices>;
