"use client";

// ============================================================================
// FocusPartyTimerLayoutRouter — Party-Safe Timer Presentation Adapter
// ============================================================================
// Clean separation of concerns:
//   1. TimerDock: Pure visual appearance & materials from Solo layouts
//   2. FocusPartyTimerPresentationAdapter: Party state -> FocusTimerDockProps
//   3. FocusPartyTimerLayoutRouter: Selects the member's dock layout (Classic,
//      Anime, Landscape, Fantasy) and always centers the timer both vertically
//      and horizontally in the Focus Party stage, keeping it clear of the
//      top-left squad panel and top controls without altering Solo Focus.
// ============================================================================

import React, { memo } from "react";
import { formatFocusTime } from "./focus-party-utils";
import {
  FocusTimerPosition,
  FocusTimerLayoutKey,
  normalizeLayoutKey,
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
 * Focus Party always centers the timer dock regardless of the backdrop's
 * Solo Focus horizontal docking preference or focal point, keeping the timer
 * balanced between the left squad panel and the right toast/control lane.
 */
export function resolvePartySafeTimerPosition(
  // Parameters retained for call-site compatibility with Solo Focus helpers.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _requestedPosition: FocusTimerPosition | string | null | undefined,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _focalX: number | null | undefined,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _layoutKey?: FocusTimerLayoutKey
): "left" | "right" | "center" {
  return "center";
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

  // Focus Party always keeps the timer centered across every layout and backdrop.
  const safePosition = resolvePartySafeTimerPosition(
    props.background?.timerPosition,
    props.background?.focalX,
    normKey
  );

  return (
    <div
      data-testid="focus-party-timer-router"
      data-timer-position={safePosition}
      data-layout-key={normKey}
      className="w-full max-w-2xl px-2 sm:px-4 flex flex-col items-center justify-center self-center m-auto py-2 z-20 pointer-events-auto transition-all duration-300"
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
