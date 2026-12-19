"use client";

import { useState } from "react";
import { minutesLabel } from "./stats-format";
import styles from "./Stats.module.css";

export interface SubjectBreakdown {
  name: string;
  color: string;
  minutes: number;
  sessions: number;
}

const R = 38;
const CIRC = 2 * Math.PI * R;

/** Donut of subject focus. Segments and legend dots both select; the centre names the pick. */
export function SubjectRing({ subjects }: { subjects: SubjectBreakdown[] }) {
  const list = subjects.filter((subject) => subject.minutes > 0);
  const total = list.reduce((sum, subject) => sum + subject.minutes, 0);
  const top = list.reduce<SubjectBreakdown | null>((best, s) => (!best || s.minutes > best.minutes ? s : best), null);
  const [picked, setPicked] = useState<string | null>(null);
  const active = list.find((subject) => subject.name === picked) ?? top;
  if (!active || total <= 0) return null;
  const colorOf = (subject: SubjectBreakdown) => subject.color || "var(--accent-primary)";
  const offsets = list.map((_, i) => list.slice(0, i).reduce((sum, subject) => sum + (subject.minutes / total) * CIRC, 0));
  return (
    <div className={styles.subjectBody}>
      <div className={styles.donut}>
        <svg viewBox="0 0 100 100" className={styles.donutSvg} aria-hidden="true" focusable="false">
          {list.map((subject, index) => {
            const length = (subject.minutes / total) * CIRC;
            const gap = list.length > 1 ? Math.min(1.5, length * 0.3) : 0;
            const offset = -offsets[index];
            const on = subject.name === active.name;
            return (
              <circle
                key={subject.name}
                className={styles.segment}
                cx={50}
                cy={50}
                r={R}
                stroke={colorOf(subject)}
                strokeWidth={on ? 15 : 11}
                strokeDasharray={`${Math.max(length - gap, 0.01)} ${CIRC}`}
                strokeDashoffset={offset}
                opacity={on || list.length === 1 ? 1 : 0.5}
                onClick={() => setPicked(subject.name)}
              />
            );
          })}
        </svg>
        <div className={styles.donutCenter} aria-live="polite">
          <strong>{active.name}</strong>
          <span>{minutesLabel(active.minutes)}</span>
        </div>
      </div>
      <div className={styles.legend} role="group" aria-label="Subjects">
        {list.map((subject) => (
          <button
            key={subject.name}
            type="button"
            className={styles.legendRow}
            aria-pressed={subject.name === active.name}
            aria-label={`${subject.name}: ${minutesLabel(subject.minutes)}, ${Math.round((subject.minutes / total) * 100)}%`}
            onClick={() => setPicked(subject.name)}
          >
            <i style={{ background: colorOf(subject) }} />
            <span>{subject.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
