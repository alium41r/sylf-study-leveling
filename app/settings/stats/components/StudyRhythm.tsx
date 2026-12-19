"use client";

import { useState } from "react";
import { dayLabel, minutesLabel } from "./stats-format";
import styles from "./Stats.module.css";

export interface DailyStudy {
  date: string;
  minutes: number;
}

/** Daily focus bars with the readout above. Pointer, touch and arrow/Home/End inspection. */
export function StudyRhythm({ days, today }: { days: DailyStudy[]; today?: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const current = days.find((day) => day.date === selected) ?? days.find((day) => day.date === today) ?? days.at(-1);
  const max = Math.max(...days.map((day) => day.minutes), 1);
  return (
    <div className={styles.rhythm}>
      <div className={styles.readout} aria-live="polite" aria-atomic="true">
        <strong>{current ? minutesLabel(current.minutes) : "0m"}</strong>
        <span>
          {current ? dayLabel(current.date, { weekday: "short", month: "short", day: "numeric" }) : "—"}
          {current?.date === today ? " · Today" : ""}
        </span>
      </div>
      <div
        className={styles.bars}
        role="group"
        aria-label="Daily study time"
        onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
          const index = buttons.indexOf(event.target as HTMLButtonElement);
          if (index < 0) return;
          event.preventDefault();
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? buttons.length - 1
                : Math.max(0, Math.min(buttons.length - 1, index + (event.key === "ArrowLeft" ? -1 : 1)));
          buttons[next]?.focus();
        }}
      >
        {days.map((day) => (
          <button
            key={day.date}
            type="button"
            className={styles.barButton}
            aria-pressed={current?.date === day.date}
            tabIndex={current?.date === day.date ? 0 : -1}
            aria-label={`${dayLabel(day.date)}: ${minutesLabel(day.minutes)} of study${day.date === today ? ", today" : ""}`}
            onFocus={() => setSelected(day.date)}
            onMouseEnter={() => setSelected(day.date)}
            onClick={() => setSelected(day.date)}
          >
            <span
              className={`${styles.bar} ${day.date === today ? styles.todayBar : ""}`}
              style={{ height: `${Math.max(day.minutes > 0 ? 4 : 1.5, (day.minutes / max) * 100)}%` }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
