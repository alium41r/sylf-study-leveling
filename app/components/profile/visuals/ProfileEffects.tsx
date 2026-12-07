"use client";

import React, { memo, useMemo, type CSSProperties, type ReactNode } from "react";
import type { EffectDensity, ProfileEffectId } from "@/lib/profile-style";
import { getContrastRatio, hexToRgb, hslToRgb, isValidHex, rgbToHex, rgbToHsl } from "@/lib/color-utils";
import {
  MAPLE_PATH,
  RUNE_GLYPHS,
  between,
  cx,
  heartPath,
  leafPath,
  petalPath,
  pick,
  seeded,
  sparklePath,
  starPath,
} from "./art";
import s from "./Effects.module.css";

// ─── Particle spec model ─────────────────────────────────────────────────────

export type ParticleShape =
  | "petal" | "maple" | "leaf" | "snow" | "flake" | "sparkle" | "star" | "dot" | "streak"
  | "comet" | "rain" | "bead" | "confetti" | "ribbon" | "heart" | "bubble" | "note"
  | "feather" | "butterfly" | "lantern" | "seed" | "rune" | "glyph" | "binary" | "shard"
  | "pixel" | "balloon" | "ash" | "orb" | "wisp";

export type ParticleMotion = "fall" | "fall-slant" | "rise" | "drift-right" | "drift-left" | "streak" | "still";

export interface ParticleGroup {
  shape: ParticleShape;
  count: number;
  colors: readonly string[];
  size: readonly [number, number];
  dur: readonly [number, number];
  motion: ParticleMotion;
  sway?: number;
  wander?: number;
  spin?: "spin" | "tumble" | "rock";
  twinkle?: boolean;
  opacity?: readonly [number, number];
  glow?: number;
  x?: readonly [number, number];
  y?: readonly [number, number];
}

export type AmbientId =
  | "aurora" | "prism" | "holo" | "rays-warm" | "rays-silver" | "fog" | "lightning"
  | "scanlines" | "glitch" | "nebula" | "ripples" | "ink" | "lofi-bokeh" | "sunbeam" | "heat";

export interface EffectSpec {
  groups: readonly ParticleGroup[];
  ambient?: readonly AmbientId[];
}

const PARTY = ["#f0547b", "#f2cc1f", "#4def77", "#40bafb", "#db59f7", "#fb923c", "#ffffff"];

export const EFFECT_SPECS: Record<Exclude<ProfileEffectId, "none">, EffectSpec> = {
  // Nature
  "falling-petals": {
    groups: [{ shape: "petal", count: 14, colors: ["#fbcfe8", "#f9a8d4", "#f472b6", "#fce7f3"], size: [8, 13], dur: [7, 11], motion: "fall", sway: 26, spin: "tumble" }],
  },
  "autumn-leaves": {
    groups: [
      { shape: "maple", count: 9, colors: ["#ea580c", "#f59e0b", "#dc2626", "#b45309", "#fbbf24"], size: [12, 18], dur: [8, 12], motion: "fall", sway: 34, spin: "tumble" },
      { shape: "leaf", count: 5, colors: ["#d97706", "#a16207", "#c2410c"], size: [8, 11], dur: [7, 10], motion: "fall", sway: 22, spin: "tumble" },
    ],
  },
  snowfall: {
    groups: [
      { shape: "snow", count: 24, colors: ["#ffffff", "#f1f5f9", "#e2e8f0"], size: [2.5, 6], dur: [8, 14], motion: "fall", sway: 18, opacity: [0.5, 0.95], glow: 4 },
      { shape: "flake", count: 5, colors: ["#ffffff", "#e0f2fe"], size: [9, 13], dur: [10, 15], motion: "fall", sway: 14, spin: "spin", opacity: [0.6, 0.9] },
    ],
  },
  blizzard: {
    groups: [
      { shape: "snow", count: 36, colors: ["#ffffff", "#e2e8f0", "#cbd5e1"], size: [2, 5], dur: [2.6, 4.2], motion: "fall-slant", opacity: [0.5, 0.95], glow: 3 },
      { shape: "flake", count: 4, colors: ["#ffffff"], size: [8, 11], dur: [3.4, 4.6], motion: "fall-slant", spin: "spin", opacity: [0.6, 0.9] },
    ],
    ambient: ["fog"],
  },
  "dandelion-seeds": {
    groups: [{ shape: "seed", count: 10, colors: ["#fefce8", "#fef9c3", "#ffffff"], size: [13, 19], dur: [10, 15], motion: "rise", sway: 30, spin: "rock", opacity: [0.7, 1] }],
  },
  fireflies: {
    groups: [{ shape: "dot", count: 16, colors: ["#fde047", "#facc15", "#fef08a", "#bef264"], size: [3, 6], dur: [4, 7], motion: "still", wander: 18, twinkle: true, glow: 10 }],
  },
  butterflies: {
    groups: [{ shape: "butterfly", count: 6, colors: ["#60a5fa", "#f0abfc", "#fde68a", "#a5f3fc", "#fda4af"], size: [14, 20], dur: [11, 17], motion: "drift-right", sway: 30, y: [8, 86] }],
  },
  "rain-glass": {
    groups: [
      { shape: "bead", count: 14, colors: ["#bae6fd", "#e0f2fe"], size: [5, 10], dur: [7, 12], motion: "fall", sway: 3 },
      { shape: "rain", count: 10, colors: ["#bae6fd"], size: [14, 22], dur: [1.3, 1.9], motion: "fall", opacity: [0.25, 0.45] },
    ],
  },
  thunderstorm: {
    groups: [{ shape: "rain", count: 30, colors: ["#93c5fd", "#c7d2fe", "#e0e7ff"], size: [16, 26], dur: [0.7, 1.05], motion: "fall-slant", opacity: [0.35, 0.7] }],
    ambient: ["lightning", "fog"],
  },
  "petal-wind": {
    groups: [{ shape: "petal", count: 16, colors: ["#fda4af", "#fbcfe8", "#f9a8d4", "#ffe4e6"], size: [7, 12], dur: [4.5, 7.5], motion: "drift-right", sway: 20, spin: "tumble", y: [4, 92] }],
  },
  "feather-fall": {
    groups: [{ shape: "feather", count: 7, colors: ["#ffffff", "#f1f5f9", "#e0e7ff"], size: [16, 24], dur: [11, 17], motion: "fall", sway: 40, spin: "rock", opacity: [0.75, 1] }],
  },
  "sky-lanterns": {
    groups: [
      { shape: "lantern", count: 8, colors: ["#fb923c", "#fbbf24", "#f97316", "#fdba74"], size: [10, 17], dur: [13, 19], motion: "rise", sway: 14, glow: 12 },
      { shape: "dot", count: 8, colors: ["#fde68a", "#fdba74"], size: [1.5, 3], dur: [6, 10], motion: "rise", sway: 10, glow: 5, twinkle: true },
    ],
  },
  // Cosmic
  "shooting-stars": {
    groups: [
      { shape: "streak", count: 4, colors: ["#ffffff", "#c7d2fe", "#e0e7ff"], size: [60, 90], dur: [5, 8], motion: "streak", x: [-20, 60], y: [-12, 35] },
      { shape: "sparkle", count: 9, colors: ["#ffffff", "#e0e7ff"], size: [3, 6], dur: [2.4, 4], motion: "still", twinkle: true },
    ],
  },
  "meteor-shower": {
    groups: [{ shape: "streak", count: 13, colors: ["#ffffff", "#fde68a", "#a5b4fc", "#fecaca"], size: [40, 80], dur: [2.4, 4.2], motion: "streak", x: [-30, 70], y: [-20, 40] }],
  },
  "comet-trail": {
    groups: [
      { shape: "comet", count: 1, colors: ["#67e8f9"], size: [150, 150], dur: [9, 9], motion: "streak", x: [-30, -30], y: [-6, -6] },
      { shape: "sparkle", count: 12, colors: ["#ffffff", "#a5f3fc", "#e0e7ff"], size: [3, 7], dur: [2.2, 4], motion: "still", twinkle: true },
    ],
  },
  "star-twinkle": {
    groups: [
      { shape: "sparkle", count: 16, colors: ["#ffffff", "#e0e7ff", "#fde68a"], size: [4, 9], dur: [2, 4], motion: "still", twinkle: true },
      { shape: "dot", count: 16, colors: ["#ffffff", "#c7d2fe"], size: [1.4, 2.6], dur: [1.6, 3.2], motion: "still", twinkle: true, glow: 3 },
    ],
  },
  "sparkle-dust": {
    groups: [{ shape: "sparkle", count: 18, colors: ["#fef08a", "#fde047", "#ffffff", "#fcd34d"], size: [5, 11], dur: [1.8, 3.4], motion: "still", twinkle: true }],
  },
  "galaxy-dust": {
    groups: [{ shape: "dot", count: 28, colors: ["#a78bfa", "#818cf8", "#f0abfc", "#c4b5fd", "#ffffff"], size: [1.4, 3.6], dur: [16, 28], motion: "drift-right", sway: 8, glow: 4, opacity: [0.5, 1] }],
    ambient: ["nebula"],
  },
  "nebula-drift": {
    groups: [{ shape: "dot", count: 18, colors: ["#ffffff", "#f5d0fe", "#e0e7ff"], size: [1.2, 2.6], dur: [2, 4], motion: "still", twinkle: true, glow: 3 }],
    ambient: ["nebula"],
  },
  "aurora-curtain": {
    groups: [{ shape: "sparkle", count: 7, colors: ["#a7f3d0", "#c4b5fd", "#ffffff"], size: [3, 6], dur: [2.6, 4.4], motion: "still", twinkle: true, y: [2, 50] }],
    ambient: ["aurora"],
  },
  moonbeams: {
    groups: [{ shape: "dot", count: 16, colors: ["#e0e7ff", "#c7d2fe", "#ffffff"], size: [1.4, 3], dur: [7, 12], motion: "still", wander: 16, glow: 4, opacity: [0.4, 0.9] }],
    ambient: ["rays-silver"],
  },
  // Magic
  "arcane-runes": {
    groups: [
      { shape: "rune", count: 10, colors: ["#c4b5fd", "#a78bfa", "#67e8f9"], size: [10, 15], dur: [7, 11], motion: "rise", sway: 10, glow: 6, opacity: [0.6, 1] },
      { shape: "dot", count: 8, colors: ["#c4b5fd", "#67e8f9"], size: [1.6, 3], dur: [5, 8], motion: "rise", sway: 8, glow: 5 },
    ],
  },
  "fairy-dust": {
    groups: [{ shape: "sparkle", count: 20, colors: ["#fcd34d", "#fde68a", "#ffffff", "#fbcfe8"], size: [4, 9], dur: [4, 7], motion: "rise", sway: 24, twinkle: true }],
  },
  "spirit-wisps": {
    groups: [{ shape: "wisp", count: 7, colors: ["#67e8f9", "#a5f3fc", "#818cf8"], size: [10, 16], dur: [6, 10], motion: "still", wander: 26, twinkle: true }],
  },
  "floating-hearts": {
    groups: [{ shape: "heart", count: 11, colors: ["#fb7185", "#f9a8d4", "#fda4af", "#f43f5e"], size: [9, 15], dur: [6.5, 10], motion: "rise", sway: 16, spin: "rock" }],
  },
  "rising-bubbles": {
    groups: [{ shape: "bubble", count: 13, colors: ["#93c5fd", "#f5d0fe", "#99f6e4"], size: [6, 17], dur: [6, 11], motion: "rise", sway: 14 }],
  },
  "crystal-shards": {
    groups: [{ shape: "shard", count: 10, colors: ["#bae6fd", "#e0f2fe", "#c7d2fe", "#ddd6fe"], size: [8, 14], dur: [8, 13], motion: "fall", sway: 10, spin: "spin", glow: 4 }],
  },
  "prism-shimmer": {
    groups: [{ shape: "sparkle", count: 6, colors: ["#ffffff", "#f5d0fe"], size: [4, 7], dur: [2.4, 4], motion: "still", twinkle: true }],
    ambient: ["prism"],
  },
  "holo-foil": {
    groups: [{ shape: "sparkle", count: 8, colors: ["#ffffff", "#a5f3fc", "#fbcfe8"], size: [3, 7], dur: [2.4, 4], motion: "still", twinkle: true }],
    ambient: ["holo"],
  },
  // Fire
  "floating-embers": {
    groups: [{ shape: "dot", count: 18, colors: ["#fb923c", "#f97316", "#fde047", "#fbbf24"], size: [2.4, 5], dur: [4, 7.5], motion: "rise", sway: 20, glow: 8 }],
  },
  "phoenix-ash": {
    groups: [
      { shape: "dot", count: 12, colors: ["#f97316", "#ef4444", "#fde047"], size: [2.4, 4.6], dur: [4, 7], motion: "rise", sway: 22, glow: 8 },
      { shape: "ash", count: 12, colors: ["#78716c", "#a8a29e", "#57534e"], size: [3, 6], dur: [6, 10], motion: "rise", sway: 26, spin: "tumble", opacity: [0.5, 0.85] },
    ],
    ambient: ["heat"],
  },
  "solar-rays": {
    groups: [{ shape: "dot", count: 14, colors: ["#fde68a", "#fbbf24", "#fff7ed"], size: [1.6, 3.4], dur: [6, 11], motion: "still", wander: 18, glow: 6, twinkle: true }],
    ambient: ["rays-warm"],
  },
  // Tech
  "cyber-rain": {
    groups: [{ shape: "rain", count: 20, colors: ["#22d3ee", "#67e8f9", "#a855f7", "#f0abfc"], size: [14, 30], dur: [1.2, 2.3], motion: "fall", glow: 4, opacity: [0.5, 0.95] }],
  },
  "matrix-code": {
    groups: [{ shape: "glyph", count: 22, colors: ["#4ade80", "#86efac", "#22c55e", "#bbf7d0"], size: [9, 13], dur: [3, 6], motion: "fall", opacity: [0.35, 1], glow: 6 }],
  },
  "binary-stream": {
    groups: [{ shape: "binary", count: 18, colors: ["#818cf8", "#a5b4fc", "#22d3ee"], size: [9, 12], dur: [6, 10], motion: "drift-right", opacity: [0.35, 0.9], glow: 4 }],
  },
  "glitch-scan": {
    groups: [],
    ambient: ["scanlines", "glitch"],
  },
  "data-motes": {
    groups: [{ shape: "pixel", count: 18, colors: ["#2dd4bf", "#5eead4", "#22d3ee", "#a7f3d0"], size: [3, 6], dur: [4, 8], motion: "rise", twinkle: true, glow: 4 }],
  },
  // Party
  "confetti-celebration": {
    groups: [{ shape: "confetti", count: 24, colors: PARTY, size: [6, 10], dur: [4.5, 7.5], motion: "fall", sway: 18, spin: "tumble" }],
  },
  streamers: {
    groups: [{ shape: "ribbon", count: 11, colors: PARTY, size: [11, 17], dur: [5, 8.5], motion: "fall", sway: 14, spin: "spin" }],
  },
  "music-notes": {
    groups: [{ shape: "note", count: 11, colors: ["#c084fc", "#f0abfc", "#a5b4fc", "#fda4af"], size: [11, 16], dur: [5.5, 9], motion: "rise", sway: 18, spin: "rock" }],
  },
  "balloon-rise": {
    groups: [{ shape: "balloon", count: 7, colors: ["#f472b6", "#60a5fa", "#facc15", "#4ade80", "#a78bfa", "#fb7185"], size: [14, 21], dur: [10, 15], motion: "rise", sway: 12, spin: "rock" }],
  },
  // Calm
  "lofi-rain": {
    groups: [{ shape: "rain", count: 18, colors: ["#94a3b8", "#cbd5e1"], size: [10, 16], dur: [1.5, 2.3], motion: "fall", opacity: [0.22, 0.45] }],
    ambient: ["lofi-bokeh"],
  },
  "dust-motes": {
    groups: [{ shape: "dot", count: 20, colors: ["#fef3c7", "#fde68a", "#ffffff"], size: [1.4, 3], dur: [7, 13], motion: "still", wander: 20, twinkle: true, glow: 3 }],
    ambient: ["sunbeam"],
  },
  "zen-ripples": {
    groups: [{ shape: "dot", count: 6, colors: ["#99f6e4", "#ffffff"], size: [1.6, 2.8], dur: [3, 5], motion: "still", twinkle: true, glow: 4 }],
    ambient: ["ripples"],
  },
  "ink-bloom": {
    groups: [],
    ambient: ["ink"],
  },
};

const DENSITY_FACTOR: Record<EffectDensity, number> = {
  subtle: 0.55,
  balanced: 1,
  lush: 1.7,
};

const KATAKANA = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎ0123456789".split("");
const BINARY = ["0", "1", "01", "10", "110", "001"];

// ─── Shapes ──────────────────────────────────────────────────────────────────

function ParticleShapeArt({ shape, color, size, variant }: { shape: ParticleShape; color: string; size: number; variant: number }): ReactNode {
  switch (shape) {
    case "petal":
      return (
        <svg width={size} height={size * 1.1} viewBox="-6.5 -12.5 13 13.5" aria-hidden="true">
          <path d={petalPath(11.5, 6.4, 2.2)} fill={color} />
          <path d="M0 -1.5 C-0.6 -5 0.4 -7 0 -9" stroke="rgba(255,255,255,0.5)" strokeWidth={0.7} fill="none" />
        </svg>
      );
    case "maple":
      return (
        <svg width={size} height={size * 1.15} viewBox="-7.5 -7.5 15 17.5" aria-hidden="true">
          <path d={MAPLE_PATH} fill={color} />
          <path d="M0 -5 L0 9.5 M0 0 L4 -3 M0 0 L-4 -3 M0 2 L4.4 3.4 M0 2 L-4.4 3.4" stroke="rgba(0,0,0,0.28)" strokeWidth={0.45} fill="none" strokeLinecap="round" />
        </svg>
      );
    case "leaf":
      return (
        <svg width={size * 0.6} height={size} viewBox="-3.5 -11 7 12" aria-hidden="true">
          <path d={leafPath(10.5, 3.6)} fill={color} />
          <path d="M0 0 L0 -10" stroke="rgba(0,0,0,0.25)" strokeWidth={0.4} />
        </svg>
      );
    case "flake":
      return (
        <svg width={size} height={size} viewBox="-6 -6 12 12" aria-hidden="true">
          <g stroke={color} strokeWidth={0.8} strokeLinecap="round" fill="none">
            {[0, 60, 120].map((a) => (
              <line key={a} x1={0} y1={-5.5} x2={0} y2={5.5} transform={`rotate(${a})`} />
            ))}
            {[0, 60, 120, 180, 240, 300].map((a) => (
              <path key={`b${a}`} d="M-1.6 -4.4 L0 -3 L1.6 -4.4" transform={`rotate(${a})`} />
            ))}
          </g>
        </svg>
      );
    case "sparkle":
      return (
        <svg width={size} height={size} viewBox="-5 -5 10 10" aria-hidden="true">
          <path d={sparklePath(0, 0, 5)} fill={color} />
        </svg>
      );
    case "star":
      return (
        <svg width={size} height={size} viewBox="-5 -5 10 10" aria-hidden="true">
          <path d={starPath(0, 0, 5, 2.2)} fill={color} />
        </svg>
      );
    case "streak":
    case "comet":
      return null;
    case "ribbon":
      return (
        <svg width={size * 0.6} height={size} viewBox="-3 -1 6 18" aria-hidden="true">
          <path d="M0 0 C3 3 -3 6 0 9 C3 12 -3 15 0 17" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" />
        </svg>
      );
    case "heart":
      return (
        <svg width={size} height={size} viewBox="-5.5 -5.5 11 11" aria-hidden="true">
          <path d={heartPath(0, 0.4, 9.5)} fill={color} />
          <path d="M-2.6 -2.4 Q-1.6 -3.4 -0.6 -2.6" stroke="rgba(255,255,255,0.6)" strokeWidth={0.7} fill="none" strokeLinecap="round" />
        </svg>
      );
    case "note":
      return (
        <svg width={size * 0.8} height={size} viewBox="0 0 8 10" aria-hidden="true">
          {variant % 2 === 0 ? (
            <g fill={color}>
              <ellipse cx={2.4} cy={8.2} rx={2.2} ry={1.6} transform="rotate(-20 2.4 8.2)" />
              <rect x={4.1} y={0.6} width={0.9} height={7.6} />
              <path d="M5 0.6 C7 1.6 7.6 3 6.6 4.6 C6.8 3.2 6 2.4 5 2.2Z" />
            </g>
          ) : (
            <g fill={color}>
              <ellipse cx={1.8} cy={8.4} rx={1.7} ry={1.3} transform="rotate(-20 1.8 8.4)" />
              <ellipse cx={6} cy={7.4} rx={1.7} ry={1.3} transform="rotate(-20 6 7.4)" />
              <rect x={3.1} y={1.2} width={0.8} height={7.2} />
              <rect x={7.3} y={0.4} width={0.8} height={7} />
              <path d="M3.1 1.2 L8.1 0.4 L8.1 1.8 L3.1 2.6Z" />
            </g>
          )}
        </svg>
      );
    case "feather":
      return (
        <svg width={size * 0.5} height={size} viewBox="-4 -1 8 22" aria-hidden="true">
          <path d="M0 20 C-0.4 12 -0.6 6 0 0 C3 3 4 9 2.4 14 C1.6 16 0.8 17.5 0 20Z" fill={color} />
          <path d="M0 20 C-0.4 12 -0.6 6 0 0 C-3 3 -3.6 9 -2 14 C-1.4 16 -0.6 17.5 0 20Z" fill={color} opacity={0.85} />
          <path d="M0 21 L0 1" stroke="rgba(100,116,139,0.6)" strokeWidth={0.4} />
          <path d="M0 8 L2.6 6 M0 11 L2.8 9.4 M0 9 L-2.4 7.2 M0 13 L-2.4 11.6" stroke="rgba(148,163,184,0.5)" strokeWidth={0.3} />
        </svg>
      );
    case "butterfly":
      return (
        <svg width={size} height={size * 0.8} viewBox="-9 -8 18 16" aria-hidden="true">
          <g className={s.wingFlap}>
            <path d="M0 0 C-4 -7 -9 -6 -8 -1 C-7 2 -3 2 0 0Z" fill={color} />
            <path d="M0 0 C-3 3 -7 6 -5 7 C-2 8 -1 4 0 0Z" fill={color} opacity={0.7} />
            <path d="M0 0 C4 -7 9 -6 8 -1 C7 2 3 2 0 0Z" fill={color} />
            <path d="M0 0 C3 3 7 6 5 7 C2 8 1 4 0 0Z" fill={color} opacity={0.7} />
          </g>
          <ellipse rx={0.7} ry={3.6} fill="rgba(15,23,42,0.75)" />
        </svg>
      );
    case "lantern":
      return (
        <svg width={size * 0.8} height={size} viewBox="-5 -6.5 10 13" aria-hidden="true">
          <defs>
            <radialGradient id={`ln-${variant}`} cx="50%" cy="60%" r="60%">
              <stop offset="0%" stopColor="#fff7ed" />
              <stop offset="55%" stopColor={color} />
              <stop offset="100%" stopColor="#9a3412" />
            </radialGradient>
          </defs>
          <path d="M-3.4 -5.5 L3.4 -5.5 L4.4 4 Q0 6 -4.4 4Z" fill={`url(#ln-${variant})`} />
          <path d="M-3.4 -5.5 L3.4 -5.5" stroke="#7c2d12" strokeWidth={0.6} />
          <path d="M-1 -2 L-1.3 3.6 M1 -2 L1.3 3.6" stroke="rgba(124,45,18,0.35)" strokeWidth={0.35} />
        </svg>
      );
    case "seed":
      return (
        <svg width={size} height={size * 1.3} viewBox="-6 -7 12 16" aria-hidden="true">
          <g stroke={color} strokeWidth={0.4} strokeLinecap="round" opacity={0.95}>
            {[-80, -60, -40, -20, 0, 20, 40, 60, 80].map((a) => (
              <line key={a} x1={0} y1={-1} x2={0} y2={-6.2} transform={`rotate(${a} 0 -1)`} />
            ))}
          </g>
          <line x1={0} y1={-1} x2={0} y2={6} stroke={color} strokeWidth={0.4} />
          <ellipse cx={0} cy={7} rx={0.7} ry={1.4} fill="#a16207" />
        </svg>
      );
    case "rune":
      return (
        <svg width={size * 0.7} height={size} viewBox="-4 -6 8 12" aria-hidden="true">
          <path d={RUNE_GLYPHS[variant % RUNE_GLYPHS.length]} stroke={color} strokeWidth={1.1} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "shard":
      return (
        <svg width={size * 0.6} height={size} viewBox="-3.2 -7.2 6.4 12.6" aria-hidden="true">
          <path d="M0 -7 L3 -2 L2 5 L-2 5 L-3 -2Z" fill={color} opacity={0.85} />
          <path d="M0 -7 L3 -2 L0 0Z" fill="#ffffff" opacity={0.85} />
          <path d="M0 0 L2 5 L-2 5Z" fill="rgba(96,165,250,0.45)" />
        </svg>
      );
    case "balloon":
      return (
        <svg width={size * 0.75} height={size * 1.6} viewBox="-5.5 -7 11 24" aria-hidden="true">
          <ellipse cx={0} cy={0} rx={5} ry={6.2} fill={color} />
          <path d="M-1 6 L1 6 L0.6 7.4 L-0.6 7.4Z" fill={color} />
          <path d="M0 7.4 C1.6 10 -1.6 12 0 16" stroke="rgba(255,255,255,0.55)" strokeWidth={0.4} fill="none" />
          <ellipse cx={-2} cy={-2.6} rx={1.1} ry={1.9} fill="rgba(255,255,255,0.55)" transform="rotate(-20 -2 -2.6)" />
        </svg>
      );
    default:
      return null;
  }
}

function spanShapeStyle(shape: ParticleShape, color: string, size: number, glow: number | undefined): CSSProperties | null {
  switch (shape) {
    case "snow":
    case "dot":
      return {
        width: size,
        height: size,
        borderRadius: 999,
        background: color,
        boxShadow: glow ? `0 0 ${glow}px ${Math.max(1, glow / 4)}px ${color}` : undefined,
      };
    case "streak":
      return {
        width: size,
        height: 2,
        background: `linear-gradient(90deg, transparent, ${color})`,
        ["--c" as string]: color,
      } as CSSProperties;
    case "comet":
      return {
        width: size,
        height: 4,
        background: `linear-gradient(90deg, transparent, ${color}66 55%, #ffffff)`,
        filter: "blur(0.4px)",
        ["--c" as string]: color,
      } as CSSProperties;
    case "rain":
      return {
        width: 1.5,
        height: size,
        borderRadius: 999,
        background: `linear-gradient(180deg, transparent, ${color})`,
        boxShadow: glow ? `0 0 ${glow}px ${color}` : undefined,
      };
    case "bead":
      return {
        width: size * 0.8,
        height: size,
        borderRadius: "50% 50% 46% 46% / 40% 40% 60% 60%",
        background: `radial-gradient(circle at 35% 30%, rgba(255,255,255,0.85) 0 18%, ${color}55 40%, ${color}22 70%)`,
        border: `1px solid ${color}88`,
      };
    case "confetti":
      return { width: size, height: size * 0.42, borderRadius: 1.5, background: color };
    case "bubble":
      return {
        width: size,
        height: size,
        borderRadius: 999,
        border: `1px solid ${color}cc`,
        background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.8) 0 10%, rgba(255,255,255,0.08) 28%, ${color}1f 70%, ${color}55 100%)`,
      };
    case "glyph":
    case "binary":
      return {
        fontSize: size,
        color,
        textShadow: glow ? `0 0 ${glow}px ${color}` : undefined,
      };
    case "pixel":
      return { width: size, height: size, background: color, boxShadow: glow ? `0 0 ${glow}px ${color}` : undefined };
    case "ash":
      return { width: size, height: size * 0.7, borderRadius: "40% 60% 55% 45%", background: color };
    case "orb":
      return { width: size, height: size, borderRadius: 999, background: color, filter: "blur(3px)" };
    case "wisp":
      return {
        width: size,
        height: size,
        borderRadius: 999,
        background: `radial-gradient(circle, #ffffff 0 14%, ${color} 34%, ${color}40 58%, transparent 72%)`,
        filter: `drop-shadow(0 0 ${size * 0.5}px ${color})`,
      };
    default:
      return null;
  }
}

// ─── Particle field ──────────────────────────────────────────────────────────

const MOTION_CLASS: Record<ParticleMotion, string> = {
  fall: s.mFall,
  "fall-slant": s.mFallSlant,
  rise: s.mRise,
  "drift-right": s.mDriftRight,
  "drift-left": s.mDriftLeft,
  streak: s.mStreak,
  still: "",
};

const speed = (sec: number) => `calc(${sec.toFixed(2)}s * var(--ps-speed, 1))`;

interface BuiltParticle {
  key: string;
  group: ParticleGroup;
  color: string;
  size: number;
  dur: number;
  delay: number;
  x: number;
  y: number;
  opacity: number;
  variant: number;
  text?: string;
}

function buildParticles(seedKey: string, groups: readonly ParticleGroup[], density: number): BuiltParticle[] {
  const out: BuiltParticle[] = [];
  groups.forEach((group, gi) => {
    const rand = seeded(`${seedKey}:${gi}`);
    const count = Math.max(1, Math.round(group.count * density));
    for (let i = 0; i < count; i += 1) {
      const dur = between(rand, group.dur);
      const slot = (i + rand() * 0.8) / count;
      const x = group.x ? between(rand, group.x) : slot * 100;
      const y = group.y ? between(rand, group.y) : rand() * 100;
      out.push({
        key: `${gi}-${i}`,
        group,
        color: pick(rand, group.colors),
        size: between(rand, group.size),
        dur,
        delay: -rand() * dur,
        x: group.motion === "drift-right" || group.motion === "drift-left" ? 0 : x,
        y: group.motion === "fall" || group.motion === "fall-slant" || group.motion === "rise" ? 0 : y,
        opacity: group.opacity ? between(rand, group.opacity) : 1,
        variant: Math.floor(rand() * 1000),
        text:
          group.shape === "glyph"
            ? pick(rand, KATAKANA)
            : group.shape === "binary"
              ? pick(rand, BINARY)
              : undefined,
      });
    }
  });
  return out;
}

function Particle({ p }: { p: BuiltParticle }) {
  const g = p.group;
  const trackStyle: CSSProperties = g.motion === "still" ? {} : { animationDuration: speed(p.dur), animationDelay: `${p.delay.toFixed(2)}s` };
  if (g.motion === "streak") {
    const angle = 32.5;
    Object.assign(trackStyle, { ["--sx" as string]: "300px", ["--sy" as string]: "191px" });
    return (
      <span className={cx(s.track, MOTION_CLASS.streak)} style={trackStyle}>
        <span className={s.anchor} style={{ left: `${p.x}%`, top: `${p.y}%`, transform: `rotate(${angle}deg)` }}>
          <span className={cx(s.shape, s.streak, g.shape === "comet" && s.comet)} style={{ ...spanShapeStyle(g.shape, p.color, p.size, g.glow), opacity: p.opacity }} />
        </span>
      </span>
    );
  }

  const swayStyle: CSSProperties | undefined = g.sway
    ? ({ "--sw": `${(g.sway * (0.6 + (p.variant % 40) / 100)).toFixed(1)}px`, animationDuration: speed(Math.max(1.6, p.dur / 3)), animationDelay: `${(p.delay / 3).toFixed(2)}s` } as CSSProperties)
    : g.wander
      ? ({ "--wx": `${g.wander * ((p.variant % 2 ? 1 : -1) * (0.5 + (p.variant % 50) / 100))}px`, "--wy": `${g.wander * (0.5 + (p.variant % 30) / 60)}px`, animationDuration: speed(p.dur * 1.6), animationDelay: `${p.delay.toFixed(2)}s` } as CSSProperties)
      : undefined;
  const spinStyle: CSSProperties | undefined = g.spin
    ? { animationDuration: speed(g.spin === "rock" ? 2.4 + (p.variant % 20) / 10 : 2.6 + (p.variant % 40) / 10), animationDelay: `${(-(p.variant % 30) / 10).toFixed(2)}s` }
    : undefined;
  const twinkleStyle: CSSProperties | undefined = g.twinkle
    ? { animationDuration: speed(g.motion === "still" ? p.dur : 1.8 + (p.variant % 20) / 10), animationDelay: `${p.delay.toFixed(2)}s` }
    : undefined;

  const spanStyle = spanShapeStyle(g.shape, p.color, p.size, g.glow);
  const art = spanStyle ? (p.text ?? null) : <ParticleShapeArt shape={g.shape} color={p.color} size={p.size} variant={p.variant} />;
  const glowFilter = !spanStyle && g.glow ? { filter: `drop-shadow(0 0 ${g.glow}px ${p.color})` } : undefined;
  const slant = g.motion === "fall-slant" && g.shape === "rain" ? { transform: "rotate(16deg)" } : undefined;

  return (
    <span className={cx(s.track, MOTION_CLASS[g.motion])} style={trackStyle}>
      <span className={s.anchor} style={{ left: `${p.x}%`, top: `${p.y}%`, ...slant }}>
        <span className={cx(s.sway, g.sway ? s.swaying : g.wander ? s.wandering : undefined)} style={swayStyle}>
          <span
            className={cx(s.spin, g.spin === "spin" && s.spinning, g.spin === "tumble" && s.tumbling, g.spin === "rock" && s.rocking)}
            style={spinStyle}
          >
            <span
              className={cx(s.shape, g.twinkle && s.twinkling, g.shape === "glyph" || g.shape === "binary" ? s.glyph : undefined)}
              style={{ ...(spanStyle ?? {}), ...glowFilter, ...twinkleStyle, opacity: p.opacity }}
            >
              {art}
            </span>
          </span>
        </span>
      </span>
    </span>
  );
}

function Ambient({ id }: { id: AmbientId }) {
  switch (id) {
    case "aurora":
      return (
        <>
          <span className={cx(s.ambient, s.aurora)} />
          <span className={cx(s.ambient, s.aurora2)} />
        </>
      );
    case "prism":
      return <span className={cx(s.ambient, s.prism)} />;
    case "holo":
      return (
        <>
          <span className={cx(s.ambient, s.holo)} />
          <span className={cx(s.ambient, s.holoGlint)} />
        </>
      );
    case "rays-warm":
      return <span className={cx(s.ambient, s.rays)} style={{ ["--ray" as string]: "rgba(253, 186, 116, 0.18)" } as CSSProperties} />;
    case "rays-silver":
      return <span className={cx(s.ambient, s.rays, s.raysSilver)} style={{ ["--ray" as string]: "rgba(224, 231, 255, 0.14)" } as CSSProperties} />;
    case "fog":
      return (
        <>
          <span className={cx(s.ambient, s.fog)} style={{ top: "8%" }} />
          <span className={cx(s.ambient, s.fog)} style={{ bottom: "-6%", animationDelay: "-7s", animationDirection: "alternate-reverse" }} />
        </>
      );
    case "lightning":
      return (
        <>
          <span className={cx(s.ambient, s.flash)} />
          <svg className={cx(s.ambient, s.bolt)} viewBox="0 0 40 80" preserveAspectRatio="none" aria-hidden="true">
            <path d="M22 0 L12 30 L20 31 L8 80 L30 26 L21 25 L30 0Z" fill="#e0e7ff" />
          </svg>
        </>
      );
    case "scanlines":
      return (
        <>
          <span className={cx(s.ambient, s.scanlines)} />
          <span className={cx(s.ambient, s.scanBand)} style={{ top: 0 }} />
        </>
      );
    case "glitch":
      return (
        <>
          {[18, 46, 71].map((top, i) => (
            <span key={top} className={cx(s.ambient, s.glitchBar)} style={{ top: `${top}%`, animationDelay: `${-i * 1.1}s` }} />
          ))}
        </>
      );
    case "nebula":
      return (
        <>
          <span className={cx(s.ambient, s.nebula)} style={{ left: "-20%", top: "-10%", background: "radial-gradient(circle, rgba(192,38,211,0.5), transparent 65%)" }} />
          <span className={cx(s.ambient, s.nebula)} style={{ right: "-25%", top: "30%", background: "radial-gradient(circle, rgba(99,102,241,0.5), transparent 65%)", animationDelay: "-8s" }} />
          <span className={cx(s.ambient, s.nebula)} style={{ left: "10%", bottom: "-25%", background: "radial-gradient(circle, rgba(236,72,153,0.38), transparent 65%)", animationDelay: "-14s" }} />
        </>
      );
    case "ripples":
      return (
        <>
          {[0, 1, 2].map((i) => (
            <span key={i} className={cx(s.ambient, s.ripple)} style={{ animationDelay: `${-i * 2.5}s` }} />
          ))}
        </>
      );
    case "ink":
      return (
        <>
          {[
            { l: "6%", t: "10%", c: "rgba(71,85,105,0.55)", d: 0 },
            { l: "52%", t: "34%", c: "rgba(30,41,59,0.6)", d: -4 },
            { l: "18%", t: "62%", c: "rgba(100,116,139,0.45)", d: -8 },
          ].map((b, i) => (
            <span key={i} className={cx(s.ambient, s.ink)} style={{ left: b.l, top: b.t, background: b.c, animationDelay: `${b.d}s` }} />
          ))}
        </>
      );
    case "lofi-bokeh":
      return (
        <>
          {[
            { l: "8%", t: "62%", w: 34, c: "rgba(251,191,36,0.4)", d: 0 },
            { l: "70%", t: "48%", w: 46, c: "rgba(244,114,182,0.32)", d: -2 },
            { l: "40%", t: "78%", w: 28, c: "rgba(96,165,250,0.35)", d: -4 },
            { l: "82%", t: "14%", w: 22, c: "rgba(251,191,36,0.3)", d: -1 },
          ].map((b, i) => (
            <span key={i} className={cx(s.ambient, s.bokeh)} style={{ left: b.l, top: b.t, width: b.w, height: b.w, background: b.c, animationDelay: `${b.d}s` }} />
          ))}
        </>
      );
    case "sunbeam":
      return <span className={cx(s.ambient, s.beam)} />;
    case "heat":
      return <span className={cx(s.ambient, s.heat)} />;
    default:
      return null;
  }
}

export interface ParticleFieldProps {
  seedKey: string;
  groups: readonly ParticleGroup[];
  ambient?: readonly AmbientId[];
  density?: EffectDensity;
  className?: string;
}

export const ParticleField = memo(function ParticleField({
  seedKey,
  groups,
  ambient,
  density = "balanced",
  className,
}: ParticleFieldProps) {
  const particles = useMemo(
    () => buildParticles(seedKey, groups, DENSITY_FACTOR[density]),
    [seedKey, groups, density]
  );
  return (
    <div aria-hidden="true" className={cx(s.layer, className)}>
      {ambient?.map((id) => <Ambient key={id} id={id} />)}
      {particles.map((p) => (
        <Particle key={p.key} p={p} />
      ))}
    </div>
  );
});

export interface ProfileEffectLayerProps {
  effect: ProfileEffectId;
  density?: EffectDensity;
  /** Card polarity: light cards deepen the (mostly luminous) particles so they stay visible. */
  surface?: "light" | "dark";
  /** Hue donor for white/grey particles on light cards, usually the card accent. */
  accent?: string | null;
  className?: string;
}

const LIGHT_SURFACE_DEFAULT_HUE = "#6d28d9";

/**
 * Pale particle colours vanish on light cards. Keep each colour's hue but
 * pull it down to a deep, saturated tone; colourless whites and greys borrow
 * the accent's hue so the effect still feels like the card's own.
 */
export function deepenParticleColor(hex: string, accent?: string | null): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  if (getContrastRatio(hex, "#ffffff") >= 3.2) return hex;
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  let { h, s: sat } = hsl;
  if (sat < 14) {
    const donorHex = accent && isValidHex(accent) ? accent : LIGHT_SURFACE_DEFAULT_HUE;
    const donor = hexToRgb(donorHex) ?? hexToRgb(LIGHT_SURFACE_DEFAULT_HUE)!;
    const donorHsl = rgbToHsl(donor.r, donor.g, donor.b);
    h = donorHsl.h;
    sat = Math.max(donorHsl.s, 45);
  }
  const satOut = Math.min(92, Math.max(sat, 58));
  // Yellows and greens stay bright at a given lightness, so step down until
  // the particle clears 3:1 against a white card.
  let out = hex;
  for (let light = 40; light >= 14; light -= 3) {
    const deep = hslToRgb(h, satOut, light);
    out = rgbToHex(deep.r, deep.g, deep.b);
    if (getContrastRatio(out, "#ffffff") >= 3.2) break;
  }
  return out;
}

function deepenGroups(groups: readonly ParticleGroup[], accent?: string | null): ParticleGroup[] {
  return groups.map((g) => ({ ...g, colors: g.colors.map((c) => deepenParticleColor(c, accent)) }));
}

export const ProfileEffectLayer = memo(function ProfileEffectLayer({
  effect,
  density = "balanced",
  surface = "dark",
  accent,
  className,
}: ProfileEffectLayerProps) {
  const spec = effect === "none" ? undefined : EFFECT_SPECS[effect];
  const groups = useMemo(
    () => (spec && surface === "light" ? deepenGroups(spec.groups, accent) : spec?.groups),
    [spec, surface, accent]
  );
  if (!spec || !groups) return null;
  return (
    <ParticleField
      seedKey={effect}
      groups={groups}
      ambient={spec.ambient}
      density={density}
      className={cx(surface === "light" && s.onLight, className)}
    />
  );
});
