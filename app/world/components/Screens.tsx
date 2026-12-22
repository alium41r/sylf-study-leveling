"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import styles from "../world.module.css";

/** A calm full page with one way forward and one way home. */
export function Notice({ title, children, action }: { title: string; children: ReactNode; action?: { label: string; run: () => void } }) {
  return (
    <div className={styles.screen}>
      <div className={styles.sheet}>
        <h1 className={styles.title}>{title}</h1>
        <p>{children}</p>
        <div className={styles.row}>
          {action ? <button type="button" className={styles.primary} onClick={action.run}>{action.label}</button> : null}
          <Link href="/dashboard" className={action ? styles.button : styles.primary}>Back to Home</Link>
        </div>
      </div>
    </div>
  );
}

export function Waiting({ label, progress }: { label: string; progress?: number }) {
  const percent = progress === undefined ? undefined : Math.round(Math.max(0, Math.min(1, progress)) * 100);
  return (
    <div className={styles.screen}>
      <div className={styles.waiting} role="status">
        <p>{label}</p>
        <div className={styles.bar} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={percent === undefined ? undefined : { width: `${percent}%` }} data-unknown={percent === undefined || undefined} />
        </div>
        {percent === undefined ? null : <p className={styles.muted}>{percent}%</p>}
      </div>
    </div>
  );
}
