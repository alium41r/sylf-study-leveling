"use client";

// ============================================================================
// PartyStage — companions standing on voxel pedestals
// ============================================================================
// The lobby's centre: each member's pixel companion on a block pedestal with a
// status ribbon over their head and a nameplate under their feet. You stand on
// the raised centre podium; open seats are ghost silhouettes that invite.
// ============================================================================

import React, { useState } from "react";
import { Crown, Plus, UserMinus } from "lucide-react";
import styles from "./FocusParty.module.css";
import { cx } from "./PartyVisuals";
import { formatFocusTime } from "./focus-party-utils";

export type StageMemberState = "LOBBY" | "READY" | "FOCUSING" | "PAUSED";

export interface StageMember {
  userId: number;
  name: string;
  username: string;
  hunterRank?: string | null;
  isSelf: boolean;
  isLeader: boolean;
  state: StageMemberState;
  liveSeconds: number;
  character: React.ReactNode;
}

interface PartyStageProps {
  /** Seats in display order; null is an open seat. */
  seats: Array<StageMember | null>;
  solo?: boolean;
  canKick?: boolean;
  onKick?: (userId: number) => unknown;
  onInvite?: () => void;
  isActionLoading?: boolean;
}

function Ribbon({ member }: { member: StageMember }) {
  if (member.state === "FOCUSING") {
    return (
      <span className={cx(styles.ribbon, styles.ribbonFocus)}>
        <span>Focusing · {formatFocusTime(member.liveSeconds)}</span>
      </span>
    );
  }
  if (member.state === "PAUSED") {
    return (
      <span className={cx(styles.ribbon, styles.ribbonPaused)}>
        <span>Paused · {formatFocusTime(member.liveSeconds)}</span>
      </span>
    );
  }
  return (
    <span className={styles.ribbon}>
      <span>{member.state === "READY" ? "In focus room" : "In lobby"}</span>
    </span>
  );
}

export function PartyStage({ seats, solo, canKick, onKick, onInvite, isActionLoading }: PartyStageProps) {
  const [confirmKickId, setConfirmKickId] = useState<number | null>(null);
  let openSeatIndex = 0;

  return (
    <ul className={cx(styles.roster, solo && styles.rosterSolo)} aria-label="Party seats">
      {seats.map((member, index) => {
        if (!member) {
          const seatIdx = openSeatIndex++;
          return (
            <li key={`open-${index}`} className={cx(styles.slot, styles.ghostSlotWrap)}>
              <button
                type="button"
                data-testid={solo ? undefined : `empty-lobby-slot-${seatIdx}`}
                onClick={onInvite}
                disabled={!onInvite}
                className={styles.ghostSlot}
                aria-label={solo ? "Open seat" : "Open seat, invite a friend"}
              >
                <span className={styles.ghostFigure}>
                  <Plus className={styles.ghostPlus} size={28} strokeWidth={2.5} />
                </span>
                <span className={styles.ghostPedestal} />
                <span className={styles.ghostLabel}>
                  {solo ? "Open seat" : "Invite"}
                  <small>{solo ? "Squad up" : "Seat open"}</small>
                </span>
              </button>
            </li>
          );
        }

        const confirming = confirmKickId === member.userId;
        const kickable = Boolean(canKick && onKick && !member.isSelf && !member.isLeader);

        return (
          <li
            key={member.userId}
            data-testid={solo ? "stage-self" : `lobby-member-${member.userId}`}
            className={cx(styles.slot, member.isSelf && styles.slotSelf)}
            aria-label={`${member.name}${member.isSelf ? ", you" : ""}${member.isLeader ? ", party leader" : ""}`}
          >
            <div className={styles.ribbonRow}>
              {member.isLeader && (
                <span className={styles.crown}>
                  <Crown size={12} strokeWidth={2.6} fill="currentColor" />
                  <span>Leader</span>
                </span>
              )}
              {!solo && <Ribbon member={member} />}
            </div>

            <div className={styles.character}>
              {member.state === "FOCUSING" && <span className={styles.characterGlow} aria-hidden="true" />}
              {member.character}
            </div>

            <span
              className={cx(styles.pedestal, member.isSelf && styles.pedestalSelf, member.state === "FOCUSING" && styles.pedestalFocus)}
              aria-hidden="true"
            />

            <div className={cx(styles.nameplate, member.isSelf && styles.nameplateSelf)}>
              <span className={cx(styles.display, styles.nameplateName)}>{member.name}</span>
              <span className={styles.nameplateMeta}>
                {member.isSelf && <span className={styles.youTag}>YOU</span>}
                {member.hunterRank && <span className={styles.rank}>{member.hunterRank}</span>}
                <span>@{member.username}</span>
              </span>

              {kickable && !confirming && (
                <span className={styles.memberMenu}>
                  <button
                    type="button"
                    data-testid={`kick-member-${member.userId}`}
                    className={styles.iconBtn}
                    style={{ width: 26, height: 26 }}
                    onClick={() => setConfirmKickId(member.userId)}
                    aria-label={`Remove ${member.name} from the party`}
                    title="Remove from party"
                  >
                    <UserMinus size={13} />
                  </button>
                </span>
              )}
              {kickable && confirming && (
                <div className={styles.kickConfirm}>
                  <button
                    type="button"
                    className={styles.kickYes}
                    disabled={isActionLoading}
                    onClick={async () => {
                      await onKick?.(member.userId);
                      setConfirmKickId(null);
                    }}
                  >
                    Confirm
                  </button>
                  <button type="button" onClick={() => setConfirmKickId(null)}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
