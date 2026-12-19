"use client";

import type { ReactNode } from "react";
import BackToSettings from "@/app/components/BackToSettings";
import styles from "./hub.module.css";

/**
 * Frame for every System Hub page: icon-only back, voice-font h1, optional right-end action,
 * optional tabs row (scrolls sideways on mobile). Never add your own width, padding or h1.
 */
export function HubPage({
  title,
  action,
  tabs,
  children,
  width = "default",
}: {
  title: string;
  action?: ReactNode;
  tabs?: ReactNode;
  children: ReactNode;
  width?: "default" | "narrow";
}) {
  return (
    <div className={`${styles.page} ${width === "narrow" ? styles.narrow : ""}`}>
      <header className={styles.header}>
        <BackToSettings iconOnly />
        <h1 className={styles.title}>{title}</h1>
        {action && <div className={styles.action}>{action}</div>}
      </header>
      {tabs && <div className={styles.tabs}>{tabs}</div>}
      <div className={styles.body}>{children}</div>
    </div>
  );
}
