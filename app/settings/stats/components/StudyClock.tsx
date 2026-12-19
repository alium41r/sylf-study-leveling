"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Moon, Sparkles, Sun } from "lucide-react";
import { duration } from "./stats-format";
import { bestWindow, formatHour, formatWindow, inWindow, MIN_CLAIM_SECONDS } from "./study-clock";
import styles from "./Stats.module.css";

const SIZE = 240;
const C = SIZE / 2;
const HALF = 118;
const INNER = 60;
const MAX_LEN = 30;
const MIN_LEN = 4;

function point(radius: number, hour: number) {
  const angle = ((hour + 0.5) / 24) * Math.PI * 2;
  return { x: C + radius * Math.sin(angle), y: C - radius * Math.cos(angle) };
}

function pct(radius: number, hour: number) {
  const angle = (hour / 24) * Math.PI * 2;
  return { left: `${50 + (radius / HALF) * 50 * Math.sin(angle)}%`, top: `${50 - (radius / HALF) * 50 * Math.cos(angle)}%` };
}

/**
 * 24-hour dial: one wedge per local hour, length and opacity from focused seconds.
 * Tap or hover a wedge, or use the arrow keys, to read that hour in the centre.
 */
export function StudyClock({
  hours,
  totalLabel,
  periodLabel,
  currentHour,
}: {
  hours: number[];
  totalLabel: string;
  periodLabel: string;
  currentHour: number;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const max = Math.max(...hours, 1);
  const recorded = hours.reduce((sum, value) => sum + value, 0);
  const claim = recorded >= MIN_CLAIM_SECONDS ? bestWindow(hours) : null;

  const hourAt = (event: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || !rect.width) return null;
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    if (Math.hypot(dx, dy) < rect.width * 0.2) return -1;
    const turn = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor((turn / (Math.PI * 2)) * 24) % 24;
  };
  const onKey = (event: KeyboardEvent) => {
    const now = picked ?? currentHour;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") setPicked((now + 1) % 24);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") setPicked((now + 23) % 24);
    else if (event.key === "Home") setPicked(0);
    else if (event.key === "End") setPicked(23);
    else if (event.key === "Escape") setPicked(null);
    else return;
    event.preventDefault();
  };

  const shown = picked ?? currentHour;
  const valueText = `${formatHour(shown)}: ${duration(hours[shown] ?? 0)}${shown === currentHour ? ", now" : ""}`;
  const arcStart = claim ? point(99, claim.start - 0.5) : null;
  const arcEnd = claim ? point(99, claim.start + 2.5) : null;

  return (
    <div className={styles.clockWrap}>
      <div
        ref={box}
        className={styles.clock}
        role="slider"
        tabIndex={0}
        aria-label="Study clock: focus by hour of day"
        aria-valuemin={0}
        aria-valuemax={23}
        aria-valuenow={shown}
        aria-valuetext={valueText}
        onKeyDown={onKey}
        onBlur={() => setPicked(null)}
        onPointerDown={(event) => {
          const hour = hourAt(event);
          if (hour !== null) setPicked(hour < 0 ? null : hour);
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== "mouse") return;
          const hour = hourAt(event);
          if (hour !== null) setPicked(hour < 0 ? null : hour);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setPicked(null);
        }}
      >
        <svg viewBox={`${C - HALF} ${C - HALF} ${HALF * 2} ${HALF * 2}`} className={styles.clockSvg} aria-hidden="true" focusable="false">
          <circle className={styles.clockTrack} cx={C} cy={C} r={INNER - 8} />
          {hours.map((seconds, hour) => {
            const ratio = seconds / max;
            const from = point(INNER, hour);
            const to = point(INNER + MIN_LEN + MAX_LEN * ratio, hour);
            const best = inWindow(hour, claim);
            const opacity = seconds <= 0 ? 0.16 : best ? 1 : claim ? 0.28 + 0.4 * ratio : 0.2 + 0.2 * ratio;
            return (
              <line
                key={hour}
                className={`${styles.wedge} ${seconds <= 0 ? styles.wedgeEmpty : ""} ${picked === hour ? styles.wedgePicked : ""}`}
                x1={from.x.toFixed(2)}
                y1={from.y.toFixed(2)}
                x2={to.x.toFixed(2)}
                y2={to.y.toFixed(2)}
                style={{ opacity }}
              />
            );
          })}
          {arcStart && arcEnd && claim && (
            <path
              className={styles.clockArc}
              d={`M ${arcStart.x.toFixed(2)} ${arcStart.y.toFixed(2)} A 99 99 0 0 1 ${arcEnd.x.toFixed(2)} ${arcEnd.y.toFixed(2)}`}
            />
          )}
          <circle className={styles.clockNow} cx={point(103, currentHour).x} cy={point(103, currentHour).y} r={2.6} />
        </svg>
        <span className={styles.mark} style={pct(111, 0)} aria-hidden="true">
          <Moon size={14} />
        </span>
        <span className={styles.mark} style={pct(111, 12)} aria-hidden="true">
          <Sun size={14} />
        </span>
        <span className={styles.mark} style={pct(111, 6)} aria-hidden="true">
          6
        </span>
        <span className={styles.mark} style={pct(111, 18)} aria-hidden="true">
          18
        </span>
        <div className={styles.clockCenter} aria-hidden="true">
          <strong>{picked === null ? totalLabel : duration(hours[picked] ?? 0)}</strong>
          <span>{picked === null ? periodLabel : formatHour(picked)}</span>
        </div>
      </div>
      {claim && (
        <p className={styles.best}>
          <Sparkles size={14} aria-hidden="true" />
          Best {formatWindow(claim)}
        </p>
      )}
    </div>
  );
}
