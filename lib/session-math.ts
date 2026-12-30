// ============================================================
// Session Duration & Reward Math — SINGLE SOURCE OF TRUTH
// ============================================================
// Mirrors the SQL in public.complete_study_session (migration
// 20260823020000_fix_session_duration_inflation) so client
// clamping, delta accounting, and canonical reward parity are
// verifiable in unit tests.
//
// Invariants:
//  - N seconds of active focus record as exactly N seconds.
//  - Lifetime totals advance only by DELTA since last credit.
//  - XP    = FLOOR(5 × minutes × sessionMultiplier)
//  - Sylph = MAX(5, FLOOR(0.5 × minutes × streakMultiplier))
// ============================================================

import { MAX_SESSION_FOCUS_SECONDS } from "./timer-engine";

/** Server-side grace window added on top of wall-clock elapsed time. */
export const SESSION_GRACE_SECONDS = 60;

/**
 * Maximum age (in seconds) of an open StudySession before it is treated as a
 * stale/zombie row for public/social "Studying now" indicators. Matches the
 * canonical 12-hour single-session ceiling (`MAX_SESSION_FOCUS_SECONDS`).
 */
export const MAX_LIVE_STUDY_PRESENCE_SECONDS = MAX_SESSION_FOCUS_SECONDS;

export interface StoredStudyTime {
  durationSeconds?: number | null;
  durationMinutes?: number | null;
  executionState?: string | null;
  startedAt: Date | string;
  endedAt?: Date | string | null;
  runningSince?: Date | string | null;
}

/** Accepted time only. Wall-clock age includes pauses/breaks and is not study. */
export function storedStudySeconds(session: StoredStudyTime): number {
  const seconds = session.executionState != null ? session.durationSeconds ?? 0
    : session.durationSeconds || (session.durationMinutes ?? 0) * 60;
  return Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
}

/** New timers have an explicit state; retain the existing legacy zombie guard. */
export function studySessionIsRunning(session: StoredStudyTime, now = Date.now()): boolean {
  if (session.executionState != null) return session.executionState === "RUNNING";
  if (session.endedAt) return false;
  const elapsed = (now - new Date(session.startedAt).getTime()) / 1000;
  return elapsed >= 0 && (elapsed <= 180 || storedStudySeconds(session) > 0 && elapsed <= 12 * 3600);
}

/**
 * Whether an open StudySession should appear as "Studying now" to OTHER users
 * (friends list, study servers, public profiles). Caps both V2 (`RUNNING`) and
 * legacy rows at 12 hours (`MAX_LIVE_STUDY_PRESENCE_SECONDS`) so a glitched or
 * abandoned session can never display 38+ hours to friends.
 */
export function studySessionIsPubliclyLive(session: StoredStudyTime, now = Date.now()): boolean {
  if (session.endedAt) return false;
  const startedMs = new Date(session.startedAt).getTime();
  if (!Number.isFinite(startedMs)) return false;
  const elapsedSinceStart = (now - startedMs) / 1000;
  if (elapsedSinceStart < 0 || elapsedSinceStart > MAX_LIVE_STUDY_PRESENCE_SECONDS) return false;
  if (session.executionState != null) {
    if (session.executionState !== "RUNNING") return false;
    if (session.runningSince != null) {
      const runningMs = new Date(session.runningSince).getTime();
      if (Number.isFinite(runningMs)) {
        const runningElapsed = (now - runningMs) / 1000;
        if (runningElapsed < 0 || runningElapsed > MAX_LIVE_STUDY_PRESENCE_SECONDS) return false;
      }
    }
    return true;
  }
  return elapsedSinceStart <= 180 || storedStudySeconds(session) > 0;
}

/**
 * Clamps client-derived live elapsed time for a friend's active session to the
 * 12-hour maximum single-session ceiling as defense-in-depth.
 */
export function clampLiveSessionElapsedSeconds(startedAt: string | Date, nowMs: number = Date.now()): number {
  const startedMs = startedAt instanceof Date ? startedAt.getTime() : new Date(startedAt).getTime();
  if (!Number.isFinite(startedMs)) return 0;
  return Math.min(MAX_LIVE_STUDY_PRESENCE_SECONDS, Math.max(0, Math.floor((nowMs - startedMs) / 1000)));
}

/**
 * Single source of truth for displaying a friend's live study seconds across
 * Social stages (YourPeopleStage, ContextualSidePanel, MobileSocialHub).
 */
export function deriveLiveFriendStudySeconds(
  friend: {
    isStudying?: boolean;
    activeSessionStartedAt?: string | null;
    completedTodaySeconds?: number;
    todaySeconds: number;
  },
  nowMs: number
): number {
  if (friend.isStudying && friend.activeSessionStartedAt) {
    return (
      (friend.completedTodaySeconds ?? friend.todaySeconds) +
      clampLiveSessionElapsedSeconds(friend.activeSessionStartedAt, nowMs)
    );
  }
  return friend.todaySeconds;
}

export interface OwnerSessionRecord extends StoredStudyTime {
  id: number;
  subjectId: number | null;
  questId: number | null;
  executionContext?: unknown;
  subject?: { name: string } | null;
}

export interface OwnerSessionSummary {
  completedTodaySeconds: number;
  todayStudySeconds: number;
  todayStudyMinutes: number;
  activeSessionStartedAt: string | null;
  activeSessionState: "RUNNING" | "PAUSED" | null;
  activeSessionRunningSince: string | null;
  activeSessionId: number | null;
  activeSessionSubjectId: number | null;
  activeSessionSubjectName: string | null;
  activeSessionQuestId: number | null;
  activeSessionStudySeconds: number;
}

/**
 * Summarizes an authenticated owner's today + open StudySession rows into
 * daily totals and active-session metadata. Prior-day open sessions (e.g. a
 * 38-hour zombie timer) are excluded from today's totals while still surfacing
 * in the active-session fields so the owner can see and end them.
 */
export function summarizeOwnerStudySessions(
  sessions: readonly OwnerSessionRecord[],
  todayDate?: string
): OwnerSessionSummary {
  let completedTodaySeconds = 0;
  let todayStudySeconds = 0;
  let activeSessionStartedAt: string | null = null;
  let runningRow: OwnerSessionRecord | undefined;
  let pausedRow: OwnerSessionRecord | undefined;

  for (const s of sessions) {
    const ctx = s.executionContext as { actualCivilDate?: string } | null | undefined;
    const belongsToToday = !todayDate || !ctx?.actualCivilDate || ctx.actualCivilDate === todayDate;
    if (belongsToToday) {
      const seconds = storedStudySeconds(s);
      todayStudySeconds += seconds;
      if (s.endedAt || s.executionState === "ENDED") completedTodaySeconds += seconds;
    }

    const isRunning = studySessionIsRunning(s);
    if (isRunning) {
      if (!runningRow) runningRow = s;
      if (!activeSessionStartedAt) activeSessionStartedAt = new Date(s.startedAt).toISOString();
    } else if (!pausedRow && s.executionState === "PAUSED" && !s.endedAt) {
      pausedRow = s;
    }
  }

  const activeTime = runningRow ?? pausedRow;
  const activeSessionState: "RUNNING" | "PAUSED" | null = runningRow
    ? "RUNNING"
    : pausedRow
      ? "PAUSED"
      : null;
  const activeSessionRunningSince = activeTime?.runningSince
    ? new Date(activeTime.runningSince).toISOString()
    : activeSessionStartedAt;

  return {
    completedTodaySeconds,
    todayStudySeconds,
    todayStudyMinutes: Math.floor(todayStudySeconds / 60),
    activeSessionStartedAt,
    activeSessionState,
    activeSessionRunningSince,
    activeSessionId: activeTime?.id ?? null,
    activeSessionSubjectId: activeTime?.subjectId ?? null,
    activeSessionSubjectName: activeTime?.subject?.name ?? null,
    activeSessionQuestId: activeTime?.questId ?? null,
    activeSessionStudySeconds: activeTime?.durationSeconds ?? 0,
  };
}

/**
 * Server-side timestamp clamping: the claimed duration can never exceed
 * (now - startedAt) plus a small grace window. Prevents client spoofing
 * and unit-mismatch inflation (seconds passed as minutes, etc.).
 */
export function clampSessionSeconds(
  claimedSeconds: number,
  startedAtMs: number,
  serverNowMs: number = Date.now()
): number {
  if (!Number.isFinite(claimedSeconds)) return 0;
  if (!Number.isFinite(startedAtMs)) return Math.max(0, Math.floor(claimedSeconds));
  const claimed = Math.max(0, Math.floor(claimedSeconds));
  const elapsed = Math.max(0, Math.floor((serverNowMs - startedAtMs) / 1000));
  return Math.min(claimed, elapsed + SESSION_GRACE_SECONDS);
}

/**
 * Clamp a claimed break amount. Invariant: focus + break can never exceed the
 * wall-clock session window (+ grace), so a spoofed "20h break" on a 5h
 * session with 3h of focus is capped at ~2h. Break time is informational
 * only (never rewarded), but it still has to stay honest for the logs.
 */
export function clampSessionBreakSeconds(
  claimedBreakSeconds: number,
  startedAtMs: number,
  focusSeconds: number,
  serverNowMs: number = Date.now()
): number {
  if (!Number.isFinite(claimedBreakSeconds)) return 0;
  const claimed = Math.max(0, Math.floor(claimedBreakSeconds));
  if (!Number.isFinite(startedAtMs)) return claimed;
  const elapsed = Math.max(0, Math.floor((serverNowMs - startedAtMs) / 1000));
  const wallBudget = Math.max(
    0,
    elapsed + SESSION_GRACE_SECONDS - Math.max(0, Math.floor(focusSeconds || 0))
  );
  return Math.min(claimed, wallBudget);
}

/**
 * Exact delta of newly-credited seconds since the previous credit.
 * Repeated cumulative flushes (180, 360, 540, ... 10800) therefore
 * credit exactly 10800 seconds in total.
 */
export function sessionDeltaSeconds(previousSeconds: number, newSeconds: number): number {
  return Math.max(0, Math.floor(newSeconds || 0) - Math.floor(previousSeconds || 0));
}

/** Long-session xpMultiplier (canonical ladder). */
export function sessionMultiplierForSeconds(seconds: number): number {
  const minutes = seconds / 60;
  if (minutes >= 120) return 1.3;
  if (minutes >= 60) return 1.2;
  if (minutes >= 30) return 1.1;
  return 1.0;
}

/** Weekly-streak sylphMultiplier (canonical ladder, capped at 1.5x). */
export function streakMultiplierForWeeks(streakWeeks: number): number {
  if (streakWeeks >= 8) return 1.5;
  if (streakWeeks >= 4) return 1.3;
  if (streakWeeks >= 2) return 1.15;
  if (streakWeeks >= 1) return 1.05;
  return 1.0;
}

export interface SessionReward {
  xp: number;
  sylph: number;
  minutes: number;
  sessionMultiplier: number;
  streakMultiplier: number;
}

/**
 * Canonical session payout for a FULL session duration:
 *   XP    = FLOOR(5 × minutes × sessionMultiplier)
 *   Sylph = MAX(5, FLOOR(0.5 × minutes × streakMultiplier))
 * Sessions under 60 seconds award nothing.
 */
export function canonicalSessionRewards(seconds: number, streakWeeks: number = 0): SessionReward {
  const sec = Math.max(0, Math.floor(seconds));
  const minutes = sec / 60;
  const sessionMultiplier = sessionMultiplierForSeconds(sec);
  const streakMultiplier = streakMultiplierForWeeks(streakWeeks);

  if (sec < 60) {
    return { xp: 0, sylph: 0, minutes, sessionMultiplier, streakMultiplier };
  }

  const xp = Math.floor(5 * minutes * sessionMultiplier);
  const sylph = Math.max(5, Math.floor(0.5 * minutes * streakMultiplier));

  return { xp, sylph, minutes, sessionMultiplier, streakMultiplier };
}
