"use client";

import type { ReactNode } from "react";
import { HubCard } from "./HubGrid";
import styles from "./hub.module.css";

/** Compact stat: icon, big instrument numeral, one-word label. Pass onClick to make it a button. */
export function StatTile({
  icon,
  value,
  label,
  unit,
  onClick,
}: {
  icon: ReactNode;
  value: ReactNode;
  label: string;
  unit?: string;
  onClick?: () => void;
}) {
  return (
    <HubCard as="div" className={styles.stat} onClick={onClick} label={onClick ? `${label}: ${value}${unit ? ` ${unit}` : ""}` : undefined}>
      <span className={styles.statIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={styles.statValue}>
        {value}
        {unit && <span className={styles.statUnit}>{unit}</span>}
      </span>
      <span className={styles.statLabel}>{label}</span>
    </HubCard>
  );
}
