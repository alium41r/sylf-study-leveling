"use client";

import { useId, type HTMLAttributes, type ReactNode } from "react";
import styles from "./Pane.module.css";

interface PaneProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "children"> {
  title: string;
  count?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  /** Shows the drop outline while quests are dragged over the pane. */
  dropActive?: boolean;
  /** Phones: drops the frame so the body can run edge to edge under a small section heading. */
  bare?: boolean;
  /** A tighter header row on phones. */
  dense?: boolean;
  /** A small marker shown before the title. */
  mark?: ReactNode;
}

/** The shared frame of the board's panes: header stays put, the body scrolls inside it from the wide layout. */
export function Pane({ title, count, action, children, className, dropActive, bare, dense, mark, ...rest }: PaneProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      data-drop-active={dropActive ? "true" : undefined}
      data-bare={bare ? "true" : undefined}
      data-dense={dense ? "true" : undefined}
      className={[styles.pane, className].filter(Boolean).join(" ")}
      {...rest}
    >
      <header className={styles.header}>
        {mark}
        <h2 id={headingId} className={styles.title}>{title}</h2>
        {count !== undefined && count !== null ? <span className={styles.count}>{count}</span> : null}
        {action ? <div className={styles.action}>{action}</div> : null}
      </header>
      <div className={styles.body} data-pane-body="">{children}</div>
    </section>
  );
}
