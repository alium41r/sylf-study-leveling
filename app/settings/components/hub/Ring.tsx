"use client";

import type { CSSProperties, ReactNode } from "react";
import styles from "./hub.module.css";

const VIEW = 100;

/**
 * SVG progress ring (role="meter"). `size` is a px number or any CSS length ("min(60vw, 220px)").
 * `stroke` is in viewBox units (0-100 scale, default 9). `color` overrides tone (data colours only).
 * `label` is the accessible name; children render in the centre.
 */
export function Ring({
  value,
  max,
  size = 120,
  stroke = 9,
  label,
  tone = "default",
  color,
  children,
}: {
  value: number;
  max: number;
  size?: number | string;
  stroke?: number;
  label: string;
  tone?: "default" | "success" | "warn" | "danger";
  color?: string;
  children?: ReactNode;
}) {
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), safeMax);
  const r = (VIEW - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / safeMax);
  const style = {
    "--hub-ring": typeof size === "number" ? `${size}px` : size,
    ...(color ? { "--hub-ring-color": color } : {}),
  } as CSSProperties;
  const toneClass = tone === "success" ? styles.ringSuccess : tone === "warn" ? styles.ringWarn : tone === "danger" ? styles.ringDanger : "";
  return (
    <div
      className={`${styles.ring} ${toneClass}`}
      style={style}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={clamped}
    >
      <svg className={styles.ringSvg} viewBox={`0 0 ${VIEW} ${VIEW}`} aria-hidden="true" focusable="false">
        <circle className={styles.ringTrack} cx={VIEW / 2} cy={VIEW / 2} r={r} strokeWidth={stroke} />
        <circle
          className={styles.ringArc}
          cx={VIEW / 2}
          cy={VIEW / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      {children && <div className={styles.ringCenter}>{children}</div>}
    </div>
  );
}
