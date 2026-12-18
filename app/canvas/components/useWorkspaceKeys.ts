"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

export interface WorkspaceKeyActions {
  openTool(index: number): void;
  closeFocused(): void;
  minimizeFocused(): void;
  cycle(direction: 1 | -1): void;
  layout(name: "free" | "focus" | "split" | "assistant"): void;
  fit(): void;
  reset(): void;
  frameFocused(): void;
  zoomIn(): void;
  zoomOut(): void;
  pan(dx: number, dy: number): void;
  leaveFocus(): boolean;
  hand(held: boolean): void;
}

const STEP = 112;
const TEXT = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [data-canvas-keys="ignore"]';

/** True while focus is in something that takes typing (or opted out with data-canvas-keys="ignore"). */
export function isTyping(target: EventTarget | null = typeof document === "undefined" ? null : document.activeElement): boolean {
  const el = target as HTMLElement | null;
  return !!el && typeof el.closest === "function" && !!el.closest(TEXT);
}
const CONTROL = 'button, a[href], summary, input, select, textarea, [role], [tabindex]:not([tabindex="-1"])';
/** True while focus is on something that owns Space and the arrow keys itself (a button, link, menu, ...), but not the canvas stage. */
const onControl = (): boolean => {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body || typeof el.closest !== "function") return false;
  const control = el.closest<HTMLElement>(CONTROL);
  return !!control && !control.matches('[data-testid="workspace-root"], [data-canvas-stage]');
};

/**
 * Port of native workspace-keys.web.ts. Matched by physical key (Option on a Mac turns letters into symbols). Cmd/Ctrl combos are
 * left to app-global shortcuts (space switching); nothing fires while typing.
 */
export function useWorkspaceKeys(actions: WorkspaceKeyActions): void {
  const latest = useRef(actions);
  useLayoutEffect(() => { latest.current = actions; });
  useEffect(() => {
    const act = (event: KeyboardEvent, run: () => void) => { event.preventDefault(); run(); };
    const onKeyDown = (event: KeyboardEvent) => {
      const a = latest.current;
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || isTyping(event.target) || isTyping()) return;
      if (event.altKey) {
        const digit = /^Digit(\d)$/.exec(event.code)?.[1];
        if (digit) return act(event, () => a.openTool((Number(digit) + 9) % 10));
        const run: Record<string, () => void> = { KeyW: a.closeFocused, KeyM: a.minimizeFocused, BracketRight: () => a.cycle(1), BracketLeft: () => a.cycle(-1), KeyF: () => a.layout("focus"), KeyS: () => a.layout("split"), KeyA: () => a.layout("assistant"), KeyD: () => a.layout("free") };
        if (run[event.code]) act(event, run[event.code]);
        return;
      }
      if (event.shiftKey && event.code === "Digit1") return act(event, a.fit);
      if (event.shiftKey && event.code === "Digit2") return act(event, a.frameFocused);
      if (event.shiftKey && event.code === "Digit0") return act(event, a.reset);
      if (event.key === "+" || event.key === "=") return act(event, a.zoomIn);
      if (event.key === "-") return act(event, a.zoomOut);
      if (event.key === "Escape" && a.leaveFocus()) return void event.preventDefault();
      if (event.code === "Space" && !onControl()) { if (!event.repeat) a.hand(true); return void event.preventDefault(); }
      if (onControl()) return;
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };
      const arrow = arrows[event.key];
      if (arrow) act(event, () => a.pan(arrow[0], arrow[1]));
    };
    const onKeyUp = (event: KeyboardEvent) => { if (event.code === "Space") latest.current.hand(false); };
    const onBlur = () => latest.current.hand(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => { window.removeEventListener("keydown", onKeyDown); window.removeEventListener("keyup", onKeyUp); window.removeEventListener("blur", onBlur); };
  }, []);
}
