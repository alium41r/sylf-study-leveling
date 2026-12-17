"use client";

import { useId } from "react";
import { Sparkles } from "lucide-react";
import { Toggle } from "@/app/components/aloft/ui";
import { useSuperSimple } from "@/app/components/super-simple";
import styles from "./SuperSimpleCard.module.css";

/** The Super Simple switch: per device, web only. Turning it on strips the site down to its essentials. */
export function SuperSimpleCard() {
  const { simple, setSimple } = useSuperSimple();
  const titleId = useId();
  const noteId = useId();
  return (
    <section className={styles.card} data-on={simple ? "true" : "false"} aria-labelledby={titleId}>
      <span className={styles.badge} aria-hidden="true"><Sparkles size={20} /></span>
      <div className={styles.body}>
        <h2 id={titleId} className={styles.title}>
          Super Simple
          {simple ? <span className={styles.state}>On</span> : null}
        </h2>
        <p id={noteId} className={styles.note}>
          {simple ? "Everything else is one tap away — turn this off anytime." : "Less text. Fewer features. Just the essentials."}
        </p>
      </div>
      <Toggle label="Super Simple" value={simple} onChange={setSimple} />
    </section>
  );
}
