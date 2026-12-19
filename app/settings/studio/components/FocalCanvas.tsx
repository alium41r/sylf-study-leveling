"use client";
// The image with a tap-to-set focal point and a ghost of where the Focus timer will sit.
import type { MouseEvent, ReactNode } from "react";
import { Crosshair, Timer } from "lucide-react";
import { resolveEffectiveTimerPosition, type FocusTimerPosition } from "@/lib/focus-background-types";
import styles from "./studio.module.css";

export function FocalCanvas({
  src,
  alt,
  focalX,
  focalY,
  position,
  onFocal,
  children,
}: {
  src: string;
  alt: string;
  focalX: number;
  focalY: number;
  position: FocusTimerPosition;
  onFocal: (x: number, y: number) => void;
  children?: ReactNode;
}) {
  const effective = resolveEffectiveTimerPosition(position, focalX);
  const pick = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const clamp = (n: number) => Number(Math.max(0, Math.min(1, n)).toFixed(2));
    onFocal(clamp((e.clientX - rect.left) / rect.width), clamp((e.clientY - rect.top) / rect.height));
  };
  return (
    <div className={styles.canvas}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} />
      <span className={styles.timerGhost} data-side={effective} aria-hidden="true">
        <Timer size={16} />
      </span>
      <div className={styles.focalTarget} onClick={pick} role="presentation" title="Tap to set the focal point">
        <span className={styles.focalDot} style={{ left: `${focalX * 100}%`, top: `${focalY * 100}%` }} aria-hidden="true">
          <Crosshair size={16} />
        </span>
      </div>
      {children}
    </div>
  );
}
