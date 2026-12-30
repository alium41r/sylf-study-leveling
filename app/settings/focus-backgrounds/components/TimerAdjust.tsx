"use client";

import { RotateCcw } from "lucide-react";
import { Button, Segmented, Slider } from "@/app/components/aloft/ui";
import {
  BACKDROP_BLUR_MAX,
  BACKDROP_DIM_MAX,
  TIMER_SIZE_MAX,
  TIMER_SIZE_MIN,
  defaultSurfaceSettings,
  getRoomBackdropForViewport,
  type TimerDensity,
  type TimerSurface,
  type TimerSurfaceSettings,
} from "@/lib/focus-timer-customization";
import type { FocusBackgroundViewport } from "@/lib/focus-background-types";
import styles from "./Backdrops.module.css";

function sameSettings(a: TimerSurfaceSettings, b: TimerSurfaceSettings) {
  return (Object.keys(a) as (keyof TimerSurfaceSettings)[]).every((key) => a[key] === b[key]);
}

/** Size, dim, blur, details and (for the Focus Room) its own backdrop. Every change saves at once. */
export function TimerAdjust({
  surface,
  settings,
  viewport = "desktop",
  roomOwnKey,
  onChange,
  onReset,
}: {
  surface: TimerSurface;
  settings: TimerSurfaceSettings;
  viewport?: FocusBackgroundViewport;
  /** The backdrop "Own" would take: the one being previewed. */
  roomOwnKey: string;
  onChange: (patch: Partial<TimerSurfaceSettings>) => void;
  onReset: () => void;
}) {
  const surfaceName = surface === "room" ? "Focus Room" : "Focus timer";
  const isDefault = sameSettings(settings, defaultSurfaceSettings(surface));
  const roomBackdrop = getRoomBackdropForViewport(settings, viewport);
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const commit = (patch: Partial<TimerSurfaceSettings>) => onChange(patch);
  return (
    <div className={styles.adjust}>
      <Slider
        label="Size"
        value={settings.size}
        min={TIMER_SIZE_MIN}
        max={TIMER_SIZE_MAX}
        step={0.05}
        format={percent}
        onPreview={(size) => commit({ size })}
        onCommit={(size) => commit({ size })}
      />
      <Slider
        label="Dim"
        value={settings.dim}
        min={0}
        max={BACKDROP_DIM_MAX}
        step={0.05}
        format={percent}
        onPreview={(dim) => commit({ dim })}
        onCommit={(dim) => commit({ dim })}
      />
      <Slider
        label="Blur"
        value={settings.blur}
        min={0}
        max={BACKDROP_BLUR_MAX}
        step={1}
        format={(value) => `${value}px`}
        onPreview={(blur) => commit({ blur })}
        onCommit={(blur) => commit({ blur })}
      />
      <div className={styles.adjustRow}>
        <Segmented<TimerDensity>
          label="Details"
          value={settings.density}
          options={[
            { value: "default", label: "Full" },
            { value: "compact", label: "Compact" },
          ]}
          onChange={(density) => commit({ density })}
        />
        {surface === "room" && (
          <Segmented<"same" | "own">
            label="Room backdrop"
            value={roomBackdrop === "same" ? "same" : "own"}
            options={[
              { value: "same", label: "Same" },
              { value: "own", label: "Own" },
            ]}
            onChange={(choice) => {
              const nextVal = choice === "same" ? "same" : roomOwnKey;
              commit(viewport === "mobile" ? { mobileBackdrop: nextVal } : { backdrop: nextVal });
            }}
          />
        )}
      </div>
      <Button icon={<RotateCcw />} disabled={isDefault} aria-label={`Reset ${surfaceName}`} onClick={onReset}>
        Reset
      </Button>
    </div>
  );
}
