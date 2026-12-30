import Link from "next/link";
import { ArrowLeft, Mountain } from "lucide-react";
import ui from "@/app/components/aloft/ui.module.css";
import styles from "./WorldOnComputer.module.css";

/**
 * What the mobile client shows for Sylf World (/world, and the old Shop and Locker addresses): it needs a computer. One
 * calm card and a way back Home; no 3D code renders or loads behind it.
 */
export function WorldOnComputer() {
  return (
    <div className={styles.root} data-world-on-computer>
      <section className={`aloft-surface ${styles.card}`} data-level="raised" aria-labelledby="world-on-computer-title">
        <span className={styles.icon} aria-hidden="true">
          <Mountain size={22} />
        </span>
        <span className={styles.tag}>On a computer</span>
        <h1 id="world-on-computer-title">Sylf World</h1>
        <p>Open Sylf World on a computer to explore it. Its Market and Locker are there too.</p>
        <Link href="/dashboard" className={`${ui.button} ${ui.solid} ${styles.back}`}>
          <ArrowLeft aria-hidden="true" />
          <span>Back to Home</span>
        </Link>
      </section>
    </div>
  );
}

export default WorldOnComputer;
