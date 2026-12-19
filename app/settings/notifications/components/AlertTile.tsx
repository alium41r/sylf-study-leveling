import type { ReactNode } from "react";
import styles from "./alerts.module.css";

/** Square switch tile. The whole tile is the switch; the knob position shows state without colour. */
export function AlertTile({
  icon,
  name,
  meaning,
  checked,
  disabled,
  onToggle,
}: {
  icon: ReactNode;
  name: string;
  meaning: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={meaning}
      title={meaning}
      disabled={disabled}
      onClick={onToggle}
      className={`${styles.tile} ${checked ? styles.tileOn : ""}`}
    >
      <span className={styles.tileIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={styles.tileName}>{name}</span>
      <span className={styles.knob} aria-hidden="true">
        <span className={styles.knobDot} />
      </span>
    </button>
  );
}
