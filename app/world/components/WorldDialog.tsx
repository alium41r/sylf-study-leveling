"use client";

import { Button } from "@/app/components/aloft/ui";
import type { WorldDialog as Dialog } from "@/lib/world/contracts";
import { Sheet } from "./kit";
import styles from "../world.module.css";

const DONE: Record<Dialog["kind"], string> = { echo: "Keep walking", text: "Close", study: "Stay here", market: "Close", dragon: "Carry on" };

/** Low across the bottom, so the place being talked about stays in view. */
export function WorldDialog({ dialog, onClose, onStudy }: { dialog: Dialog; onClose: () => void; onStudy: () => void }) {
  return (
    <Sheet title={dialog.title} side="bottom" onClose={onClose}>
      <p className={dialog.kind === "echo" ? styles.echo : styles.story}>{dialog.text}</p>
      {dialog.kind === "market" ? (
        <ul className={styles.facts}>
          <li>Each minute of real study adds earth, timber and stone.</li>
          <li>Every 25 minutes of study adds a lumen, used for windows and lamps.</li>
          <li>Each new level and each echo you find adds a little more.</li>
          <li>Taking something down gives its materials back.</li>
        </ul>
      ) : null}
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
