"use client";

// ============================================================================
// FocusRoomEntry — the Focus Room on the Social page
// ============================================================================
// Works like a voice channel: one Join button in the centre, with the faces
// and the count of whoever is in the room right now. Join takes you straight
// to /focus-party/[id]/focus with your timer started. Without a room yet, the
// same button opens one for you; invites from friends join their room in one
// click. Invite, Leave room and (for the room's owner) removing someone stay
// as quiet secondary actions.
// ============================================================================

import React, { useMemo, useState } from "react";
import { AlertCircle, ArrowRight, Check, Loader2, LogOut, UserPlus, X } from "lucide-react";
import { UserAvatar } from "@/app/components/UserAvatar";
import type { FocusPartyMemberView } from "@/lib/focus-party-types";
import { endActiveStudySessionClient } from "@/lib/active-study-session";
import { useFocusParty } from "./FocusPartyContext";
import { markPartyAutostart } from "./focus-party-utils";
import { MAX_STUDY_ROOM_MEMBERS } from "@/lib/study-rooms/contracts";
import { useSafeAuth, useSafeRouter } from "./focus-room-hooks";
import stage from "../rooms/ChannelsStage.module.css";
import styles from "./FocusRoom.module.css";

const MAX_CAPACITY = MAX_STUDY_ROOM_MEMBERS;
const MAX_FACES = 5;

function roomHref(partyId: number) {
  return `/focus-party/${partyId}/focus`;
}

function defaultRoomName(name?: string | null, username?: string | null) {
  const first = (name || "").trim().split(/\s+/)[0] || username || "";
  return first ? `${first}'s room` : "Focus Room";
}

interface FocusRoomEntryProps {
  onOpenInvite: () => void;
}

export function FocusRoomEntry({ onOpenInvite }: FocusRoomEntryProps) {
  const router = useSafeRouter();
  const auth = useSafeAuth();
  const user = auth?.user ?? null;
  const currentUserId = user?.id ?? null;

  const {
    party,
    partySummary,
    session,
    timerViews,
    hasActiveParty,
    isLeader,
    isInFocus,
    pendingInvites,
    createParty,
    enterFocus,
    leaveParty,
    kickMember,
    respondToInvite,
    setViewMode,
    isActionLoading,
    error,
    clearError,
  } = useFocusParty();

  const [joining, setJoining] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<number | null>(null);
  const [actingInviteId, setActingInviteId] = useState<number | null>(null);

  const partyId = party?.party?.id ?? partySummary?.id ?? null;
  const roomName = party?.party?.name ?? partySummary?.name ?? "Focus Room";
  const members = useMemo(() => party?.members ?? [], [party]);

  // Who is in the room right now: session participants who haven't left.
  const inRoom = useMemo<FocusPartyMemberView[]>(() => {
    if (!session) return [];
    const byId = new Map(members.map((m) => [m.userId, m]));
    return session.members
      .filter((p) => (timerViews[p.userId]?.timerState ?? p.timerState) !== "LEFT")
      .map((p) => byId.get(p.userId))
      .filter((m): m is FocusPartyMemberView => Boolean(m));
  }, [session, members, timerViews]);

  const faces = inRoom.length > 0 ? inRoom : members;
  const facesAreIdle = inRoom.length === 0;
  const shownFaces = faces.slice(0, MAX_FACES);
  const extraFaces = faces.length - shownFaces.length;

  const goToRoom = (id: number) => {
    setViewMode("room");
    router?.push(roomHref(id));
  };

  const handleJoin = async () => {
    if (joining) return;
    setJoining(true);
    try {
      if (!hasActiveParty) {
        const res = await createParty(defaultRoomName(user?.name, user?.username));
        if (res.success && res.partyId) {
          markPartyAutostart(res.partyId);
          goToRoom(res.partyId);
        }
        return;
      }
      if (!partyId) return;
      if (!isInFocus) {
        const res = await enterFocus();
        if (!res.success) return;
        markPartyAutostart(partyId);
      }
      goToRoom(partyId);
    } finally {
      setJoining(false);
    }
  };

  const handleInvite = async (inviteId: number, invitePartyId: number, action: "ACCEPTED" | "DECLINED") => {
    setActingInviteId(inviteId);
    try {
      const res = await respondToInvite(inviteId, action);
      if (res.success && action === "ACCEPTED") {
        markPartyAutostart(invitePartyId);
        goToRoom(invitePartyId);
      }
    } finally {
      setActingInviteId(null);
    }
  };

  const busy = joining || isActionLoading;
  const joinLabel = isInFocus ? "Return to room" : hasActiveParty ? "Join" : "Open a room";
  const removeMember = removeTarget != null ? members.find((m) => m.userId === removeTarget) : null;

  let countLine: string;
  if (!hasActiveParty) countLine = "Study together, each on your own timer";
  else if (inRoom.length === 0) countLine = "No one's in the room";
  else if (inRoom.length === 1 && isInFocus) countLine = "Just you in the room";
  else countLine = `${inRoom.length} in the room`;

  return (
    <div className={`${styles.root} ${stage.interfaceText}`} data-testid="focus-room-entry">
      {error && (
        <div className={styles.error} role="alert">
          <span className={styles.errorText}>
            <AlertCircle size={15} aria-hidden="true" />
            <span>{error}</span>
          </span>
          <button type="button" onClick={clearError} className={stage.iconBtn} style={{ width: 26, height: 26 }} aria-label="Dismiss error">
            <X size={13} />
          </button>
        </div>
      )}

      <section className={styles.center} aria-label={hasActiveParty ? roomName : "Focus Room"}>
        <div className={styles.titleRow}>
          <h2 className={`${stage.voiceTitle} ${styles.title}`}>{hasActiveParty ? roomName : "Focus Room"}</h2>
          {inRoom.length > 0 && (
            <span className={stage.studyingChip}>
              <span className={stage.liveDot} aria-hidden="true" />
              Live
            </span>
          )}
        </div>

        {shownFaces.length > 0 && (
          <ul
            className={`${styles.faces} ${facesAreIdle ? styles.facesIdle : ""}`}
            aria-label={facesAreIdle ? "Room members" : "In the room"}
            data-testid="focus-room-faces"
          >
            {shownFaces.map((m) => {
              const display = m.name || m.username;
              const canRemove = isLeader && m.userId !== currentUserId;
              const face = (
                <UserAvatar
                  src={m.avatarUrl}
                  name={display}
                  username={m.username}
                  size={44}
                  alt={display}
                  className={styles.faceAvatar}
                  fallbackClassName={stage.avatarFallback}
                />
              );
              return (
                <li key={m.userId} className={styles.face} title={display}>
                  {canRemove ? (
                    <button
                      type="button"
                      className={styles.faceBtn}
                      onClick={() => setRemoveTarget(removeTarget === m.userId ? null : m.userId)}
                      aria-label={`Manage ${display}`}
                      aria-expanded={removeTarget === m.userId}
                    >
                      {face}
                    </button>
                  ) : (
                    face
                  )}
                </li>
              );
            })}
            {extraFaces > 0 && (
              <li className={`${styles.face} ${styles.faceMore}`}>
                <span className={stage.instrumentReadout}>+{extraFaces}</span>
              </li>
            )}
          </ul>
        )}

        <p className={`${stage.instrumentReadout} ${styles.count}`} data-testid="focus-room-count">
          {countLine}
        </p>

        {removeMember && (
          <div className={styles.inlineConfirm} role="group" aria-label={`Remove ${removeMember.name || removeMember.username}`}>
            <span>Remove {removeMember.name || removeMember.username} from the room?</span>
            <button
              type="button"
              className={`${stage.btnGhost} ${styles.danger}`}
              data-testid={`kick-member-${removeMember.userId}`}
              disabled={isActionLoading}
              onClick={async () => {
                await kickMember(removeMember.userId);
                setRemoveTarget(null);
              }}
            >
              Remove
            </button>
            <button type="button" className={stage.btnGhost} onClick={() => setRemoveTarget(null)}>
              Cancel
            </button>
          </div>
        )}

        <button
          type="button"
          data-testid="enter-focus-btn"
          className={`${styles.join} ${inRoom.length > 0 && !isInFocus ? styles.joinLive : ""}`}
          onClick={handleJoin}
          disabled={busy}
        >
          {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
          <span>{joinLabel}</span>
          {!busy && <ArrowRight size={18} aria-hidden="true" />}
        </button>

        {hasActiveParty && (
          <div className={styles.secondary}>
            {(party?.party?.kind ?? partySummary?.kind ?? "PRIVATE") === "PRIVATE" && members.length < MAX_CAPACITY && (
              <button type="button" data-testid="lobby-invite-btn" onClick={onOpenInvite} className={stage.btnGhost}>
                <UserPlus size={14} aria-hidden="true" />
                <span>Invite</span>
              </button>
            )}
            {!confirmLeave ? (
              <button
                type="button"
                data-testid="leave-party-btn"
                onClick={() => setConfirmLeave(true)}
                className={stage.btnGhost}
                title="Leave this room for good"
              >
                <LogOut size={14} aria-hidden="true" />
                <span>Leave room</span>
              </button>
            ) : (
              <span className={styles.inlineConfirm}>
                <span>Leave this room?</span>
                <button
                  type="button"
                  data-testid="confirm-leave-party-btn"
                  disabled={isActionLoading}
                  onClick={async () => {
                    const activeId = party?.party?.id ?? partySummary?.id ?? null;
                    if (user?.id != null) {
                      await endActiveStudySessionClient(user.id, {
                        roomId: activeId,
                        serverSessionId: user.activeSessionId ?? undefined,
                        ensureServerEnded: true,
                      });
                    }
                    await leaveParty();
                    void auth?.refreshStats?.();
                    setConfirmLeave(false);
                  }}
                  className={`${stage.btnGhost} ${styles.danger}`}
                >
                  Leave
                </button>
                <button type="button" onClick={() => setConfirmLeave(false)} className={stage.btnGhost} aria-label="Cancel leaving room">
                  Cancel
                </button>
              </span>
            )}
          </div>
        )}
      </section>

      {!hasActiveParty && pendingInvites.length > 0 && (
        <section className={styles.invites} aria-label="Room invites">
          <span className={stage.sectionEyebrow}>Invites</span>
          {pendingInvites.map((inv) => {
            const sender = inv.senderName || `@${inv.senderUsername}`;
            const acting = actingInviteId === inv.id;
            return (
              <div key={inv.id} data-testid={`party-invite-${inv.id}`} className={styles.invite}>
                <UserAvatar
                  src={inv.senderAvatarUrl}
                  name={inv.senderName}
                  username={inv.senderUsername}
                  size={32}
                  fallbackClassName={stage.avatarFallback}
                />
                <span className={styles.inviteText}>
                  <span className={styles.inviteName}>{inv.partyName}</span>
                  <span className={styles.inviteFrom}>from {sender}</span>
                </span>
                <button
                  type="button"
                  data-testid={`accept-invite-${inv.id}`}
                  onClick={() => handleInvite(inv.id, inv.partyId, "ACCEPTED")}
                  disabled={acting || isActionLoading}
                  className={stage.btnAccent}
                  style={{ height: 30, padding: "0 12px", fontSize: 12.5 }}
                >
                  {acting ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}
                  Join
                </button>
                <button
                  type="button"
                  data-testid={`decline-invite-${inv.id}`}
                  onClick={() => handleInvite(inv.id, inv.partyId, "DECLINED")}
                  disabled={acting || isActionLoading}
                  className={stage.iconBtn}
                  style={{ width: 30, height: 30 }}
                  aria-label={`Decline invite to ${inv.partyName}`}
                  title="Decline"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
