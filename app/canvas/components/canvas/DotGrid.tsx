"use client";
// The dot grid: one oversized plate the size of the screen plus a tile, translated as the camera pans. Only zoom changes the
// background size; panning writes a transform alone. Subscribes to the live camera and writes styles directly (no re-render).
import { useEffect, useRef } from "react";
import { GRID, gridDots, type Camera, type Size } from "@/lib/workspace/canvas";
import type { LiveCamera } from "../shell-contracts";
import styles from "./WorkspaceCanvas.module.css";

export const DOT_OPACITY = 0.42;
export const OCTAVE_FLASH = 0.35;
export const OCTAVE_FADE_MS = 180;

/** What the plate looks like for a camera: its size, offset and tile. */
export function dotPlate(camera: Camera, viewport: Size) {
  const dots = gridDots(camera, viewport);
  return {
    ...dots,
    width: viewport.width + 2 * GRID,
    height: viewport.height + 2 * GRID,
    backgroundSize: `${+dots.spacing.toFixed(3)}px ${+dots.spacing.toFixed(3)}px`,
    transform: `translate3d(${dots.x}px, ${dots.y}px, 0)`,
  };
}

export function DotGrid({ camera }: { camera: LiveCamera }) {
  const plate = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = plate.current;
    if (!el) return;
    let spacing = 0;
    let level = -1;
    let width = 0;
    let height = 0;
    const apply = (cam: Camera) => {
      const viewport = camera.viewport();
      if (viewport.width <= 0 || viewport.height <= 0) return;
      const next = dotPlate(cam, viewport);
      if (next.width !== width || next.height !== height) {
        width = next.width;
        height = next.height;
        el.style.width = `${width}px`;
        el.style.height = `${height}px`;
      }
      if (next.spacing !== spacing) {
        spacing = next.spacing;
        el.style.backgroundSize = next.backgroundSize;
      }
      if (next.level !== level) {
        if (level !== -1 && typeof el.animate === "function") {
          el.animate([{ opacity: OCTAVE_FLASH * DOT_OPACITY }, { opacity: DOT_OPACITY }], { duration: OCTAVE_FADE_MS, easing: "linear" });
        }
        level = next.level;
      }
      el.style.transform = next.transform;
    };
    apply(camera.get());
    return camera.subscribe(apply);
  }, [camera]);
  return <div ref={plate} className={styles.dots} aria-hidden="true" />;
}
