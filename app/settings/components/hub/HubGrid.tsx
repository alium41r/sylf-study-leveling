"use client";

import type { CSSProperties, ReactNode } from "react";
import styles from "./hub.module.css";

/** Calm bento: 2 columns on mobile, 4 from 640px. Put HubCards inside. */
export function HubGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`${styles.grid} ${className ?? ""}`}>{children}</div>;
}

type CardBase = {
  /** Columns taken on the 4-col grid (clamped to 2 on mobile). */
  span?: 1 | 2 | 3 | 4;
  rows?: number;
  as?: "section" | "div" | "article";
  /** aria-label */
  label?: string;
  /** Short h2 heading. */
  title?: string;
  /** Right end of the heading row. Not rendered when the card is a button. */
  action?: ReactNode;
  tone?: "default" | "accent" | "sunken";
  className?: string;
  children?: ReactNode;
};

/**
 * Aloft surface card. With `onClick` it becomes a real <button> with press feedback
 * (no nested interactive children then); otherwise a section/div/article.
 * `span` is clamped to 2 below 640px in CSS.
 */
export function HubCard({
  span = 1,
  rows,
  as: Tag = "section",
  label,
  title,
  action,
  tone = "default",
  onClick,
  className,
  children,
}: CardBase & { onClick?: () => void }) {
  const cls = [
    styles.card,
    tone === "accent" ? styles.toneAccent : tone === "sunken" ? styles.toneSunken : "",
    onClick ? styles.interactive : "",
    className ?? "",
  ].join(" ");
  const style = {
    ...(rows ? { "--hub-rows": rows } : {}),
  } as CSSProperties;
  const head = title ? (
    <div className={styles.cardHead}>
      <h2 className={styles.cardTitle}>{title}</h2>
      {!onClick && action}
    </div>
  ) : null;

  if (onClick) {
    return (
      <button type="button" className={cls} style={style} data-span={span} aria-label={label} onClick={onClick}>
        {head}
        {children}
      </button>
    );
  }
  return (
    <Tag className={cls} style={style} data-span={span} aria-label={label}>
      {head}
      {children}
    </Tag>
  );
}
