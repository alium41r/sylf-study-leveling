import Link from "next/link";
import { ArrowLeft, Mountain } from "lucide-react";
import ui from "@/app/components/aloft/ui.module.css";
import styles from "./WorldInDevelopment.module.css";

/**
 * What a Sylf World page shows when it cannot open: the Locker and Shop while switched off (lib/sylf-world.ts, the
 * default text), and /world on the mobile client. One calm card and a way back Home; nothing of the page renders or loads
 * behind it. No hooks, so the route layouts render it on the server and the mobile client renders it from its route table.
 */
export function WorldInDevelopment({
  tag = "In development",
  title = "Sylf World",
  text = "This space is still being built. It will open here when it’s ready.",
}: {
  tag?: string;
  title?: string;
  text?: string;
}) {
  return (
    <div className={styles.root} data-world-in-development>
      <section className={`aloft-surface ${styles.card}`} data-level="raised" aria-labelledby="world-in-development-title">
        <span className={styles.icon} aria-hidden="true">
          <Mountain size={22} />
        </span>
        <span className={styles.tag}>{tag}</span>
        <h1 id="world-in-development-title">{title}</h1>
        <p>{text}</p>
        <Link href="/dashboard" className={`${ui.button} ${ui.solid} ${styles.back}`}>
          <ArrowLeft aria-hidden="true" />
          <span>Back to Home</span>
        </Link>
      </section>
    </div>
  );
}

export default WorldInDevelopment;
