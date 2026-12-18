"use client";
// Web's useShellMetrics: sizes the chrome from the canvas root's own box. The route is full-viewport and the shell already pads
// for the Spaces rail and the mobile bottom nav, so the root only has to avoid what floats over it (the top-right bar).
import { useEffect, useState, type RefObject } from "react";

export interface ShellMetrics {
  /** Height of a control: 36 on a fine pointer, 44 on a coarse one. */
  control: number;
  edge: number;
  top: number;
  insets: { top: number; right: number; bottom: number; left: number };
  /** Space the fixed top-right bar takes from the top of the canvas on its right edge, 0 when it does not overlap. */
  topBarClear: number;
}

export const EDGE = 12;
export const TOP = 12;
const FINE = 36;
const COARSE = 44;

export const DEFAULT_METRICS: ShellMetrics = { control: FINE, edge: EDGE, top: TOP, insets: { top: 0, right: 0, bottom: 0, left: 0 }, topBarClear: 0 };

export function useShellMetrics(root: RefObject<HTMLElement | null>): ShellMetrics {
  const [coarse, setCoarse] = useState(false);
  const [topBarClear, setTopBarClear] = useState(0);
  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const sync = () => setCoarse(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      // The top-right bar is fixed and sits over the canvas on desktop; keep Sylvie's pill below it.
      setTopBarClear(box.top < 8 && box.width >= 768 ? 44 : 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);
  return { control: coarse ? COARSE : FINE, edge: EDGE, top: TOP, insets: DEFAULT_METRICS.insets, topBarClear };
}
