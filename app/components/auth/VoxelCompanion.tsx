/* eslint-disable @next/next/no-img-element -- Pre-baked 18 KB voxel Sylvie WebP plates bypass /_next/image re-encoding for crisp voxel edges and instant state swaps. */
"use client";

import { memo, useEffect } from "react";
import {
  presentationFor,
  type CompanionReaction,
  type CompanionState,
} from "../landing/companion/model";
import { useCompanionState } from "../landing/companion/useCompanionState";
import type { IslandAttention } from "./StudyIslandScene";
import styles from "./StudyIsland.module.css";

type VoxelPose = "reading" | "curious" | "sleepy" | "hello";

const SPRITES: Record<VoxelPose, string> = {
  reading: "/auth/voxel-sylvie-reading.webp",
  curious: "/auth/voxel-sylvie-curious.webp",
  sleepy: "/auth/voxel-sylvie-sleepy.webp",
  hello: "/auth/voxel-sylvie-hello.webp",
};

const SPRITE_SIZE = { width: 320, height: 380 } as const;

let preloaded = false;

export interface VoxelCompanionProps {
  state?: CompanionState;
  attention?: IslandAttention;
  motion?: "quiet" | "none";
  reaction?: CompanionReaction;
  className?: string;
}

/**
 * 3D Voxel Sylvie companion for the authentication Floating Sanctuary.
 * Reuses the canonical companion state/reaction lifecycle while rendering
 * lightweight baked Sylf World voxel WebP sprites matched to the island's lighting.
 */
export const VoxelCompanion = memo(function VoxelCompanion({
  state = "READING",
  attention = "reading",
  motion = "quiet",
  reaction,
  className = "",
}: VoxelCompanionProps) {
  const shown = useCompanionState(state, reaction);
  const basePresentation = presentationFor(shown);
  const isGreeting = basePresentation.action === "HELLO";

  const pose: VoxelPose = isGreeting
    ? "hello"
    : attention === "private"
      ? "sleepy"
      : attention === "curious"
        ? "curious"
        : "reading";

  const action = isGreeting ? "HELLO" : "READING";
  const expression = isGreeting
    ? "HAPPY"
    : attention === "private"
      ? "SLEEPY"
      : attention === "curious"
        ? "CURIOUS"
        : "THINKING";
  const eyeExpression = isGreeting
    ? "HAPPY"
    : attention === "private"
      ? "SLEEPY"
      : attention === "curious"
        ? "CURIOUS"
        : "FOCUSED";

  // Quietly warm the other three ~18 KB expression plates once after mount so
  // focus and greeting transitions swap without network flicker.
  useEffect(() => {
    if (preloaded || typeof window === "undefined") return;
    preloaded = true;
    const warm = () => {
      for (const src of [SPRITES.curious, SPRITES.sleepy, SPRITES.hello]) {
        const img = new window.Image();
        img.decoding = "async";
        img.src = src;
      }
    };
    const timer = window.setTimeout(warm, 600);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <span
      aria-hidden="true"
      data-sylf-companion="voxel"
      data-state={shown}
      data-expression={expression}
      data-action={action}
      data-eye-expression={eyeExpression}
      data-motion={motion}
      className={`${styles.voxelCompanion} ${isGreeting ? styles.voxelCompanionHello : ""} ${className}`}
    >
      <img
        src={SPRITES[pose]}
        alt=""
        width={SPRITE_SIZE.width}
        height={SPRITE_SIZE.height}
        decoding="async"
        fetchPriority={pose === "reading" ? "high" : "auto"}
        draggable={false}
        className={styles.voxelCompanionSprite}
      />
    </span>
  );
});

export default VoxelCompanion;
