"use client";
// Timer placement: Auto follows the focal point, the rest pin the timer. Each choice draws a tiny screen.
import { VALID_TIMER_POSITIONS, TIMER_POSITION_REGISTRY, type FocusTimerPosition } from "@/lib/focus-background-types";
import styles from "./studio.module.css";

const SHORT: Record<FocusTimerPosition, string> = { auto: "Auto", left: "Left", center: "Center", right: "Right" };

export function PlacementPicker({ value, onChange }: { value: FocusTimerPosition; onChange: (next: FocusTimerPosition) => void }) {
  return (
    <div className={styles.placement} role="radiogroup" aria-label="Timer placement">
      {VALID_TIMER_POSITIONS.map((pos) => (
        <button
          key={pos}
          type="button"
          role="radio"
          aria-checked={value === pos}
          className={styles.placeCell}
          title={TIMER_POSITION_REGISTRY[pos].description}
          onClick={() => onChange(pos)}
        >
          <span className={styles.miniScreen} data-side={pos} aria-hidden="true">
            <i />
          </span>
          <span>{SHORT[pos]}</span>
        </button>
      ))}
    </div>
  );
}
