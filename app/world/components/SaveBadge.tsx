"use client";

import { AlertTriangle, Check, CircleDot, HardDrive, Loader, RotateCw, Split } from "lucide-react";
import type { SaveState, WorldEngine } from "@/lib/world/contracts";
import { useWorld } from "../useWorld";
import styles from "../world.module.css";

const WORDS: Record<SaveState, { label: string; Icon: typeof Check }> = {
  saved: { label: "Saved", Icon: Check },
  saving: { label: "Saving", Icon: Loader },
  unsaved: { label: "Not saved yet", Icon: CircleDot },
  device: { label: "Saved on this device", Icon: HardDrive },
  failed: { label: "Could not save", Icon: AlertTriangle },
  conflict: { label: "Changed in another tab", Icon: Split },
};

export function SaveBadge({ engine, className }: { engine: WorldEngine; className?: string }) {
  const save = useWorld(engine, (s) => s.save);
  const { label, Icon } = WORDS[save];
  return (
    <div className={`${styles.save} ${className ?? ""}`} data-state={save}>
      <span role="status"><Icon size={14} aria-hidden="true" />{label}</span>
      {save === "failed" ? (
        <button type="button" onClick={() => void engine.saveNow()}><RotateCw size={13} aria-hidden="true" />Retry</button>
      ) : null}
    </div>
  );
}

/** Two versions exist. Nothing is overwritten until the person picks one. */
export function ConflictCard({ engine }: { engine: WorldEngine }) {
  const save = useWorld(engine, (s) => s.save);
  if (save !== "conflict") return null;
  return (
    <div className={styles.conflict} role="alertdialog" aria-labelledby="world-conflict" aria-describedby="world-conflict-text">
      <h2 id="world-conflict">Your island changed somewhere else</h2>
      <p id="world-conflict-text">Another tab or device saved it. Choose which version to keep.</p>
      <div className={styles.row}>
        <button type="button" className={styles.primary} onClick={() => void engine.resolveConflict("mine")}>Keep this version</button>
        <button type="button" className={styles.button} onClick={() => void engine.resolveConflict("theirs")}>Use the other one</button>
      </div>
    </div>
  );
}
