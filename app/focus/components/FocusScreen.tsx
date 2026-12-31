/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, react-hooks/purity */
"use client";

import { useEffect, useState, useRef, useCallback, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/app/components/AuthProvider";
import { motion, AnimatePresence } from "framer-motion";
import { FocusToolsProvider } from "./FocusToolsContext";
import { useSuperSimple } from "@/app/components/super-simple";
import FocusToolsDock from "./FocusToolsDock";
import FocusToolWindow from "./FocusToolWindow";
import InvisibleSylvie from "./sylvie/InvisibleSylvie";
import { useFocusEyeComfort } from "../hooks/useFocusEyeComfort";
import { isStudyModeId, modeNext, modeStart, onDemandBreak, takesBreaksOnDemand, type ModeSettings, type StudyModeId } from "@/lib/timer-modes";
import { useScreenWakeLock } from "../hooks/useScreenWakeLock";
import { applyFocusLowPowerAttribute, useFocusLowPower } from "@/lib/focus-low-power";
import { useTimerLeadership } from "../hooks/useTimerLeadership";
import { SESSION_ENDED_EVENT, SESSION_SUMMARY_KEY } from "@/app/components/SessionEndToast";
import { useFocusBackground } from "../hooks/useFocusBackground";
import { reconcileSessionSnapshot, type SessionActionV2 } from "@/lib/planner/v2/session-client";
import { apiFetch, fetchWithTimeout } from "@/lib/api-transport";
import { TimezoneService } from "@/lib/timezone-service";
import { getTimerSync, TIMER_SYNC_EVENT, type TimerJournal } from "@/lib/timer-sync";
import { LOCAL_TIMER_CHANGED_EVENT, TIMER_FORCE_ENDED_EVENT } from "@/lib/active-study-session";
import { FocusDesk } from "@/app/components/world/FocusDesk";
import { DeskPet } from "@/app/components/world/DeskPet";
import { FocusBackgroundRenderer } from "./FocusBackgroundRenderer";
import FocusBackgroundPicker from "./FocusBackgroundPicker";
import { FocusTimerLayoutRouter } from "./FocusTimerLayoutRouter";
import type { FocusTimerLayoutProps } from "./FocusTimerLayoutProps";
import {
  FocusRoomShellContext,
  useFocusRoomShell,
  type SharedFocusBackgroundState,
} from "./FocusSessionBar";
import {
  DEFAULT_FOCUS_TIMER_CUSTOMIZATION,
  resolveTimerPlacement,
  withFreePosition,
  type TimerDragPoint,
  type TimerDragSlot,
  type TimerDragSurface,
} from "@/lib/focus-timer-customization";
import { detectBackdropViewport } from "@/lib/focus-background-types";
import {
  FocusClockProvider,
  createFocusClockStore,
  type FocusClockStore,
} from "./FocusClockContext";
import * as AcousticsContextModule from "@/app/components/AcousticsContext";
import type { FocusScreenProps, FocusTimerBridgeEvent } from "../focus-screen-contract";

const { AcousticsProvider } = AcousticsContextModule;
let resolvedUseAcoustics: (() => { playChime?: (chimeId?: string) => void }) | null = null;
try {
  if (
    "useAcoustics" in AcousticsContextModule &&
    typeof AcousticsContextModule.useAcoustics === "function"
  ) {
    resolvedUseAcoustics = AcousticsContextModule.useAcoustics;
  }
} catch {
  resolvedUseAcoustics = null;
}
const useAcousticsHook = resolvedUseAcoustics ?? (() => ({ playChime: undefined }));
import {
  createInitialSnapshot,
  deriveTimer,
  pauseSnapshot,
  resumeSnapshot,
  setCountdownSnapshot,
  transitionSnapshot,
  legacyCacheToSnapshot,
  type TimerSnapshot,
  type TimerPhase,
} from "@/lib/timer-engine";

/* ─── Types ────────────────────────────────────────────────── */

interface ModeConfig {
  id: string;
  name: string;
  isActive?: boolean;
  settings: { key: string; value: boolean | number | string }[];
}

/** Reasons the timer can be paused (drives the paused indicator copy). */
type PauseReason = "manual" | "break-over";

const VALID_PHASES = ["focus", "short-break", "long-break", "rest", "done"];

const modeSettingsOf = (mode: ModeConfig): ModeSettings => Object.fromEntries(mode.settings.map((setting) => [setting.key, setting.value]));

function getSetting(mode: ModeConfig, key: string, fallback: number | boolean | string = 0): number | boolean | string {
  const found = mode.settings.find((s) => s.key === key);
  return found ? found.value : fallback;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

/** The end of a session as the host draws it. */
function EndedSurface({ render, onLeave }: { render: NonNullable<FocusScreenProps["renderEnded"]>; onLeave: () => void }) {
  return <>{render(onLeave)}</>;
}

/** The timer as the host draws it, or the Focus layout. */
function TimerSurface({ render, ...props }: FocusTimerLayoutProps & { render?: FocusScreenProps["renderTimer"] }) {
  return render ? <>{render(props)}</> : <FocusTimerLayoutRouter {...props} />;
}

/* ─── FocusContent ─────────────────────────────────────────── */

function FocusContent({
  variant = "solo",
  embedded = false,
  roomOverlay,
  onTimerEvent,
  endRedirect,
  target,
  renderTimer,
  renderEnded,
  onEnded,
  pauseHandleRef,
  onReset,
  focusBg,
}: FocusScreenProps & { onReset?: () => void; focusBg: SharedFocusBackgroundState }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, mutateUser } = useAuth();
  const roomShell = useFocusRoomShell();
  const isRoomVariant = variant === "room" || roomShell.isRoom;
  const suppressBackground = Boolean(roomShell.suppressBackground);
  // Embedded in a study room the page never leaves for /timer, so there is nothing to prefetch.
  useEffect(() => { if (!embedded) router.prefetch?.("/timer"); }, [router, embedded]);

  const { playChime: playAcousticsChime } = useAcousticsHook();

  // Eye-Comfort Dimming (Light Mode only) — zero-IOPS client state
  const { isDimActive, isLightMode, toggleDim } = useFocusEyeComfort();

  // Keep the screen awake during the study session (Web Screen Wake Lock)
  const keepAwake = useScreenWakeLock();
  // Low power: while this page is open, decorative loops stop (see `[data-focus-low-power]` in globals.css) and the
  // sound visualizers stop sampling every frame, so between the clock's ticks the page can idle.
  const lowPower = useFocusLowPower();
  useEffect(() => applyFocusLowPowerAttribute(lowPower), [lowPower]);

  // The person's Focus timer layout from System Hub → Backdrops.
  const customization = focusBg.timerCustomization ?? DEFAULT_FOCUS_TIMER_CUSTOMIZATION;
  const surfaceSettings = isRoomVariant ? customization.room : customization.solo;
  const currentViewport = focusBg.currentViewport ?? detectBackdropViewport();
  const dragSurface: TimerDragSurface = isRoomVariant ? "study-room" : "solo";
  const dragSlot: TimerDragSlot = `${dragSurface}:${currentViewport}`;
  const savedDragPosition = customization.freePositions?.[dragSlot] ?? null;
  const updateFocusTimerCustomization = focusBg.updateTimerCustomization;
  const handleSaveDragPosition = useCallback(
    (point: TimerDragPoint | null) => {
      updateFocusTimerCustomization?.((current) => withFreePosition(current, dragSlot, point));
    },
    [updateFocusTimerCustomization, dragSlot]
  );
  const timerDragConfig = useMemo(
    () => ({
      surface: dragSurface,
      viewport: currentViewport,
      savedPosition: savedDragPosition,
      onSavePosition: handleSaveDragPosition,
    }),
    [dragSurface, currentViewport, savedDragPosition, handleSaveDragPosition]
  );

  const soloPlacement = useMemo(
    () =>
      resolveTimerPlacement(surfaceSettings, {
        layoutKey: focusBg.layoutKey,
        position: focusBg.activeBackground?.timerPosition,
        focalX: focusBg.activeBackground?.focalX,
      }),
    [surfaceSettings, focusBg.layoutKey, focusBg.activeBackground]
  );
  const soloTimerPlacement = useMemo(
    () => ({
      align: soloPlacement.align,
      height: soloPlacement.height,
      size: soloPlacement.size,
      density: soloPlacement.density,
    }),
    [soloPlacement]
  );

  const subjectId = target ? target.subjectId : searchParams.get("subjectId");
  const subjectName = (target ? target.subjectName : searchParams.get("subjectName")) || "Focus Session";
  const questId = target ? target.questId : searchParams.get("questId");

  const roomStoragePrefix = isRoomVariant ? `room_${roomShell.roomId ?? "active"}_` : "";
  const legacyCacheKey = `runningTimerState_${roomStoragePrefix}${subjectId || "general"}_${questId || "none"}`;
  const cacheKey = `${legacyCacheKey}_${user?.id}`;
  const timerKey = `runningTimerSeconds_${roomStoragePrefix}${subjectId || "general"}_${questId || "none"}_${user?.id}`;

  // Single-writer tab leadership: only the PRIMARY tab creates sessions and
  // flushes; mirror tabs display the synced epoch state read-only. Explicit
  // user actions take over leadership first. The server (adopt-POST + row
  // locks + delta accounting + monotonic durations) is the final authority.
  const { isPrimary, isPrimaryRef, isMirror, acquireLeadership, releaseLeadership } =
    useTimerLeadership(cacheKey);

  // Timer state (displayed values are always DERIVED from the epoch snapshot;
  // 1 Hz ticks live in clockStore so FocusContent never re-renders at 1 Hz!)
  const [clockStore] = useState<FocusClockStore>(() =>
    createFocusClockStore({
      elapsedSeconds: 0,
      breakSeconds: 0,
      remainingSeconds: null,
      todayElapsedSeconds: 0,
    })
  );
  const [countdownSeed, setCountdownSeed] = useState<number | null>(null); // non-null = countdown mode
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [isEnding, setIsEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pauseReason, setPauseReason] = useState<PauseReason>("manual");
  const [isTabHidden, setIsTabHidden] = useState<boolean>(() =>
    typeof document !== "undefined" ? document.hidden : false
  );

  // Daily totals
  const [initialSubjectSeconds, setInitialSubjectSeconds] = useState(0);
  const [initialTotalSeconds, setInitialTotalSeconds] = useState(0);
  const [attributedDay, setAttributedDay] = useState(() => TimezoneService.getUserLocalDate(user?.timezone ?? "UTC"));

  // Mode-specific state
  const [activeMode, setActiveMode] = useState<ModeConfig | null>(null);
  const [phase, setPhase] = useState<TimerPhase>("focus");
  const [currentSession, setCurrentSession] = useState(1);
  const [totalSessions, setTotalSessions] = useState(1);
  const [phaseLabel, setPhaseLabel] = useState("FOCUS");
  const [questData, setQuestData] = useState<any>(null);
  const [showQuestPopup, setShowQuestPopup] = useState(false);
  // Flowtime mode: stretch-break nudge banner
  const [flowNudge, setFlowNudge] = useState(false);

  const questPopupTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // ─── Epoch-anchored engine state (single source of truth) ───
  // elapsed/break/countdown are DERIVED from these wall-clock anchors on
  // every tick, on visibility changes, and on restore — never accumulated
  // by tick counters. Backgrounded tabs, throttled intervals, and sleep/
  // wake gaps are therefore credited exactly.
  const snapRef = useRef<TimerSnapshot>(createInitialSnapshot(Date.now()));
  const lastPersistRef = useRef(0);
  const lastCheckpointRef = useRef(0);
  const sessionStartPendingRef = useRef(false);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const lastRemoteTsRef = useRef(0);

  // ─── Study-room bridge + end-of-session destination ───
  // Only the primary (leader) tab reports timer transitions; mirror tabs stay silent.
  // Each transition fires once: the effect below diffs against the previous state.
  const timerEventRef = useRef(onTimerEvent);
  const bridgePrevRef = useRef<{ kind: "focus" | "break" | "done"; paused: boolean } | null>(null);
  const bridgeStartedRef = useRef(false);
  const bridgeEndedRef = useRef(false);
  // Only the tab that ended the session reports `end`; mirror tabs must not.
  const endedLocallyRef = useRef(false);
  const emitTimerEvent = useCallback((type: FocusTimerBridgeEvent["type"], kind: "focus" | "break" | "done") => {
    const callback = timerEventRef.current;
    if (!callback) return;
    try {
      const d = deriveTimer(snapRef.current, Date.now());
      callback({
        type,
        phase: kind === "focus" ? "focus" : "break",
        isPaused: snapRef.current.isPaused,
        focusSeconds: Math.max(0, Math.floor(d.focusSec)),
      });
    } catch {
      /* The room mirror must never interfere with the timer. */
    }
  }, []);
  const notifyTimerEnd = useCallback(() => {
    if (bridgeEndedRef.current || !endedLocallyRef.current) return;
    bridgeEndedRef.current = true;
    emitTimerEvent("end", "done");
  }, [emitTimerEvent]);
  // undefined → "/timer" (the solo default); a string → that path; null → stay and reset to the ready state.
  const leaveAfterEndRef = useRef<() => void>(() => {});
  useEffect(() => {
    leaveAfterEndRef.current = () => {
      notifyTimerEnd();
      if (onEnded) onEnded();
      else if (endRedirect === undefined) router.replace("/timer");
      else if (endRedirect === null) onReset?.();
      else router.replace(endRedirect);
    };
  });
  const leaveAfterEnd = useCallback(() => leaveAfterEndRef.current(), []);
  useEffect(() => { timerEventRef.current = onTimerEvent; });

  // Stale State Closure Protection Refs (async flush paths read these)
  const elapsedSecondsRef = useRef<number>(0);
  const breakSecondsRef = useRef<number>(0);
  const sessionIdRef = useRef<number | null>(null);
  const journalRef = useRef<TimerJournal | null>(null);
  const endingRef = useRef(false);
  const startedAtRef = useRef(new Date().toISOString());
  const lastSyncedSecondsRef = useRef<number>(0);
  const lastSyncedBreakSecondsRef = useRef<number>(0);

  const isPausedRef = useRef<boolean>(false);
  const phaseRef = useRef<TimerPhase>("focus");
  const phaseLabelRef = useRef<string>("FOCUS");
  const remainingSecondsRef = useRef<number | null>(null);
  const currentSessionRef = useRef<number>(1);
  const totalSessionsRef = useRef<number>(1);
  // True when a persisted running timer state was restored — the
  // mode-initializer must not clobber the restored phase.
  const restoredStateRef = useRef<boolean>(false);
  const modeInitializedRef = useRef(false);

  // Set inside the timer tick (no side effects allowed there) and consumed
  // outside React render so the 3-minute auto-save fires exactly once.
  const autoFlushDueRef = useRef<boolean>(false);
  const flowNudgeLastSecRef = useRef<number>(-1);
  const flowNudgeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attributedDayRef = useRef(attributedDay);
  const userTimezoneRef = useRef(user?.timezone ?? "UTC");
  // Live mirrors for the tick callback (never stale).
  const questDataRef = useRef<any>(null);
  const activeModeRef = useRef<ModeConfig | null>(null);
  const tickRef = useRef<() => void>(() => {});
  const transitionPhaseRef = useRef<(forEnd?: boolean) => void>(() => {});
  const flushSessionProgressRef = useRef<
    (isFinal?: boolean, completeQuest?: boolean, action?: SessionActionV2) => Promise<boolean>
  >(async () => false);

  // Keep refs in sync with React state
  useEffect(() => {
    attributedDayRef.current = attributedDay;
  }, [attributedDay]);

  useEffect(() => {
    userTimezoneRef.current = user?.timezone ?? "UTC";
  }, [user?.timezone]);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    phaseLabelRef.current = phaseLabel;
  }, [phaseLabel]);

  useEffect(() => {
    currentSessionRef.current = currentSession;
  }, [currentSession]);

  useEffect(() => {
    totalSessionsRef.current = totalSessions;
  }, [totalSessions]);

  useEffect(() => {
    questDataRef.current = questData;
  }, [questData]);

  useEffect(() => {
    activeModeRef.current = activeMode;
  }, [activeMode]);

  useEffect(() => {
    return () => {
      if (questPopupTimeoutRef.current) clearTimeout(questPopupTimeoutRef.current);
      if (flowNudgeTimeoutRef.current) clearTimeout(flowNudgeTimeoutRef.current);
    };
  }, []);

  const publishClockSnapshot = useCallback(
    (
      focusSec: number,
      breakSec: number,
      remainingSec: number | null,
      dayOverride?: string
    ) => {
      elapsedSecondsRef.current = focusSec;
      breakSecondsRef.current = breakSec;
      remainingSecondsRef.current = remainingSec;
      const day = dayOverride ?? attributedDayRef.current;
      const todayElapsedSeconds =
        !day || day === TimezoneService.getUserLocalDate(userTimezoneRef.current)
          ? focusSec
          : 0;
      clockStore.setSnapshot({
        elapsedSeconds: focusSec,
        breakSeconds: breakSec,
        remainingSeconds: remainingSec,
        todayElapsedSeconds,
      });
    },
    [clockStore]
  );

  // ─── Load Mode Config & Cached Timer State ────────
  useEffect(() => {
    try {
      const saved = localStorage.getItem("study_mode_config");
      if (saved) {
        const parsed = JSON.parse(saved);
        const active = parsed.modes?.find((m: ModeConfig) => m.isActive);
        if (active) {
          setActiveMode(active);
        }
      }
    } catch { /* default to pomodoro/freeflow */ }

    setActiveMode(previous => previous ?? {
      id: "pomodoro",
      name: "Pomodoro",
      isActive: true,
      settings: [
        { key: "focusDuration", value: 25 },
        { key: "shortBreak", value: 5 },
        { key: "longBreak", value: 15 },
        { key: "sessionsBeforeLong", value: 4 },
        { key: "autoStartBreaks", value: true },
        { key: "autoStartFocus", value: false },
        { key: "endChime", value: true },
      ],
    });

    // Load persisted epoch snapshot (new format) or a legacy cache entry.
    // Study rooms never fall back to the solo legacy cache key so solo timers cannot pollute room clocks.
    try {
      const savedState = isRoomVariant
        ? localStorage.getItem(cacheKey)
        : (localStorage.getItem(cacheKey) ?? localStorage.getItem(legacyCacheKey));
      if (savedState) {
        const parsed = JSON.parse(savedState);
        if (parsed.ownerId && parsed.ownerId !== user?.id) return;
        if (parsed.journalKey && user) {
          const journal = getTimerSync(user.id).journal(parsed.journalKey);
          if (journal?.endedAt) {
            localStorage.removeItem(cacheKey);
            sessionStorage.removeItem(timerKey);
            return;
          }
          journalRef.current = journal;
        }
        // An older cache may lack its journal key. A durable END on that row
        // still wins over the cache, including before the server acknowledges it.
        if (!parsed.journalKey && parsed.sessionId && user) {
          const sync = getTimerSync(user.id);
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key?.startsWith(`sylf_timer_journal_v1:${user.id}:`) || !key.endsWith(":meta")) continue;
            const meta = JSON.parse(localStorage.getItem(key)!);
            if (meta.sessionId === parsed.sessionId && sync.journal(meta.clientKey)?.endedAt) return;
          }
        }
        startedAtRef.current = parsed.startedAt ?? new Date(parsed.runningSinceMs ?? parsed.timestamp ?? Date.now()).toISOString();
        const nextAttributedDay = parsed.attributedDay ?? TimezoneService.getUserLocalDate(user?.timezone ?? "UTC", new Date(startedAtRef.current));
        attributedDayRef.current = nextAttributedDay;
        setAttributedDay(nextAttributedDay);

        if (parsed.v === 2 && typeof parsed.focusMs === "number") {
          // New epoch format: anchors restore EXACTLY where the session was.
          // When the timer was running, the wall-clock anchor automatically
          // credits the time spent away (background, sleep, closed tab).
          const restoredPhase = VALID_PHASES.includes(parsed.phase)
            ? (parsed.phase as TimerPhase)
            : "focus";
          const persistedLive = parsed.cacheVersion === 3 || parsed.isPaused || !parsed.runningSinceMs ? 0
            : Math.max(0, (parsed.timestamp ?? parsed.runningSinceMs) - parsed.runningSinceMs);
          snapRef.current = {
            v: 2,
            focusMs: Math.max(0, parsed.focusMs - (restoredPhase === "focus" ? persistedLive : 0)),
            breakMs: Math.max(0, (parsed.breakMs ?? 0) - (restoredPhase !== "focus" && restoredPhase !== "done" ? persistedLive : 0)),
            runningSinceMs: parsed.isPaused
              ? null
              : typeof parsed.runningSinceMs === "number"
                ? parsed.runningSinceMs
                : Date.now(),
            isPaused: parsed.isPaused === true,
            phase: restoredPhase,
            remainingMs:
              parsed.remainingMs === null || parsed.remainingMs === undefined
                ? null
                : parsed.remainingMs,
            timestamp: Date.now(),
          };

          if (parsed.sessionId) {
            setSessionId(parsed.sessionId);
            sessionIdRef.current = parsed.sessionId;
          }
          if (typeof parsed.lastSyncedSeconds === "number") {
            lastSyncedSecondsRef.current = parsed.lastSyncedSeconds;
          }
          if (typeof parsed.lastSyncedBreakSeconds === "number") {
            lastSyncedBreakSecondsRef.current = parsed.lastSyncedBreakSeconds;
          }
          if (parsed.pauseReason === "break-over") setPauseReason("break-over");
          if (typeof parsed.phaseLabel === "string") {
            setPhaseLabel(parsed.phaseLabel);
            phaseLabelRef.current = parsed.phaseLabel;
          }
          if (typeof parsed.currentSession === "number") setCurrentSession(parsed.currentSession);
          if (typeof parsed.totalSessions === "number") setTotalSessions(parsed.totalSessions);
          setPhase(restoredPhase);
          phaseRef.current = restoredPhase;
          setIsPaused(parsed.isPaused === true);
          isPausedRef.current = parsed.isPaused === true;
          restoredStateRef.current = true;

          const d = deriveTimer(snapRef.current, Date.now());
          setCountdownSeed(d.remainingSec);
          publishClockSnapshot(d.focusSec, d.breakSec, d.remainingSec, nextAttributedDay);
        } else {
          // Legacy tick-accumulator format → convert to an epoch snapshot.
          // The legacy `timestamp` becomes the live anchor, so time away
          // from the page is credited instead of discarded.
          const snap = legacyCacheToSnapshot(parsed, Date.now());
          snapRef.current = snap;

          if (typeof parsed.elapsedSeconds === "number") {
            lastSyncedSecondsRef.current = parsed.lastSyncedSeconds ?? 0;
          }
          if (typeof parsed.breakSeconds === "number") {
            lastSyncedBreakSecondsRef.current = parsed.lastSyncedBreakSeconds ?? 0;
          }
          if (parsed.sessionId) {
            setSessionId(parsed.sessionId);
            sessionIdRef.current = parsed.sessionId;
          }
          setIsPaused(snap.isPaused);
          isPausedRef.current = snap.isPaused;
          if (parsed.pauseReason === "break-over") setPauseReason("break-over");
          if (VALID_PHASES.includes(parsed.phase)) {
            const restoredPhase = parsed.phase as TimerPhase;
            setPhase(restoredPhase);
            phaseRef.current = restoredPhase;
            restoredStateRef.current = true;
          }
          if (typeof parsed.phaseLabel === "string") {
            setPhaseLabel(parsed.phaseLabel);
            phaseLabelRef.current = parsed.phaseLabel;
          }
          const nextRemaining =
            typeof parsed.remainingSeconds === "number" || parsed.remainingSeconds === null
              ? parsed.remainingSeconds
              : null;
          setCountdownSeed(nextRemaining);
          if (typeof parsed.currentSession === "number") setCurrentSession(parsed.currentSession);
          if (typeof parsed.totalSessions === "number") setTotalSessions(parsed.totalSessions);
          publishClockSnapshot(
            typeof parsed.elapsedSeconds === "number" ? parsed.elapsedSeconds : 0,
            typeof parsed.breakSeconds === "number" ? parsed.breakSeconds : 0,
            nextRemaining,
            nextAttributedDay
          );
        }
      } else {
        const savedSeconds = sessionStorage.getItem(timerKey);
        if (savedSeconds) {
          const sec = parseInt(savedSeconds, 10);
          if (Number.isFinite(sec) && sec > 0) {
            snapRef.current = legacyCacheToSnapshot({ elapsedSeconds: sec }, Date.now());
            publishClockSnapshot(sec, 0, null);
          }
        }
      }
    } catch {
      snapRef.current = createInitialSnapshot(Date.now());
      publishClockSnapshot(0, 0, null);
    }
  // This content remounts on account/route changes; stats refreshes must not restore it again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, legacyCacheKey, timerKey, user?.id]);

  // ─── Persist Timer State (single writer, exact live values) ────
  const persistTimerState = useCallback(
    () => {
      try {
        if (!isPrimaryRef.current || endingRef.current || !user) return;
        if (journalRef.current && getTimerSync(user.id).journal(journalRef.current.clientKey)?.endedAt) return;
        const snap = snapRef.current;
        localStorage.setItem(
          cacheKey,
          JSON.stringify({
            v: 2,
            cacheVersion: 3,
            ownerId: user.id,
            journalKey: journalRef.current?.clientKey,
            startedAt: startedAtRef.current,
            attributedDay,
            focusMs: snap.focusMs,
            breakMs: snap.breakMs,
            runningSinceMs: snap.runningSinceMs,
            isPaused: snap.isPaused,
            phase: snap.phase,
            remainingMs: snap.remainingMs,
            sessionId: sessionIdRef.current,
            pauseReason: isPausedRef.current ? pauseReason : undefined,
            phaseLabel: phaseLabelRef.current,
            currentSession: currentSessionRef.current,
            totalSessions: totalSessionsRef.current,
            lastSyncedSeconds: lastSyncedSecondsRef.current,
            lastSyncedBreakSeconds: lastSyncedBreakSecondsRef.current,
            timestamp: Date.now(),
          })
        );
      } catch {
        /* storage full/unavailable — in-memory state is still authoritative */
      }
    },
    [cacheKey, pauseReason, user, isPrimaryRef, attributedDay]
  );

  // ─── Multi-Tab Synchronization (BroadcastChannel, best-effort) ──
  const broadcastSnapshot = useCallback(() => {
    const bc = bcRef.current;
    if (!bc) return;
    try {
      bc.postMessage({
        key: cacheKey,
        ts: Date.now(),
        snap: snapRef.current,
        sessionId: sessionIdRef.current,
        journalKey: journalRef.current?.clientKey,
      });
    } catch { /* channel closed */ }
  }, [cacheKey]);

  useEffect(() => {
    const bc =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("sylf-timer-sync")
        : null;
    bcRef.current = bc;
    if (bc) {
      bc.onmessage = (e: MessageEvent) => {
        const msg = e.data;
        if (
          !msg ||
          msg.key !== cacheKey ||
          typeof msg.ts !== "number" ||
          (msg.ts <= lastRemoteTsRef.current && msg.snap?.phase !== "done") ||
          !msg.snap
        ) {
          return;
        }
        if (msg.journalKey && journalRef.current && msg.journalKey !== journalRef.current.clientKey) return;
        if (endingRef.current) return;
        lastRemoteTsRef.current = msg.ts;
        if (msg.journalKey && user) journalRef.current = getTimerSync(user.id).journal(msg.journalKey);
        snapRef.current = {
          ...snapRef.current,
          focusMs: typeof msg.snap.focusMs === "number" ? msg.snap.focusMs : snapRef.current.focusMs,
          breakMs: typeof msg.snap.breakMs === "number" ? msg.snap.breakMs : snapRef.current.breakMs,
          runningSinceMs: msg.snap.runningSinceMs ?? null,
          isPaused: msg.snap.isPaused === true,
          phase: VALID_PHASES.includes(msg.snap.phase) ? msg.snap.phase : snapRef.current.phase,
          remainingMs:
            msg.snap.remainingMs === undefined ? snapRef.current.remainingMs : msg.snap.remainingMs,
          timestamp: msg.ts,
        };
        // Adopt the primary tab's session id so every tab settles ONE row.
        if (typeof msg.sessionId === "number" && !sessionIdRef.current) {
          sessionIdRef.current = msg.sessionId;
          setSessionId(msg.sessionId);
        }
        setIsPaused(snapRef.current.isPaused);
        isPausedRef.current = snapRef.current.isPaused;
        setPhase(snapRef.current.phase);
        phaseRef.current = snapRef.current.phase;
        const d = deriveTimer(snapRef.current, Date.now());
        setCountdownSeed(d.remainingSec);
        publishClockSnapshot(d.focusSec, d.breakSec, d.remainingSec);
      };
      return () => {
        bc.close();
        bcRef.current = null;
      };
    }
  }, [cacheKey, user, publishClockSnapshot]);

  // ─── Derivation → Clock Store sync (zero top-level React re-renders) ────────
  const syncStateFromSnapshot = useCallback(() => {
    const d = deriveTimer(snapRef.current, Date.now());
    const prevElapsed = elapsedSecondsRef.current;
    const prevBreak = breakSecondsRef.current;
    const prevRemaining = remainingSecondsRef.current;
    if (d.focusSec !== prevElapsed) {
      try {
        sessionStorage.setItem(timerKey, String(d.focusSec));
      } catch { /* ignore */ }
    }
    if ((prevRemaining === null) !== (d.remainingSec === null)) {
      setCountdownSeed(d.remainingSec);
    }
    if (
      d.focusSec !== prevElapsed ||
      d.breakSec !== prevBreak ||
      d.remainingSec !== prevRemaining
    ) {
      publishClockSnapshot(d.focusSec, d.breakSec, d.remainingSec);
    }
  }, [timerKey, publishClockSnapshot]);

  // ─── Countdown setter (banks the live stretch, re-anchors) ──
  const setCountdown = useCallback(
    (sec: number | null) => {
      snapRef.current = setCountdownSnapshot(snapRef.current, sec, Date.now());
      const d = deriveTimer(snapRef.current, Date.now());
      setCountdownSeed(d.remainingSec);
      publishClockSnapshot(d.focusSec, d.breakSec, d.remainingSec);
      persistTimerState();
      broadcastSnapshot();
    },
    [persistTimerState, broadcastSnapshot, publishClockSnapshot]
  );

  // The same durable journal owns every write, including unload recovery.
  const ensureJournal = useCallback(() => {
    if (!user) throw new Error("Sign in before starting a timer.");
    const sync = getTimerSync(user.id);
    if (!journalRef.current) {
      // Adopt a mirror's identity before creating a new one.
      const saved = localStorage.getItem(cacheKey);
      const cached = saved ? JSON.parse(saved) : null;
      if (cached?.ownerId === user.id && cached.journalKey) journalRef.current = sync.journal(cached.journalKey);
      journalRef.current ??= sync.create({ ownerId: user.id, clientKey: crypto.randomUUID(), startedAt: startedAtRef.current,
        subjectId: subjectId ? Number(subjectId) : undefined, questId: questId ? Number(questId) : undefined,
        sessionId: sessionIdRef.current ?? undefined });
      let recoveredBoundary = false;
      if (sessionIdRef.current) {
        const pendingKey = `sylf_session_transition_v2_${sessionIdRef.current}`;
        const pending = sessionStorage.getItem(pendingKey);
        if (pending) { sync.importPending(journalRef.current.clientKey, pending); sessionStorage.removeItem(pendingKey); recoveredBoundary = true; }
      }
      if (!recoveredBoundary && snapRef.current.isPaused && !cached?.journalKey) {
        const d = deriveTimer(snapRef.current, Date.now());
        sync.enqueue(journalRef.current.clientKey, "PAUSE", d.focusSec, d.breakSec);
      }
      persistTimerState(); broadcastSnapshot();
    }
    return journalRef.current;
  }, [user, cacheKey, subjectId, questId, persistTimerState, broadcastSnapshot]);

  const flushSessionProgress = useCallback(async (isFinal = false, completeQuest = false,
    action: SessionActionV2 = isFinal ? "END" : "PROGRESS"): Promise<boolean> => {
    if (!user || endingRef.current || !isPrimaryRef.current) return false;
    try {
      const journal = ensureJournal();
      const d = deriveTimer(snapRef.current, Date.now());
      const sync = getTimerSync(user.id);
      if (isFinal) sync.finish(journal.clientKey, d.focusSec, d.breakSec, completeQuest);
      else sync.enqueue(journal.clientKey, action === "STOP_OTHER_DEVICE" ? "END" : action, d.focusSec, d.breakSec);
      return true;
    } catch {
      setEndError("Couldn't save the timer on this device. Free some device storage and retry."); return false;
    }
  }, [user, ensureJournal, isPrimaryRef]);

  useEffect(() => {
    flushSessionProgressRef.current = flushSessionProgress;
  }, [flushSessionProgress]);

  const sendBeaconFlush = useCallback(() => {
    if (!isPrimaryRef.current || endingRef.current) return;
    // Respect lazy 15s session creation: do not create a new journal/session
    // on hide/unload when visiting /focus idle without an active session.
    if (!journalRef.current && !sessionIdRef.current) {
      const d = deriveTimer(snapRef.current, Date.now());
      if (d.focusSec < 15) return;
    }
    void flushSessionProgress(false);
  }, [flushSessionProgress, isPrimaryRef]);

  useEffect(() => {
    if (!user) return;
    const sync = getTimerSync(user.id);
    return sync.onAccepted(accepted => {
      if (accepted.clientKey !== journalRef.current?.clientKey || endingRef.current) return;
      sessionIdRef.current = accepted.sessionId; setSessionId(accepted.sessionId);
      if (accepted.execution) setAttributedDay(accepted.execution.actualCivilDate);
      lastSyncedSecondsRef.current = accepted.focus;
      lastSyncedBreakSecondsRef.current = accepted.breaks;
      if (accepted.authoritative && accepted.execution?.state === "PAUSED") {
        const local = deriveTimer(snapRef.current, Date.now());
        // Keep sub-second carry from our own pause; another device's accepted
        // pause remains authoritative when it differs from the local state.
        if (!snapRef.current.isPaused || local.focusSec !== accepted.focus || local.breakSec !== accepted.breaks)
          snapRef.current = reconcileSessionSnapshot(snapRef.current, accepted.execution);
        setIsPaused(true); isPausedRef.current = true; syncStateFromSnapshot();
      }
      if (accepted.authoritative && accepted.execution?.state === "RUNNING" && !endError) {
        const local = deriveTimer(snapRef.current, Date.now());
        if (snapRef.current.isPaused || accepted.focus > local.focusSec || accepted.breaks > local.breakSec) {
          snapRef.current = reconcileSessionSnapshot(snapRef.current, accepted.execution);
          setIsPaused(false); isPausedRef.current = false; syncStateFromSnapshot();
        }
      }
      // An acknowledged old checkpoint must never undo a newer local boundary.
      // An end accepted on another device remains terminal.
      if (accepted.execution?.state === "ENDED" || accepted.endedAt) {
        snapRef.current = pauseSnapshot(snapRef.current, Date.now());
        snapRef.current.phase = "done"; setPhase("done"); phaseRef.current = "done";
        setIsPaused(true); isPausedRef.current = true;
        endingRef.current = true; setIsEnding(true); releaseLeadership(); leaveAfterEnd();
      }
      persistTimerState(); broadcastSnapshot();
    });
  }, [user, persistTimerState, broadcastSnapshot, syncStateFromSnapshot, releaseLeadership, router, endError, leaveAfterEnd]);

  // Storage is also the cross-tab fallback when BroadcastChannel is unavailable.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (!user || endingRef.current) return;
      if (journalRef.current && getTimerSync(user.id).journal(journalRef.current.clientKey)?.endedAt) {
        snapRef.current = pauseSnapshot(snapRef.current, Date.now()); snapRef.current.phase = "done";
        endingRef.current = true; setIsPaused(true); setPhase("done"); releaseLeadership(); leaveAfterEnd(); return;
      }
      if (event.key !== cacheKey || !event.newValue || isPrimaryRef.current) return;
      try {
        const value = JSON.parse(event.newValue);
        if (value.ownerId !== user.id || value.cacheVersion !== 3) return;
        snapRef.current = { ...value, v: 2 };
        if (value.journalKey) journalRef.current = getTimerSync(user.id).journal(value.journalKey);
        if (value.sessionId) { sessionIdRef.current = value.sessionId; setSessionId(value.sessionId); }
        setPhase(value.phase); phaseRef.current = value.phase;
        setIsPaused(value.isPaused); isPausedRef.current = value.isPaused;
        if (value.phaseLabel) { setPhaseLabel(value.phaseLabel); phaseLabelRef.current = value.phaseLabel; }
        syncStateFromSnapshot();
      } catch { /* Keep the last valid snapshot. */ }
    };
    const onForceEnded = (event: Event) => {
      const detail = (event as CustomEvent<{ ownerId?: number; roomId?: number | null }>).detail;
      if (!user || endingRef.current || detail?.ownerId !== user.id) return;
      if (detail?.roomId != null && (!isRoomVariant || (roomShell.roomId != null && roomShell.roomId !== detail.roomId))) {
        return;
      }
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      snapRef.current = pauseSnapshot(snapRef.current, Date.now());
      snapRef.current.phase = "done";
      endingRef.current = true;
      setIsPaused(true);
      isPausedRef.current = true;
      setPhase("done");
      phaseRef.current = "done";
      releaseLeadership();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(TIMER_FORCE_ENDED_EVENT, onForceEnded);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(TIMER_FORCE_ENDED_EVENT, onForceEnded);
    };
  }, [cacheKey, user, isPrimaryRef, isRoomVariant, roomShell.roomId, router, releaseLeadership, syncStateFromSnapshot, leaveAfterEnd]);

  // ─── Fetch Quest Data if questId is present ────────
  useEffect(() => {
    if (!questId) return;
    const controller = new AbortController();
    apiFetch(`/api/quests/${questId}`, { signal: controller.signal })
      .then(async (res) => (res.ok ? res.json().catch(() => ({})) : {}))
      .then(data => {
        if (!controller.signal.aborted && data.id) setQuestData(data);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error(err);
      });
    return () => controller.abort();
  }, [questId]);

  // ─── Initialize Timer Based on Mode ────────────────
  useEffect(() => {
    if (activeMode === null && !questData) return; // wait for mode or quest
    if (questId && !questData || modeInitializedRef.current) return;
    if (!isPrimaryRef.current) return;

    // A persisted running timer was restored — the exact phase/countdown must
    // win over the mode defaults, otherwise a reload mid-break would silently
    // restart/overwrite the session state.
    if (restoredStateRef.current) return;
    modeInitializedRef.current = true;

    if (questData) {
      const remaining = questData.plannedMinutes != null ? Math.max(0, (questData.remainingMinutesEstimate ?? 0) * 60)
        : Math.max(0, (questData.requiredMinutes * 60) - (questData.elapsedSeconds || 0));
      if (remaining === 0) {
        setCountdown(null); // Already reached time, straight to overtime
        setPhaseLabel("QUEST OVERTIME");
        phaseLabelRef.current = "QUEST OVERTIME";
      } else {
        setCountdown(remaining);
        setPhaseLabel("QUEST FOCUS");
        phaseLabelRef.current = "QUEST FOCUS";
      }
      setPhase("focus");
      phaseRef.current = "focus";
      setTotalSessions(1);
      return;
    }

    if (activeMode === null) return;

    // The mode's rules live in lib/timer-modes.ts, shared with Sylf Native. An unknown id behaves as Free Flow, as it always did.
    const modeId: StudyModeId = isStudyModeId(activeMode.id) ? activeMode.id : "freeflow";
    const start = modeStart(modeId, modeSettingsOf(activeMode));
    setCountdown(start.seconds);
    if (modeId !== "freeflow") setTotalSessions(start.rounds);
    setPhase("focus");
    setPhaseLabel(start.label);

    // Trigger Fullscreen for Deep Work (respects the autoFullscreen setting)
    if (
      !embedded &&
      activeMode.id === "deepwork" &&
      getSetting(activeMode, "autoFullscreen", true) !== false
    ) {
      try {
        if (!document.fullscreenElement) {
          document.documentElement.setAttribute("data-focus-autofullscreen", "true");
          document.documentElement.requestFullscreen().catch(() => {
            document.documentElement.removeAttribute("data-focus-autofullscreen");
          });
        }
      } catch {
        // ignore if not allowed by browser
      }
    }
  }, [activeMode, questData, questId, setCountdown, isPrimary, isPrimaryRef, embedded]);

  // ─── Notification chime (delegates to AcousticsContext) ───────
  const playChime = useCallback(() => {
    playAcousticsChime?.();
  }, [playAcousticsChime]);

  const acknowledgePhaseState = useCallback((paused: boolean) => {
    void flushSessionProgress(false, false, paused ? "PAUSE" : "RESUME");
  }, [flushSessionProgress]);

  // ─── Handle Phase Transition (epoch-anchored) ────────
  const transitionPhase = useCallback((forEnd = false) => {
    if (!isPrimaryRef.current && !forEnd || endingRef.current) return;
    const now = Date.now();
    const snapshot = snapRef.current;
    const boundary = snapshot.runningSinceMs !== null && snapshot.remainingMs !== null
      ? Math.min(now, snapshot.runningSinceMs + snapshot.remainingMs) : now;
    const phase = phaseRef.current;
    const currentSession = currentSessionRef.current;
    const totalSessions = totalSessionsRef.current;
    const phaseLabel = phaseLabelRef.current;
    const chimeAtBoundary = () => { if (now - boundary < 1000) playChime(); };
    let nextPhase: TimerPhase;
    let nextRemaining: number | null;
    let nextPaused = false;
    let nextSession = currentSession;
    let nextLabel = phaseLabel;
    let nextPauseReason: PauseReason = "manual";

    if (questData) {
      if (phase === "focus") {
        // Quest overtime starts at the deadline, even if the tab was suspended.
        snapRef.current = transitionSnapshot(snapshot, boundary, { phase: "focus", remainingSec: null });
        syncStateFromSnapshot(); persistTimerState(); broadcastSnapshot();
        chimeAtBoundary();
        setShowQuestPopup(true);
        questPopupTimeoutRef.current = setTimeout(() => {
          setShowQuestPopup(false);
          // Countdown was cleared at the deadline; the popup never owns time.
          setPhaseLabel("QUEST OVERTIME");
          phaseLabelRef.current = "QUEST OVERTIME";
        }, 15000);
        return;
      }
      // If in break during quest and break finishes:
      nextPhase = "focus";
      nextRemaining = null;
      nextLabel = "BREAK OVER";
      nextPaused = true;
      nextPauseReason = "break-over";
      setFlowNudge(false);
    } else {
      if (!activeMode) return;

      // The next phase comes from lib/timer-modes.ts, shared with Sylf Native. Auto-start, chime and round rules are all there.
      const modeId: StudyModeId = isStudyModeId(activeMode.id) ? activeMode.id : "freeflow";
      const step = modeNext(modeId, modeSettingsOf(activeMode), phase, currentSession, totalSessions);
      if (!step) return;
      if (step.chime) chimeAtBoundary();
      nextPhase = step.phase;
      nextRemaining = step.seconds;
      nextLabel = step.label;
      nextSession = step.round;
      nextPaused = step.pause;
      nextPauseReason = step.pauseReason;
      if (takesBreaksOnDemand(modeId)) setFlowNudge(false);
    }

    // Epoch transition: bank the current stretch, switch phase, re-anchor
    // the countdown at the wall clock. No tick arithmetic anywhere.
    snapRef.current = transitionSnapshot(snapRef.current, boundary, {
      phase: nextPhase,
      remainingSec: nextRemaining,
      paused: nextPaused,
    });

    setPhase(nextPhase);
    phaseRef.current = nextPhase;
    setPhaseLabel(nextLabel);
    phaseLabelRef.current = nextLabel;
    setCurrentSession(nextSession);
    currentSessionRef.current = nextSession;
    setCountdownSeed(nextRemaining);
    remainingSecondsRef.current = nextRemaining;
    setIsPaused(nextPaused);
    isPausedRef.current = nextPaused;
    if (nextPaused) setPauseReason(nextPauseReason);
    syncStateFromSnapshot();
    persistTimerState();
    broadcastSnapshot();
    acknowledgePhaseState(nextPaused || nextPhase === "done");
  }, [activeMode, questData, playChime, persistTimerState, broadcastSnapshot, acknowledgePhaseState, isPrimaryRef, syncStateFromSnapshot]);

  useEffect(() => {
    transitionPhaseRef.current = transitionPhase;
  }, [transitionPhase]);

  // Persist creation identity before sending POST. This is retried by the
  // shell worker even if this page is closed before its response arrives.
  const ensureSession = useCallback(async (): Promise<number | null> => {
    try { ensureJournal(); return sessionIdRef.current; }
    catch { setEndError("Couldn't save the timer on this device. Free some device storage and retry."); return null; }
  }, [ensureJournal]);

  useEffect(() => {
    if (questId && isPrimary && user) {
      void ensureSession(); getTimerSync(user.id).wake();
    }
  }, [questId, isPrimary, user, ensureSession]);

  // ─── Fetch daily baselines on mount (no eager session row!) ────
  // A StudySession row is now created LAZILY — after 15 seconds of real
  // focus — so merely visiting /focus no longer leaks abandoned 0-second
  // rows. A carried-over legacy timer is attached immediately instead.
  const baselineOwnerId = user?.id;
  const userBaselineRef = useRef(user);
  useEffect(() => {
    userBaselineRef.current = user;
  }, [user]);
  useEffect(() => {
    if (!baselineOwnerId) return;
    let cancelled = false;
    let syncing = false;

    async function startSessionAndFetchData(forceStatsFetch = false) {
      if (cancelled || syncing) return;
      syncing = true;
      try {
        const authUser = userBaselineRef.current as (Record<string, unknown> | null | undefined);
        const canReuseAuthStats =
          !forceStatsFetch &&
          authUser &&
          typeof authUser.todayStudySeconds === "number";

        const [subRes, statsRes] = await Promise.all([
          fetchWithTimeout(apiFetch as typeof fetch, "/api/subjects"),
          canReuseAuthStats
            ? Promise.resolve(null)
            : fetchWithTimeout(apiFetch as typeof fetch, "/api/user/stats"),
        ]);

        if (cancelled) return;
        let total = 0;
        let currentAccepted: number | null = null;
        const stats: any = canReuseAuthStats
          ? authUser
          : statsRes && statsRes.ok
          ? await statsRes.json()
          : null;
        if (stats) {
          if (stats.id !== undefined && stats.id !== baselineOwnerId) return;
          // todayStudySeconds includes this session's already-flushed
          // (stored) seconds; completedTodaySeconds excludes active sessions.
          total = stats.todayStudySeconds ?? stats.completedTodaySeconds ?? 0;
          const matching =
            stats.activeSessionId === sessionIdRef.current ||
            (!sessionIdRef.current &&
              stats.activeSessionSubjectId === (subjectId ? Number(subjectId) : null) &&
              stats.activeSessionQuestId === (questId ? Number(questId) : null));
          if ("activeSessionId" in stats) {
            currentAccepted = matching ? stats.activeSessionStudySeconds ?? 0 : 0;
          }
        }

        let currentSubjectTime = 0;
        if (subRes.ok) {
          const subjects = await subRes.json();
          let subjectsTotal = 0;
          subjects.forEach((sub: { id: number; todaySeconds: number }) => {
            subjectsTotal += sub.todaySeconds;
            if (subjectId && sub.id === parseInt(subjectId)) {
              currentSubjectTime = sub.todaySeconds;
            }
          });
          if (total === 0) total = subjectsTotal;
        }

        // The daily baselines include this session's previously-flushed
        // (credited) seconds — subtract them so the displayed total is
        // exactly: completed-earlier + live-elapsed. (This is the correct
        // complement of todayStudySeconds now that active sessions keep
        // endedAt = NULL between flushes.)
        const alreadyCredited = currentAccepted ?? lastSyncedSecondsRef.current ?? 0;
        setInitialTotalSeconds(Math.max(0, total - alreadyCredited));
        setInitialSubjectSeconds(Math.max(0, currentSubjectTime - alreadyCredited));
      } catch (err) {
        if (!cancelled) console.error("Failed to fetch baseline stats:", err);
      } finally {
        syncing = false;
      }
    }

    const refresh = () => {
      if (!endingRef.current) void startSessionAndFetchData(true);
    };
    const accepted = (event: Event) => {
      if ((event as CustomEvent<{ ownerId: number }>).detail?.ownerId === baselineOwnerId) {
        refresh();
      }
    };
    void startSessionAndFetchData(false);
    window.addEventListener("online", refresh);
    window.addEventListener(TIMER_SYNC_EVENT, accepted);
    return () => {
      cancelled = true;
      window.removeEventListener("online", refresh);
      window.removeEventListener(TIMER_SYNC_EVENT, accepted);
    };
  }, [subjectId, questId, baselineOwnerId]);

  // ─── Main Timer Tick (derivation only — no accumulation) ──
  const advanceExpiredPhases = useCallback((forEnd = false) => {
    if (!isPrimaryRef.current && !forEnd || !(questDataRef.current || activeModeRef.current)) return;
    // Every phase is anchored to its original deadline. Catch up before deriving
    // or ending, including several blocks crossed during sleep/navigation.
    while (!snapRef.current.isPaused && snapRef.current.phase !== "done" &&
      deriveTimer(snapRef.current, Date.now()).remainingRawMs !== null &&
      deriveTimer(snapRef.current, Date.now()).remainingRawMs! <= 0) {
      const previous = snapRef.current;
      transitionPhaseRef.current(forEnd);
      const next = snapRef.current;
      if (next === previous) break;
      if (next.remainingMs === 0 && next.runningSinceMs === previous.runningSinceMs) {
        snapRef.current = pauseSnapshot(next, Date.now()); setIsPaused(true); isPausedRef.current = true;
        setEndError("Choose a study mode with a positive focus and break duration."); break;
      }
    }
  }, [isPrimaryRef]);
  const tick = useCallback(() => {
    const now = Date.now();
    if (questId && !questDataRef.current) return;
    if (endingRef.current) return;
    advanceExpiredPhases();
    const snap = snapRef.current;
    if (snap.isPaused || snap.phase === "done") return;
    const d = deriveTimer(snap, now);

    // Derived values → display state (no-op when unchanged).
    syncStateFromSnapshot();

    // Lazy session start: create the DB row after 15s of real focus.
    // Only the primary tab may create the session or queue auto-saves;
    // mirror tabs display the synced state read-only.
    if (isPrimaryRef.current) {
      if (
        !sessionIdRef.current &&
        snap.phase === "focus" &&
        d.focusSec >= 15 &&
        !sessionStartPendingRef.current
      ) {
        sessionStartPendingRef.current = true;
        ensureSession().finally(() => {
          sessionStartPendingRef.current = false;
        });
      }

      // Throttled Auto-Save Checkpoint: flush every 3 minutes (180s) of
      // active focus without forcing a 1 Hz React state dependency.
      if (d.focusSec - lastSyncedSecondsRef.current >= 180 && now - lastCheckpointRef.current >= 180_000) {
        lastCheckpointRef.current = now;
        autoFlushDueRef.current = true;
        void Promise.resolve().then(() => {
          if (!autoFlushDueRef.current) return;
          autoFlushDueRef.current = false;
          if (!isPrimaryRef.current || endingRef.current) return;
          void flushSessionProgressRef.current(false);
        });
      }
    }

    // Flowtime stretch nudge — fires at the configured reminder interval without 1 Hz React state.
    const mode = activeModeRef.current;
    if (mode && mode.id === "flowtime" && snap.phase === "focus") {
      const intervalMin = Number(getSetting(mode, "reminderInterval", 45));
      if (
        intervalMin > 0 &&
        d.focusSec > 0 &&
        d.focusSec % (intervalMin * 60) === 0 &&
        flowNudgeLastSecRef.current !== d.focusSec
      ) {
        flowNudgeLastSecRef.current = d.focusSec;
        setFlowNudge(true);
        if (flowNudgeTimeoutRef.current) clearTimeout(flowNudgeTimeoutRef.current);
        flowNudgeTimeoutRef.current = setTimeout(() => {
          flowNudgeTimeoutRef.current = null;
          setFlowNudge(false);
        }, 12000);
      }
    }

    // Persist at most once per second (anchors, never counters).
    if (now - lastPersistRef.current >= 1000) {
      lastPersistRef.current = now;
      persistTimerState();
      if (isPrimaryRef.current) broadcastSnapshot();
    }
  }, [questId, syncStateFromSnapshot, ensureSession, persistTimerState, isPrimaryRef, broadcastSnapshot, advanceExpiredPhases]);

  useEffect(() => {
    tickRef.current = tick;
  });

  // Interval is created ONCE per pause/phase/visibility change — paused
  // completely when document.hidden === true; epoch math catches up on visible.
  useEffect(() => {
    if (isPaused || phase === "done" || isTabHidden) return;

    intervalRef.current = setInterval(() => {
      tickRef.current?.();
    }, 500);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isPaused, phase, isTabHidden]);

  // ─── Page Lifecycle, Visibility & Unload Sync ─────────
  useEffect(() => {
    const syncTabHiddenAttr = (hidden: boolean) => {
      if (typeof document === "undefined") return;
      if (hidden) {
        document.documentElement.setAttribute("data-tab-hidden", "true");
      } else {
        document.documentElement.removeAttribute("data-tab-hidden");
      }
    };
    syncTabHiddenAttr(document.hidden);

    const handleBeforeUnload = () => {
      // Synchronous fire-and-forget: no awaits, keepalive survives unload.
      persistTimerState();
      sendBeaconFlush();
    };

    const handlePageHide = () => {
      persistTimerState();
      sendBeaconFlush();
    };

    const handleVisibilityChange = () => {
      const hidden = document.hidden || document.visibilityState === "hidden";
      syncTabHiddenAttr(hidden);
      setIsTabHidden(hidden);
      if (hidden) {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        lastPersistRef.current = 0;
        persistTimerState();
        sendBeaconFlush();
      } else {
        // Returning from a backgrounded tab / sleep / lock: recalculate
        // immediately from the wall-clock anchor — background time counts.
        lastPersistRef.current = 0;
        tickRef.current?.();
      }
    };

    const handlePageShow = () => {
      // bfcache restore / back-forward navigation: recalculate from the
      // wall-clock anchors immediately.
      lastPersistRef.current = 0;
      tickRef.current?.();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      syncTabHiddenAttr(false);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [persistTimerState, sendBeaconFlush]);

  const handleTogglePause = async () => {
    // A mirror tab takes over leadership before mutating anything.
    if (!await acquireLeadership()) { setEndError("Couldn't take over this timer. Retry in a moment."); return; }
    const requestedAction: SessionActionV2 = snapRef.current.isPaused ? "RESUME" : "PAUSE";
    if (endingRef.current || snapRef.current.phase === "done") return;
    // Anchor-based pause/resume — immune to stale render closures and
    // rapid double-clicks (each call reads the live snapshot).
    if (snapRef.current.isPaused) {
      snapRef.current = resumeSnapshot(snapRef.current, Date.now());
      setIsPaused(false);
      isPausedRef.current = false;
      if (phaseLabelRef.current === "BREAK OVER" || pauseReason === "break-over") {
        const nextLbl = questData
          ? "QUEST OVERTIME"
          : activeMode?.id === "freeflow"
          ? "FREE FLOW"
          : activeMode?.id === "flowtime"
          ? "FLOW"
          : phaseLabelRef.current;
        setPhaseLabel(nextLbl);
        phaseLabelRef.current = nextLbl;
      }
    } else {
      snapRef.current = pauseSnapshot(snapRef.current, Date.now());
      setIsPaused(true);
      isPausedRef.current = true;
      setPauseReason("manual");
    }
    syncStateFromSnapshot();
    // Persist immediately so a backgrounded/killed tab restores the pause
    // state (a reload while paused must never silently resume counting).
    persistTimerState();
    broadcastSnapshot();
    // Flush on pause/resume boundary
    if (await flushSessionProgress(false, false, requestedAction)) setEndError(null);
  };

  // ─── Leaving the host (a desk in Sylf World): time away never counts ───
  const isMirrorRef = useRef(isMirror);
  const leavePauseRef = useRef<() => void>(() => {});
  const mountedRef = useRef(false);
  useEffect(() => {
    isMirrorRef.current = isMirror;
    leavePauseRef.current = () => {
      // A mirror tab leaves the tab that owns the clock alone.
      if (endingRef.current || (isMirrorRef.current && !isPrimaryRef.current)) return;
      advanceExpiredPhases();
      if (snapRef.current.isPaused || snapRef.current.phase === "done") return;
      snapRef.current = pauseSnapshot(snapRef.current, Date.now());
      setIsPaused(true);
      isPausedRef.current = true;
      setPauseReason("manual");
      syncStateFromSnapshot();
      persistTimerState();
      broadcastSnapshot();
      // As on unload: a visit of under 15 seconds does not create a session row.
      if (journalRef.current || sessionIdRef.current || deriveTimer(snapRef.current, Date.now()).focusSec >= 15) {
        void flushSessionProgress(false, false, "PAUSE");
      }
    };
  });
  useEffect(() => {
    if (!pauseHandleRef) return;
    mountedRef.current = true;
    pauseHandleRef.current = () => leavePauseRef.current();
    return () => {
      mountedRef.current = false;
      // Deferred so a development-mode effect replay, which mounts again at once, does not pause.
      queueMicrotask(() => { if (!mountedRef.current) leavePauseRef.current(); });
    };
  }, [pauseHandleRef]);

  const finishSession = (completeQuest: boolean) => {
    if (endingRef.current) return;
    advanceExpiredPhases(true);
    endingRef.current = true;
    setIsEnding(true); setEndError(null);
    // Freeze at the click, including fractions since the last render/tick.
    snapRef.current = pauseSnapshot(snapRef.current, Date.now());
    syncStateFromSnapshot(); setIsPaused(true); isPausedRef.current = true;
    try {
      const journal = ensureJournal();
      if (!user) throw new Error("Sign in to save your session.");
      const d = deriveTimer(snapRef.current, Date.now());
      const sync = getTimerSync(user.id);
      sync.finish(journal.clientKey, d.focusSec, d.breakSec, completeQuest);
      sync.wake();
      snapRef.current.phase = "done"; phaseRef.current = "done"; setPhase("done");
      broadcastSnapshot();
    } catch {
      endingRef.current = false; setIsEnding(false);
      persistTimerState();
      setEndError("Couldn't save the ended session on this device. Free some device storage and retry. Your timer is paused.");
      return;
    }
    // The journal's terminal marker also protects reloads when cache removal fails.
    try { localStorage.removeItem(cacheKey); sessionStorage.removeItem(timerKey); sessionStorage.removeItem("runningTimerSeconds"); } catch { /* End remains durable. */ }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(LOCAL_TIMER_CHANGED_EVENT, { detail: { ownerId: user?.id ?? null } }));
    }
    try {
      const raw = localStorage.getItem(legacyCacheKey);
      const cached = raw ? JSON.parse(raw) : null;
      if (cached?.ownerId === user?.id && cached.sessionId === sessionIdRef.current) localStorage.removeItem(legacyCacheKey);
    } catch { /* Legacy recovery data remains available. */ }
    if (
      document.fullscreenElement &&
      document.documentElement.getAttribute("data-focus-autofullscreen") === "true"
    ) {
      document.documentElement.removeAttribute("data-focus-autofullscreen");
      void document.exitFullscreen().catch(() => {});
    }
    // Optimistically clear active-session fields in AuthProvider so navigating
    // back to /timer or /social never flashes the top-center bar while END drains.
    mutateUser?.({
      activeSessionId: null,
      activeSessionStartedAt: null,
      activeSessionRunningSince: null,
      activeSessionState: null,
      activeSessionSubjectId: null,
      activeSessionSubjectName: null,
      activeSessionQuestId: null,
      activeSessionStudySeconds: 0,
    });
    endedLocallyRef.current = true;
    releaseLeadership(); announceSessionEnd(); if (endRedirect === null || navigator.onLine !== false) leaveAfterEnd();
  };
  const handleEndSession = () => finishSession(false);
  const handleCompleteQuest = () => finishSession(true);

  /**
   * Broadcast the just-finished session so the global toast can surface the
   * exact duration on the next page, and persist it for reload resilience.
   */
  const announceSessionEnd = () => {
    const summary = {
      durationSeconds: elapsedSecondsRef.current,
      breakSeconds: breakSecondsRef.current,
      subjectName: subjectName || null,
      questTitle: questData?.title || null,
      endedAt: Date.now(),
      ownerId: user?.id ?? null,
    };
    try {
      localStorage.setItem(SESSION_SUMMARY_KEY, JSON.stringify(summary));
    } catch {}
    // Small delay so the redirect lands first — toast appears "after" the
    // focus room, on the destination page.
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: summary }));
    }, 300);
  };

  // ─── On-demand breaks (Free Flow, Flowtime, Quest Overtime) ───
  const handleTakeFlowBreak = async () => {
    if (endingRef.current || !await acquireLeadership()) return;
    if (phaseRef.current !== "focus" && phase !== "focus") return;

    const flowBreak = onDemandBreak(activeMode?.id === "flowtime" ? "flowtime" : "freeflow", activeMode ? modeSettingsOf(activeMode) : {}, elapsedSecondsRef.current);
    const breakSec = flowBreak.seconds;
    const breakPhase: TimerPhase = "short-break";
    const nextLabel = flowBreak.label;

    // Re-anchor epoch snapshot: bank focus time, enter break countdown, unpause
    snapRef.current = transitionSnapshot(snapRef.current, Date.now(), {
      phase: breakPhase,
      remainingSec: breakSec,
      paused: false,
    });

    setPhase(breakPhase);
    phaseRef.current = breakPhase;
    setPhaseLabel(nextLabel);
    phaseLabelRef.current = nextLabel;
    setCountdownSeed(breakSec);
    remainingSecondsRef.current = breakSec;
    setIsPaused(false);
    isPausedRef.current = false;
    setFlowNudge(false);
    syncStateFromSnapshot();
    persistTimerState();
    broadcastSnapshot();
    acknowledgePhaseState(false);
  };

  const handleSkipFlowBreak = async () => {
    if (endingRef.current || !await acquireLeadership()) return;
    if (activeMode?.id === "flowtime" || activeMode?.id === "freeflow" || questData) {
      snapRef.current = transitionSnapshot(snapRef.current, Date.now(), {
        phase: "focus",
        remainingSec: null,
        paused: false,
      });
      setPhase("focus");
      phaseRef.current = "focus";
      const nextLabel = questData
        ? "QUEST OVERTIME"
        : activeMode?.id === "flowtime"
        ? "FLOW"
        : "FREE FLOW";
      setPhaseLabel(nextLabel);
      phaseLabelRef.current = nextLabel;
      setCountdownSeed(null);
      remainingSecondsRef.current = null;
      setIsPaused(false);
      isPausedRef.current = false;
      setFlowNudge(false);
      syncStateFromSnapshot();
      persistTimerState();
      broadcastSnapshot();
      acknowledgePhaseState(false);
    } else {
      // Structured timed modes (pomodoro, 5217, animedoro, sprint, deepwork):
      // advance to next focus session as scheduled
      transitionPhase();
    }
  };

  // Determine display time seed (live 1 Hz updates come from FocusClockProvider)
  const initialClock = clockStore.getSnapshot();
  const displayTime =
    countdownSeed !== null ? initialClock.remainingSeconds ?? countdownSeed : initialClock.elapsedSeconds;
  const isCountdown = countdownSeed !== null;
  const isBreak = phase === "short-break" || phase === "long-break" || phase === "rest";

  // Phase color (sprint intensity shifts the focus accent)
  const sprintIntensity =
    activeMode?.id === "sprint" ? String(getSetting(activeMode, "intensity", "High")) : null;
  const phaseColor = isBreak
    ? "var(--accent-green)"
    : phase === "done"
    ? "var(--accent-gold)"
    : activeMode?.id === "sprint" && phase === "focus"
    ? sprintIntensity === "Extreme"
      ? "#ef4444"
      : sprintIntensity === "Medium"
      ? "#fbbf24"
      : "#fb923c"
    : activeMode?.id === "freeflow" && phase === "focus"
    ? "#10b981"
    : "var(--accent-primary)";

  // Mode display name
  const modeDisplayName = activeMode?.name || "Free Flow";
  useEffect(() => {
    if (!isEnding) return;
    const connected = () => leaveAfterEnd();
    window.addEventListener("online", connected);
    return () => window.removeEventListener("online", connected);
  }, [isEnding, leaveAfterEnd]);

  // Report each timer transition once, from the primary tab only (see the bridge refs above).
  useEffect(() => {
    if (activeMode === null && !questData) return; // the timer has not been initialised yet
    const kind = phase === "done" ? "done" : phase === "focus" ? "focus" : "break";
    const prev = bridgePrevRef.current;
    bridgePrevRef.current = { kind, paused: isPaused };
    if (!isPrimaryRef.current) return;
    if (kind === "done") { notifyTimerEnd(); return; }
    if (!bridgeStartedRef.current) { bridgeStartedRef.current = true; emitTimerEvent("start", kind); return; }
    if (!prev) return;
    if (prev.kind !== kind) emitTimerEvent("phase", kind);
    else if (prev.paused !== isPaused) emitTimerEvent(isPaused ? "pause" : "resume", kind);
  }, [phase, isPaused, activeMode, questData, isPrimary, isPrimaryRef, emitTimerEvent, notifyTimerEnd]);


  // Navigation may need an uncached route while offline. The focus room still
  // closes immediately and gives the student a usable terminal screen.
  const { simple } = useSuperSimple();
  const roomShellProviderValue = useMemo(
    () => ({
      ...roomShell,
      isRoom: isRoomVariant,
      isScenic: !focusBg.isClassic,
    }),
    [roomShell, isRoomVariant, focusBg.isClassic]
  );

  if (isEnding && renderEnded) return <EndedSurface render={renderEnded} onLeave={leaveAfterEnd} />;

  if (isEnding && simple) return (
    <div className="h-full min-h-[100dvh] flex flex-col items-center justify-center gap-3 px-6 bg-bg-void text-text-primary text-center" role="status">
      <h1 className="text-3xl font-bold">Saved ✓</h1>
      <button type="button" className="mt-3 rounded-xl border border-border-subtle bg-bg-panel px-5 py-3 font-semibold text-accent-text" onClick={() => leaveAfterEnd()}>Done</button>
    </div>
  );

  if (isEnding) return (
    <div className="h-full min-h-[100dvh] flex flex-col items-center justify-center gap-3 px-6 bg-bg-void text-text-primary text-center" role="status">
      <DeskPet mood="done" lowPower={lowPower} />
      <h1 className="text-2xl font-bold">Session ended</h1>
      <p className="text-text-muted">Saved on this device. Your progress will sync automatically.</p>
      <button type="button" className="mt-3 rounded-xl border border-border-subtle bg-bg-panel px-5 py-3 font-semibold text-accent-text" onClick={() => leaveAfterEnd()}>Return to Timer</button>
    </div>
  );

  return (
    <FocusRoomShellContext.Provider value={roomShellProviderValue}>
    <FocusToolsProvider subjectName={subjectName} questTitle={questData?.title}>
      <div
        data-focus-workspace="true"
        data-focus-variant={variant}
        className={`h-full w-full max-h-[100dvh] flex flex-col justify-between items-center pt-3 pb-[calc(var(--mobile-bottom-nav-height,0px)+env(safe-area-inset-bottom,0px)+3.5rem)] sm:py-8 px-3 sm:px-4 select-none relative overflow-hidden ${suppressBackground ? "bg-transparent" : "bg-bg-void"} text-text-primary transition-colors duration-500 touch-none overscroll-none`}
        style={{
          // Embedded: the parent (room pager) provides the size.
          height: embedded ? "100%" : "100dvh",
          maxHeight: embedded ? "100%" : "100dvh",
          // Embedded: allow native panning so a horizontal pager around this page can swipe;
          // the page itself never scrolls (overflow hidden), so nothing else changes.
          touchAction: embedded ? "pan-x pan-y" : "none",
          overscrollBehavior: "none",
        }}
      >
      {/* Background Atmosphere Engine (z-0); hoisted by StudyRoomScreen when suppressBackground is true */}
      {!suppressBackground ? (
        <FocusBackgroundRenderer
          activeBackground={focusBg.activeBackground}
          isClassic={focusBg.isClassic}
          phase={phase}
          layoutKey={soloPlacement.layoutKey}
          onImageError={focusBg.onImageDeliveryError}
          dim={soloPlacement.dim}
          blur={soloPlacement.blur}
          timerAlign={soloPlacement.align}
        />
      ) : null}

      {/* Mirror-tab notice: another tab is the single writer for this
          session. Display stays synced; the next explicit action here
          takes over leadership. */}
      {isMirror && !isEnding && (
        <div
          data-timer-obstacle="mirror-banner"
          className="relative z-40 shrink-0 mb-3 max-w-full px-4 py-2 rounded-full border border-amber-500/40 bg-amber-500/10 backdrop-blur-xl text-amber-300 text-xs text-center font-bold uppercase tracking-wider"
        >
          {simple ? "Viewing only" : "Timer is running in another tab of this browser — your next action will take over"}
        </div>
      )}
      {/* Eye-Comfort Dim Layer (Light Mode only) — a full-viewport,
          non-interactive dimmer above ALL focus UI: the whole screen
          (background, timer digits, controls, dock) drops to low
          luminance while every control stays clickable underneath. */}
      {isDimActive && !renderTimer && (
        <div aria-hidden="true" className="focus-dim-overlay" data-testid="focus-dim-overlay" />
      )}
      {/* ─── Category-Specific Presentational Layout Router ─── */}
      <FocusClockProvider store={clockStore}>
        <TimerSurface
          render={renderTimer}
          formattedDisplayTime={formatTime(displayTime)}
          elapsedSeconds={initialClock.elapsedSeconds}
          todayElapsedSeconds={
            !attributedDay || attributedDay === TimezoneService.getUserLocalDate(user?.timezone ?? "UTC")
              ? initialClock.elapsedSeconds
              : 0
          }
          breakSeconds={initialClock.breakSeconds}
          remainingSeconds={countdownSeed !== null ? initialClock.remainingSeconds ?? countdownSeed : null}
          isCountdown={isCountdown}
          isBreak={isBreak}
          phase={phase}
          phaseColor={phaseColor}
          phaseLabel={phaseLabel}
          modeDisplayName={modeDisplayName}
          subjectName={subjectName}
          questData={questData}
          initialSubjectSeconds={initialSubjectSeconds}
          initialTotalSeconds={initialTotalSeconds}
          currentSession={currentSession}
          totalSessions={totalSessions}
          showSessionDots={Boolean(
            activeMode &&
              (activeMode.id === "pomodoro" ||
                activeMode.id === "sprint" ||
                activeMode.id === "5217" ||
                activeMode.id === "animedoro")
          )}
          isPaused={isPaused}
          pauseReason={pauseReason}
          isEnding={isEnding}
          endError={endError}
          flowNudge={flowNudge}
          onOpenBackgroundPicker={renderTimer ? undefined : focusBg.openPicker}
          onTogglePause={handleTogglePause}
          onEndSession={handleEndSession}
          onCompleteQuest={questData ? handleCompleteQuest : undefined}
          onTakeFlowBreak={handleTakeFlowBreak}
          onSkipFlowBreak={handleSkipFlowBreak}
          background={focusBg.activeBackground}
          category={focusBg.activeCategory}
          layoutKey={soloPlacement.layoutKey}
          placement={soloTimerPlacement}
          drag={timerDragConfig}
          formatTime={formatTime}
        />
      </FocusClockProvider>

      {/* End / Complete failure feedback — never fail silently */}
      <AnimatePresence>
        {endError && !renderTimer && (
          <motion.div
            role="alert"
            data-timer-obstacle="end-error"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="fixed bottom-[calc(var(--mobile-bottom-nav-height,0px)+env(safe-area-inset-bottom,0px)+5rem)] md:bottom-36 left-1/2 -translate-x-1/2 z-30 max-w-md w-[calc(100%-2rem)] px-4 py-3 rounded-xl border border-border-subtle bg-bg-panel backdrop-blur-xl text-center pointer-events-none"
          >
            <p className="text-xs font-sans font-semibold text-text-primary leading-relaxed">
              {endError}
            </p>
          </motion.div>
        )}
      </AnimatePresence>


      <style>{`
        @keyframes focusPulseRing {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
      `}</style>

      {/* Quest Completion Popup */}
      <AnimatePresence>
        {showQuestPopup && questData && (
          <motion.div
            key="quest-completion-popup"
            data-focus-quest-popup=""
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.14 } }}
            className="fixed inset-0 z-50 flex items-center justify-center"
          >
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, pointerEvents: "none" }}
              className="absolute inset-0 bg-bg-overlay backdrop-blur-md"
              onClick={() => setShowQuestPopup(false)}
            />

            {/* Modal Box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 12 }}
              transition={{ type: "spring", damping: 28, stiffness: 380 }}
              className="relative z-10 bg-bg-abyss border border-border-subtle p-8 rounded-2xl text-center max-w-md w-full shadow-2xl mx-4"
            >
              <h2 className="text-3xl font-bold text-accent-text-light mb-2" style={{ fontFamily: "var(--aloft-font-interface)" }}>{simple ? "Time\u2019s up" : "TIME\u2019S UP"}</h2>
              <p className="text-text-primary mb-8 font-medium">{questData.title}</p>
              
              <p className="text-sm text-amber-500 dark:text-yellow-400 mb-6 animate-pulse font-sans font-bold tracking-wider uppercase">{simple ? "Done?" : "Did you successfully complete this quest?"}</p>

              <div className="flex flex-col gap-3">
                <button
                  onClick={async () => {
                    setShowQuestPopup(false);
                    if (questPopupTimeoutRef.current) clearTimeout(questPopupTimeoutRef.current);
                    await handleCompleteQuest();
                  }}
                  className="w-full py-3.5 rounded-xl bg-green-500/15 hover:bg-green-500/25 text-green-600 dark:text-green-400 font-bold transition-colors duration-200 border border-green-500/30 shadow-lg"
                >
                  {simple ? "Done" : "Yes, Quest Completed!"}
                </button>
                
                <button
                  onClick={() => {
                    setShowQuestPopup(false);
                    if (questPopupTimeoutRef.current) clearTimeout(questPopupTimeoutRef.current);
                    setPhaseLabel("QUEST OVERTIME");
                    phaseLabelRef.current = "QUEST OVERTIME";
                    setCountdown(null);
                  }}
                  className="w-full py-3.5 rounded-xl bg-bg-panel hover:bg-bg-shadow text-text-primary font-bold transition-colors duration-200 border border-border-subtle"
                >
                  {simple ? "More time" : "No, I Need More Time (Overtime)"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

        {roomOverlay ? (
          // Above the timer, below tool windows/modals. The overlay sets pointer-events:auto on its own hit areas.
          <div className="absolute inset-0 z-20 pointer-events-none" data-focus-room-overlay="true">
            {roomOverlay}
          </div>
        ) : null}
        {/* The desk companion and candle. Not in a study room, whose corners belong to the room. */}
        {!simple && !isRoomVariant && !renderTimer ? (
          <FocusDesk mood={phase === "done" ? "done" : isBreak || isPaused ? "awake" : "focus"} lowPower={lowPower} />
        ) : null}
        <FocusToolWindow />
        <InvisibleSylvie timerAlign={soloPlacement.align} scenic={!focusBg.isClassic} />
        <FocusToolsDock
          dimControl={renderTimer ? undefined : { isDimActive, isLightMode, onToggleDim: toggleDim }}
          keepAwakeControl={{
            isActive: keepAwake.isActive,
            isSupported: keepAwake.isSupported,
            error: keepAwake.error,
            onToggle: keepAwake.toggle,
          }}
        />

        {/* Focus Background Picker Modal Dialogue */}
        {!renderTimer && (
          <FocusBackgroundPicker
            isOpen={focusBg.isPickerOpen}
            onClose={focusBg.closePicker}
            catalog={focusBg.catalog}
            activeCategory={focusBg.activeCategory}
            activeBackground={focusBg.activeBackground}
            isClassic={focusBg.isClassic}
            isPreloadingImage={focusBg.isPreloadingImage}
            loadError={focusBg.loadError || focusBg.syncError}
            onSelectBackground={focusBg.selectBackground}
            userCustomBackgrounds={focusBg.customBackgrounds}
            activeSource={focusBg.activeSource}
            activeCustomBackground={focusBg.activeCustomBackground}
            onSelectCustomBackground={focusBg.selectCustomBackground}
            currentViewport={currentViewport}
          />
        )}
      </div>
    </FocusToolsProvider>
    </FocusRoomShellContext.Provider>
  );
}

function SoloFocusBgContent(props: FocusScreenProps & { onReset?: () => void }) {
  const focusBg = useFocusBackground();
  return <FocusContent {...props} focusBg={focusBg} />;
}

function FocusRoute(props: FocusScreenProps) {
  const params = useSearchParams();
  const roomShell = useFocusRoomShell();
  // Bumped when a session ends with endRedirect={null}: remounting FocusContent is the same
  // fresh start a new visit gets (finishSession already cleared the cache and journal).
  const [resetNonce, setResetNonce] = useState(0);
  const subject = props.target ? props.target.subjectId : params.get("subjectId");
  const quest = props.target ? props.target.questId : params.get("questId");
  const key = `${subject ?? "general"}:${quest ?? "none"}:${resetNonce}`;
  const onReset = () => setResetNonce((n) => n + 1);
  if (roomShell.sharedFocusBg) {
    return <FocusContent key={key} {...props} onReset={onReset} focusBg={roomShell.sharedFocusBg} />;
  }
  return <SoloFocusBgContent key={key} {...props} onReset={onReset} />;
}

export function FocusScreen(props: FocusScreenProps = {}) {
  const { user } = useAuth();
  if (!user) return <div className="min-h-screen bg-bg-void" />;
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg-void" />}>
      <AcousticsProvider>
        <FocusRoute key={user.id} {...props} />
      </AcousticsProvider>
    </Suspense>
  );
}

export default FocusScreen;
