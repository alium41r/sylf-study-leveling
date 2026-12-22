"use client";

import { AlertTriangle, HardDrive, RotateCw, Split } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import type { SaveState, WorldEngine } from "@/lib/world/contracts";
import { useWorld } from "../useWorld";
import { Surface } from "./kit";
import styles from "../world.module.css";

// Ordinary saving is silent. Only these need a person to know.
const WORDS: Partial<Record<SaveState, { label: string; Icon: typeof HardDrive; tone: "caution" | "critical" }>> = {
  device: { label: "Saved on this device", Icon: HardDrive, tone: "caution" },
  failed: { label: "Could not save", Icon: AlertTriangle, tone: "critical" },
  conflict: { label: "Changed in another tab", Icon: Split, tone: "critical" },
};

export function SaveBadge({ engine, className }: { engine: WorldEngine; className?: string }) {
  const save = useWorld(engine, (s) => s.save);
  const words = WORDS[save];
  return (
    <div className={className} role="status">
      {words ? (
        <Surface tone={words.tone} className={styles.save} data-solid>
          <words.Icon size={15} aria-hidden="true" />
          <span>{words.label}</span>
          {save === "failed" ? <Button size="small" icon={<RotateCw aria-hidden="true" />} onClick={() => void engine.saveNow()}>Retry</Button> : null}
        </Surface>
      ) : null}
    </div>
  );
}

/** Two versions exist. Nothing is overwritten until the person picks one. */
export function ConflictCard({ engine }: { engine: WorldEngine }) {
  const save = useWorld(engine, (s) => s.save);
  if (save !== "conflict") return null;
  return (
    <Surface tone="caution" className={styles.conflict} role="alertdialog" aria-labelledby="world-conflict" aria-describedby="world-conflict-text" data-solid>
      <h2 id="world-conflict">Your island changed somewhere else</h2>
      <p id="world-conflict-text">Another tab or device saved it. Choose which version to keep.</p>
      <div className={styles.row}>
        <Button variant="emphasis" onClick={() => void engine.resolveConflict("mine")}>Keep this version</Button>
        <Button onClick={() => void engine.resolveConflict("theirs")}>Use the other one</Button>
      </div>
    </Surface>
  );
}
