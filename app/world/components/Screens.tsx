"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button, ProgressBar } from "@/app/components/aloft/ui";
import { Surface } from "./kit";
import { Stage } from "./Stage";
import styles from "../world.module.css";

/** A calm full page with one way forward and one way home. */
export function Notice({ title, children, action }: { title: string; children: ReactNode; action?: { label: string; run: () => void } }) {
  return (
    <Stage>
      <Surface as="main" className={styles.card}>
        <h1 className={styles.title}>{title}</h1>
        <p>{children}</p>
        <div className={styles.row}>
          {action ? <Button variant="emphasis" onClick={action.run}>{action.label}</Button> : null}
          <Link href="/dashboard" className={action ? styles.link : styles.linkEmphasis}>Back to Home</Link>
        </div>
      </Surface>
    </Stage>
  );
}

export function Waiting({ label, progress }: { label: string; progress?: number }) {
  return (
    <Stage>
      <Surface className={`${styles.card} ${styles.waiting}`} role="status">
        <h1 className={styles.title}>Sylf World</h1>
        <ProgressBar value={progress ?? 0} label={label} showValue={progress !== undefined} />
      </Surface>
    </Stage>
  );
}
