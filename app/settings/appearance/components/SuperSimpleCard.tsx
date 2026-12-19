"use client";

import { Sparkles } from "lucide-react";
import { Toggle } from "@/app/components/aloft/ui";
import { useSuperSimple } from "@/app/components/super-simple";
import styles from "./SuperSimpleCard.module.css";

/** The Super Simple switch: per device, web only. One compact tile. */
export function SuperSimpleCard() {
  const { simple, setSimple } = useSuperSimple();
  return (
    <div className={styles.card} data-on={simple ? "true" : "false"} title="Less text. Fewer features. Just the essentials.">
      <span className={styles.badge} aria-hidden="true"><Sparkles size={18} /></span>
      <span className={styles.name}>Super Simple</span>
      <Toggle label="Super Simple" value={simple} onChange={setSimple} />
    </div>
  );
}
