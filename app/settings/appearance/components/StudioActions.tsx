"use client";

import { MoreHorizontal, Redo2, RotateCcw, Undo2 } from "lucide-react";
import { useState } from "react";
import { useAloft } from "@/app/components/aloft/AloftProvider";
import { useSuperSimple } from "@/app/components/super-simple";
import { Button, IconButton } from "@/app/components/aloft/ui";
import { HubSheet } from "../../components/hub";
import styles from "./ThemeStudio.module.css";

/** Header action: undo, redo and an overflow for the rarely wanted reset. Kept on mobile Simple Mode so full customisation stays reversible. */
export function StudioActions() {
  const { store, snapshot } = useAloft();
  const { simple, isMobileForced } = useSuperSimple();
  const [more, setMore] = useState(false);
  if (simple && !isMobileForced) return null;
  return (
    <>
      <IconButton label="Undo" icon={<Undo2 size={18} aria-hidden="true" />} className={styles.big} disabled={!snapshot.canUndo} onClick={() => store.undo()} />
      <IconButton label="Redo" icon={<Redo2 size={18} aria-hidden="true" />} className={`${styles.big} ${styles.redoHead}`} disabled={!snapshot.canRedo} onClick={() => store.redo()} />
      <IconButton label="More" icon={<MoreHorizontal size={18} aria-hidden="true" />} className={styles.big} onClick={() => setMore(true)} />
      <HubSheet open={more} onClose={() => setMore(false)} title="More">
        <Button className={styles.redoSheet} icon={<Redo2 size={16} aria-hidden="true" />} disabled={!snapshot.canRedo} onClick={() => { store.redo(); setMore(false); }}>Redo</Button>
        <Button icon={<RotateCcw size={16} aria-hidden="true" />} onClick={() => { store.resetAll(); setMore(false); }}>Reset all</Button>
      </HubSheet>
    </>
  );
}
