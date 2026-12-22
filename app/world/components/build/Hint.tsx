"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { BuildUi } from "@/lib/world/contracts";
import { Surface, Tool, useEscape } from "../kit";
import styles from "../../build.module.css";

const HINTS: readonly { id: string; text: string; when: (build: BuildUi) => boolean }[] = [
  { id: "plan", text: "Click your island to set out the plan, then build it step by step", when: (b) => b.category === "blueprints" && !!b.blueprint && !b.project && b.action === "place" },
  { id: "draw", text: "Hold and drag to draw a wall", when: (b) => b.category === "build" && b.action === "place" && (b.piece === "wall" || b.piece === "fence") },
  { id: "rotate", text: "R rotates", when: (b) => b.action === "place" && (b.category === "objects" || (b.category === "build" && b.piece !== "block")) },
  { id: "shelf", text: "C shows everything. 1 to 7 switches what is in hand", when: (b) => b.category === "build" },
  { id: "brush", text: "[ and ] change the brush size", when: (b) => b.category === "terrain" },
];
const VISITS = 3;
const LASTS = 9000;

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
export function Hint({ userKey, build }: { userKey: string; build: BuildUi }) {
  const key = `sylf:world:${userKey}:build-hints`;
  const [learnt, setLearnt] = useState<Learnt>(() => {
    const stored = read(key);
    return { ...stored, visits: stored.visits + 1 };
  });
  useEffect(() => write(key, learnt), [key, learnt]);
  const hint = learnt.visits <= VISITS ? HINTS.find((entry) => !learnt.seen.includes(entry.id) && entry.when(build)) : undefined;
  if (!hint) return null;
  return <Line key={hint.id} text={hint.text} onDone={() => setLearnt((now) => ({ ...now, seen: [...now.seen, hint.id] }))} />;
}

function Line({ text, onDone }: { text: string; onDone: () => void }) {
  const [done] = useState(() => onDone);
  useEffect(() => {
    const timer = window.setTimeout(done, LASTS);
    return () => window.clearTimeout(timer);
  }, [done]);
  useEscape(true, done);
  return (
    <Surface data-solid className={`${styles.chrome} ${styles.hint}`} role="note">
      <span>{text}</span>
      <Tool label="Dismiss hint" icon={<X size={14} aria-hidden="true" />} onClick={done} />
    </Surface>
  );
}
