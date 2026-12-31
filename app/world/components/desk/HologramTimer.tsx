"use client";

import { useEffect, useState } from "react";
import { FocusClockReadout } from "@/app/focus/components/FocusClockContext";
import type { FocusTimerLayoutProps } from "@/app/focus/components/FocusTimerLayoutProps";
import { useFocusTools } from "@/app/focus/components/FocusToolsContext";
import { Hologram, StandUp } from "./Hologram";
import styles from "./desk.module.css";

const REST_MS = 4000;

/** True after a few seconds with no mouse or key while the clock runs: only the clock stays. */
function useRest(running: boolean): boolean {
  const [rest, setRest] = useState(false);
  useEffect(() => {
    if (!running) return;
    let timer = window.setTimeout(() => setRest(true), REST_MS);
    const wake = () => {
      window.clearTimeout(timer);
      setRest(false);
      timer = window.setTimeout(() => setRest(true), REST_MS);
    };
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    events.forEach((name) => window.addEventListener(name, wake));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, wake));
      setRest(false);
    };
  }, [running]);
  return running && rest;
}

/** How much of this countdown has passed. Its whole length is the longest it has been seen to have left. */
function CountdownLine({ countdown, remaining, atLeast }: { countdown: string; remaining: number; atLeast: number }) {
  const [full, setFull] = useState({ countdown, seconds: Math.max(remaining, atLeast) });
  const seconds = Math.max(remaining, atLeast, full.countdown === countdown ? full.seconds : 0);
  if (full.countdown !== countdown || full.seconds !== seconds) setFull({ countdown, seconds });
  const passed = seconds > 0 ? Math.min(1, Math.max(0, 1 - remaining / seconds)) : 0;
  return <div className={styles.progress} aria-hidden="true"><span style={{ transform: `scaleX(${passed})` }} /></div>;
}

/** Escape belongs to an open tool first, so the world's menu must not open over it. */
function useToolsKeepEscape() {
  const { openTools, dockedTools, isDockExpanded } = useFocusTools();
  const open = isDockExpanded || Boolean(openTools?.some((tool) => !dockedTools?.[tool]));
  useEffect(() => {
    if (!open) return;
    const claim = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", claim, true);
    return () => window.removeEventListener("keydown", claim, true);
  }, [open]);
}

export function HologramTimer({ timer, still, leaving, onStandUp, onClosed }: {
  timer: FocusTimerLayoutProps;
  still: boolean;
  leaving: boolean;
  onStandUp: () => void;
  onClosed: () => void;
}) {
  const {
    phase, phaseLabel, isBreak, isPaused, pauseReason, isEnding, isCountdown, subjectName, questData, endError, flowNudge,
    currentSession, totalSessions, showSessionDots, initialTotalSeconds, formatTime,
    onTogglePause, onEndSession, onCompleteQuest, onTakeFlowBreak, onSkipFlowBreak,
  } = timer;
  const done = phase === "done";
  const running = !isPaused && !done;
  const rest = useRest(running);
  useToolsKeepEscape();

  const clock = {
    elapsedSeconds: timer.elapsedSeconds,
    breakSeconds: timer.breakSeconds,
    remainingSeconds: timer.remainingSeconds,
    todayElapsedSeconds: timer.todayElapsedSeconds ?? timer.elapsedSeconds,
  };
  const title = questData?.title ?? (subjectName === "Focus Session" ? "Just focus" : subjectName);
  const state = done ? "Session ended" : isPaused ? (pauseReason === "break-over" ? "Break is over" : "Paused") : "";

  return (
    <Hologram still={still} leaving={leaving}>
      <div className={styles.timer} data-rest={rest || undefined} data-phase={isBreak ? "break" : "focus"} data-paused={isPaused || undefined}>
        <p className={styles.srOnly} aria-live="polite">{state ? `${state}. ${phaseLabel.toLowerCase()}` : phaseLabel.toLowerCase()}</p>
        <div className={styles.head}>
          <span className={styles.phase}>{phaseLabel.toLowerCase()}</span>
          <span className={styles.subject} title={title}>{title}</span>
          {showSessionDots && totalSessions > 1 ? (
            <span className={styles.dots} role="img" aria-label={`Session ${currentSession} of ${totalSessions}`}>
              {Array.from({ length: totalSessions }, (_, i) => <i key={i} data-on={i < currentSession || undefined} />)}
            </span>
          ) : null}
        </div>

        <FocusClockReadout fallback={clock} formatTime={formatTime}>
          {({ formattedDisplayTime, elapsedSeconds, remainingSeconds, todayElapsedSeconds, breakSeconds }) => (
            <>
              <div className={styles.digits} role="timer" data-testid="desk-digits">{formattedDisplayTime}</div>
              {isCountdown && remainingSeconds !== null ? (
                <CountdownLine
                  countdown={`${phase}:${currentSession}`}
                  remaining={remainingSeconds}
                  atLeast={currentSession === 1 && !isBreak ? elapsedSeconds + remainingSeconds : 0}
                />
              ) : null}
              <dl className={styles.totals} data-calm>
                {isCountdown && !isBreak ? <div><dt>Studied</dt><dd>{formatTime(elapsedSeconds)}</dd></div> : null}
                {isBreak && breakSeconds > 0 ? <div><dt>Break</dt><dd>{formatTime(breakSeconds)}</dd></div> : null}
                <div><dt>Today</dt><dd data-testid="desk-today">{formatTime(initialTotalSeconds + todayElapsedSeconds)}</dd></div>
              </dl>
              {flowNudge && onTakeFlowBreak ? (
                <button type="button" className={styles.button} onClick={onTakeFlowBreak}>Stretch break ({formatTime(elapsedSeconds)})?</button>
              ) : null}
            </>
          )}
        </FocusClockReadout>

        {state ? <p className={styles.state}>{pauseReason === "break-over" && isPaused && !done ? "Break is over. Press resume to carry on." : state}</p> : null}
        {endError ? <p className={styles.error} role="alert">{endError}</p> : null}

        <div className={styles.controls} data-calm>
          {done ? (
            <button type="button" className={styles.primary} onClick={onClosed}>New session</button>
          ) : (
            <>
              <button type="button" className={styles.primary} onClick={onTogglePause}>{isPaused ? "Resume" : "Pause"}</button>
              {onTakeFlowBreak && phase === "focus" && timer.remainingSeconds === null ? (
                <button type="button" className={styles.button} onClick={onTakeFlowBreak}>Take break</button>
              ) : null}
              {onSkipFlowBreak && isBreak ? <button type="button" className={styles.button} onClick={onSkipFlowBreak}>Skip break</button> : null}
              <button type="button" className={styles.button} onClick={onEndSession} disabled={isEnding}>{isEnding ? "Ending" : "End"}</button>
              {questData && onCompleteQuest ? (
                <button type="button" className={styles.button} onClick={onCompleteQuest} disabled={isEnding}>Complete quest</button>
              ) : null}
            </>
          )}
          <StandUp onStandUp={onStandUp} pauses={running} />
        </div>
      </div>
    </Hologram>
  );
}
