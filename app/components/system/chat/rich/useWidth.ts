"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

/** The element's content width in CSS pixels, kept current as it resizes (0 until measured). */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Prefer clientWidth so CSS zoom (Focus tool window text scaling) does not double-scale SVG charts and graphs; fall back for jsdom.
    const measure = () => setWidth(element.clientWidth || Math.round(element.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/** The series colours: the accent first, then the status tones. Applied through `style`, where CSS variables resolve. */
export const SERIES_COLORS = ["var(--accent-primary)", "var(--status-green)", "var(--status-gold)", "var(--status-red)"] as const;
