"use client";

import { Button } from "@/app/components/aloft/ui";
import type { WorldDialog as Dialog } from "@/lib/world/contracts";
import { Sheet } from "./kit";
import styles from "../world.module.css";

const DONE: Record<Dialog["kind"], string> = { echo: "Keep walking", text: "Close" };

/** Low across the bottom, so the place being talked about stays in view. */
export function WorldDialog({ dialog, onClose }: { dialog: Dialog; onClose: () => void }) {
  return (
    <Sheet title={dialog.title} side="bottom" onClose={onClose}>
      <p className={dialog.kind === "echo" ? styles.echo : styles.story}>{dialog.text}</p>
      <div className={styles.actions}>
        <Button variant="emphasis" data-autofocus onClick={onClose}>{DONE[dialog.kind]}</Button>
      </div>
    </Sheet>
  );
}
