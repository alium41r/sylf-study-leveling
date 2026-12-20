"use client";

// ============================================================================
// StudyRoomPeopleGrid — page 2 of the study room screen
// ============================================================================
// Everyone in the room as timer cards, ranked by time studied (top studier
// top-left, then row-major). One shared 1 Hz tick feeds memoised cards; order
// is minute-granular so cards don't reshuffle every second.
// ============================================================================

import React, { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Crown, Users } from "lucide-react";
import type {
  FocusPartyMemberView,
  MemberTimerView,
} from "@/lib/focus-party-types";
import { useFocusParty } from "../focus-party/FocusPartyContext";
import { rankRoomMembers, sessionTimerViews, type RankedRoomMember, type RoomMemberState } from "./rankRoomMembers";
import styles from "./StudyRoomPeopleGrid.module.css";

export interface StudyRoomPeopleGridProps {
  party: { party: { name: string } } | null;
  members: readonly FocusPartyMemberView[];
  timerViews: Readonly<Record<number, MemberTimerView | undefined>>;
  currentUserId?: number | null;
  onOpenProfile?: (username: string) => void;
  /** Rendered in the empty state (e.g. an invite button). */
  emptyAction?: ReactNode;
  /** Hide the internal title header when the enclosing top bar already displays room name and stats. */
  hideHeader?: boolean;
  /** Adapt card and empty-state colors for readability over scenic image backdrops. */
  scenic?: boolean;
  className?: string;
}

const STATE_LABEL: Record<RoomMemberState, string> = {
  focusing: "Focusing",
  paused: "On a break",
  idle: "Not started",
  left: "Left",
};

function formatClock(totalSeconds: number, withSeconds: boolean): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  if (!withSeconds && h === 0) return `${m}m`;
  return `${h}:${pad(m)}:${pad(sec)}`;
}

function formatTotal(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}

function displayName(member: FocusPartyMemberView): string {
  return member.name?.trim() || member.username;
}

const PersonAvatar = memo(function PersonAvatar({ member }: { member: FocusPartyMemberView }) {
  const name = displayName(member);
  return (
    <span className={styles.avatar} aria-hidden="true">
      {member.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={member.avatarUrl} alt="" className={styles.avatarImg} loading="lazy" decoding="async" />
      ) : (
        <span className={styles.avatarInitial}>{name.charAt(0).toUpperCase()}</span>
      )}
    </span>
  );
});

interface PersonCardProps {
  entry: RankedRoomMember;
  animate: boolean;
  onOpenProfile?: (username: string) => void;
}

const PersonCard = memo(function PersonCard({ entry, animate, onOpenProfile }: PersonCardProps) {
  const { member, state, seconds, rank, isCurrentUser } = entry;
  const name = isCurrentUser ? "You" : displayName(member);
  const focusing = state === "focusing";
  const clickable = Boolean(onOpenProfile) && !isCurrentUser;

  const body = (
    <>
      <span className={cx(styles.rank, rank === 1 && styles.rankTop)} aria-label={`Rank ${rank}`}>
        {rank === 1 ? <Crown size={12} strokeWidth={2} aria-hidden="true" /> : null}
        <span>#{rank}</span>
      </span>
      <span className={cx(styles.ring, styles[`ring_${state}`])}>
        <PersonAvatar member={member} />
      </span>
      <span className={styles.name}>{name}</span>
      <span className={cx(styles.time, focusing && styles.timeLive)}>{formatClock(seconds, focusing)}</span>
      <span className={cx(styles.state, styles[`state_${state}`])}>
        <span className={styles.dot} aria-hidden="true" />
        {STATE_LABEL[state]}
      </span>
    </>
  );

  const cardClass = cx(styles.card, isCurrentUser && styles.cardSelf);

  return (
    <motion.li
      layout={animate ? "position" : false}
      transition={animate ? { type: "spring", stiffness: 420, damping: 38 } : { duration: 0 }}
      className={styles.cell}
      data-testid={`room-person-${member.userId}`}
    >
      {clickable ? (
        <button
          type="button"
          className={cx(cardClass, styles.cardButton)}
          onClick={() => onOpenProfile?.(member.username)}
          aria-label={`${name}, ${STATE_LABEL[state]}, ${formatTotal(seconds)}. Open profile`}
        >
          {body}
        </button>
      ) : (
        <div className={cardClass}>{body}</div>
      )}
    </motion.li>
  );
});

function useSharedNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active]);
  return now;
}

export function StudyRoomPeopleGrid({
  party,
  members,
  timerViews,
  currentUserId,
  onOpenProfile,
  emptyAction,
  hideHeader = false,
  scenic = false,
  className,
}: StudyRoomPeopleGridProps) {
  const reduceMotion = useReducedMotion();
  const anyLive = useMemo(
    () => members.some((m) => timerViews[m.userId]?.timerState === "FOCUSING"),
    [members, timerViews]
  );
  const now = useSharedNow(anyLive);

  const ranked = useMemo(
    () => rankRoomMembers(members, timerViews, now, currentUserId),
    [members, timerViews, now, currentUserId]
  );

  const focusingCount = ranked.filter((r) => r.state === "focusing").length;
  const collective = ranked.reduce((sum, r) => sum + r.seconds, 0);
  const roomName = party?.party.name || "Study room";
  const alone = ranked.length <= 1;

  return (
    <section
      className={cx(styles.root, className)}
      aria-label="People in the room"
      data-testid="study-room-people"
      data-scenic={scenic ? "true" : undefined}
    >
      {!hideHeader ? (
        <header className={styles.header}>
          <div className={styles.headerText}>
            <h2 className={styles.title}>{roomName}</h2>
            <p className={styles.sub} data-simple-text="secondary">
              {ranked.length} in the room · {focusingCount} focusing
            </p>
          </div>
          <div className={styles.collective} data-simple-hide>
            <span className={styles.collectiveValue}>{formatTotal(collective)}</span>
            <span className={styles.collectiveLabel}>together</span>
          </div>
        </header>
      ) : null}

      <div className={cx(styles.scroll, hideHeader && styles.scrollFlush)}>
        <ul className={styles.grid} role="list">
          {ranked.map((entry) => (
            <PersonCard
              key={entry.member.userId}
              entry={entry}
              animate={!reduceMotion}
              onOpenProfile={onOpenProfile}
            />
          ))}
        </ul>

        {alone ? (
          <div className={styles.empty}>
            <Users size={22} strokeWidth={1.8} aria-hidden="true" />
            <p className={styles.emptyTitle}>It&apos;s just you for now</p>
            <p className={styles.emptyText} data-simple-text="secondary">Invite someone to study alongside you.</p>
            {emptyAction}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Reads the room from FocusPartyContext. */
export function ConnectedStudyRoomPeopleGrid(
  props: Pick<StudyRoomPeopleGridProps, "currentUserId" | "onOpenProfile" | "emptyAction" | "hideHeader" | "scenic" | "className">
) {
  // The grid ticks with its own shared clock; the session snapshot gives each member's state and base seconds.
  const { party, session } = useFocusParty({ subscribeClock: false });
  const timerViews = useMemo(() => sessionTimerViews(session), [session]);
  return (
    <StudyRoomPeopleGrid
      {...props}
      party={party}
      members={party?.members ?? []}
      timerViews={timerViews}
    />
  );
}
