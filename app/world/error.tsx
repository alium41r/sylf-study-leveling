"use client";

import Link from "next/link";
import styles from "./world.module.css";

export default function WorldError({ unstable_retry }: { error: Error; unstable_retry: () => void }) {
  return (
    <div className={styles.screen}>
      <div className={styles.sheet} role="alert">
        <h1 className={styles.title}>Sylf World stopped</h1>
        <p>Something went wrong while showing this page. Anything already saved is safe.</p>
        <div className={styles.row}>
          <button type="button" className={styles.primary} onClick={unstable_retry}>Try again</button>
          <Link href="/dashboard" className={styles.button}>Back to Home</Link>
        </div>
      </div>
    </div>
  );
}
