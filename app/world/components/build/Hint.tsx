"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { X } from "lucide-react";
import type { BuildUi } from "@/lib/world/contracts";
import { Surface, Tool, useEscape } from "../kit";
import styles from "../../build.module.css";
import { heldId } from "./items";

interface Entry {
  id: string;
  text: string;
  when: (build: BuildUi) => boolean;
  /** Whether what it asks has been done since it appeared. */
  did?: (from: BuildUi, now: BuildUi, shelf: boolean) => boolean;
  /** Done by dragging on the island. */
  drag?: boolean;
}

const HINTS: readonly Entry[] = [
  { id: "plan", text: "Click your island to set out the plan, then build it step by step", when: (b) => b.category === "blueprints" && !!b.blueprint && b.action === "place" && !b.project, did: (_, b) => !!b.project },
  { id: "draw", text: "Hold and drag to draw a wall", when: (b) => b.category === "build" && b.action === "place" && (b.piece === "wall" || b.piece === "fence"), drag: true },
  { id: "rotate", text: "R rotates", when: (b) => b.action === "place" && (b.category === "objects" || (b.category === "build" && b.piece !== "block")), did: (a, b) => a.rot !== b.rot },
  { id: "shelf", text: "C shows everything. 1 to 7 switches what is in hand", when: (b) => b.category === "build", did: (a, b, shelf) => shelf || a.piece !== b.piece },
  { id: "brush", text: "[ and ] change the brush size", when: (b) => b.category === "terrain", did: (a, b) => a.brush !== b.brush },
];
const VISITS = 3;
const LASTS = 8000;

interface Learnt { visits: number; seen: string[] }

function read(key: string): Learnt {
  try {
    const stored = JSON.parse(window.localStorage.getItem(key) ?? "null") as Partial<Learnt> | null;
    return { visits: Number(stored?.visits) || 0, seen: Array.isArray(stored?.seen) ? stored.seen.filter((id) => typeof id === "string") : [] };
  } catch {
    return { visits: 0, seen: [] };
  }
}
function write(key: string, value: Learnt) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Without storage the hints simply come back next time.
  }
}

/** One short line at the moment it helps, during the first three visits. Each is said once. */
export function Hint({ userKey, build, shelf, away }: { userKey: string; build: BuildUi; shelf: boolean; away: boolean }) {
  const key = `sylf:world:${userKey}:build-hints`;
  const [learnt, setLearnt] = useState<Learnt>(() => {
    const stored = read(key);
    return { ...stored, visits: stored.visits + 1 };
  });
  useEffect(() => write(key, learnt), [key, learnt]);
  const [shown, setShown] = useState<{ entry: Entry; from: BuildUi } | null>(null);
  // After one has gone, the next waits for something else to be in hand, so they never queue up.
  const [rest, setRest] = useState<string | null>(null);
  const hand = `${build.category}:${heldId(build)}`;

  const leave = () => {
    if (!shown) return;
    setLearnt((now) => ({ ...now, seen: [...now.seen, shown.entry.id] }));
    setShown(null);
    setRest(hand);
  };
  if (shown?.entry.did?.(shown.from, build, shelf)) leave();
  else if (shown && !shown.entry.when(build)) setShown(null);
  else if (!shown && !away && !shelf && rest !== hand && learnt.visits <= VISITS) {
    const entry = HINTS.find((item) => !learnt.seen.includes(item.id) && item.when(build));
    if (entry) setShown({ entry, from: build });
  }
  return shown ? <Line key={shown.entry.id} entry={shown.entry} hidden={away || shelf} onDone={leave} /> : null;
}

function Line({ entry, hidden, onDone }: { entry: Entry; hidden: boolean; onDone: () => void }) {
  const done = useEffectEvent(onDone);
  useEffect(() => {
    const timer = window.setTimeout(done, LASTS);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!entry.drag) return;
    let start: { x: number; y: number } | null = null;
    const down = (event: PointerEvent) => {
      start = event.button === 0 && event.target instanceof HTMLCanvasElement ? { x: event.clientX, y: event.clientY } : null;
    };
    const up = (event: PointerEvent) => {
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) done();
      start = null;
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
    };
  }, [entry]);
  useEscape(!hidden, onDone);
  return hidden ? null : (
    <Surface data-solid className={`${styles.chrome} ${styles.hint}`} role="note">
      <span>{entry.text}</span>
      <Tool label="Dismiss hint" icon={<X size={14} aria-hidden="true" />} onClick={onDone} />
    </Surface>
  );
}
