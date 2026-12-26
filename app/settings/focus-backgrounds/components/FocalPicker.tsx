"use client";

/* eslint-disable @next/next/no-img-element -- Blob previews and short-lived signed image URLs are rendered directly. */
import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import {
  resolveEffectiveTimerPosition,
  type FocusBackgroundViewport,
  type FocusTimerPosition,
} from "@/lib/focus-background-types";
import { TimerMock } from "./BackdropArt";
import styles from "./Backdrops.module.css";

const round = (value: number) => Number(Math.max(0, Math.min(1, value)).toFixed(2));

/**
 * The image itself is the control: tap or drag to set the focal point, arrow keys nudge it.
 * The timer mock shows where the timer lands for the chosen position.
 */
export function FocalPicker({
  url,
  alt = "",
  focalX,
  focalY,
  position,
  onChange,
  disabled,
  describedBy,
  interactive = true,
  viewport = "desktop",
}: {
  url: string | null;
  alt?: string;
  focalX: number;
  focalY: number;
  position: FocusTimerPosition;
  onChange: (focalX: number, focalY: number) => void;
  disabled?: boolean;
  describedBy?: string;
  /** False for artwork-less backdrops (Classic): only the timer position is editable. */
  interactive?: boolean;
  viewport?: FocusBackgroundViewport;
}) {
  const dragging = useRef(false);
  const point = (event: { clientX: number; clientY: number }, target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    onChange(round((event.clientX - rect.left) / rect.width), round((event.clientY - rect.top) / rect.height));
  };
  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || (event.pointerType === "mouse" && event.button !== 0)) return;
    dragging.current = true;
    if (typeof event.currentTarget.setPointerCapture === "function") event.currentTarget.setPointerCapture(event.pointerId);
    point(event, event.currentTarget);
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragging.current) point(event, event.currentTarget);
  };
  const stop = () => {
    dragging.current = false;
  };
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0 || disabled) return;
    point(event, event.currentTarget);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 0.1 : 0.02;
    if (event.key === "ArrowLeft") onChange(round(focalX - step), focalY);
    else if (event.key === "ArrowRight") onChange(round(focalX + step), focalY);
    else if (event.key === "ArrowUp") onChange(focalX, round(focalY - step));
    else onChange(focalX, round(focalY + step));
  };
  return (
    <div
      className={`${styles.focal} ${viewport === "mobile" ? styles.focalMobile : ""} ${url ? "" : styles.classic}`}
      data-viewport={viewport}
    >
      {url ? (
        <img src={url} alt={alt} style={{ objectPosition: `${focalX * 100}% ${focalY * 100}%` }} />
      ) : (
        <span className={styles.aura} aria-hidden="true" />
      )}
      <TimerMock align={resolveEffectiveTimerPosition(position, focalX)} height="bottom" density="compact" />
      {interactive && (
        <>
          <button
            type="button"
            className={styles.focalHit}
            disabled={disabled}
            aria-label="Artwork focal point. Click or use arrow keys to reposition."
            aria-describedby={describedBy}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={stop}
            onPointerCancel={stop}
            onClick={onClick}
            onKeyDown={onKeyDown}
          />
          <i className={styles.reticle} style={{ left: `${focalX * 100}%`, top: `${focalY * 100}%` }} aria-hidden="true" />
        </>
      )}
    </div>
  );
}
