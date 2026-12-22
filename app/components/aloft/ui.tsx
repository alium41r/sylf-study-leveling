"use client";

// The Aloft web component kit. Every part reads the theme's tokens (--aloft-*, plus the semantic tokens the rest of the app
// already uses) and never branches on a theme id: a new personality is data in lib/aloft/presets.ts, not a code change here.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import styles from "./ui.module.css";

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** The Marker: one small mark that says "this one, now". Its body and flight come from the theme. */
export function Marker({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx("aloft-marker", className)} />;
}

/** Arrow-key navigation for a radio group: one tab stop, arrows move and select, as native radios do. */
function onRadioKeys(event: KeyboardEvent<HTMLElement>, count: number, index: number, select: (next: number) => void) {
  const horizontal = event.key === "ArrowRight" || event.key === "ArrowLeft";
  const vertical = event.key === "ArrowDown" || event.key === "ArrowUp";
  if (!horizontal && !vertical && event.key !== "Home" && event.key !== "End") return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1 : (index + (event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1) + count) % count;
  select(next);
  const group = event.currentTarget.closest('[role="radiogroup"]');
  requestAnimationFrame(() => group?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus());
}

export interface Option<T extends string> { value: T; label: string; detail?: string; icon?: ReactNode }

interface GroupProps<T extends string> {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  className?: string;
}

/** A segmented control. The Marker slides to the selection, so the active segment is found by shape and place, not color alone. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: GroupProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const place = useCallback(() => {
    const selected = root.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    const group = root.current;
    if (!selected || !group) return;
    setMark({ x: selected.offsetLeft, y: selected.offsetTop, w: selected.offsetWidth, h: selected.offsetHeight });
    // A long group scrolls sideways with no scrollbar, so the chosen segment is never left out of sight.
    const past = selected.offsetLeft + selected.offsetWidth - group.clientWidth;
    if (group.scrollLeft < past) group.scrollLeft = past;
    else if (group.scrollLeft > selected.offsetLeft) group.scrollLeft = selected.offsetLeft;
  }, []);
  useLayoutEffect(place, [place, value, options.length]);
  useEffect(() => {
    if (!root.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(root.current);
    for (const el of root.current.querySelectorAll('[role="radio"]')) observer.observe(el);
    return () => observer.disconnect();
  }, [place, options.length]);
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  return (
    <div ref={root} role="radiogroup" aria-label={label} className={cx(styles.segmented, className)}>
      {mark ? <span aria-hidden="true" className={styles.segmentedMarkerTrack} style={{ translate: `${mark.x}px ${mark.y}px`, width: mark.w, height: mark.h }}><Marker /></span> : null}
      {options.map((option, i) => (
        <button key={option.value} type="button" role="radio" aria-checked={option.value === value} tabIndex={i === index ? 0 : -1} className={styles.segment} onClick={() => onChange(option.value)} onKeyDown={(event) => onRadioKeys(event, options.length, index, (next) => onChange(options[next].value))}>
          {option.icon}
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Chips for a single choice among many. */
export function ChipGroup<T extends string>({ label, value, options, onChange, className }: GroupProps<T>) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  return (
    <div role="radiogroup" aria-label={label} className={cx(styles.chips, className)}>
      {options.map((option, i) => (
        <button key={option.value} type="button" role="radio" aria-checked={option.value === value} tabIndex={i === index ? 0 : -1} className={styles.chip} title={option.detail} onClick={() => onChange(option.value)} onKeyDown={(event) => onRadioKeys(event, options.length, index, (next) => onChange(options[next].value))}>
          {option.icon}
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/** A group of cards for choices that deserve a picture: each option brings its own preview. */
export function CardGroup<T extends string>({ label, value, options, onChange, className, render }: GroupProps<T> & { render: (option: Option<T>, selected: boolean) => ReactNode }) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  return (
    <div role="radiogroup" aria-label={label} className={cx(styles.cards, className)}>
      {options.map((option, i) => (
        <button key={option.value} type="button" role="radio" aria-checked={option.value === value} tabIndex={i === index ? 0 : -1} className={styles.card} onClick={() => onChange(option.value)} onKeyDown={(event) => onRadioKeys(event, options.length, index, (next) => onChange(options[next].value))}>
          {render(option, option.value === value)}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, value, onChange, id }: { label: string; value: boolean; onChange: (value: boolean) => void; id?: string }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={value} aria-label={label} className={styles.toggle} onClick={() => onChange(!value)}>
      <span className={styles.toggleKnob} />
    </button>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: "default" | "solid" | "emphasis" | "ghost"; size?: "small" | "medium"; icon?: ReactNode }

export function Button({ variant = "default", size = "medium", icon, children, className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={cx(styles.button, styles[variant], size === "small" && styles.small, className)} {...rest}>{icon}{children ? <span>{children}</span> : null}</button>;
}

export function IconButton({ label, icon, className, type = "button", ...rest }: { label: string; icon: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} aria-label={label} title={label} className={cx(styles.button, styles.iconButton, className)} {...rest}>{icon}</button>;
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (value: number) => string;
  /** Called continuously while dragging. Must be cheap. */
  onPreview?: (value: number) => void;
  /** Called when the gesture ends (release, key up, blur). */
  onCommit: (value: number) => void;
  /** A CSS background for the track: a color gradient for pickers. */
  track?: string;
  ticks?: boolean;
}

/** A range input that previews while it moves and commits when it lets go, so one drag is one undo step. */
export function Slider({ label, value, min, max, step, format, onPreview, onCommit, track, ticks }: SliderProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [live, setLive] = useState<number | null>(null);
  const shown = live ?? value;
  const commit = useCallback(() => {
    if (live === null) return;
    setLive(null);
    onCommit(live);
  }, [live, onCommit]);
  return (
    <div className={styles.slider}>
      <div className={styles.sliderHead}>
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} data-instrument>{format ? format(shown) : shown}</output>
      </div>
      <div className={styles.sliderBody} style={{ ["--fill" as string]: `${((shown - min) / (max - min)) * 100}%`, ...(track ? { ["--slider-track" as string]: track } : null) }} data-ticks={ticks ? "true" : undefined}>
        <input
          ref={input}
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={shown}
          aria-valuetext={format ? format(shown) : undefined}
          onChange={(event) => { const next = Number(event.target.value); setLive(next); onPreview?.(next); }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
      </div>
    </div>
  );
}

export function Disclosure({ title, detail, children, defaultOpen }: { title: string; detail?: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className={styles.disclosure} open={defaultOpen}>
      <summary><span>{title}</span>{detail ? <small data-instrument>{detail}</small> : null}</summary>
      <div className={styles.disclosureBody}>{children}</div>
    </details>
  );
}

export function Callout({ tone = "info", title, children }: { tone?: "info" | "caution" | "critical" | "positive"; title: string; children?: ReactNode }) {
  return (
    <div role="note" className={styles.callout} data-tone={tone}>
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

export function Readout({ value, label, unit, large }: { value: string; label: string; unit?: string; large?: boolean }) {
  return (
    <div className={cx(styles.readout, large && styles.readoutLarge)}>
      <span className={styles.readoutValue} data-instrument>{value}{unit ? <small>{unit}</small> : null}</span>
      <span className={styles.readoutLabel}>{label}</span>
    </div>
  );
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <div className={styles.meter} role="img" aria-label={`${label}: ${value} of ${max}`}>
      <span className={styles.meterLabel}>{label}</span>
      <span className={styles.meterCells}>{Array.from({ length: max }, (_, i) => <i key={i} data-on={i < value ? "true" : undefined} />)}</span>
    </div>
  );
}

export function ProgressBar({ value, label, showValue }: { value: number; label: string; showValue?: boolean }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className={styles.progress}>
      <div className={styles.progressHead}><span>{label}</span>{showValue ? <span data-instrument>{percent}%</span> : null}</div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className={styles.progressTrack}>
        <span className={styles.progressFill} style={{ width: `${percent}%` }} />
        <span className={styles.progressMark} style={{ left: `clamp(var(--aloft-marker-half, 4px), ${percent}%, calc(100% - var(--aloft-marker-half, 4px)))` }}><Marker /></span>
      </div>
    </div>
  );
}

export function TextField({ label, value, onChange, maxLength, mono, ...rest }: { label: string; value: string; onChange: (value: string) => void; maxLength?: number; mono?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} maxLength={maxLength} data-instrument={mono ? "true" : undefined} onChange={(event) => onChange(event.target.value)} {...rest} />
    </div>
  );
}

/** A section heading with its note, for stacks of controls. */
export function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className={styles.fieldGroup}>
      <div className={styles.fieldHead}><span>{label}</span>{note ? <small>{note}</small> : null}</div>
      {children}
    </div>
  );
}
