"use client";

import React from "react";
import type { StudyRoomOccupant } from "@/lib/study-rooms/contracts";
import styles from "./RoomOccupantsRow.module.css";

export interface RoomOccupantsRowProps {
  occupants: StudyRoomOccupant[];
  /** Total in the room when `occupants` is truncated by the API. */
  total?: number;
  /** Visible avatars before collapsing into "+N". */
  max?: number;
  /** "list" shows avatar + name per person; "stack" overlaps avatars only. */
  variant?: "list" | "stack";
  size?: number;
}

function initial(o: StudyRoomOccupant): string {
  return (o.name || o.username).charAt(0).toUpperCase() || "S";
}

function Avatar({ occupant, size }: { occupant: StudyRoomOccupant; size: number }) {
  const dim = { width: size, height: size, fontSize: Math.round(size * 0.45) };
  return occupant.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={occupant.avatarUrl} alt="" className={styles.avatar} style={dim} />
  ) : (
    <span className={styles.avatar} style={dim} aria-hidden="true">
      {initial(occupant)}
    </span>
  );
}

/** Compact "who is studying here" strip for room rows, DMs and groups. */
export function RoomOccupantsRow({
  occupants,
  total,
  max = 6,
  variant = "list",
  size = 20,
}: RoomOccupantsRowProps) {
  const count = Math.max(total ?? 0, occupants.length);
  if (count === 0) return null;
  const visible = occupants.slice(0, max);
  const extra = count - visible.length;

  if (variant === "stack") {
    return (
      <span className={styles.stack} data-testid="room-occupants-stack">
        {visible.map((o) => (
          <Avatar key={o.userId} occupant={o} size={size} />
        ))}
        {extra > 0 && (
          <span className={styles.more} style={{ height: size, minWidth: size }}>
            +{extra}
          </span>
        )}
      </span>
    );
  }

  return (
    <ul className={styles.list} data-testid="room-occupants-list">
      {visible.map((o) => (
        <li key={o.userId} className={styles.person}>
          <Avatar occupant={o} size={size} />
          <span className={styles.name}>{o.name || o.username}</span>
        </li>
      ))}
      {extra > 0 && (
        <li className={styles.person}>
          <span className={styles.more} style={{ height: size, minWidth: size }}>
            +{extra}
          </span>
        </li>
      )}
    </ul>
  );
}
