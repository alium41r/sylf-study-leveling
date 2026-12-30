"use client";

import { Button } from "@/app/components/aloft/ui";
import type { WorldDialog as Dialog } from "@/lib/world/contracts";
import { Sheet } from "./kit";
import styles from "../world.module.css";

const DONE: Record<Dialog["kind"], string> = { echo: "Keep walking", text: "Close", study: "Stay here" };

/** Low across the bottom, so the place being talked about stays in view. */
export function WorldDialog({ dialog, onClose, onStudy }: { dialog: Dialog; onClose: () => void; onStudy: () => void }) {
  return (
    <Sheet title={dialog.title} side="bottom" onClose={onClose}>
      <p className={dialog.kind === "echo" ? styles.echo : styles.story}>{dialog.text}</p>
      {dialog.kind === "study" ? <p className={styles.muted}>Time in World never counts as study. The desk opens Sylf&apos;s timer.</p> : null}
      <div className={styles.actions}>
        <Button variant={dialog.kind === "study" ? "default" : "emphasis"} data-autofocus={dialog.kind !== "study" || undefined} onClick={onClose}>
          {DONE[dialog.kind]}
        </Button>
        {dialog.kind === "study" ? <Button variant="emphasis" data-autofocus onClick={onStudy}>Open the study timer</Button> : null}
      </div>
    </Sheet>
  );
}
