"use client";

// ============================================================================
// FocusPartyMemberStage — the squad HUD in the focus room
// ============================================================================
// A teammates panel: one row per member with their companion portrait, state,
// live timer and a focus bar scaled against the squad's longest run, so you
// can see at a glance who is deep in it. Open seats stay visible as dashed
// rows. The panel sits beside the timer on wide screens and becomes a
// horizontal strip on narrow ones; it never overlaps the timer dock.
// ============================================================================

import React, { memo } from "react";
import { Armchair } from "lucide-react";
import type { SelectedPixelCompanion } from "@/lib/pixel-companion-contract";
import { formatFocusTime } from "./focus-party-utils";
import styles from "./FocusParty.module.css";
import { PartyCharacter, cx } from "./PartyVisuals";

export interface FocusPartyStageParticipant {
  userId: number;
  name: string;
  username: string;
  hunterRank?: string;
  characterConfig?: unknown;
  companion?: SelectedPixelCompanion;
  avatarUrl?: string | null;
  timerState: "NOT_STARTED" | "FOCUSING" | "PAUSED" | "LEFT";
  liveSeconds: number;
  isCurrentUser: boolean;
}

interface FocusPartyMemberStageProps {
  participants: FocusPartyStageParticipant[];
  maxCapacity?: number;
}

function stateLabel(state: FocusPartyStageParticipant["timerState"]): string {
  switch (state) {
    case "FOCUSING":
      return "Focusing";
    case "PAUSED":
      return "Paused";
    case "LEFT":
      return "Left";
    default:
      return "Ready";
  }
}

export const FocusPartyMemberStage = memo(function FocusPartyMemberStage({
  participants,
  maxCapacity = 4,
}: FocusPartyMemberStageProps) {
  const ordered = [...participants].sort((a, b) => Number(b.isCurrentUser) - Number(a.isCurrentUser));
  const seats: (FocusPartyStageParticipant | null)[] = Array.from(
    { length: maxCapacity },
    (_, idx) => ordered[idx] || null
  );
  const longest = Math.max(60, ...participants.map((p) => p.liveSeconds || 0));
  const focusing = participants.filter((p) => p.timerState === "FOCUSING").length;

  return (
    <section
      data-testid="focus-party-member-stage"
      aria-label="Party study stations"
      className={styles.squad}
    >
      <div className={styles.squadLabel}>
        <span className={styles.eyebrow}>Squad</span>
        <span className={styles.muted} style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.1em" }}>
          {focusing}/{participants.length} IN FOCUS
        </span>
      </div>
      <ul role="list" style={{ display: "contents" }}>
        {seats.map((p, index) => {
          if (!p) {
            return (
              <li key={`vacant-${index}`} role="listitem" aria-label="Open seat" className={styles.squadVacant}>
                <span className={styles.squadVacantIcon}>
                  <Armchair size={20} strokeWidth={1.8} />
                </span>
                <span>{`Seat ${index + 1}`}</span>
              </li>
            );
          }
          const isFocusing = p.timerState === "FOCUSING";
          const isPaused = p.timerState === "PAUSED";
          const pct = Math.min(100, Math.round(((p.liveSeconds || 0) / longest) * 100));
          return (
            <li
              key={p.userId}
              role="listitem"
              data-testid={`room-participant-${p.userId}`}
              aria-label={`${p.name}${p.isCurrentUser ? ", you" : ""}, ${stateLabel(p.timerState)}`}
              className={cx(styles.squadRow, p.isCurrentUser && styles.squadRowSelf, isFocusing && styles.squadRowFocus)}
            >
              <span className={styles.squadPortrait}>
                <PartyCharacter companion={p.companion} name={p.name} size={52} label={`${p.username} companion`} />
              </span>
              <span className={styles.squadInfo}>
                <span className={styles.squadNameRow}>
                  <span className={styles.squadName}>{p.name}</span>
                  {p.isCurrentUser && <span className={styles.youTag}>YOU</span>}
                  {p.hunterRank && <span className={styles.rank}>{p.hunterRank}</span>}
                </span>
                <span className={styles.squadStateRow}>
                  <span className={isFocusing ? styles.stateFocus : isPaused ? styles.statePaused : undefined}>
                    {stateLabel(p.timerState)}
                  </span>
                  <span
                    data-testid={`participant-timer-${p.userId}`}
                    className={cx(styles.squadTimer, isFocusing ? styles.stateFocus : isPaused ? styles.statePaused : undefined)}
                  >
                    {formatFocusTime(p.liveSeconds)}
                  </span>
                </span>
                <span className={styles.focusBar} aria-hidden="true">
                  <span
                    className={cx(styles.focusBarFill, isPaused && styles.focusBarPaused, !isFocusing && !isPaused && styles.focusBarIdle)}
                    style={{ width: `${pct}%` }}
                  />
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
});
