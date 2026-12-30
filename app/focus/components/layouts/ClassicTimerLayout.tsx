// ============================================================================
// Classic Timer Layout (formerly "Landscape"; the only timer framing)
// ============================================================================
// Cinematic, spacious, and minimally obstructive timer overlay.
// - Philosophy: IMAGE FIRST, TIMER SECOND, CONTROLS THIRD.
// - Eliminates heavy glass box chrome in favor of floating typography directly over the scene.
// - Localized soft vignette / contrast backing to ensure legibility across bright vistas.
// - Docked in the lower third (left, right, or center) based on timerPosition / focalX.
// - State-aware controls: only displays actions relevant to the current timer phase.
// - Mobile-optimized: compact lower layout preserving 70%+ of scenic artwork.
// ============================================================================
"use client";

import React, { memo } from "react";
import { Play, Pause, Square, Coffee, FastForward, CheckCircle2, Loader2 } from "lucide-react";
import { FocusTimerLayoutProps } from "../FocusTimerLayoutProps";
import {
  resolveEffectiveTimerPosition,
  getFocusTimerDockClasses,
} from "@/lib/focus-background-types";
import {
  useFocusClockLive,
  formatClockSeconds,
  type FocusClockSnapshot,
} from "../FocusClockContext";
import { getTimerHeightClasses, getTimerScaleStyle } from "@/lib/focus-timer-customization";
import { FocusTimerDockProps } from "./FocusTimerDockProps";
import { DraggableTimerFrame } from "../DraggableTimerFrame";
import { useFocusRoomShell } from "../FocusSessionBar";
import { useSuperSimple } from "@/app/components/super-simple";
import "./classic-simple.css";

interface ClassicClockExtras {
  hasScenicBackdrop?: boolean;
  clockFallback?: FocusClockSnapshot;
  initialTotalSeconds?: number;
  isBreak?: boolean;
  formatTime?: (seconds: number) => string;
  /** Hides the subject/phase label inside the dock when FocusSessionBar already displays it (or when generic). */
  hideContextLabel?: boolean;
  /** In Study Room mode, show a real subject label only on compact viewports where roomBar hides .subject. */
  contextLabelMobileOnly?: boolean;
}

const ClassicClockDigits = memo(function ClassicClockDigits({
  fallbackDisplayTime,
  density,
  phaseColor,
  hasScenicBackdrop,
  formatTime,
}: {
  fallbackClock?: FocusClockSnapshot;
  fallbackDisplayTime: string;
  density: "default" | "compact";
  phaseColor: string;
  hasScenicBackdrop: boolean;
  formatTime?: (seconds: number) => string;
}) {
  const live = useFocusClockLive();
  const formatted =
    live && formatTime
      ? formatTime(live.remainingSeconds !== null ? live.remainingSeconds : live.elapsedSeconds)
      : fallbackDisplayTime;

  return (
    <div
      data-testid="my-live-timer"
      data-simple-digits
      className={`${
        density === "compact"
          ? "text-4xl xs:text-5xl sm:text-6xl"
          : "text-4xl xs:text-5xl sm:text-6xl md:text-[4.75rem]"
      } font-medium font-sans tracking-tight tabular-nums leading-none whitespace-nowrap my-1 select-none max-w-full ${
        hasScenicBackdrop ? "text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.9)]" : "text-[var(--text-primary)]"
      } text-center`}
      style={{
        fontVariantNumeric: "tabular-nums",
        textShadow: hasScenicBackdrop
          ? `0 0 24px rgba(0,0,0,0.85), 0 0 16px color-mix(in srgb, ${phaseColor} 25%, transparent)`
          : `0 0 18px color-mix(in srgb, ${phaseColor} 15%, transparent)`,
      }}
    >
      {formatted}
    </div>
  );
});

const ClassicTelemetryRow = memo(function ClassicTelemetryRow({
  isPaused,
  pauseReason,
  isBreak,
  isCountdown = false,
  initialTotalSeconds,
  elapsedFormatted,
  breakFormatted,
  dailyTotalFormatted,
  hasScenicBackdrop,
  formatTime,
}: {
  fallbackClock?: FocusClockSnapshot;
  isPaused: boolean;
  pauseReason?: string;
  isBreak: boolean;
  isCountdown?: boolean;
  initialTotalSeconds?: number;
  elapsedFormatted?: string | null;
  breakFormatted?: string | null;
  dailyTotalFormatted?: string | null;
  hasScenicBackdrop: boolean;
  formatTime?: (seconds: number) => string;
}) {
  const live = useFocusClockLive();
  // In count-up (non-countdown) mode, the main digits already display elapsed time,
  // so avoid repeating "Elapsed 00:00:17" directly beneath "00:00:17".
  const showElapsed = Boolean(isCountdown && (live && formatTime ? formatTime(live.elapsedSeconds) : elapsedFormatted));
  const liveElapsed = showElapsed
    ? live && formatTime
      ? formatTime(live.elapsedSeconds)
      : elapsedFormatted
    : null;
  const liveBreak =
    live && formatTime
      ? live.breakSeconds > 0 && isBreak
        ? formatTime(live.breakSeconds)
        : null
      : breakFormatted;
  const liveDaily =
    live && formatTime && initialTotalSeconds !== undefined
      ? formatTime(initialTotalSeconds + live.todayElapsedSeconds)
      : dailyTotalFormatted;

  if (!liveElapsed && !isPaused && !liveDaily && !liveBreak) return null;

  const hasLeft = Boolean(isPaused || liveElapsed);

  return (
    <div
      className={`flex flex-wrap items-center ${
        hasLeft ? "justify-between" : "justify-center"
      } gap-x-3 gap-y-0.5 w-full min-w-0 text-[11px] font-mono ${
        hasScenicBackdrop ? "text-white/70" : "text-[var(--text-secondary)]"
      } mt-1 px-1`}
    >
      {hasLeft && (
        <div>
          {isPaused ? (
            <span className="text-amber-400 font-bold font-sans tracking-widest uppercase text-xs animate-pulse">
              {pauseReason === "break-over" ? "Break Over • Press Resume" : "Session Paused"}
            </span>
          ) : liveElapsed ? (
            <span data-simple-hide className={hasScenicBackdrop ? "text-white/60" : "text-[var(--text-muted)]"}>
              Elapsed{" "}
              <strong className={`${hasScenicBackdrop ? "text-white/95" : "text-[var(--text-primary)]"} font-medium tabular-nums`}>
                {liveElapsed}
              </strong>
            </span>
          ) : null}
        </div>
      )}

      <div className="flex items-center gap-2">
        {liveDaily && (
          <span data-simple-hide className={hasScenicBackdrop ? "text-white/60" : "text-[var(--text-muted)]"}>
            Daily Total{" "}
            <strong className={`${hasScenicBackdrop ? "text-white/95" : "text-[var(--text-primary)]"} font-medium tabular-nums`}>
              {liveDaily}
            </strong>
          </span>
        )}
        {liveBreak && (
          <span className="text-emerald-400">
            Break <strong className="font-medium tabular-nums">{liveBreak}</strong>
          </span>
        )}
      </div>
    </div>
  );
});

const ClassicProgressLine = memo(function ClassicProgressLine({
  fallbackProgressPercent,
  phaseColor,
  hasScenicBackdrop,
  hasLiveFormatter,
}: {
  fallbackClock?: FocusClockSnapshot;
  fallbackProgressPercent: number;
  phaseColor: string;
  hasScenicBackdrop: boolean;
  hasLiveFormatter: boolean;
}) {
  const live = useFocusClockLive();
  const progressPercent =
    live && hasLiveFormatter && live.remainingSeconds !== null
      ? Math.max(
          0,
          Math.min(100, (live.elapsedSeconds / (live.elapsedSeconds + live.remainingSeconds || 1)) * 100)
        )
      : fallbackProgressPercent;

  return (
    <div
      className={`w-full h-[2.5px] rounded-full ${
        hasScenicBackdrop ? "bg-white/15" : "bg-[var(--track-bg)]"
      } overflow-hidden my-2`}
    >
      <div
        className="h-full w-full origin-left rounded-full transition-transform duration-300"
        style={{
          transform: `scaleX(${Math.max(0, Math.min(1, progressPercent / 100))})`,
          background: `linear-gradient(90deg, color-mix(in srgb, ${phaseColor} 80%, transparent), ${phaseColor})`,
          boxShadow: `0 0 8px ${phaseColor}`,
        }}
      />
    </div>
  );
});

const ClassicStretchNudgeButton = memo(function ClassicStretchNudgeButton({
  stretchNudge,
  formatTime,
}: {
  fallbackClock?: FocusClockSnapshot;
  stretchNudge: NonNullable<FocusTimerDockProps["stretchNudge"]>;
  formatTime?: (seconds: number) => string;
}) {
  const live = useFocusClockLive();
  const message =
    live && formatTime
      ? `Stretch break (${formatTime(live.elapsedSeconds)})?`
      : stretchNudge.message;

  return (
    <button
      data-simple-hide
      onClick={stretchNudge.onAction}
      className="mt-2 w-full py-1.5 px-3 max-sm:min-h-11 rounded-xl border border-amber-400/40 bg-amber-500/20 text-amber-400 text-xs font-sans font-bold uppercase tracking-wider hover:bg-amber-500/30 transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
    >
      <Coffee className="w-3.5 h-3.5" />
      <span>{message}</span>
    </button>
  );
});

// ── Reusable Presentational Classic Dock ───────────────────────────────────
export const ClassicTimerDock = memo(function ClassicTimerDock({
  formattedDisplayTime,
  phaseColor,
  phaseLabel,
  isPaused = false,
  pauseReason,
  isFocusing = false,
  title,
  subtitle,
  elapsedFormatted,
  breakFormatted,
  dailyTotalFormatted,
  progressPercent = 100,
  isCountdown = false,
  sessionDots,
  stretchNudge,
  primaryAction,
  secondaryActions,
  density = "default",
  context = "solo",
  testId = "party-timer-dock-classic",
  hasScenicBackdrop = true,
  clockFallback,
  initialTotalSeconds,
  isBreak = false,
  formatTime,
  hideContextLabel = false,
  contextLabelMobileOnly = false,
}: FocusTimerDockProps & ClassicClockExtras) {
  const fallbackClock: FocusClockSnapshot = clockFallback ?? {
    elapsedSeconds: 0,
    breakSeconds: 0,
    remainingSeconds: isCountdown ? 1 : null,
    todayElapsedSeconds: 0,
  };
  const liveFormatTime = clockFallback ? formatTime : undefined;
  const { simple } = useSuperSimple();
  const hasSessionDots = Boolean(sessionDots && sessionDots.total > 1);
  const showContextLabel = !hideContextLabel;
  const showHeaderRow = showContextLabel || hasSessionDots;

  return (
    <div
      data-testid={testId}
      data-simple-dock
      className={`relative flex flex-col items-center text-center ${
        density === "compact"
          ? "px-4 py-3 sm:px-5 sm:py-3.5 max-w-[360px] sm:max-w-[420px]"
          : "px-5 py-3.5 sm:px-7 sm:py-5 max-w-[390px] xs:max-w-[440px] sm:max-w-[500px] md:max-w-[540px]"
      } rounded-2xl sm:rounded-3xl ${
        hasScenicBackdrop
          ? "bg-black/30 backdrop-blur-[6px] backdrop-saturate-[160%] border border-white/[0.12] text-white"
          : "bg-[var(--surface-1)]/90 backdrop-blur-md border border-[var(--border-subtle)] text-[var(--text-primary)] shadow-[var(--card-shadow)]"
      } transition-all w-full select-none overflow-hidden`}
      style={
        hasScenicBackdrop
          ? {
              boxShadow: `
                inset 0 1px 1.5px 0 rgba(255, 255, 255, 0.25),
                inset 0 -1px 1px 0 rgba(255, 255, 255, 0.05),
                0 16px 36px -8px rgba(0, 0, 0, 0.65),
                0 0 20px -2px color-mix(in srgb, ${phaseColor} 8%, transparent)
              `,
            }
          : undefined
      }
    >
      {/* Top Specular Sheen */}
      <div
        className="absolute inset-x-8 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      {/* Subject / Context & Session Dots (omitted when FocusSessionBar already renders it) */}
      {showHeaderRow && (
        <div
          className={`flex items-center ${
            showContextLabel ? "justify-between" : "justify-end"
          } w-full px-1 mb-0.5 ${!hasSessionDots && contextLabelMobileOnly ? "lg:hidden" : ""}`}
        >
          {showContextLabel && (
            <div className={`flex items-center gap-1.5 truncate ${contextLabelMobileOnly ? "lg:hidden" : ""}`}>
              {context === "party" ? (
                <span
                  data-testid="my-timer-badge"
                  className="px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-[0.16em] uppercase backdrop-blur-md border border-white/10 bg-black/30 shadow-sm"
                  style={{
                    fontFamily: "var(--aloft-font-interface)",
                    color: phaseColor,
                  }}
                >
                  {phaseLabel}
                </span>
              ) : (title || subtitle) ? (
                <div className="flex items-center gap-1.5 text-center truncate">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: phaseColor, boxShadow: `0 0 6px ${phaseColor}` }}
                  />
                  <span
                    className={`text-xs font-medium ${
                      hasScenicBackdrop ? "text-white/90" : "text-[var(--text-primary)]"
                    } truncate max-w-[min(240px,60vw)] tracking-wide`}
                  >
                    {title || subtitle}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-center">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: phaseColor, boxShadow: `0 0 6px ${phaseColor}` }}
                  />
                  <span
                    className={`text-xs font-medium ${
                      hasScenicBackdrop ? "text-white/70" : "text-[var(--text-secondary)]"
                    } tracking-wide uppercase font-sans`}
                  >
                    {phaseLabel}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Session Dots on Top Right if Pomodoro */}
          {hasSessionDots && sessionDots && (
            <div
              className="flex items-center gap-1 ml-2 shrink-0"
              title={`Session ${sessionDots.current} of ${sessionDots.total}`}
            >
              {Array.from({ length: sessionDots.total }).map((_, i) => (
                <span
                  key={i}
                  className="w-1.5 h-1.5 rounded-full transition-all"
                  style={{
                    backgroundColor:
                      i + 1 <= sessionDots.current
                        ? phaseColor
                        : hasScenicBackdrop
                        ? "rgba(255, 255, 255, 0.25)"
                        : "var(--border-subtle)",
                    boxShadow: i + 1 === sessionDots.current ? `0 0 6px ${phaseColor}` : "none",
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Large Cinematic Digits (1 Hz isolated leaf) */}
      <ClassicClockDigits
        fallbackClock={fallbackClock}
        fallbackDisplayTime={formattedDisplayTime}
        density={density}
        phaseColor={phaseColor}
        hasScenicBackdrop={hasScenicBackdrop}
        formatTime={liveFormatTime}
      />

      {/* Telemetry Row (1 Hz isolated leaf) */}
      <ClassicTelemetryRow
        fallbackClock={fallbackClock}
        isPaused={isPaused}
        pauseReason={pauseReason}
        isBreak={isBreak}
        isCountdown={isCountdown}
        initialTotalSeconds={initialTotalSeconds}
        elapsedFormatted={elapsedFormatted}
        breakFormatted={breakFormatted}
        dailyTotalFormatted={dailyTotalFormatted}
        hasScenicBackdrop={hasScenicBackdrop}
        formatTime={liveFormatTime}
      />

      {/* Minimalist Progress Line (1 Hz isolated leaf) */}
      {isCountdown && (
        <ClassicProgressLine
          fallbackClock={fallbackClock}
          fallbackProgressPercent={progressPercent}
          phaseColor={phaseColor}
          hasScenicBackdrop={hasScenicBackdrop}
          hasLiveFormatter={Boolean(liveFormatTime)}
        />
      )}

      {/* Flowtime stretch-break nudge */}
      {stretchNudge && (
        <ClassicStretchNudgeButton
          fallbackClock={fallbackClock}
          stretchNudge={stretchNudge}
          formatTime={liveFormatTime}
        />
      )}

      {/* ─── State-Aware Cinematic Controls Strip ──────────────────── */}
      {(primaryAction || (secondaryActions && secondaryActions.length > 0)) && (
        <div
          className={`mt-2.5 pt-2.5 border-t ${
            hasScenicBackdrop ? "border-white/10" : "border-[var(--border-subtle)]"
          } w-full flex flex-wrap items-center justify-center gap-2`}
        >
          {primaryAction && (
            <button
              type="button"
              data-testid={
                primaryAction.testId ||
                (isFocusing ? "pause-timer-btn" : isPaused ? "resume-timer-btn" : "start-timer-btn")
              }
              onClick={primaryAction.onClick}
              disabled={primaryAction.disabled || primaryAction.isLoading}
              className={`flex items-center justify-center gap-1.5 px-4 sm:px-5 py-2 max-sm:min-h-10 rounded-full border text-xs font-bold uppercase tracking-wider font-sans transition-colors shadow-md cursor-pointer disabled:opacity-50 ${
                isPaused
                  ? "bg-amber-500/25 hover:bg-amber-500/35 border-amber-400/40 text-amber-300"
                  : hasScenicBackdrop
                  ? "bg-white/[0.14] hover:bg-white/[0.24] border-white/25 text-white"
                  : "bg-[var(--surface-2)] hover:bg-[var(--chip-bg)] border-[var(--border-subtle)] text-[var(--text-primary)]"
              }`}
              style={
                hasScenicBackdrop
                  ? {
                      boxShadow: "inset 0 1px 1px rgba(255, 255, 255, 0.25), 0 4px 14px rgba(0, 0, 0, 0.35)",
                    }
                  : undefined
              }
            >
              {primaryAction.isLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : primaryAction.icon === "play" ? (
                <>
                  <Play className="w-3.5 h-3.5 text-amber-400 fill-current" />
                  <span>{primaryAction.label}</span>
                </>
              ) : (
                <>
                  <Pause className={`w-3.5 h-3.5 ${hasScenicBackdrop ? "text-white" : "text-[var(--text-primary)]"} fill-current`} />
                  <span>{primaryAction.label}</span>
                </>
              )}
            </button>
          )}

          {secondaryActions?.map((sec, idx) => (
            <button
              key={idx}
              type="button"
              data-testid={sec.testId}
              onClick={sec.onClick}
              disabled={sec.disabled || sec.isLoading}
              className={`flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 max-sm:min-h-10 rounded-full text-xs font-bold uppercase tracking-wider font-sans transition-colors cursor-pointer disabled:opacity-50 ${
                sec.variant === "end"
                  ? hasScenicBackdrop
                    ? "bg-black/35 hover:bg-red-500/20 border border-white/10 hover:border-red-500/30 text-white/70 hover:text-red-300"
                    : "bg-[var(--surface-2)] hover:bg-red-500/15 border border-[var(--border-subtle)] hover:border-red-500/40 text-[var(--text-secondary)] hover:text-red-500"
                  : sec.variant === "complete"
                  ? "simple-quiet-complete w-full mt-1 flex items-center justify-center gap-1.5 py-2 px-4 rounded-full bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-400/50 text-white shadow-lg shadow-emerald-950/40"
                  : sec.variant === "break"
                  ? "bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-400"
                  : hasScenicBackdrop
                  ? "bg-white/10 hover:bg-white/20 border border-white/20 text-white/90"
                  : "bg-[var(--surface-2)] hover:bg-[var(--chip-bg)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              }`}
              style={
                hasScenicBackdrop
                  ? {
                      boxShadow:
                        sec.variant === "end"
                          ? "inset 0 1px 1px rgba(255, 255, 255, 0.08)"
                          : "inset 0 1px 1px rgba(255, 255, 255, 0.15)",
                    }
                  : undefined
              }
            >
              {sec.icon === "square" && <Square className="w-2.5 h-2.5 fill-current" />}
              {sec.icon === "coffee" && <Coffee className="w-3.5 h-3.5" />}
              {sec.icon === "fast-forward" && <FastForward className="w-3.5 h-3.5" />}
              {sec.icon === "check" && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-200" />}
              <span>{simple && sec.variant === "complete" ? "Done" : sec.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export const ClassicTimerLayout = memo(function ClassicTimerLayout({
  formattedDisplayTime,
  elapsedSeconds,
  todayElapsedSeconds = elapsedSeconds,
  breakSeconds,
  remainingSeconds,
  isCountdown,
  isBreak,
  phase,
  phaseColor,
  phaseLabel,
  subjectName,
  questData,
  initialTotalSeconds,
  currentSession,
  totalSessions,
  showSessionDots,
  isPaused,
  pauseReason,
  isEnding,
  flowNudge,
  onTogglePause,
  onEndSession,
  onCompleteQuest,
  onTakeFlowBreak,
  onSkipFlowBreak,
  background,
  formatTime,
  placement,
  drag,
  isPreview = false,
}: FocusTimerLayoutProps) {
  const roomShell = useFocusRoomShell();
  const isRoom = roomShell.isRoom;
  const dockTitle = questData ? questData.title : subjectName;
  const isGenericTitle = !dockTitle || dockTitle === "Focus Session";
  // Solo Focus already displays subject/quest & phase in FocusSessionBar; Study Room hides generic "Focus Session"
  // and only displays a real subject/quest inside the dock below desktop (where roomBar hides .subject).
  const hideContextLabel = !isRoom || isGenericTitle;
  const contextLabelMobileOnly = isRoom && !isGenericTitle;

  // 1. Resolve Effective Docking Position (explicit admin setting wins over focalX heuristic)
  const effectivePosition =
    placement?.align ??
    resolveEffectiveTimerPosition(background?.timerPosition, background?.focalX);

  // Outer docking placement (controls screen positioning ONLY, not inner alignment)
  const dockClasses = getFocusTimerDockClasses(effectivePosition, isPreview);
  const timerHeight = placement?.height ?? "bottom";

  // Progress percentage for subtle cinematic bar
  const progressPercent =
    isCountdown && remainingSeconds !== null
      ? Math.max(0, Math.min(100, (elapsedSeconds / (elapsedSeconds + remainingSeconds || 1)) * 100))
      : 100;
  const safeFormatTime = formatTime ?? formatClockSeconds;
  const fallbackClock: FocusClockSnapshot = {
    elapsedSeconds,
    breakSeconds,
    remainingSeconds,
    todayElapsedSeconds,
  };

  // Map Solo actions to contract
  const primaryAction =
    phase !== "done"
      ? {
          label: isPaused ? "Resume" : "Pause",
          icon: isPaused ? ("play" as const) : ("pause" as const),
          onClick: onTogglePause,
        }
      : undefined;

  const secondaryActions = [];
  if (onTakeFlowBreak && phase === "focus" && remainingSeconds === null) {
    secondaryActions.push({
      label: "Take Break",
      icon: "coffee" as const,
      onClick: onTakeFlowBreak,
      variant: "break" as const,
    });
  }
  if (onSkipFlowBreak && isBreak) {
    secondaryActions.push({
      label: "Skip Break",
      icon: "fast-forward" as const,
      onClick: onSkipFlowBreak,
      variant: "skip" as const,
    });
  }
  secondaryActions.push({
    label: isEnding ? "Ending..." : "End",
    icon: "square" as const,
    onClick: onEndSession,
    variant: "end" as const,
    disabled: isEnding,
  });
  if (questData && onCompleteQuest) {
    secondaryActions.push({
      label: "Complete Quest",
      icon: "check" as const,
      onClick: onCompleteQuest,
      variant: "complete" as const,
      disabled: isEnding,
    });
  }

  return (
    <div className="w-full flex-1 min-h-0 min-w-0 flex flex-col justify-between pt-2 pb-2 sm:pt-4 sm:pb-6 px-2 sm:px-4 md:px-8 z-10 select-none">
      {/* ─── Lower-Third Cinematic HUD ─────────────────────────────────── */}
      {/* Positioned towards bottom so scenic vista remains wide open above */}
      <div
        data-timer-height={timerHeight}
        className={`w-full flex flex-col ${getTimerHeightClasses(timerHeight)} ${dockClasses.dockAlignment} ${dockClasses.margin}`}
        style={getTimerScaleStyle(placement?.size)}
      >
        <DraggableTimerFrame
          drag={drag}
          enabled={!isPreview}
          hasScenicBackdrop={Boolean(background)}
          className="w-full max-w-[500px]"
        >
          <ClassicTimerDock
            formattedDisplayTime={formattedDisplayTime}
            phaseColor={phaseColor}
            phaseLabel={phaseLabel}
            isPaused={isPaused}
            pauseReason={pauseReason}
            isFocusing={phase === "focus"}
            isNotStarted={false}
            title={dockTitle}
            hideContextLabel={hideContextLabel}
            contextLabelMobileOnly={contextLabelMobileOnly}
            elapsedFormatted={safeFormatTime(elapsedSeconds)}
            dailyTotalFormatted={safeFormatTime(initialTotalSeconds + todayElapsedSeconds)}
            breakFormatted={breakSeconds > 0 && isBreak ? safeFormatTime(breakSeconds) : null}
            progressPercent={progressPercent}
            isCountdown={isCountdown}
            sessionDots={showSessionDots ? { current: currentSession, total: totalSessions } : null}
            stretchNudge={
              flowNudge && onTakeFlowBreak
                ? {
                    message: `Stretch break (${safeFormatTime(elapsedSeconds)})?`,
                    onAction: onTakeFlowBreak,
                  }
                : null
            }
            primaryAction={primaryAction}
            secondaryActions={secondaryActions}
            density={placement?.density ?? "default"}
            context="solo"
            testId="solo-timer-dock-classic"
            hasScenicBackdrop={Boolean(background)}
            clockFallback={fallbackClock}
            initialTotalSeconds={initialTotalSeconds}
            isBreak={isBreak}
            formatTime={safeFormatTime}
          />
        </DraggableTimerFrame>
      </div>
    </div>
  );
});
