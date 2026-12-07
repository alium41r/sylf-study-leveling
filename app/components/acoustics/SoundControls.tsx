"use client";

/**
 * Shared sound controls for the Locker's Acoustics tab and the Focus Timer's
 * sound tool. These are presentational only: every value and handler comes
 * from the Acoustics and CustomAudio contexts through the caller, so there is
 * no second audio state here.
 */

import React, { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";
import {
  CloudRain,
  Coffee,
  Keyboard,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Volume1,
  Volume2,
  VolumeX,
  Waves,
} from "lucide-react";
import type { LayerGainMap } from "@/lib/acoustics/audio-engine";
import styles from "./SoundControls.module.css";

export { styles as soundStyles };

// ─── Catalog labels ─────────────────────────────────────────────────────

export interface AmbientLayerConfig {
  key: keyof LayerGainMap;
  label: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

/** Ambient layers both surfaces offer, in the order they are shown. */
export const AMBIENT_LAYERS: AmbientLayerConfig[] = [
  { key: "rain", label: "Rain & Thunder", icon: CloudRain },
  { key: "cafe", label: "Cafe Murmur", icon: Coffee },
  { key: "keyboard", label: "Keyboard", icon: Keyboard },
  { key: "brownnoise", label: "Brown Noise", icon: Waves },
  { key: "whitenoise", label: "White Noise", icon: Radio },
];

/** Default level a layer starts at when it is switched on from silence. */
export const LAYER_ON_LEVEL = 50;

export const SOUND_CATEGORIES = [
  { id: "ALL", label: "All" },
  { id: "NATURE", label: "Nature" },
  { id: "AMBIENT", label: "Ambient" },
  { id: "NOISE", label: "Noise" },
] as const;

export function categoryLabel(category: string | null | undefined): string {
  const match = SOUND_CATEGORIES.find((c) => c.id === (category ?? "").toUpperCase());
  return match ? match.label : category ? category.charAt(0).toUpperCase() + category.slice(1).toLowerCase() : "";
}

// ─── Range slider ───────────────────────────────────────────────────────

export function fillPercent(value: number, min: number, max: number): string {
  if (!(max > min)) return "0%";
  const ratio = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return `${(ratio * 100).toFixed(2)}%`;
}

export function RangeSlider({
  value,
  onChange,
  label,
  min = 0,
  max = 100,
  step = 1,
  valueText,
  className = "",
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  valueText?: string;
  className?: string;
}) {
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
      aria-valuetext={valueText ?? `${value}%`}
      className={`${styles.range} ${className}`}
      style={{ "--fill": fillPercent(value, min, max) } as React.CSSProperties}
    />
  );
}

// ─── Volume ─────────────────────────────────────────────────────────────

export function VolumeIcon({ value, className = "w-4 h-4" }: { value: number; className?: string }) {
  if (value === 0) return <VolumeX className={className} aria-hidden />;
  if (value < 40) return <Volume1 className={className} aria-hidden />;
  return <Volume2 className={className} aria-hidden />;
}

export function VolumeControl({
  value,
  onChange,
  onToggleMute,
  label = "Volume",
  className = "",
}: {
  value: number;
  onChange: (value: number) => void;
  onToggleMute: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2 min-w-0 ${className}`}>
      <button
        type="button"
        onClick={onToggleMute}
        className={styles.iconBtn}
        aria-label={value === 0 ? `Unmute ${label.toLowerCase()}` : `Mute ${label.toLowerCase()}`}
        title={value === 0 ? "Unmute" : "Mute"}
      >
        <VolumeIcon value={value} />
      </button>
      <RangeSlider value={value} onChange={onChange} label={label} className="flex-1" />
      <span className={`${styles.numeric} w-9 text-right shrink-0`} aria-hidden="true">
        {value}%
      </span>
    </div>
  );
}

// ─── Play glyph ─────────────────────────────────────────────────────────

export function PlayPauseIcon({ playing, className = "w-4 h-4" }: { playing: boolean; className?: string }) {
  return playing ? (
    <Pause className={className} aria-hidden fill="currentColor" strokeWidth={0} />
  ) : (
    <Play className={`${className} translate-x-[1px]`} aria-hidden fill="currentColor" strokeWidth={0} />
  );
}

// ─── Level bars ─────────────────────────────────────────────────────────

const STILL_LEVELS = [38, 62, 80, 54, 72, 44, 86, 58, 68, 48, 76, 52];
const PULSE_BASE = [35, 75, 90, 50, 85, 40, 95, 65, 80, 55, 70, 90];

/**
 * Levels for custom audio, which has no analyser: a gentle rhythmic pulse while
 * playing. Holds still when the user prefers reduced motion or when `paused`.
 */
export function useCustomAudioLevels(playing: boolean, paused = false): number[] {
  const reduceMotion = useReducedMotion();
  const animate = playing && !paused && !reduceMotion;
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    if (!animate) return;
    const interval = setInterval(() => setPulse((p) => (p + 1) % 4), 170);
    return () => clearInterval(interval);
  }, [animate]);

  if (!playing) return PULSE_BASE.map(() => 12);
  if (!animate) return STILL_LEVELS;
  return PULSE_BASE.map((h) => ((h + pulse * 15) % 85) + 15);
}

export function LevelBars({
  levels,
  active,
  count = 10,
  height = 24,
  className = "",
}: {
  levels: number[];
  active: boolean;
  count?: number;
  height?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const shown = active ? (reduceMotion ? STILL_LEVELS : levels) : [];
  const bars = Array.from({ length: count }, (_, i) => (active ? Math.max(12, shown[i] ?? 40) : 12));

  return (
    <div
      className={`${styles.levels} ${active ? styles.levelsActive : ""} ${className}`}
      style={{ "--levels-height": `${height}px` } as React.CSSProperties}
      aria-hidden="true"
    >
      {bars.map((h, i) => (
        <span key={i} className={styles.levelBar} style={{ height: `${h}%` }} />
      ))}
    </div>
  );
}

// ─── Filter chips ───────────────────────────────────────────────────────

export interface ChipOption {
  id: string;
  label: string;
  count?: number;
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

export function FilterChips({
  options,
  value,
  onChange,
  label,
  fill = false,
  wrap = false,
  className = "",
}: {
  options: ChipOption[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  /** Stretch the chips to share the row evenly. */
  fill?: boolean;
  /** Wrap onto a second line instead of scrolling sideways on narrow screens. */
  wrap?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`${styles.chips} ${fill ? styles.chipsFill : ""} ${wrap ? styles.chipsWrap : ""} ${className}`}
    >
      {options.map((option) => {
        const Icon = option.icon;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
            className={styles.chip}
          >
            {Icon ? <Icon className="w-3.5 h-3.5" aria-hidden /> : null}
            <span>{option.label}</span>
            {typeof option.count === "number" ? <span className={styles.chipCount}>{option.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

// ─── Ambient mixer ──────────────────────────────────────────────────────

export function AmbientMixer({
  layerVolumes,
  setLayerVolume,
  className = "",
  headingLevel = 3,
}: {
  layerVolumes: LayerGainMap;
  setLayerVolume: (layer: keyof LayerGainMap, vol: number) => void;
  className?: string;
  headingLevel?: 2 | 3 | 4;
}) {
  const activeCount = AMBIENT_LAYERS.filter((l) => (layerVolumes[l.key] ?? 0) > 0).length;
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4";

  return (
    <div className={`flex flex-col gap-2 min-w-0 ${className}`}>
      <div className="flex items-center justify-between gap-2 min-h-8 px-1">
        <Heading className={styles.eyebrow}>
          Ambient layers
          {activeCount > 0 ? <span className="sr-only">, {activeCount} on</span> : null}
        </Heading>
        {activeCount > 0 ? (
          <button
            type="button"
            onClick={() => AMBIENT_LAYERS.forEach((l) => setLayerVolume(l.key, 0))}
            className={styles.ghostBtn}
          >
            <RotateCcw className="w-3 h-3" aria-hidden />
            <span>Reset</span>
          </button>
        ) : null}
      </div>

      <ul className="flex flex-col gap-1">
        {AMBIENT_LAYERS.map((layer) => {
          const Icon = layer.icon;
          const vol = layerVolumes[layer.key] ?? 0;
          const on = vol > 0;
          return (
            <li key={layer.key} className={`${styles.mixRow} ${on ? styles.mixRowOn : ""}`}>
              <button
                type="button"
                className={`${styles.mixToggle} row-span-2`}
                aria-pressed={on}
                aria-label={`${layer.label} ${on ? "on" : "off"}`}
                title={on ? `Turn ${layer.label} off` : `Turn ${layer.label} on`}
                onClick={() => setLayerVolume(layer.key, on ? 0 : LAYER_ON_LEVEL)}
              >
                <Icon className="w-4 h-4" aria-hidden />
              </button>
              <span className={`${styles.mixLabel} truncate`}>{layer.label}</span>
              <span className={`${styles.numeric} text-right`} aria-hidden="true">
                {vol}%
              </span>
              <RangeSlider
                value={vol}
                onChange={(v) => setLayerVolume(layer.key, v)}
                label={`${layer.label} level`}
                className="col-span-2"
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
