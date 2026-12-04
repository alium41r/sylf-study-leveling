"use client";

// ============================================================================
// FocusPartyTimerLayoutRouter — Party-Safe Timer Presentation Adapter
// ============================================================================
// Clean separation of concerns:
//   1. TimerDock: Pure visual appearance & materials from Solo layouts
//   2. FocusPartyTimerPresentationAdapter: Party state -> FocusTimerDockProps
//   3. FocusPartyTimerLayoutRouter: Selects the member's dock layout and places
//      it the way Solo Focus does for the same backdrop: full-size dock, the
//      backdrop's timer position (left / right / centre, or auto from the
//      focal point) on md+, Landscape docked low and the others centred.
// ============================================================================

import React, { memo } from "react";
import { formatFocusTime } from "./focus-party-utils";
import {
  FocusTimerPosition,
  FocusTimerLayoutKey,
  getFocusTimerDockClasses,
  normalizeLayoutKey,
  resolveEffectiveTimerPosition,
} from "@/lib/focus-background-types";
import { FocusBackgroundClient } from "@/lib/focus-background-client";
import type { FocusTimerState } from "@/lib/focus-party-types";
import {
  FocusTimerDockProps,
  PrimaryTimerAction,
} from "@/app/focus/components/layouts/FocusTimerDockProps";
import { ClassicTimerDock } from "@/app/focus/components/layouts/ClassicTimerLayout";
import { AnimeTimerDock } from "@/app/focus/components/layouts/AnimeTimerLayout";
import { LandscapeTimerDock } from "@/app/focus/components/layouts/LandscapeTimerLayout";
import { FantasyTimerDock } from "@/app/focus/components/layouts/FantasyTimerLayout";

export interface FocusPartyTimerLayoutProps {
  myTimerState: FocusTimerState;
  myLiveSeconds: number;
  isActionLoading: boolean;
  onAction: () => Promise<void>;
  layoutKey?: string | null;
  background?: FocusBackgroundClient | null;
}

/**
 * Resolves the docking position for the Focus Party timer exactly as Solo
 * Focus does: an explicit backdrop position wins, otherwise "auto" docks
 * opposite the artwork's focal point. Every layout honours it on md+; below md
 * the dock is centred (the alignment classes are md-prefixed). The squad lives
 * in its own column, so the timer area never collides with member cards.
 */
export function resolvePartySafeTimerPosition(
  requestedPosition: FocusTimerPosition | string | null | undefined,
  focalX: number | null | undefined,
  // Kept for call-site compatibility; placement no longer depends on layout.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _layoutKey?: FocusTimerLayoutKey
): "left" | "right" | "center" {
  return resolveEffectiveTimerPosition(requestedPosition, focalX);
}

// ── FocusPartyTimerPresentationAdapter ────────────────────────────────────────
// Pure presentational adapter that translates Party state into the shared
// FocusTimerDockProps contract without passing any Solo-specific concepts
// (Pomodoro authority, Flowtime, Quests, daily totals machinery).
export interface FocusPartyTimerPresentationAdapterProps extends FocusPartyTimerLayoutProps {
  layoutKey: FocusTimerLayoutKey;
  children: (dockProps: FocusTimerDockProps) => React.ReactElement;
}

export const FocusPartyTimerPresentationAdapter = memo(function FocusPartyTimerPresentationAdapter({
  myTimerState,
  myLiveSeconds,
  isActionLoading,
  onAction,
  layoutKey,
  children,
}: FocusPartyTimerPresentationAdapterProps) {
  const isFocusing = myTimerState === "FOCUSING";
  const isPaused = myTimerState === "PAUSED";
  const isNotStarted = myTimerState === "NOT_STARTED";

  // Semantic status colors & labels (preserving theme tokens vs timer state distinction)
  const phaseColor = isFocusing ? "#34d399" : isPaused ? "#f59e0b" : "#94a3b8";
  const phaseLabel = isFocusing ? "FOCUSING" : isPaused ? "PAUSED" : "NOT STARTED";

  // Party Action Semantics: Only real Party actions (Start Focus / Pause / Resume)
  const primaryAction: PrimaryTimerAction = {
    label: isNotStarted ? "Start Focus" : isPaused ? "Resume" : "Pause",
    icon: isNotStarted || isPaused ? "play" : "pause",
    onClick: onAction,
    isLoading: isActionLoading,
    disabled: isActionLoading,
    testId: isFocusing ? "pause-timer-btn" : isPaused ? "resume-timer-btn" : "start-timer-btn",
  };

  // Celestial/horology ticks & progress: 60-second sweep during active focus
  const activeSecond = Math.max(0, Math.floor(myLiveSeconds)) % 60;
  const progressPercent = ((Math.max(0, Math.floor(myLiveSeconds)) % 60) / 60) * 100;

  const dockProps: FocusTimerDockProps = {
    formattedDisplayTime: formatFocusTime(myLiveSeconds),
    phaseColor,
    phaseLabel,
    isPaused,
    pauseReason: isPaused ? "manual" : undefined,
    isFocusing,
    isNotStarted,
    progressPercent,
    activeSecond,
    isCountdown: false,
    primaryAction,
    density: "default",
    context: "party",
    testId: `party-timer-dock-${layoutKey}`,
  };

  return children(dockProps);
});

// ── Main Layout Router ────────────────────────────────────────────────────────
export const FocusPartyTimerLayoutRouter = memo(function FocusPartyTimerLayoutRouter(
  props: FocusPartyTimerLayoutProps
) {
  const normKey = normalizeLayoutKey(props.layoutKey);

  // Determine Party-safe docking alignment
  const safePosition = resolvePartySafeTimerPosition(
    props.background?.timerPosition,
    props.background?.focalX,
    normKey
  );

  const dock = getFocusTimerDockClasses(safePosition);
  // Landscape docks low over the horizon in Solo; the others float mid-scene.
  const vertical = normKey === "landscape" ? "mt-auto mb-3 sm:mb-6 md:mb-8" : "my-auto py-2";

  return (
    <div
      data-testid="focus-party-timer-router"
      data-timer-position={safePosition}
      data-layout-key={normKey}
      className={`w-full max-w-2xl px-4 flex flex-col items-center self-center z-20 pointer-events-auto transition-all duration-300 ${vertical} ${dock.dockAlignment} ${dock.margin}`}
    >
      <FocusPartyTimerPresentationAdapter {...props} layoutKey={normKey}>
        {(dockProps) => {
          switch (normKey) {
            case "anime":
              return <AnimeTimerDock {...dockProps} />;
            case "landscape":
              return <LandscapeTimerDock {...dockProps} />;
            case "fantasy":
              return <FantasyTimerDock {...dockProps} />;
            case "classic":
            default:
              return <ClassicTimerDock {...dockProps} />;
          }
        }}
      </FocusPartyTimerPresentationAdapter>
    </div>
  );
});
