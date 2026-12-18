"use client";

// A read-only window on the one study session. DESIGN DECISION: it is a MIRROR and never a timer writer.
//  - Read path: the epoch snapshot FocusScreen persists in localStorage (`runningTimerState_<subject>_<quest>_<userId>`, v2), re-read on
//    the `storage` event, on the "sylf-timer-sync" BroadcastChannel, on visibility return and every few ticks. Time is always derived
//    with `deriveTimer(snapshot, now)` from lib/timer-engine, never accumulated, so it cannot drift or disagree with Focus.
//  - Command path: none. Pause/resume/end live inside FocusScreen behind single-writer tab leadership (`useTimerLeadership`) and the
//    journal; no global control exists, and a second writer would break the leader invariant. So the window links to /focus
//    (with the session's subject, when known) and never creates, patches or settles a session.
//  - Ticks: a plain 1s interval, active only while the tool is seen (active/visible). Background lifecycle stops it entirely.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useOptionalUser } from "@/app/components/AuthProvider";
import { readCachedJSON } from "@/lib/client-data-cache";
import { deriveTimer, isBreakPhase, type TimerPhase, type TimerSnapshot } from "@/lib/timer-engine";
import { getTimerSync } from "@/lib/timer-sync";
import { isSeen, type ToolProps } from "./contract";
import styles from "./TimerTool.module.css";

const KEY_PREFIX = "runningTimerState_";
const RING_RADIUS = 52;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const REREAD_EVERY_TICKS = 5;
const PHASES: readonly TimerPhase[] = ["focus", "short-break", "long-break", "rest", "done"];

interface MirroredSession {
  snapshot: TimerSnapshot;
  subjectId: string | null;
  questId: string | null;
  sessionId: number | null;
  key: string;
}

/** Newest persisted v2 session of this user, or null. Pure read: never writes storage and never touches the network. */
export function readPersistedSession(userId: number): MirroredSession | null {
  let best: (MirroredSession & { ts: number }) | null = null;
  try {
    const suffix = `_${userId}`;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(KEY_PREFIX) || !key.endsWith(suffix)) continue;
      const parsed = JSON.parse(localStorage.getItem(key) ?? "null");
      if (!parsed || parsed.v !== 2 || typeof parsed.focusMs !== "number") continue;
      if (parsed.ownerId && parsed.ownerId !== userId) continue;
      if (!PHASES.includes(parsed.phase) || parsed.phase === "done") continue;
      if (parsed.journalKey && getTimerSync(userId).journal(parsed.journalKey)?.endedAt) continue;
      const [subjectId, questId] = key.slice(KEY_PREFIX.length, key.length - suffix.length).split("_");
      const ts = typeof parsed.timestamp === "number" ? parsed.timestamp : 0;
      if (best && best.ts >= ts) continue;
      best = {
        ts, key, subjectId: subjectId && subjectId !== "general" ? subjectId : null, questId: questId && questId !== "none" ? questId : null,
        sessionId: typeof parsed.sessionId === "number" ? parsed.sessionId : null,
        snapshot: {
          v: 2, focusMs: Math.max(0, parsed.focusMs), breakMs: Math.max(0, Number(parsed.breakMs) || 0),
          runningSinceMs: parsed.isPaused ? null : typeof parsed.runningSinceMs === "number" ? parsed.runningSinceMs : null,
          isPaused: parsed.isPaused === true, phase: parsed.phase,
          remainingMs: typeof parsed.remainingMs === "number" ? parsed.remainingMs : null, timestamp: ts,
        },
      };
    }
  } catch { /* unreadable storage reads as no session */ }
  return best;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

const PHASE_LABEL: Record<TimerPhase, string> = { focus: "Focus", "short-break": "Short break", "long-break": "Long break", rest: "Rest", done: "Done" };

function subjectName(subjectId: string | null): string | null {
  if (!subjectId) return null;
  const list = readCachedJSON<Array<{ id: number; name: string }>>("/api/subjects", { staleMs: 86_400_000 });
  return list?.find((subject) => String(subject.id) === subjectId)?.name ?? null;
}

export default function TimerTool({ lifecycle }: ToolProps) {
  const user = useOptionalUser();
  const userId = user?.id ?? null;
  const seen = isSeen(lifecycle);
  const [session, setSession] = useState<MirroredSession | null>(() => (userId === null || typeof window === "undefined" ? null : readPersistedSession(userId)));
  const [prevUser, setPrevUser] = useState(userId);
  if (prevUser !== userId) { setPrevUser(userId); setSession(userId === null ? null : readPersistedSession(userId)); }
  const [now, setNow] = useState(() => Date.now());
  const [peak, setPeak] = useState<{ id: string; ms: number }>({ id: "", ms: 0 });

  const reread = useCallback(() => setSession(userId === null ? null : readPersistedSession(userId)), [userId]);

  useEffect(() => {
    if (!seen) return;
    // Coming into view re-syncs the clock and the mirrored session from storage, an external system.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    reread();
    let ticks = 0;
    const timer = setInterval(() => {
      setNow(Date.now());
      ticks += 1;
      if (ticks % REREAD_EVERY_TICKS === 0) reread();
    }, 1000);
    const onStorage = (event: StorageEvent) => { if (!event.key || event.key.startsWith(KEY_PREFIX)) reread(); };
    const onVisible = () => { if (document.visibilityState === "visible") { setNow(Date.now()); reread(); } };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("sylf-timer-sync") : null;
    if (channel) channel.onmessage = reread;
    return () => {
      clearInterval(timer);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
      channel?.close();
    };
  }, [seen, reread]);

  const derivedNow = session ? deriveTimer(session.snapshot, now) : null;
  const peakId = session && derivedNow && derivedNow.remainingSec !== null ? `${session.key}:${session.snapshot.phase}` : null;
  const remainingNow = Math.max(0, derivedNow?.remainingRawMs ?? 0);
  if (peakId && (peak.id !== peakId || remainingNow > peak.ms)) setPeak({ id: peakId, ms: remainingNow });
  const peakMs = peakId && peak.id === peakId ? Math.max(peak.ms, remainingNow) : remainingNow;

  const view = useMemo(() => {
    if (!session) return null;
    const derived = deriveTimer(session.snapshot, now);
    const phase = session.snapshot.phase;
    const onBreak = isBreakPhase(phase);
    const counting = derived.remainingSec !== null;
    const seconds = counting ? derived.remainingSec! : onBreak ? derived.breakSec : derived.focusSec;
    let fraction: number;
    if (counting) {
      const remainingMs = Math.max(0, derived.remainingRawMs ?? 0);
      fraction = peakMs > 0 ? remainingMs / peakMs : 0;
    } else {
      fraction = (seconds % 60) / 60;
    }
    return { derived, phase, onBreak, seconds, fraction, paused: !derived.running };
  }, [session, now, peakMs]);

  if (!user) {
    return (
      <div className={styles.root} data-testid="timer-tool">
        <p className={styles.hint}>Sign in to see your study session.</p>
      </div>
    );
  }

  if (!session || !view) {
    return (
      <div className={styles.root} data-testid="timer-tool" data-state="idle">
        <span className={styles.readout} aria-label="No session running">00:00</span>
        <span className={styles.state}>No session</span>
        <p className={styles.hint}>Pick a subject and begin a focus session. The clock appears here and stays in step with Focus.</p>
        <div className={styles.actions}>
          <Link href="/focus" className={`${styles.button} ${styles.primary}`}>Start a focus session</Link>
          <Link href="/timer" className={styles.button}>Choose subject</Link>
        </div>
      </div>
    );
  }

  const name = subjectName(session.subjectId);
  const focusHref = session.subjectId
    ? `/focus?subjectId=${encodeURIComponent(session.subjectId)}${name ? `&subjectName=${encodeURIComponent(name)}` : ""}${session.questId ? `&questId=${encodeURIComponent(session.questId)}` : ""}`
    : "/focus";
  const tone = view.paused ? styles.arcPaused : view.onBreak ? styles.arcBreak : "";
  const dotTone = view.paused ? styles.dotPaused : view.onBreak ? styles.dotBreak : "";
  return (
    <div className={styles.root} data-testid="timer-tool" data-state={view.paused ? "paused" : view.onBreak ? "break" : "focus"}>
      <div className={styles.ringWrap}>
        <svg className={styles.ring} viewBox="0 0 120 120" aria-hidden="true">
          <circle className={styles.track} cx="60" cy="60" r={RING_RADIUS} />
          <circle className={`${styles.arc} ${tone}`} cx="60" cy="60" r={RING_RADIUS} strokeDasharray={RING_LENGTH} strokeDashoffset={RING_LENGTH * (1 - Math.min(1, Math.max(0, view.fraction)))} />
        </svg>
        <span className={styles.readout} role="timer" aria-label={`${PHASE_LABEL[view.phase]} time`} data-testid="timer-readout">{formatClock(view.seconds)}</span>
      </div>
      <span className={styles.state}><span className={`${styles.dot} ${dotTone}`} aria-hidden="true" />{PHASE_LABEL[view.phase]}{view.paused ? " · Paused" : ""}</span>
      <span className={styles.subject}>{name ?? (session.subjectId ? "Study session" : "Focus session")}</span>
      <span className={styles.meta}>Focus {formatClock(view.derived.focusSec)} · Break {formatClock(view.derived.breakSec)}</span>
      <div className={styles.actions}>
        <Link href={focusHref} className={`${styles.button} ${styles.primary}`}>Open focus</Link>
      </div>
      <p className={styles.hint}>Pause and finish from Focus, so one tab keeps the time.</p>
    </div>
  );
}
