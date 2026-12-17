"use client";

import { memo } from "react";
import { Compass, Scaling } from "lucide-react";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import type { FocusTimerLayoutProps } from "./FocusTimerLayoutProps";
import { FocusScalePopover, ScaleStepperRow } from "./FocusScalePopover";
import { TIMER_SCALE_STEPS } from "@/lib/focus-tool-window-preference";
import styles from "./FocusSessionBar.module.css";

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
  const title = questData?.title || subjectName;
  const environment = background?.name || "Classic Sylf";
  const status = isPaused ? "Paused" : phaseLabel;

  return (
    <div
      className={styles.bar}
      role="group"
      aria-label="Focus session"
      data-testid="focus-session-bar"
    >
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
      {modeDisplayName.toUpperCase() !== phaseLabel.toUpperCase() && (
        <span className={styles.mode} title={modeDisplayName} data-simple-hide>
          {modeDisplayName}
        </span>
      )}
      {title && (
        <span
          data-simple-hide
          className={styles.subject}
          title={questData && subjectName ? `${title} · ${subjectName}` : title}
        >
          {title}
        </span>
      )}
      <button
        type="button"
        data-simple-hide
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
        <span className={styles.sizeWrap} data-simple-hide>
          <FocusScalePopover
            label="Timer size"
            align="center"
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
      <span data-simple-hide style={{ display: "contents" }}>
        <ImmersiveModeButton variant="focus-bar" />
      </span>
    </div>
  );
});
