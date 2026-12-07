"use client";

// ============================================================================
// FocusPartyTimerLayoutRouter — Party-Safe Timer Presentation Adapter
// ============================================================================
// Clean separation of concerns:
//   1. TimerDock: Pure visual appearance & materials from Solo layouts
//   2. FocusPartyTimerPresentationAdapter: Party state -> FocusTimerDockProps
//   3. FocusPartyTimerLayoutRouter: Selects the member's dock layout and
//      docks it at the bottom centre of the room for every layout, so the
//      people panel on the left and the backdrop stay clear above it.
// ============================================================================

import React, { memo } from "react";
import { formatFocusTime } from "./focus-party-utils";
import {
  FocusTimerLayoutKey,
  getFocusTimerDockClasses,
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

  // Every layout docks at the bottom centre, like Solo's low Landscape dock.
  const dock = getFocusTimerDockClasses("center");

  return (
    <div
      data-testid="focus-party-timer-router"
      data-timer-position="bottom-center"
      data-layout-key={normKey}
      className={`w-full max-w-2xl px-4 flex flex-col items-center self-center z-20 pointer-events-auto transition-all duration-300 mt-auto mb-3 sm:mb-6 md:mb-8 ${dock.dockAlignment}`}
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
