"use client";

import React from "react";
import { BookOpenCheck, Loader2 } from "lucide-react";
import type { StudyRoomOccupant } from "@/lib/study-rooms/contracts";
import styles from "./StudyTogether.module.css";

export interface StudyTogetherButtonProps {
  variant?: "icon" | "pill";
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
  /** People studying in this scope's room right now. */
  count?: number;
  occupants?: StudyRoomOccupant[];
  /** Pill label override when no room is active, e.g. "Study with Sam". */
  label?: string;
}

export function StudyTogetherButton({
  variant = "icon",
  onClick,
  loading = false,
  disabled = false,
  count = 0,
  occupants = [],
  label = "Study together",
}: StudyTogetherButtonProps) {
  const active = count > 0;
  const text = active ? `Join · ${count} studying` : label;
  const Icon = loading ? Loader2 : BookOpenCheck;
  const iconClass = loading ? styles.spin : undefined;
  const common = {
    type: "button" as const,
    onClick,
    disabled: disabled || loading,
    "aria-busy": loading || undefined,
  };

  if (variant === "icon") {
    return (
      <button
        {...common}
        className={`${styles.icon} ${active ? styles.active : ""}`}
        aria-label={active ? `Join study room, ${count} studying` : "Study together"}
        title={active ? `${count} studying — join` : "Study together"}
      >
        <Icon size={18} className={iconClass} aria-hidden="true" />
        {active && <span className={styles.dot} data-testid="study-live-dot" aria-hidden="true" />}
      </button>
    );
  }

  return (
    <button {...common} className={`${styles.pill} ${active ? styles.active : ""}`} aria-label={text}>
      <Icon size={16} className={iconClass} aria-hidden="true" />
      <span>{text}</span>
      {active && <span className={styles.dot} data-testid="study-live-dot" aria-hidden="true" />}
      {active && occupants.length > 0 && (
        <span className={styles.avatars} aria-hidden="true">
          {occupants.slice(0, 3).map((o) =>
            o.avatarUrl ? (
              <img key={o.userId} src={o.avatarUrl} alt="" className={styles.avatar} />
            ) : (
              <span key={o.userId} className={styles.avatar}>
                {(o.name || o.username).charAt(0).toUpperCase()}
              </span>
            ),
          )}
        </span>
      )}
    </button>
  );
}
