"use client";

// ============================================================================
// FocusPartyLobby — the party lobby
// ============================================================================
// A game-lobby take on a study party: squadmates' companions stand on voxel
// pedestals under a sky in your accent colour, with a launch bar beneath:
//   • Campfire — the squad's collective focus, growing through tiers
//   • Your target — a personal, device-local session length and topic
//   • Drop In — enters the shared session, plays a short countdown and opens
//     the focus room with your timer already running
// Below sit the Squad Feed (live activity) and quick invites for friends.
// Members still study on independent timers; there is no ready check.
// ============================================================================

import React, { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  LogOut,
  Radio,
  Users,
  UserPlus,
  X,
  Play,
  Loader2,
  Check,
} from "lucide-react";
import type { SelectedPixelCompanion } from "@/lib/pixel-companion-contract";
import { useAuth } from "@/app/components/AuthProvider";
import type {
  FocusPartyMemberView,
  MemberTimerView,
} from "@/lib/focus-party-types";
import { useFocusParty } from "./FocusPartyContext";
import styles from "./FocusParty.module.css";
import {
  PartyStage,
  type StageMember,
  type StageMemberState,
} from "./PartyStage";
import {
  CampfireMeter,
  DropCountdown,
  PartyCharacter,
  PartyFeedList,
  StageSky,
  TargetPicker,
  cx,
} from "./PartyVisuals";
import { usePartyFeed } from "./usePartyFeed";
import {
  markPartyAutostart,
  readPartyTarget,
  writePartyTarget,
  type PartyFocusTarget,
} from "./focus-party-utils";

export interface LobbyFriend {
  id: number;
  name: string | null;
  username: string;
  hunterRank?: string;
  level?: number;
  companion?: SelectedPixelCompanion;
  avatarUrl?: string | null;
  isOnline?: boolean;
  isStudying?: boolean;
}

interface FocusPartyLobbyProps {
  onOpenInvite: () => void;
  friends?: LobbyFriend[];
}

const MAX_CAPACITY = 4;

/** Router access that tolerates rendering outside the App Router (unit tests). */
export function useSafeRouter() {
  try {
    return useRouter();
  } catch {
    return null;
  }
}

export function useSafeUserId(): number | null {
  try {
    return useAuth()?.user?.id ?? null;
  } catch {
    return null;
  }
}

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    return false;
  }
}

function stateFor(timer: MemberTimerView | undefined): StageMemberState {
  if (!timer) return "LOBBY";
  switch (timer.timerState) {
    case "FOCUSING":
      return "FOCUSING";
    case "PAUSED":
      return "PAUSED";
    case "NOT_STARTED":
      return "READY";
    default:
      return "LOBBY";
  }
}

export function FocusPartyLobby({
  onOpenInvite,
  friends = [],
}: FocusPartyLobbyProps) {
  const router = useSafeRouter();
  const currentUserId = useSafeUserId();

  const {
    party,
    session,
    timerViews,
    connectionState,
    isLeader,
    isInFocus,
    collectiveSeconds,
    enterFocus,
    leaveParty,
    kickMember,
    inviteFriend,
    setViewMode,
    isActionLoading,
    error,
    clearError,
  } = useFocusParty();

  const [confirmLeave, setConfirmLeave] = useState(false);
  const [target, setTarget] = useState<PartyFocusTarget>(() =>
    readPartyTarget(currentUserId)
  );
  const [dropping, setDropping] = useState(false);
  const [invitedIds, setInvitedIds] = useState<Set<number>>(() => new Set());
  const [invitingId, setInvitingId] = useState<number | null>(null);
  const enteredRef = useRef(false);
  const countdownDoneRef = useRef(false);

  const feed = usePartyFeed(party, session, collectiveSeconds, currentUserId);

  const partyId = party?.party?.id ?? null;
  const roomHref = partyId ? `/focus-party/${partyId}/focus` : null;

  const goToRoom = useCallback(() => {
    setViewMode("room");
    if (roomHref) router?.push(roomHref);
  }, [roomHref, router, setViewMode]);

  const handleCountdownDone = useCallback(() => {
    countdownDoneRef.current = true;
    if (enteredRef.current) goToRoom();
  }, [goToRoom]);

  const members = useMemo(() => party?.members ?? [], [party]);

  const timerByUser = useMemo(() => {
    const map = new Map<number, MemberTimerView>();
    for (const m of session?.members ?? [])
      map.set(m.userId, timerViews?.[m.userId] ?? m);
    return map;
  }, [session, timerViews]);

  const seats = useMemo<Array<StageMember | null>>(() => {
    if (!party) return [];
    const toStage = (m: FocusPartyMemberView): StageMember => {
      const timer = timerByUser.get(m.userId);
      return {
        userId: m.userId,
        name: m.name || m.username,
        username: m.username,
        hunterRank: m.hunterRank,
        isSelf: m.userId === currentUserId,
        isLeader: m.isLeader || m.userId === party.party.leaderId,
        state: stateFor(timer),
        liveSeconds: timer?.liveSeconds ?? timer?.accumulatedSeconds ?? 0,
        character: (
          <PartyCharacter
            companion={m.companion}
            name={m.name || m.username}
            size={m.userId === currentUserId ? 156 : 132}
            label={`${m.username} companion`}
          />
        ),
      };
    };
    const self = members.find((m) => m.userId === currentUserId);
    const others = members.filter((m) => m.userId !== currentUserId);
    const ordered: Array<FocusPartyMemberView | null> = self
      ? [others[0] ?? null, self, others[1] ?? null, others[2] ?? null]
      : [
          ...members,
          ...Array<null>(Math.max(0, MAX_CAPACITY - members.length)).fill(null),
        ];
    return ordered.slice(0, MAX_CAPACITY).map((m) => (m ? toStage(m) : null));
  }, [party, members, timerByUser, currentUserId]);

  if (!party) return null;

  const memberCount = members.length;

  const updateTarget = (next: PartyFocusTarget) => {
    setTarget(next);
    writePartyTarget(currentUserId, next);
  };

  const handleDropIn = async () => {
    if (isInFocus) {
      goToRoom();
      return;
    }
    writePartyTarget(currentUserId, target);
    enteredRef.current = false;
    countdownDoneRef.current = false;
    const animate = !prefersReducedMotion();
    if (animate) setDropping(true);
    const res = await enterFocus();
    if (!res?.success) {
      setDropping(false);
      return;
    }
    markPartyAutostart(party.party.id);
    enteredRef.current = true;
    if (!animate || countdownDoneRef.current) goToRoom();
  };

  const handleQuickInvite = async (friendId: number) => {
    setInvitingId(friendId);
    try {
      const res = await inviteFriend(friendId);
      if (res.success) setInvitedIds((prev) => new Set(prev).add(friendId));
    } finally {
      setInvitingId(null);
    }
  };

  const memberIds = new Set(members.map((m) => m.userId));
  const quickFriends = [...friends]
    .filter((f) => !memberIds.has(f.id))
    .sort(
      (a, b) =>
        Number(Boolean(b.isStudying)) - Number(Boolean(a.isStudying)) ||
        Number(Boolean(b.isOnline)) - Number(Boolean(a.isOnline))
    )
    .slice(0, 6);

  const showQuickInvites =
    memberCount < MAX_CAPACITY && quickFriends.length > 0;
  const playLabel = isInFocus ? "Return to room" : "Drop in";

  return (
    <div className={styles.root} data-testid="focus-party-lobby">
      <section
        className={styles.stage}
        aria-label={`${party.party.name} lobby`}
      >
        <StageSky />

        <header className={styles.stageHeader}>
          <div className={styles.partyTitleBlock}>
            <h2 className={cx(styles.display, styles.partyTitle)}>
              {party.party.name}
            </h2>
            <div className={styles.partyMetaRow}>
              <span className={styles.pill}>
                <span className={styles.pips} aria-hidden="true">
                  {Array.from({ length: MAX_CAPACITY }).map((_, i) => (
                    <span
                      key={i}
                      className={cx(
                        styles.pip,
                        i < memberCount && styles.pipFilled
                      )}
                    />
                  ))}
                </span>
                <span>{`${memberCount} / ${MAX_CAPACITY}`}</span>
              </span>
              {connectionState === "connected" ? (
                <span className={cx(styles.pill, styles.pillLive)}>
                  <Radio size={12} strokeWidth={2.6} />
                  <span>Live Sync</span>
                </span>
              ) : connectionState === "reconnecting" ||
                connectionState === "connecting" ? (
                <span className={cx(styles.pill, styles.pillWarn)}>
                  <span className={cx(styles.dot, styles.dotPulse)} />
                  <span>Reconnecting</span>
                </span>
              ) : null}
              {session && (
                <span className={cx(styles.pill, styles.pillLive)}>
                  <span className={cx(styles.dot, styles.dotPulse)} />
                  <span>Session live</span>
                </span>
              )}
            </div>
          </div>

          <div className={styles.stageActions}>
            {memberCount < MAX_CAPACITY && (
              <button
                type="button"
                data-testid="lobby-invite-btn"
                onClick={onOpenInvite}
                className={styles.btnGhost}
              >
                <UserPlus size={16} />
                <span>Invite</span>
              </button>
            )}
            {!confirmLeave ? (
              <button
                type="button"
                data-testid="leave-party-btn"
                onClick={() => setConfirmLeave(true)}
                className={cx(styles.btnGhost, styles.btnDanger)}
                aria-label="Leave party"
                title="Leave party"
              >
                <LogOut size={16} />
                <span>Leave</span>
              </button>
            ) : (
              <span className={styles.confirmBar}>
                <span>Leave party?</span>
                <button
                  type="button"
                  data-testid="confirm-leave-party-btn"
                  disabled={isActionLoading}
                  onClick={async () => {
                    await leaveParty();
                    setConfirmLeave(false);
                  }}
                  className={cx(styles.btnGhost, styles.btnSolidDanger)}
                  style={{ minHeight: 30, padding: "0 12px" }}
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLeave(false)}
                  className={styles.iconBtn}
                  aria-label="Cancel leaving party"
                >
                  <X size={14} />
                </button>
              </span>
            )}
          </div>
        </header>

        {error && (
          <div className={styles.errorBanner} role="alert">
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </span>
            <button
              type="button"
              onClick={clearError}
              className={styles.iconBtn}
              aria-label="Dismiss error"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <PartyStage
          seats={seats}
          canKick={isLeader}
          onKick={kickMember}
          onInvite={onOpenInvite}
          isActionLoading={isActionLoading}
        />
      </section>

      <div className={styles.launchBar}>
        <CampfireMeter
          collectiveSeconds={collectiveSeconds}
          active={Boolean(session)}
        />
        <TargetPicker
          value={target}
          onChange={updateTarget}
          disabled={dropping}
        />
        <div className={styles.playWrap}>
          <button
            type="button"
            data-testid="enter-focus-btn"
            onClick={handleDropIn}
            disabled={isActionLoading || dropping}
            className={styles.btnPlay}
          >
            <span
              style={{ display: "inline-flex", alignItems: "center", gap: 12 }}
            >
              {isActionLoading ? (
                <Loader2 size={24} className="animate-spin" />
              ) : (
                <Play size={24} fill="currentColor" />
              )}
              <span>{playLabel}</span>
            </span>
          </button>
        </div>
      </div>

      {(feed.length > 0 || showQuickInvites) && (
        <div className={styles.panels}>
          {feed.length > 0 && (
            <section className={styles.panel} aria-label="Squad feed">
              <div className={styles.panelHead}>
                <h3 className={cx(styles.display, styles.panelTitle)}>
                  <Radio size={18} />
                  Squad feed
                </h3>
              </div>
              <PartyFeedList items={feed} />
            </section>
          )}

          {showQuickInvites && (
            <section className={styles.panel} aria-label="Invite friends">
              <div className={styles.panelHead}>
                <h3 className={cx(styles.display, styles.panelTitle)}>
                  <Users size={18} />
                  Squad up
                </h3>
                {
                  <button
                    type="button"
                    className={styles.btnGhost}
                    style={{ minHeight: 32 }}
                    onClick={onOpenInvite}
                  >
                    All friends
                  </button>
                }
              </div>
              {
                <ul>
                  {quickFriends.map((friend) => {
                    const invited = invitedIds.has(friend.id);
                    return (
                      <li
                        key={friend.id}
                        className={styles.friendRow}
                        data-testid={`quick-invite-row-${friend.id}`}
                      >
                        <span className={styles.friendAvatar}>
                          <PartyCharacter
                            companion={friend.companion}
                            name={friend.name || friend.username}
                            size={38}
                            label={`${friend.username} companion`}
                          />
                        </span>
                        <span style={{ minWidth: 0 }}>
                          <span className={styles.friendName}>
                            {friend.name || friend.username}
                          </span>
                          <span
                            className={cx(
                              styles.friendStatus,
                              friend.isStudying
                                ? styles.statusFocus
                                : friend.isOnline
                                  ? styles.statusOnline
                                  : undefined
                            )}
                          >
                            <span className={styles.dot} />
                            {friend.isStudying
                              ? "Studying"
                              : friend.isOnline
                                ? "Online"
                                : "Offline"}
                          </span>
                        </span>
                        {invited ? (
                          <span className={styles.smallTag}>
                            <Check size={12} /> Sent
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={styles.smallBtn}
                            disabled={
                              invitingId === friend.id || isActionLoading
                            }
                            onClick={() => handleQuickInvite(friend.id)}
                          >
                            {invitingId === friend.id ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <UserPlus size={12} />
                            )}
                            Invite
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              }
            </section>
          )}
        </div>
      )}

      {dropping && (
        <DropCountdown
          partyName={party.party.name}
          onDone={handleCountdownDone}
        />
      )}
    </div>
  );
}
