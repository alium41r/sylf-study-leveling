"use client";

/* eslint-disable @next/next/no-img-element -- Official assets and expiring signed URLs use the existing direct image delivery flow. */
import type { CSSProperties, ReactNode } from "react";
import { Pause, Square } from "lucide-react";
import type { TimerAlign, TimerDensity, TimerHeight } from "@/lib/focus-timer-customization";
import styles from "./Backdrops.module.css";

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** Artwork frame: the image (or Sylf's own classic ground) with the person's dim and blur. */
export function BackdropScene({
  url,
  alt = "",
  focalX,
  focalY,
  blur = 0,
  dim = 0,
  onImageError,
  className,
  children,
}: {
  url: string | null;
  alt?: string;
  focalX: number;
  focalY: number;
  blur?: number;
  dim?: number;
  onImageError?: () => void;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cx(styles.scene, !url && styles.classic, className)}>
      {url ? (
        <img
          src={url}
          alt={alt}
          decoding="async"
          onError={onImageError}
          style={{
            objectPosition: `${focalX * 100}% ${focalY * 100}%`,
            ...(blur > 0 ? { filter: `blur(${blur / 2}px)`, transform: "scale(1.06)" } : {}),
          }}
        />
      ) : (
        <span className={styles.aura} aria-hidden="true" />
      )}
      {url && dim > 0 && <span className={styles.dim} style={{ opacity: dim }} aria-hidden="true" />}
      {children}
    </div>
  );
}

const AXIS = { left: 0, top: 0, center: 0.5, middle: 0.5, right: 1, bottom: 1 } as const;

/** A light, inert stand-in for the timer, drawn where it will really sit. Never starts anything. */
export function TimerMock({
  align,
  height,
  size = 1,
  density = "default",
  room = false,
}: {
  align: TimerAlign;
  height: TimerHeight;
  size?: number;
  density?: TimerDensity;
  room?: boolean;
}) {
  const style = { "--px": AXIS[align], "--py": AXIS[height], "--s": size } as CSSProperties;
  return (
    <div className={styles.timerLayer} aria-hidden="true">
      {room && (
        <span className={styles.people}>
          <i />
          <i />
          <i />
        </span>
      )}
      <div className={styles.timer} style={style} data-density={density}>
        <span className={styles.timerFace}>
          <svg viewBox="0 0 100 100" focusable="false">
            <circle className={styles.timerTrack} cx="50" cy="50" r="44" />
            <circle className={styles.timerArc} cx="50" cy="50" r="44" pathLength={100} strokeDasharray="38 100" />
          </svg>
          <b>25:00</b>
        </span>
        {density === "default" && (
          <span className={styles.timerKeys}>
            <Pause size={12} />
            <Square size={11} />
          </span>
        )}
      </div>
    </div>
  );
}
