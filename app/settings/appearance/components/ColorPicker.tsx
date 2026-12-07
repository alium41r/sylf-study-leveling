"use client";

import { Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { contrast, hexToOklch, oklchToHex } from "@/lib/aloft";
import { isValidHex, normalizeHex } from "@/lib/color-utils";
import { Disclosure, Slider, TextField } from "@/app/components/aloft/ui";
import styles from "./ThemeStudio.module.css";

export interface ColorPickerProps {
  label: string;
  value: string;
  /** Called continuously while a slider moves. It feeds preview scopes only. */
  onPreview: (hex: string) => void;
  onCommit: (hex: string) => void;
  swatches: { name: string; hex: string }[];
  recents?: string[];
  note?: string;
}

const HUES = Array.from({ length: 13 }, (_, i) => i * 30);
const gradient = (stops: string[]) => `linear-gradient(90deg, ${stops.join(", ")})`;

/**
 * Perceptual color choice. Three sliders (Hue, Vibrance, Depth) replace the old two-dimensional board: each works with mouse,
 * touch, keyboard and screen readers, and moving one never changes how light or vivid the others look.
 */
export function ColorPicker({ label, value, onPreview, onCommit, swatches, recents = [], note }: ColorPickerProps) {
  const [lch, setLch] = useState(() => hexToOklch(value));
  const [hexText, setHexText] = useState(value.toUpperCase());
  const lastValue = useRef(value);

  // Follow outside changes (a preset, undo, another tab) without losing the hue of a gray that is still being tuned.
  useEffect(() => {
    if (value === lastValue.current) return;
    lastValue.current = value;
    const next = hexToOklch(value);
    setLch((current) => (next.c < 0.005 ? { ...next, h: current.h } : next));
    setHexText(value.toUpperCase());
  }, [value]);

  const change = (patch: Partial<typeof lch>) => {
    const next = { ...lch, ...patch };
    const hex = oklchToHex(next);
    setLch(next);
    setHexText(hex.toUpperCase());
    lastValue.current = hex;
    onPreview(hex);
  };
  const typed = (text: string) => {
    setHexText(text);
    const withHash = text.startsWith("#") ? text : `#${text}`;
    if (isValidHex(withHash)) onCommit(normalizeHex(withHash).toLowerCase());
  };

  const hueTrack = useMemo(() => gradient(HUES.map((h) => oklchToHex({ l: Math.max(0.55, lch.l), c: Math.max(0.1, lch.c), h }))), [lch.l, lch.c]);
  const chromaTrack = useMemo(() => gradient([0, 0.09, 0.18, 0.27, 0.37].map((c) => oklchToHex({ ...lch, c }))), [lch]);
  const depthTrack = useMemo(() => gradient([0.08, 0.3, 0.5, 0.7, 0.9, 0.99].map((l) => oklchToHex({ ...lch, l }))), [lch]);
  const shown = useMemo(() => [...swatches, ...recents.filter((hex) => !swatches.some((swatch) => swatch.hex.toLowerCase() === hex)).map((hex) => ({ name: `Recent ${hex.toUpperCase()}`, hex }))], [swatches, recents]);
  const commit = () => onCommit(oklchToHex(lch));

  return (
    <div className={styles.picker}>
      <div className={styles.pickerHead}><h3>{label}</h3>{note ? <small>{note}</small> : null}</div>
      <div className={styles.swatches} role="group" aria-label={`${label} colors`}>
        {shown.map((swatch) => {
          const selected = swatch.hex.toLowerCase() === value.toLowerCase();
          return (
            <button key={swatch.hex} type="button" className={styles.swatch} aria-label={swatch.name} aria-pressed={selected} title={swatch.name} style={{ background: swatch.hex, color: contrast(swatch.hex, "#ffffff") >= contrast(swatch.hex, "#000000") ? "#ffffff" : "#000000" }} data-edge={contrast(swatch.hex, "#808080") < 1.4 ? "true" : undefined} onClick={() => onCommit(swatch.hex.toLowerCase())}>
              {selected ? <Check size={16} aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>
      <Disclosure title="Fine tune" detail={value.toUpperCase()}>
        <Slider label="Hue" value={lch.h} min={0} max={360} step={1} format={(v) => `${Math.round(v)}°`} onPreview={(h) => change({ h, c: lch.c < 0.02 ? 0.12 : lch.c })} onCommit={commit} track={hueTrack} />
        <Slider label="Vibrance" value={lch.c} min={0} max={0.37} step={0.005} format={(v) => `${Math.round((v / 0.37) * 100)}%`} onPreview={(c) => change({ c })} onCommit={commit} track={chromaTrack} />
        <Slider label="Depth" value={lch.l} min={0.08} max={0.99} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onPreview={(l) => change({ l })} onCommit={commit} track={depthTrack} />
        <TextField label={`${label} hex code`} value={hexText} onChange={typed} maxLength={7} mono autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
      </Disclosure>
    </div>
  );
}
