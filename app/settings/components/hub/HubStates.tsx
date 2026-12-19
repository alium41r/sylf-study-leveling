"use client";

import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import styles from "./hub.module.css";

/** Empty state: icon, 1-5 word title, optional single action. */
export function HubEmpty({ icon, title, action }: { icon: ReactNode; title: string; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon} aria-hidden="true">
        {icon}
      </span>
      <h2 className={styles.emptyTitle}>{title}</h2>
      {action}
    </div>
  );
}

/** Loading (role=status) or error (role=alert) block. */
export function HubState({
  loading,
  title,
  children,
  onRetry,
}: {
  loading?: boolean;
  title: string;
  children?: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div className={styles.state} role={loading ? "status" : "alert"}>
      {loading ? (
        <span className={styles.spinner} aria-hidden="true" />
      ) : (
        <span className={styles.emptyIcon} aria-hidden="true">
          <CircleAlert size={28} />
        </span>
      )}
      <h2 className={styles.stateTitle}>{title}</h2>
      {children && <p className={styles.stateText}>{children}</p>}
      {onRetry && (
        <Button onClick={onRetry}>Try again</Button>
      )}
    </div>
  );
}

/** Shimmer placeholder (uses the global .sylf-shimmer). hero = big block + tiles, grid = tiles, list = rows. */
export function HubSkeleton({ variant = "grid" }: { variant?: "hero" | "grid" | "list" }) {
  const block = (cls: string, key: number) => <div key={key} className={`sylf-shimmer ${styles.skelBlock} ${cls}`} />;
  return (
    <div className={styles.skel} aria-hidden="true">
      {variant === "hero" && block(styles.skelHero, 0)}
      {variant === "list" ? (
        [1, 2, 3, 4].map((k) => block(styles.skelRow, k))
      ) : (
        <div className={styles.skelGrid}>{[1, 2, 3, 4].map((k) => block("", k))}</div>
      )}
    </div>
  );
}
