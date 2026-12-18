// Pure ranking for the study room people grid (page 2 of the room screen).

import {
  deriveMemberTimer,
  normalizeFocusTimestamp,
  type FocusPartyMemberView,
  type FocusSessionView,
  type MemberTimerView,
} from "@/lib/focus-party-types";

/**
 * Per-member timer snapshots keyed by user id, from the session. The snapshots change only on timer events (start, pause, leave),
 * so room views read them instead of the per-second party clock and derive live seconds with their own `now`.
 */
export function sessionTimerViews(
  session: Pick<FocusSessionView, "members"> | null | undefined
): Record<number, MemberTimerView> {
  const views: Record<number, MemberTimerView> = {};
  for (const member of session?.members ?? []) views[member.userId] = member;
  return views;
}

export type RoomMemberState = "focusing" | "paused" | "idle" | "left";

export interface RankedRoomMember {
  member: FocusPartyMemberView;
  timer: MemberTimerView | null;
  /** Live total seconds studied in this session. */
  seconds: number;
  state: RoomMemberState;
  /** Sequential 1..n position. */
  rank: number;
  isCurrentUser: boolean;
}

export interface RankRoomOptions {
  includeLeft?: boolean;
}

const STATE_ORDER: Record<RoomMemberState, number> = { focusing: 0, paused: 1, idle: 2, left: 3 };

function stateOf(timer: MemberTimerView | null): RoomMemberState {
  if (!timer) return "idle";
  switch (timer.timerState) {
    case "FOCUSING":
      return timer.currentStartedAt ? "focusing" : "idle";
    case "PAUSED":
      return "paused";
    case "LEFT":
      return "left";
    default:
      return "idle";
  }
}

function joinedMs(member: FocusPartyMemberView): number {
  const iso = normalizeFocusTimestamp(member.joinedAt);
  return iso ? Date.parse(iso) : 0;
}

/**
 * Orders members by time studied. Sorting uses whole minutes so the grid does
 * not reshuffle every second; ties fall back to state, join time, then id.
 */
export function rankRoomMembers(
  members: readonly FocusPartyMemberView[],
  timerViews: Readonly<Record<number, MemberTimerView | undefined>>,
  nowMs: number,
  currentUserId?: number | null,
  options: RankRoomOptions = {}
): RankedRoomMember[] {
  const entries = members.map((member) => {
    const timer = timerViews[member.userId] ?? null;
    const state = stateOf(timer);
    const seconds = timer
      ? deriveMemberTimer(timer.accumulatedSeconds, timer.currentStartedAt, timer.timerState, nowMs).liveSeconds
      : 0;
    return { member, timer, seconds, state, joined: joinedMs(member) };
  });

  const visible = options.includeLeft ? entries : entries.filter((e) => e.state !== "left");

  visible.sort((a, b) => {
    const minuteDiff = Math.floor(b.seconds / 60) - Math.floor(a.seconds / 60);
    if (minuteDiff !== 0) return minuteDiff;
    const stateDiff = STATE_ORDER[a.state] - STATE_ORDER[b.state];
    if (stateDiff !== 0) return stateDiff;
    if (a.joined !== b.joined) return a.joined - b.joined;
    return a.member.userId - b.member.userId;
  });

  return visible.map((e, index) => ({
    member: e.member,
    timer: e.timer,
    seconds: e.seconds,
    state: e.state,
    rank: index + 1,
    isCurrentUser: currentUserId != null && e.member.userId === currentUserId,
  }));
}
