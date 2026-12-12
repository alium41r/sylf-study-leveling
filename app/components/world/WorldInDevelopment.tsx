import Link from "next/link";
import { ArrowLeft, Sprout } from "lucide-react";
import ui from "@/app/components/aloft/ui.module.css";
import styles from "./WorldInDevelopment.module.css";

/**
 * What every Sylf World page shows while World is switched off (lib/sylf-world.ts): one calm card and a way back Home.
 * Nothing of the Locker or the Shop renders or loads behind it. No hooks, so the route layouts render it on the server and
 * the mobile client renders it from its route table.
 */
export function WorldInDevelopment() {
  return (
    <div className={styles.root} data-world-in-development>
      <section className={`aloft-surface ${styles.card}`} data-level="raised" aria-labelledby="world-in-development-title">
        <span className={styles.icon} aria-hidden="true">
          <Sprout size={22} />
        </span>
        <span className={styles.tag}>In development</span>
        <h1 id="world-in-development-title">Sylf World</h1>
        <p>This space is still being built. It will open here when it’s ready.</p>
        <Link href="/dashboard" className={`${ui.button} ${ui.solid} ${styles.back}`}>
          <ArrowLeft aria-hidden="true" />
          <span>Back to Home</span>
        </Link>
      </section>
    </div>
  );
}

export default WorldInDevelopment;
