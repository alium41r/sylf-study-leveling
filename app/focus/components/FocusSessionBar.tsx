"use client";

import { createContext, memo, useContext } from "react";
import { Compass, Scaling } from "lucide-react";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import type { useFocusBackground } from "../hooks/useFocusBackground";
import type { FocusTimerLayoutProps } from "./FocusTimerLayoutProps";
import { FocusScalePopover, ScaleStepperRow } from "./FocusScalePopover";
import { TIMER_SCALE_STEPS } from "@/lib/focus-tool-window-preference";
import { formatBackdropDisplayName } from "@/lib/focus-background-client";
import styles from "./FocusSessionBar.module.css";

export type SharedFocusBackgroundState = ReturnType<typeof useFocusBackground>;

export interface FocusRoomShellValue {
  isRoom: boolean;
  roomId?: number | null;
  suppressBackground?: boolean;
  sharedFocusBg?: SharedFocusBackgroundState;
  isScenic?: boolean;
}

const DEFAULT_FOCUS_ROOM_SHELL: FocusRoomShellValue = {
  isRoom: false,
  roomId: null,
  suppressBackground: false,
};

export const FocusRoomShellContext = createContext<FocusRoomShellValue>(DEFAULT_FOCUS_ROOM_SHELL);

export function useFocusRoomShell(): FocusRoomShellValue {
  return useContext(FocusRoomShellContext);
}

type FocusSessionBarProps = Pick<
  FocusTimerLayoutProps,
  | "phaseLabel"
  | "modeDisplayName"
  | "subjectName"
  | "questData"
  | "isPaused"
  | "background"
  | "onOpenBackgroundPicker"
> & {
  /** Timer card size; the size control is hidden when no handler is given. */
  timerScale?: number;
  onTimerScaleChange?: (scale: number) => void;
};

export const FocusSessionBar = memo(function FocusSessionBar({
  phaseLabel,
  modeDisplayName,
  subjectName,
  questData,
  isPaused,
  background,
  onOpenBackgroundPicker,
  timerScale = 1,
  onTimerScaleChange,
}: FocusSessionBarProps) {
  const roomShell = useFocusRoomShell();
  const isRoom = roomShell.isRoom;

  // In Study Room mode, keep "Focus Session" strictly inside the timer dock to avoid duplicate chrome.
  const title = questData?.title || (isRoom && subjectName === "Focus Session" ? "" : subjectName);
  const environment = formatBackdropDisplayName(background?.name, "Classic Sylf");
  const status = isPaused ? "Paused" : phaseLabel;
  const upperPhase = phaseLabel.toUpperCase();
  const isDefaultFocusState = !isPaused && (upperPhase === "FOCUS" || upperPhase === "FREE FLOW");
  const showMode = modeDisplayName.toUpperCase() !== upperPhase;
  const showStatusInRoom = !isDefaultFocusState;

  return (
    <div
      className={isRoom ? `${styles.bar} ${styles.roomBar}` : styles.bar}
      role="group"
      aria-label="Focus session"
      data-testid="focus-session-bar"
      data-focus-session-bar=""
      data-timer-obstacle="session-bar"
      data-no-pager-swipe=""
      data-room-bar={isRoom ? "true" : undefined}
      data-scenic={roomShell.isScenic ? "true" : undefined}
    >
      {!isRoom || showStatusInRoom ? (
        <span
          className={styles.status}
          title={isPaused ? `${phaseLabel} · Paused` : phaseLabel}
        >
          <span
            className={styles.dot}
            aria-hidden="true"
            data-paused={isPaused}
          />
          <span className={styles.statusLabel}>{status}</span>
        </span>
      ) : null}
      {!isRoom && showMode && (
        <span className={styles.mode} title={modeDisplayName}>
          {modeDisplayName}
        </span>
      )}
      {isRoom && showMode && !isDefaultFocusState && (
        <span className={styles.mode} title={modeDisplayName}>
          {modeDisplayName}
        </span>
      )}
      {title && (
        <span
          className={styles.subject}
          title={questData && subjectName ? `${title} · ${subjectName}` : title}
        >
          {title}
        </span>
      )}
      <button
        type="button"
        className={styles.environment}
        onClick={onOpenBackgroundPicker}
        disabled={!onOpenBackgroundPicker}
        aria-label={`Change backdrop: ${environment}`}
        aria-haspopup="dialog"
        title={`Change backdrop: ${environment} (Alt+B)`}
      >
        <Compass size={14} aria-hidden="true" />
        <span className={styles.environmentName}>{environment}</span>
      </button>
      {onTimerScaleChange && (
        <span className={styles.sizeWrap}>
          <FocusScalePopover
            label="Timer size"
            align={isRoom ? "right" : "center"}
            triggerClassName={styles.size}
            triggerContent={<Scaling size={14} aria-hidden="true" />}
            testId="focus-timer-size"
          >
            <ScaleStepperRow
              label="Timer size"
              value={timerScale}
              steps={TIMER_SCALE_STEPS}
              onChange={onTimerScaleChange}
              decreaseLabel="Smaller timer"
              increaseLabel="Larger timer"
              testId="focus-timer-scale"
            />
          </FocusScalePopover>
        </span>
      )}
      <ImmersiveModeButton variant="focus-bar" />
    </div>
  );
});
