"use client";

// ============================================================================
// PartyVisuals — shared pieces of the Focus Room HUD
// ============================================================================
// Member characters (companion or block buddy) and the feed line used by the
// room's toasts. Presentational only: state stays in FocusPartyContext.
// ============================================================================

import React, { memo } from "react";
import { TargetPixelCompanion } from "@/app/components/companion/TargetPixelCompanion";
import type { SelectedPixelCompanion } from "@/lib/pixel-companion-contract";
import styles from "./FocusParty.module.css";
import type { PartyFeedItem } from "./usePartyFeed";

/**
 * Stand-in party character for members who have not made a pixel companion:
 * a blocky figure with the member's initial, so every seat reads as a person.
 */
export const BlockBuddy = memo(function BlockBuddy({ name, size }: { name: string; size: number }) {
  const initial = (name || "S").trim().charAt(0).toUpperCase() || "S";
  return (
    <span className={styles.buddy} style={{ "--buddy": `${size}px` } as React.CSSProperties} role="img" aria-label={`${name}'s party character`}>
      <span className={styles.buddyHead}>
        <span className={styles.buddyEyes} aria-hidden="true">
          <span />
          <span />
        </span>
        <span className={styles.buddyInitial} aria-hidden="true">{initial}</span>
      </span>
      <span className={styles.buddyBody} aria-hidden="true">
        <span className={styles.buddyArm} />
        <span className={styles.buddyTorso} />
        <span className={styles.buddyArm} />
      </span>
    </span>
  );
});

/** A member's companion when they have one, else their block buddy. */
export function PartyCharacter({
  companion,
  name,
  size,
  label,
}: {
  companion?: SelectedPixelCompanion | null;
  name: string;
  size: number;
  label: string;
}) {
  const hasArt = Boolean(companion && !companion.unavailable && (companion.config || companion.creation));
  return hasArt ? <TargetPixelCompanion companion={companion} size={size} label={label} /> : <BlockBuddy name={name} size={size} />;
}

export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}

export function FeedLine({ item }: { item: PartyFeedItem }) {
  return (
    <>
      <b>{item.isSelf ? "You" : item.actor}</b> {item.text}
    </>
  );
}
