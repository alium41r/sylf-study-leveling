"use client";

import { SylvieIcon } from "@/app/components/icons";
import { Toggle } from "@/app/components/aloft/ui";
import { useSuperSimple } from "@/app/components/super-simple";
import { useOptionalSystemAI } from "@/app/components/system/SystemAIProvider";
import styles from "./SuperSimpleCard.module.css";

/** The floating companion switch: per account on this device. Hidden in Super Simple mode or outside SystemAIProvider. */
export function CompanionCard() {
  const { simple } = useSuperSimple();
  const systemAI = useOptionalSystemAI();
  if (simple || !systemAI) return null;

  const { companionVisible, toggleCompanion } = systemAI;

  return (
    <div
      className={styles.card}
      data-on={companionVisible ? "true" : "false"}
      title="Show or hide the floating Sylvie companion button."
    >
      <span className={styles.badge} aria-hidden="true">
        <SylvieIcon size={18} />
      </span>
      <span className={styles.name}>Show companion</span>
      <Toggle
        label="Show companion"
        value={companionVisible}
        onChange={(next) => {
          if (next !== companionVisible) toggleCompanion();
        }}
      />
    </div>
  );
}
