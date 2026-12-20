"use client";

import { useId, type HTMLAttributes, type ReactNode } from "react";
import styles from "./Pane.module.css";

export interface PaneProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "children"> {
  title: string;
  count?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Shows the drop outline while quests are dragged over the pane. */
  dropActive?: boolean;
  /** Heading element id override, so a screen can point aria at it. */
  as?: "h2" | "h3";
}

/** The shared frame of the board's panes: header stays put, the body scrolls inside it from the wide layout. */
export function Pane({ title, count, action, children, footer, className, dropActive, as: Heading = "h2", ...rest }: PaneProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      data-drop-active={dropActive ? "true" : undefined}
      className={[styles.pane, className].filter(Boolean).join(" ")}
      {...rest}
    >
      <header className={styles.header}>
        <Heading id={headingId} className={styles.title}>{title}</Heading>
        {count !== undefined && count !== null ? <span className={styles.count}>{count}</span> : null}
        {action ? <div className={styles.action}>{action}</div> : null}
      </header>
      <div className={styles.body}>{children}</div>
      {footer ? <footer className={styles.footer}>{footer}</footer> : null}
    </section>
  );
}
