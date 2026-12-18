"use client";

// Small popover used on the Focus page for view settings: text size in tool
// windows (FocusToolWindow) and the timer card size (FocusSessionBar).
// Keyboard: the trigger toggles it, Escape closes it and returns focus to the
// trigger, and every control inside is a labelled button.
//
// The panel is portalled to <body> with fixed positioning so it is never
// clipped by a window's overflow or hidden under the tool-window layer
// (the session bar's stacking context sits below it). React events still
// bubble through the portal, so Escape and drag suppression keep working.

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus } from "lucide-react";
import { canStepScale, clampScale, formatScalePercent, stepScale } from "@/lib/focus-tool-window-preference";

interface FocusScalePopoverProps {
  /** Accessible name of the trigger button and the panel. */
  label: string;
  triggerClassName?: string;
  triggerContent: React.ReactNode;
  /** Panel alignment relative to the trigger. */
  align?: "left" | "right" | "center";
  children: React.ReactNode;
  testId?: string;
}

export function FocusScalePopover({
  label,
  triggerClassName,
  triggerContent,
  align = "right",
  children,
  testId,
}: FocusScalePopoverProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // Place the panel under the trigger, kept inside the viewport.
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    const t = trigger.getBoundingClientRect();
    const width = panel.offsetWidth || 240;
    const margin = 8;
    let left = align === "left" ? t.left : align === "center" ? t.left + t.width / 2 - width / 2 : t.right - width;
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
    const top = Math.round(t.bottom + 8);
    left = Math.round(left);
    setPosition((prev) => (prev && prev.top === top && prev.left === left ? prev : { top, left }));
  }, [align]);

  // Follow the trigger while open: the window it sits in can still be
  // settling (entrance animation, mobile sheet height) or be resized.
  useLayoutEffect(() => {
    if (!open) return;
    place();
    let frame = requestAnimationFrame(function track() {
      place();
      frame = requestAnimationFrame(track);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, close]);

  return (
    <div
      ref={rootRef}
      className="relative inline-flex"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          close(true);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        data-testid={testId ? `${testId}-trigger` : undefined}
      >
        {triggerContent}
      </button>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={label}
            data-testid={testId ? `${testId}-panel` : undefined}
            className="fixed z-[1000] w-60 cursor-default select-none rounded-xl border border-border-subtle bg-bg-abyss p-3 text-left text-text-primary shadow-[0_16px_40px_rgba(0,0,0,0.45)]"
            style={{
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              visibility: position ? "visible" : "hidden",
              fontFamily: "var(--font-sans, inherit)",
            }}
          >
            <div className="flex flex-col gap-3">{children}</div>
          </div>,
          document.body
        )}
    </div>
  );
}

const stepButtonClass =
  "flex h-8 w-8 max-sm:h-11 max-sm:w-11 items-center justify-center rounded-lg border border-border-subtle bg-bg-panel text-text-primary transition-colors hover:border-accent-primary/60 hover:text-accent-text-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary disabled:cursor-not-allowed disabled:opacity-40";

interface ScaleStepperRowProps {
  label: string;
  value: number;
  steps: readonly number[];
  onChange: (value: number) => void;
  /** Spoken names, e.g. "Smaller text" / "Larger text". */
  decreaseLabel: string;
  increaseLabel: string;
  testId?: string;
}

/** "Label  [−] 100% [+]" — the percentage button resets to 100%. */
export function ScaleStepperRow({
  label,
  value,
  steps,
  onChange,
  decreaseLabel,
  increaseLabel,
  testId,
}: ScaleStepperRowProps) {
  const current = clampScale(value, steps);
  const percent = formatScalePercent(current);
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-label={label}>
      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">{label}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className={stepButtonClass}
          onClick={() => onChange(stepScale(current, -1, steps))}
          disabled={!canStepScale(current, -1, steps)}
          aria-label={decreaseLabel}
          title={decreaseLabel}
          data-testid={testId ? `${testId}-decrease` : undefined}
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="h-8 flex-1 rounded-lg border border-border-subtle bg-bg-panel/60 text-sm font-semibold tabular-nums text-text-primary transition-colors hover:border-accent-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary disabled:cursor-default"
          onClick={() => onChange(1)}
          disabled={current === 1}
          aria-label={`${label}: ${percent}. Reset to 100%`}
          title="Reset to 100%"
          data-testid={testId ? `${testId}-value` : undefined}
        >
          {percent}
        </button>
        <button
          type="button"
          className={stepButtonClass}
          onClick={() => onChange(stepScale(current, 1, steps))}
          disabled={!canStepScale(current, 1, steps)}
          aria-label={increaseLabel}
          title={increaseLabel}
          data-testid={testId ? `${testId}-increase` : undefined}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export { stepButtonClass as focusScaleStepButtonClass };
