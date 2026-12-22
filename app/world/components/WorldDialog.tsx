"use client";

import type { WorldDialog as Dialog } from "@/lib/world/contracts";
import { Modal } from "./Modal";
import styles from "../world.module.css";

const DONE: Record<Dialog["kind"], string> = { echo: "Keep walking", text: "Close", study: "Stay here", market: "Close", dragon: "Carry on" };

export function WorldDialog({ dialog, onClose, onStudy }: { dialog: Dialog; onClose: () => void; onStudy: () => void }) {
  return (
    <Modal title={dialog.title} onClose={onClose}>
      <p className={styles.story}>{dialog.text}</p>
      {dialog.kind === "market" ? (
        <ul className={styles.plain}>
          <li>Each minute of real study adds earth, timber and stone.</li>
          <li>Every 25 minutes of study adds a lumen, used for windows and lamps.</li>
          <li>Each new level and each echo you find adds a little more.</li>
          <li>Taking something down gives its materials back.</li>
        </ul>
      ) : null}
      {dialog.kind === "study" ? <p className={styles.muted}>Time in World never counts as study. The desk opens Sylf&apos;s timer.</p> : null}
      <div className={styles.row}>
        {dialog.kind === "study" ? (
          <button type="button" className={styles.primary} data-autofocus onClick={onStudy}>Open the study timer</button>
        ) : null}
        <button type="button" className={dialog.kind === "study" ? styles.button : styles.primary} data-autofocus={dialog.kind !== "study" || undefined} onClick={onClose}>
          {DONE[dialog.kind]}
        </button>
      </div>
    </Modal>
  );
}
