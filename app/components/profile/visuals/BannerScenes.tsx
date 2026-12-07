"use client";

import React, { memo, useId, useMemo, type CSSProperties, type ReactNode } from "react";
import type { BannerAnimatedId, BannerPatternId, EffectDensity } from "@/lib/profile-style";
import { cx, fx, polarWave, seeded, sparklePath } from "./art";
import { ParticleField, type AmbientId, type ParticleGroup } from "./ProfileEffects";
import b from "./Banners.module.css";

// ─── Scene model ─────────────────────────────────────────────────────────────
// Silhouette layers live in an 800×100 viewBox that is 200% of the banner
// wide; every generated shape repeats with period 400, so panning by -50% is
// seamless. y runs 0 (top) → 100 (bottom of the banner).

type Fill = string | readonly [string, string];

type SceneLayer =
  | { kind: "ridge"; seed: string; fill: Fill; base: number; amp: number; sharp?: boolean; snow?: boolean; pan?: number; opacity?: number; blur?: "mist" | "soft" }
  | { kind: "pines"; seed: string; fill: string; base: number; amp: number; pan?: number; opacity?: number; blur?: "mist" | "soft"; tree?: number }
  | { kind: "waves"; seed: string; fill: Fill; base: number; amp: number; pan: number; opacity?: number; bob?: number }
  | { kind: "skyline"; seed: string; fill: string; lit: string; base: number; tall?: number; pan?: number; opacity?: number; neon?: readonly string[]; blur?: "mist" | "soft" }
  | { kind: "clouds"; seed: string; fill: string; base: number; scale?: number; pan: number; opacity?: number; count?: number }
  | { kind: "glint"; x: number; top: number; color: string }
  | { kind: "floor"; color: string; height: number; horizon?: string }
  | { kind: "sakura"; trunk: string; blossom: readonly string[] }
  | { kind: "palms"; fill: string }
  | { kind: "rooftop"; fill: string; lit: string };

interface Blob {
  color: string;
  x: number;
  y: number;
  size: number;
  d: number;
  soft?: boolean;
}

type Orb =
  | { kind: "sun"; x: number; y: number; size: number; core: string; edge: string; glow: string; rise?: boolean }
  | { kind: "moon"; x: number; y: number; size: number; glow: string; tint?: string }
  | { kind: "planet"; x: number; y: number; size: number; body: readonly [string, string]; ring: string }
  | { kind: "eclipse"; x: number; y: number; size: number; corona: readonly [string, string] }
  | { kind: "striped-sun"; x: number; y: number; size: number; top: string; bottom: string; glow: string }
  | { kind: "galaxy"; x: number; y: number; size: number; arms: readonly [string, string]; core: string }
  | { kind: "seal"; x: number; y: number; size: number; color: string };

type Texture = "silk" | "caustics" | "holo" | "lava" | "vignette" | "shine";

export interface BannerSceneSpec {
  sky: string;
  blobs?: readonly Blob[];
  orb?: Orb;
  aurora?: readonly string[];
  textures?: readonly Texture[];
  lava?: readonly Blob[];
  layers?: readonly SceneLayer[];
  particles?: readonly ParticleGroup[];
  ambient?: readonly AmbientId[];
  light?: boolean;
}

// ─── Particle presets shared by scenes ───────────────────────────────────────

const STARS = (count = 18, y: readonly [number, number] = [2, 62]): ParticleGroup => ({
  shape: "dot", count, colors: ["#ffffff", "#e0e7ff", "#c7d2fe"], size: [1, 2.2], dur: [2, 4.4], motion: "still", twinkle: true, glow: 3, y,
});
const SPARKS = (count = 5, y: readonly [number, number] = [4, 50], colors: readonly string[] = ["#ffffff", "#e0e7ff"]): ParticleGroup => ({
  shape: "sparkle", count, colors, size: [3, 6], dur: [2.6, 4.6], motion: "still", twinkle: true, y,
});
const SHOOTER: ParticleGroup = {
  shape: "streak", count: 1, colors: ["#ffffff"], size: [56, 56], dur: [9, 9], motion: "streak", x: [5, 40], y: [-10, 10],
};

// ─── The 38 scenes ───────────────────────────────────────────────────────────

export const BANNER_SCENES: Record<BannerAnimatedId, BannerSceneSpec> = {
  // Skies
  "aurora-waves": {
    sky: "linear-gradient(180deg,#03151d 0%,#0a3540 48%,#1c1647 100%)",
    aurora: ["#34d399", "#22d3ee", "#a78bfa"],
    layers: [{ kind: "ridge", seed: "aw1", fill: "#04121a", base: 101, amp: 16, pan: 140 }],
    particles: [STARS(18, [2, 56]), SPARKS(4, [4, 40])],
    textures: ["vignette"],
  },
  "northern-lights": {
    sky: "linear-gradient(180deg,#020617 0%,#04201f 52%,#0a3b38 100%)",
    aurora: ["#4ade80", "#2dd4bf", "#c084fc"],
    layers: [
      { kind: "ridge", seed: "nl1", fill: ["#1e3a4a", "#0f2433"], base: 88, amp: 46, sharp: true, snow: true, pan: 220 },
      { kind: "ridge", seed: "nl2", fill: ["#0b2230", "#061620"], base: 98, amp: 28, sharp: true, pan: 150 },
      { kind: "pines", seed: "nl3", fill: "#03100e", base: 102, amp: 6, pan: 90 },
    ],
    particles: [STARS(22, [2, 50])],
  },
  "sunset-shimmer": {
    sky: "linear-gradient(180deg,#2e0b4f 0%,#9f1239 38%,#ea580c 68%,#fbbf24 82%,#7c2d12 82.2%,#3b0764 100%)",
    orb: { kind: "sun", x: 50, y: 82, size: 26, core: "#fff7ed", edge: "#fb923c", glow: "rgba(251,146,60,0.7)", rise: true },
    blobs: [{ color: "rgba(244,114,182,0.55)", x: 20, y: 40, size: 40, d: 16 }, { color: "rgba(251,191,36,0.4)", x: 80, y: 60, size: 34, d: 19 }],
    layers: [
      { kind: "clouds", seed: "ss1", fill: "#fda4af", base: 34, scale: 0.7, pan: 160, opacity: 0.35 },
      { kind: "waves", seed: "ss2", fill: ["#9a3412", "#3b0764"], base: 92, amp: 4, pan: 38, opacity: 0.9, bob: 5 },
      { kind: "waves", seed: "ss3", fill: ["#581c87", "#2e1065"], base: 102, amp: 6, pan: 24 },
      { kind: "glint", x: 50, top: 84, color: "#fde68a" },
    ],
  },
  "golden-hour": {
    sky: "linear-gradient(180deg,#fde68a 0%,#fb923c 46%,#f472b6 100%)",
    orb: { kind: "sun", x: 72, y: 54, size: 24, core: "#fffbeb", edge: "#fde68a", glow: "rgba(253,230,138,0.85)" },
    layers: [
      { kind: "ridge", seed: "gh1", fill: "#ea580c", base: 78, amp: 18, pan: 240, opacity: 0.45 },
      { kind: "ridge", seed: "gh2", fill: ["#c2410c", "#9a3412"], base: 90, amp: 18, pan: 150 },
      { kind: "ridge", seed: "gh3", fill: ["#7c2d12", "#431407"], base: 101, amp: 12, pan: 90 },
    ],
    particles: [{ shape: "dot", count: 12, colors: ["#fff7ed", "#fde68a"], size: [1.4, 2.8], dur: [7, 12], motion: "still", wander: 14, glow: 4, twinkle: true, y: [10, 70] }],
    ambient: ["rays-warm"],
  },
  "cloud-kingdom": {
    light: true,
    sky: "linear-gradient(180deg,#7dd3fc 0%,#bfdbfe 46%,#fbcfe8 100%)",
    orb: { kind: "sun", x: 18, y: 28, size: 16, core: "#ffffff", edge: "#fef9c3", glow: "rgba(255,255,255,0.9)" },
    layers: [
      { kind: "clouds", seed: "ck1", fill: "#ffffff", base: 44, scale: 0.6, pan: 120, opacity: 0.55 },
      { kind: "clouds", seed: "ck2", fill: "#ffffff", base: 78, scale: 0.9, pan: 80, opacity: 0.8 },
      { kind: "clouds", seed: "ck3", fill: "#fdf2f8", base: 112, scale: 1.3, pan: 50, opacity: 1 },
    ],
    particles: [SPARKS(6, [6, 60], ["#ffffff", "#fef9c3"])],
  },
  "rainy-window": {
    sky: "linear-gradient(180deg,#0b1120 0%,#1e293b 60%,#334155 100%)",
    blobs: [
      { color: "rgba(251,191,36,0.55)", x: 18, y: 70, size: 12, d: 9, soft: true },
      { color: "rgba(244,114,182,0.45)", x: 42, y: 58, size: 16, d: 12, soft: true },
      { color: "rgba(56,189,248,0.45)", x: 66, y: 74, size: 11, d: 10, soft: true },
      { color: "rgba(251,146,60,0.5)", x: 86, y: 62, size: 14, d: 14, soft: true },
    ],
    layers: [{ kind: "skyline", seed: "rw1", fill: "#0a1020", lit: "#fbbf24", base: 102, tall: 0.9, blur: "mist" }],
    particles: [
      { shape: "bead", count: 12, colors: ["#bae6fd", "#e2e8f0"], size: [4, 8], dur: [8, 13], motion: "fall", sway: 2 },
      { shape: "rain", count: 14, colors: ["#cbd5e1"], size: [12, 20], dur: [1.1, 1.7], motion: "fall", opacity: [0.2, 0.4] },
    ],
  },
  // Landscapes
  "mountain-dawn": {
    sky: "linear-gradient(180deg,#fda4af 0%,#fbcfe8 30%,#c4b5fd 62%,#6366f1 100%)",
    orb: { kind: "sun", x: 30, y: 60, size: 18, core: "#fff7ed", edge: "#fdba74", glow: "rgba(253,186,116,0.8)", rise: true },
    layers: [
      { kind: "ridge", seed: "md1", fill: "#a78bfa", base: 72, amp: 34, sharp: true, pan: 260, opacity: 0.6, blur: "mist" },
      { kind: "ridge", seed: "md2", fill: ["#7c3aed", "#6d28d9"], base: 86, amp: 32, sharp: true, snow: true, pan: 170 },
      { kind: "ridge", seed: "md3", fill: ["#4c1d95", "#3b0764"], base: 96, amp: 24, sharp: true, pan: 110 },
      { kind: "pines", seed: "md4", fill: "#2e1065", base: 102, amp: 6, pan: 70 },
    ],
  },
  "alpine-night": {
    sky: "linear-gradient(180deg,#020617 0%,#0f172a 42%,#1e3a8a 100%)",
    orb: { kind: "moon", x: 78, y: 26, size: 13, glow: "rgba(224,231,255,0.55)" },
    layers: [
      { kind: "ridge", seed: "an1", fill: ["#334155", "#1e293b"], base: 90, amp: 54, sharp: true, snow: true, pan: 240 },
      { kind: "ridge", seed: "an2", fill: ["#1e293b", "#0f172a"], base: 101, amp: 34, sharp: true, snow: true, pan: 150 },
    ],
    particles: [STARS(24, [2, 46]), SPARKS(3, [4, 30]), SHOOTER],
  },
  "pine-mist": {
    sky: "linear-gradient(180deg,#2a4a47 0%,#1a4d48 40%,#0b2a2a 100%)",
    layers: [
      { kind: "pines", seed: "pm1", fill: "#2f5f58", base: 74, amp: 10, pan: 220, opacity: 0.55, blur: "mist" },
      { kind: "pines", seed: "pm2", fill: "#174640", base: 88, amp: 8, pan: 140, opacity: 0.85, blur: "soft" },
      { kind: "pines", seed: "pm3", fill: "#05201c", base: 103, amp: 6, pan: 80, tree: 1.2 },
    ],
    particles: [{ shape: "dot", count: 10, colors: ["#fef9c3", "#bef264"], size: [2, 3.4], dur: [4, 7], motion: "still", wander: 14, twinkle: true, glow: 8, y: [50, 92] }],
    ambient: ["fog"],
  },
  "desert-dunes": {
    sky: "linear-gradient(180deg,#fef3c7 0%,#fdba74 42%,#fb923c 72%,#ea580c 100%)",
    orb: { kind: "sun", x: 64, y: 32, size: 14, core: "#ffffff", edge: "#fef9c3", glow: "rgba(255,251,235,0.95)" },
    layers: [
      { kind: "ridge", seed: "dd1", fill: ["#fbbf24", "#d97706"], base: 76, amp: 18, pan: 300 },
      { kind: "ridge", seed: "dd2", fill: ["#f97316", "#c2410c"], base: 88, amp: 20, pan: 180 },
      { kind: "ridge", seed: "dd3", fill: ["#b45309", "#7c2d12"], base: 101, amp: 16, pan: 100 },
    ],
    particles: [{ shape: "dot", count: 16, colors: ["#fef3c7", "#fde68a"], size: [1, 2], dur: [5, 9], motion: "drift-right", sway: 6, y: [50, 96], opacity: [0.5, 0.9] }],
    ambient: ["heat"],
  },
  "ocean-horizon": {
    sky: "linear-gradient(180deg,#0b1026 0%,#1e3a8a 58%,#0c4a6e 100%)",
    orb: { kind: "moon", x: 50, y: 28, size: 13, glow: "rgba(191,219,254,0.6)" },
    layers: [
      { kind: "waves", seed: "oh1", fill: "#0c4a6e", base: 66, amp: 3, pan: 46, bob: 6 },
      { kind: "waves", seed: "oh2", fill: ["#0e3a5f", "#082f49"], base: 80, amp: 5, pan: 30, bob: 5 },
      { kind: "waves", seed: "oh3", fill: ["#072a44", "#041a2e"], base: 101, amp: 7, pan: 18, bob: 4 },
      { kind: "glint", x: 50, top: 64, color: "#e0e7ff" },
    ],
    particles: [STARS(16, [2, 44])],
  },
  "lavender-hills": {
    light: true,
    sky: "linear-gradient(180deg,#e0e7ff 0%,#ede9fe 42%,#ddd6fe 100%)",
    orb: { kind: "sun", x: 80, y: 28, size: 15, core: "#ffffff", edge: "#fdf4ff", glow: "rgba(255,255,255,0.95)" },
    layers: [
      { kind: "clouds", seed: "lh1", fill: "#ffffff", base: 46, scale: 0.55, pan: 140, opacity: 0.7 },
      { kind: "ridge", seed: "lh2", fill: "#c4b5fd", base: 74, amp: 14, pan: 220 },
      { kind: "ridge", seed: "lh3", fill: ["#a78bfa", "#8b5cf6"], base: 86, amp: 14, pan: 140 },
      { kind: "ridge", seed: "lh4", fill: ["#7c3aed", "#5b21b6"], base: 101, amp: 12, pan: 90 },
    ],
    particles: [{ shape: "petal", count: 7, colors: ["#c4b5fd", "#a78bfa", "#ede9fe"], size: [5, 8], dur: [7, 11], motion: "drift-right", sway: 10, spin: "tumble", y: [20, 80] }],
  },
  "cherry-dusk": {
    sky: "linear-gradient(180deg,#3b0a45 0%,#831843 45%,#db2777 86%,#f472b6 100%)",
    orb: { kind: "moon", x: 22, y: 30, size: 12, glow: "rgba(251,207,232,0.6)", tint: "#fce7f3" },
    layers: [
      { kind: "ridge", seed: "cd1", fill: "#701a75", base: 84, amp: 16, pan: 200, opacity: 0.75 },
      { kind: "ridge", seed: "cd2", fill: ["#500724", "#2a0613"], base: 101, amp: 12, pan: 110 },
      { kind: "sakura", trunk: "#2a0613", blossom: ["#f9a8d4", "#fbcfe8", "#f472b6"] },
    ],
    particles: [{ shape: "petal", count: 12, colors: ["#fbcfe8", "#f9a8d4", "#fce7f3"], size: [5, 9], dur: [6, 10], motion: "drift-right", sway: 14, spin: "tumble", y: [6, 90] }, STARS(8, [2, 30])],
  },
  "ink-wash": {
    light: true,
    sky: "linear-gradient(180deg,#fafaf9 0%,#f5f5f4 52%,#e7e5e4 100%)",
    orb: { kind: "seal", x: 78, y: 30, size: 11, color: "#dc2626" },
    layers: [
      { kind: "ridge", seed: "iw1", fill: "#a8a29e", base: 64, amp: 40, sharp: true, pan: 320, opacity: 0.35, blur: "mist" },
      { kind: "ridge", seed: "iw2", fill: "#78716c", base: 82, amp: 42, sharp: true, pan: 220, opacity: 0.5, blur: "mist" },
      { kind: "ridge", seed: "iw3", fill: ["#44403c", "#a8a29e"], base: 101, amp: 34, sharp: true, pan: 140, opacity: 0.85, blur: "soft" },
      { kind: "pines", seed: "iw4", fill: "#292524", base: 104, amp: 4, pan: 140, opacity: 0.75, tree: 0.9 },
    ],
    ambient: ["fog"],
  },
  "tropical-lagoon": {
    sky: "linear-gradient(180deg,#0ea5e9 0%,#7dd3fc 44%,#5eead4 64%,#14b8a6 66%,#0d9488 100%)",
    orb: { kind: "sun", x: 76, y: 26, size: 15, core: "#ffffff", edge: "#fef9c3", glow: "rgba(254,249,195,0.9)" },
    layers: [
      { kind: "clouds", seed: "tl1", fill: "#ffffff", base: 42, scale: 0.55, pan: 150, opacity: 0.75 },
      { kind: "waves", seed: "tl2", fill: "#2dd4bf", base: 72, amp: 3, pan: 36, opacity: 0.85, bob: 5 },
      { kind: "waves", seed: "tl3", fill: ["#0f766e", "#115e59"], base: 101, amp: 6, pan: 22, bob: 4 },
      { kind: "glint", x: 76, top: 68, color: "#ffffff" },
      { kind: "palms", fill: "#073b36" },
    ],
  },
  "lofi-rooftop": {
    sky: "linear-gradient(180deg,#1e1b4b 0%,#4c1d95 42%,#be185d 82%,#fb7185 100%)",
    orb: { kind: "moon", x: 82, y: 24, size: 11, glow: "rgba(253,164,175,0.55)", tint: "#ffe4e6" },
    layers: [
      { kind: "skyline", seed: "lr1", fill: "#3b0f5c", lit: "#fda4af", base: 92, tall: 0.8, pan: 260, opacity: 0.85 },
      { kind: "skyline", seed: "lr2", fill: "#1c0b33", lit: "#fbbf24", base: 101, tall: 1, pan: 160 },
      { kind: "rooftop", fill: "#0c0618", lit: "#fbbf24" },
    ],
    particles: [STARS(12, [2, 36])],
  },
  // Cosmic
  "starfield-drift": {
    sky: "radial-gradient(ellipse at 28% 20%,#312e81 0%,#0f172a 55%,#020617 100%)",
    blobs: [{ color: "rgba(99,102,241,0.35)", x: 70, y: 40, size: 46, d: 22 }],
    particles: [
      { shape: "dot", count: 30, colors: ["#ffffff", "#c7d2fe"], size: [0.8, 1.6], dur: [46, 64], motion: "drift-left", opacity: [0.4, 0.8] },
      { shape: "dot", count: 16, colors: ["#ffffff", "#e0e7ff", "#a5b4fc"], size: [1.6, 2.6], dur: [24, 32], motion: "drift-left", glow: 3 },
      { shape: "sparkle", count: 5, colors: ["#ffffff", "#e0e7ff"], size: [4, 7], dur: [13, 18], motion: "drift-left" },
    ],
  },
  "void-nebula": {
    sky: "radial-gradient(ellipse at 50% 60%,#2e1065 0%,#140a2e 55%,#05030c 100%)",
    blobs: [
      { color: "rgba(168,85,247,0.6)", x: 28, y: 40, size: 52, d: 18 },
      { color: "rgba(236,72,153,0.45)", x: 70, y: 62, size: 44, d: 22 },
      { color: "rgba(79,70,229,0.55)", x: 52, y: 20, size: 40, d: 26 },
    ],
    particles: [STARS(26, [2, 98]), SPARKS(5, [4, 96], ["#ffffff", "#f5d0fe"])],
    textures: ["vignette"],
  },
  "deep-space": {
    sky: "radial-gradient(ellipse at 70% 60%,#1e1b4b 0%,#0b0f2a 45%,#020617 80%)",
    orb: { kind: "planet", x: 66, y: 62, size: 36, body: ["#f59e0b", "#7c2d12"], ring: "#fde68a" },
    particles: [STARS(28, [2, 98]), SHOOTER],
  },
  "cosmic-rose": {
    sky: "radial-gradient(ellipse at 40% 50%,#701a75 0%,#3b0545 45%,#12021a 100%)",
    orb: { kind: "galaxy", x: 40, y: 50, size: 90, arms: ["rgba(251,113,133,0.55)", "rgba(240,171,252,0.5)"], core: "#ffe4e6" },
    blobs: [{ color: "rgba(236,72,153,0.5)", x: 76, y: 30, size: 38, d: 20 }],
    particles: [STARS(22, [2, 98]), SPARKS(5, [4, 96], ["#ffffff", "#fbcfe8"])],
  },
  eclipse: {
    sky: "radial-gradient(circle at 50% 50%,#292524 0%,#0c0a09 50%,#000000 100%)",
    orb: { kind: "eclipse", x: 50, y: 50, size: 22, corona: ["#fbbf24", "#f97316"] },
    particles: [STARS(22, [2, 98])],
  },
  "galaxy-swirl": {
    sky: "radial-gradient(ellipse at 50% 50%,#2e1065 0%,#0f0a1e 60%,#05030c 100%)",
    orb: { kind: "galaxy", x: 50, y: 52, size: 120, arms: ["rgba(167,139,250,0.65)", "rgba(240,171,252,0.5)"], core: "#fdf4ff" },
    particles: [STARS(26, [2, 98])],
  },
  // Neon
  "cyber-grid": {
    sky: "linear-gradient(180deg,#020617 0%,#083344 48%,#4a044e 100%)",
    blobs: [{ color: "rgba(34,211,238,0.45)", x: 50, y: 50, size: 60, d: 12 }],
    layers: [{ kind: "floor", color: "rgba(34,211,238,0.85)", height: 50, horizon: "#67e8f9" }],
    particles: [{ shape: "pixel", count: 12, colors: ["#22d3ee", "#e879f9", "#a5f3fc"], size: [2, 3.4], dur: [4, 7], motion: "rise", twinkle: true, glow: 5, opacity: [0.6, 1] }],
    ambient: ["scanlines"],
  },
  "synthwave-sunset": {
    sky: "linear-gradient(180deg,#1e1b4b 0%,#6b21a8 34%,#ec4899 58%,#1e0b33 58.4%,#0f0a1e 100%)",
    orb: { kind: "striped-sun", x: 50, y: 46, size: 30, top: "#fde047", bottom: "#f43f5e", glow: "rgba(244,63,94,0.7)" },
    layers: [
      { kind: "ridge", seed: "sw1", fill: "#2e1065", base: 59, amp: 14, sharp: true, pan: 220 },
      { kind: "floor", color: "rgba(244,114,182,0.9)", height: 42, horizon: "#f9a8d4" },
    ],
    particles: [STARS(14, [2, 36])],
  },
  "neon-city": {
    sky: "linear-gradient(180deg,#0f0a1e 0%,#1e1b4b 44%,#86198f 82%,#be185d 100%)",
    blobs: [{ color: "rgba(217,70,239,0.45)", x: 30, y: 90, size: 50, d: 14 }, { color: "rgba(34,211,238,0.35)", x: 80, y: 85, size: 40, d: 17 }],
    layers: [
      { kind: "skyline", seed: "nc1", fill: "#2e1065", lit: "#f0abfc", base: 90, tall: 0.95, pan: 240, opacity: 0.8 },
      { kind: "skyline", seed: "nc2", fill: "#0a0616", lit: "#67e8f9", base: 101, tall: 1.1, pan: 150, neon: ["#f472b6", "#22d3ee", "#facc15", "#a3e635"] },
    ],
    particles: [{ shape: "rain", count: 14, colors: ["#f0abfc", "#67e8f9"], size: [10, 18], dur: [1, 1.6], motion: "fall", opacity: [0.25, 0.55], glow: 3 }],
  },
  "arcade-pulse": {
    sky: "linear-gradient(135deg,#1e1b4b 0%,#5b21b6 50%,#be185d 100%)",
    blobs: [
      { color: "rgba(236,72,153,0.5)", x: 22, y: 30, size: 40, d: 7 },
      { color: "rgba(99,102,241,0.55)", x: 78, y: 70, size: 44, d: 9 },
    ],
    layers: [{ kind: "floor", color: "rgba(250,204,21,0.75)", height: 38, horizon: "#fde047" }],
    particles: [{ shape: "pixel", count: 20, colors: ["#fde047", "#f472b6", "#22d3ee", "#a3e635", "#ffffff"], size: [2.4, 4.4], dur: [1.4, 3], motion: "still", twinkle: true, glow: 4, y: [4, 60] }],
    ambient: ["scanlines"],
  },
  "matrix-rain": {
    sky: "linear-gradient(180deg,#010805 0%,#022c22 62%,#052e16 100%)",
    blobs: [{ color: "rgba(34,197,94,0.25)", x: 50, y: 100, size: 80, d: 16 }],
    particles: [
      { shape: "glyph", count: 26, colors: ["#4ade80", "#86efac", "#22c55e"], size: [8, 12], dur: [3, 6], motion: "fall", opacity: [0.3, 1], glow: 6 },
      { shape: "glyph", count: 6, colors: ["#dcfce7"], size: [9, 12], dur: [2.4, 4], motion: "fall", glow: 8 },
    ],
  },
  // Dreamy
  "liquid-silk": {
    sky: "linear-gradient(135deg,#1e1b4b 0%,#3b0764 46%,#6d28d9 100%)",
    blobs: [{ color: "rgba(167,139,250,0.5)", x: 30, y: 70, size: 54, d: 16 }, { color: "rgba(244,114,182,0.32)", x: 80, y: 30, size: 40, d: 20 }],
    textures: ["silk", "shine"],
  },
  "prism-mesh": {
    sky: "linear-gradient(135deg,#1d4ed8 0%,#7c3aed 50%,#db2777 100%)",
    blobs: [
      { color: "rgba(34,211,238,0.6)", x: 18, y: 30, size: 46, d: 13 },
      { color: "rgba(250,204,21,0.45)", x: 54, y: 80, size: 40, d: 17 },
      { color: "rgba(244,114,182,0.6)", x: 84, y: 26, size: 44, d: 15 },
      { color: "rgba(167,139,250,0.6)", x: 46, y: 18, size: 36, d: 19 },
    ],
    ambient: ["prism"],
    textures: ["shine"],
  },
  "sakura-breeze": {
    sky: "linear-gradient(160deg,#3f0620 0%,#9d174d 52%,#f472b6 100%)",
    blobs: [{ color: "rgba(251,207,232,0.4)", x: 30, y: 30, size: 44, d: 18 }],
    layers: [{ kind: "sakura", trunk: "#2a0613", blossom: ["#fbcfe8", "#f9a8d4", "#ffffff"] }],
    particles: [{ shape: "petal", count: 16, colors: ["#fbcfe8", "#fce7f3", "#f9a8d4", "#ffffff"], size: [5, 10], dur: [5, 9], motion: "drift-right", sway: 16, spin: "tumble", y: [4, 92] }],
  },
  "candy-cloud": {
    light: true,
    sky: "linear-gradient(135deg,#fbcfe8 0%,#e9d5ff 50%,#bae6fd 100%)",
    blobs: [
      { color: "rgba(244,114,182,0.5)", x: 20, y: 70, size: 44, d: 14, soft: true },
      { color: "rgba(167,139,250,0.4)", x: 60, y: 20, size: 40, d: 18, soft: true },
      { color: "rgba(56,189,248,0.4)", x: 88, y: 76, size: 40, d: 16, soft: true },
    ],
    layers: [{ kind: "clouds", seed: "cc1", fill: "#ffffff", base: 108, scale: 1.1, pan: 70, opacity: 0.85 }],
    particles: [SPARKS(8, [4, 70], ["#ffffff", "#fbcfe8"])],
  },
  holographic: {
    light: true,
    sky: "#e0e7ff",
    textures: ["holo"],
    particles: [SPARKS(8, [4, 96], ["#ffffff"])],
  },
  "mint-breeze": {
    light: true,
    sky: "linear-gradient(135deg,#d1fae5 0%,#99f6e4 50%,#bfdbfe 100%)",
    blobs: [
      { color: "rgba(52,211,153,0.4)", x: 24, y: 30, size: 44, d: 16, soft: true },
      { color: "rgba(96,165,250,0.35)", x: 80, y: 70, size: 44, d: 19, soft: true },
    ],
    layers: [
      { kind: "waves", seed: "mb1", fill: "#ffffff", base: 90, amp: 5, pan: 60, opacity: 0.4, bob: 6 },
      { kind: "waves", seed: "mb2", fill: "#ffffff", base: 103, amp: 6, pan: 40, opacity: 0.55, bob: 5 },
    ],
    particles: [{ shape: "leaf", count: 8, colors: ["#34d399", "#10b981", "#6ee7b7"], size: [7, 10], dur: [7, 11], motion: "drift-right", sway: 12, spin: "tumble", y: [8, 80] }],
  },
  // Elemental
  "ember-flow": {
    sky: "linear-gradient(180deg,#0c0a09 0%,#292524 42%,#451a03 76%,#9a3412 100%)",
    lava: [
      { color: "rgba(249,115,22,0.7)", x: 24, y: 104, size: 34, d: 11 },
      { color: "rgba(234,88,12,0.65)", x: 64, y: 108, size: 40, d: 14 },
      { color: "rgba(250,204,21,0.45)", x: 88, y: 100, size: 24, d: 9 },
    ],
    layers: [{ kind: "ridge", seed: "ef1", fill: "#1c1917", base: 102, amp: 12, sharp: true, pan: 140 }],
    particles: [{ shape: "dot", count: 20, colors: ["#fb923c", "#f97316", "#fde047", "#fbbf24"], size: [1.6, 3.4], dur: [3.6, 6.4], motion: "rise", sway: 14, glow: 6 }],
    ambient: ["heat"],
  },
  "molten-core": {
    sky: "radial-gradient(circle at 50% 120%,#f59e0b 0%,#dc2626 34%,#450a0a 74%,#1c0505 100%)",
    lava: [
      { color: "rgba(251,191,36,0.75)", x: 20, y: 80, size: 30, d: 10 },
      { color: "rgba(239,68,68,0.7)", x: 46, y: 60, size: 36, d: 13 },
      { color: "rgba(249,115,22,0.75)", x: 74, y: 84, size: 34, d: 11 },
      { color: "rgba(253,224,71,0.55)", x: 60, y: 104, size: 26, d: 8 },
      { color: "rgba(220,38,38,0.6)", x: 90, y: 40, size: 24, d: 15 },
    ],
    particles: [{ shape: "dot", count: 14, colors: ["#fde047", "#fb923c"], size: [1.6, 3], dur: [3, 5.4], motion: "rise", sway: 10, glow: 6 }],
    textures: ["vignette"],
  },
  "ocean-caustics": {
    sky: "linear-gradient(180deg,#38bdf8 0%,#0369a1 46%,#0c4a6e 100%)",
    textures: ["caustics"],
    layers: [{ kind: "ridge", seed: "oc1", fill: ["#0c3d5c", "#082f49"], base: 102, amp: 10, pan: 0 }],
    particles: [{ shape: "bubble", count: 9, colors: ["#e0f2fe", "#bae6fd"], size: [3, 8], dur: [5, 9], motion: "rise", sway: 8 }],
    ambient: ["sunbeam"],
  },
  glacier: {
    sky: "linear-gradient(180deg,#e0f2fe 0%,#7dd3fc 42%,#1d4ed8 100%)",
    layers: [
      { kind: "ridge", seed: "gl1", fill: ["#f0f9ff", "#7dd3fc"], base: 78, amp: 38, sharp: true, pan: 260, opacity: 0.9 },
      { kind: "ridge", seed: "gl2", fill: ["#e0f2fe", "#2563eb"], base: 92, amp: 30, sharp: true, pan: 160 },
      { kind: "waves", seed: "gl3", fill: ["#1e40af", "#172554"], base: 102, amp: 3, pan: 40, bob: 6 },
    ],
    particles: [{ shape: "snow", count: 18, colors: ["#ffffff", "#e0f2fe"], size: [1.6, 3.4], dur: [6, 10], motion: "fall", sway: 10, opacity: [0.6, 1], glow: 3 }],
  },
  "storm-front": {
    sky: "linear-gradient(180deg,#0b1120 0%,#1e293b 50%,#475569 100%)",
    layers: [
      { kind: "clouds", seed: "sf1", fill: "#334155", base: 30, scale: 1.1, pan: 90, opacity: 0.85 },
      { kind: "clouds", seed: "sf2", fill: "#1e293b", base: 46, scale: 1.3, pan: 60, opacity: 0.95 },
      { kind: "ridge", seed: "sf3", fill: "#0f172a", base: 102, amp: 10, pan: 120 },
    ],
    particles: [{ shape: "rain", count: 26, colors: ["#94a3b8", "#cbd5e1"], size: [12, 20], dur: [0.7, 1.1], motion: "fall-slant", opacity: [0.3, 0.6] }],
    ambient: ["lightning"],
  },
};

// ─── Geometry ────────────────────────────────────────────────────────────────

const PERIOD = 400;

type RidgeFn = (x: number) => number;

function makeRidge(seed: string, base: number, amp: number, sharp: boolean): RidgeFn {
  const rand = seeded(seed);
  const harmonics = [1, 2, 3, 5, 7].map((k, i) => ({ k, a: (0.45 + rand() * 0.55) / Math.pow(i + 1, sharp ? 0.7 : 1), p: rand() * Math.PI * 2 }));
  const norm = harmonics.reduce((sum, h) => sum + h.a, 0);
  return (x: number) => {
    let v = 0;
    for (const h of harmonics) {
      v += sharp
        ? h.a * Math.pow(1 - Math.abs(Math.sin((Math.PI * h.k * x) / PERIOD + h.p)), 1.6)
        : h.a * (0.5 + 0.5 * Math.sin((2 * Math.PI * h.k * x) / PERIOD + h.p));
    }
    return base - amp * (v / norm);
  };
}

function ridgeD(fn: RidgeFn, step = 4): string {
  let d = "M0 104";
  for (let x = 0; x <= PERIOD * 2; x += step) d += ` L${x} ${fx(fn(x))}`;
  return `${d} L${PERIOD * 2} 104Z`;
}

function wavesD(seed: string, base: number, amp: number): string {
  const rand = seeded(seed);
  const k1 = 6 + Math.floor(rand() * 3);
  const k2 = 13 + Math.floor(rand() * 4);
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  let d = "M0 104";
  for (let x = 0; x <= PERIOD * 2; x += 3) {
    const y = base - amp * (0.5 + 0.35 * Math.sin((2 * Math.PI * k1 * x) / PERIOD + p1) + 0.15 * Math.sin((2 * Math.PI * k2 * x) / PERIOD + p2));
    d += ` L${x} ${fx(y)}`;
  }
  return `${d} L${PERIOD * 2} 104Z`;
}

function pinesD(seed: string, base: number, amp: number, scale = 1): string {
  const ground = makeRidge(`${seed}-g`, base, amp, false);
  const rand = seeded(seed);
  let trees = "";
  let x = 0;
  while (x < PERIOD) {
    const h = (9 + rand() * 13) * scale;
    const w = h * 0.46;
    for (const off of [0, PERIOD]) {
      const tx = x + off;
      const y = ground(x) + 1;
      trees += `M${fx(tx)} ${fx(y - h)} L${fx(tx + w * 0.3)} ${fx(y - h * 0.62)} L${fx(tx + w * 0.17)} ${fx(y - h * 0.62)} L${fx(tx + w * 0.42)} ${fx(y - h * 0.3)} L${fx(tx + w * 0.26)} ${fx(y - h * 0.3)} L${fx(tx + w * 0.5)} ${fx(y)} L${fx(tx - w * 0.5)} ${fx(y)} L${fx(tx - w * 0.26)} ${fx(y - h * 0.3)} L${fx(tx - w * 0.42)} ${fx(y - h * 0.3)} L${fx(tx - w * 0.17)} ${fx(y - h * 0.62)} L${fx(tx - w * 0.3)} ${fx(y - h * 0.62)}Z `;
    }
    x += (4 + rand() * 6) * scale;
  }
  return `${ridgeD(ground)} ${trees}`;
}

interface Building {
  x: number;
  w: number;
  h: number;
  roof: number;
}

function buildingsFor(seed: string, base: number, tall: number): { body: string; windows: Array<{ x: number; y: number; blink: boolean; dl: number }>; buildings: Building[] } {
  const rand = seeded(seed);
  const buildings: Building[] = [];
  let x = 0;
  while (x < PERIOD) {
    const w = 12 + rand() * 18;
    const h = (16 + rand() * 40) * tall;
    buildings.push({ x, w, h, roof: Math.floor(rand() * 4) });
    x += w + rand() * 2;
  }
  let body = "";
  const windows: Array<{ x: number; y: number; blink: boolean; dl: number }> = [];
  for (const off of [0, PERIOD]) {
    for (const bd of buildings) {
      const left = bd.x + off;
      const top = base - bd.h;
      body += `M${fx(left)} ${base + 4} L${fx(left)} ${fx(top)} `;
      if (bd.roof === 1) body += `L${fx(left + bd.w * 0.3)} ${fx(top)} L${fx(left + bd.w * 0.3)} ${fx(top - 5)} L${fx(left + bd.w * 0.7)} ${fx(top - 5)} L${fx(left + bd.w * 0.7)} ${fx(top)} `;
      if (bd.roof === 2) body += `L${fx(left + bd.w * 0.5)} ${fx(top - 6)} `;
      body += `L${fx(left + bd.w)} ${fx(top)} L${fx(left + bd.w)} ${base + 4}Z `;
      if (bd.roof === 3) body += `M${fx(left + bd.w * 0.5 - 0.5)} ${fx(top)} L${fx(left + bd.w * 0.5 - 0.5)} ${fx(top - 9)} L${fx(left + bd.w * 0.5 + 0.5)} ${fx(top - 9)} L${fx(left + bd.w * 0.5 + 0.5)} ${fx(top)}Z `;
    }
  }
  const wr = seeded(`${seed}-w`);
  for (const bd of buildings) {
    for (let wx = bd.x + 2.5; wx < bd.x + bd.w - 3; wx += 4.2) {
      for (let wy = base - bd.h + 4; wy < base - 3; wy += 5.4) {
        if (wr() < 0.3) windows.push({ x: wx, y: wy, blink: wr() < 0.12, dl: -wr() * 7 });
      }
    }
  }
  return { body, windows, buildings };
}

function cloudsFor(seed: string, base: number, scale: number, count: number): string {
  const rand = seeded(seed);
  let d = "";
  const spacing = PERIOD / count;
  for (let i = 0; i < count; i += 1) {
    const cxBase = i * spacing + rand() * spacing * 0.5;
    const w = (34 + rand() * 30) * scale;
    const puffs = 4 + Math.floor(rand() * 3);
    for (const off of [0, PERIOD]) {
      const cx0 = cxBase + off;
      for (let p = 0; p < puffs; p += 1) {
        const t = p / (puffs - 1);
        const r = (6 + Math.sin(t * Math.PI) * (8 + rand() * 6)) * scale;
        const px = cx0 - w / 2 + t * w;
        const py = base - r * 0.7;
        d += `M${fx(px - r)} ${fx(py)} a${fx(r)} ${fx(r * 0.8)} 0 1 0 ${fx(r * 2)} 0 a${fx(r)} ${fx(r * 0.8)} 0 1 0 ${fx(-r * 2)} 0Z `;
      }
      d += `M${fx(cx0 - w / 2)} ${fx(base - 3 * scale)} L${fx(cx0 + w / 2)} ${fx(base - 3 * scale)} L${fx(cx0 + w / 2)} ${fx(base + 1)} L${fx(cx0 - w / 2)} ${fx(base + 1)}Z `;
    }
  }
  return d;
}

// ─── Layer renderers ─────────────────────────────────────────────────────────

function panStyle(seconds: number | undefined): CSSProperties {
  return { "--d": `${seconds ?? 60}s` } as CSSProperties;
}

function FillDefs({ id, fill }: { id: string; fill: Fill }) {
  if (typeof fill === "string") return null;
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={fill[0]} />
        <stop offset="100%" stopColor={fill[1]} />
      </linearGradient>
    </defs>
  );
}

const fillRef = (id: string, fill: Fill) => (typeof fill === "string" ? fill : `url(#${id})`);

function PanSvg({ pan, opacity, blur, children, bob }: { pan?: number; opacity?: number; blur?: "mist" | "soft"; children: ReactNode; bob?: number }) {
  const svg = (
    <svg
      className={cx(b.pan, !pan && b.panStatic, blur === "mist" && b.mist, blur === "soft" && b.softBlur)}
      style={{ ...panStyle(pan), opacity }}
      viewBox="0 0 800 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
  if (!bob) return svg;
  return (
    <div className={cx(b.fill, b.bob)} style={{ "--d": `${bob}s` } as CSSProperties}>
      {svg}
    </div>
  );
}

function RidgeLayer({ layer }: { layer: Extract<SceneLayer, { kind: "ridge" }> }) {
  const uid = useId().replace(/:/g, "");
  const fn = useMemo(() => makeRidge(layer.seed, layer.base, layer.amp, Boolean(layer.sharp)), [layer]);
  const d = useMemo(() => ridgeD(fn, layer.sharp ? 2 : 4), [fn, layer.sharp]);
  const snowLine = layer.base - layer.amp * 0.58;
  return (
    <PanSvg pan={layer.pan} opacity={layer.opacity} blur={layer.blur}>
      <FillDefs id={`rf-${uid}`} fill={layer.fill} />
      <path d={d} fill={fillRef(`rf-${uid}`, layer.fill)} />
      {layer.snow && (
        <>
          <defs>
            <clipPath id={`sn-${uid}`}>
              <rect x="0" y="-10" width="800" height={snowLine + 10} />
            </clipPath>
            <linearGradient id={`sg-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#e0e7ff" stopOpacity={0.55} />
            </linearGradient>
          </defs>
          <path d={d} fill={`url(#sg-${uid})`} clipPath={`url(#sn-${uid})`} />
        </>
      )}
    </PanSvg>
  );
}

function PinesLayer({ layer }: { layer: Extract<SceneLayer, { kind: "pines" }> }) {
  const d = useMemo(() => pinesD(layer.seed, layer.base, layer.amp, layer.tree), [layer]);
  return (
    <PanSvg pan={layer.pan} opacity={layer.opacity} blur={layer.blur}>
      <path d={d} fill={layer.fill} fillRule="nonzero" />
    </PanSvg>
  );
}

function WavesLayer({ layer }: { layer: Extract<SceneLayer, { kind: "waves" }> }) {
  const uid = useId().replace(/:/g, "");
  const d = useMemo(() => wavesD(layer.seed, layer.base, layer.amp), [layer]);
  return (
    <PanSvg pan={layer.pan} opacity={layer.opacity} bob={layer.bob}>
      <FillDefs id={`wf-${uid}`} fill={layer.fill} />
      <path d={d} fill={fillRef(`wf-${uid}`, layer.fill)} />
    </PanSvg>
  );
}

function SkylineLayer({ layer }: { layer: Extract<SceneLayer, { kind: "skyline" }> }) {
  const city = useMemo(() => buildingsFor(layer.seed, layer.base, layer.tall ?? 1), [layer]);
  const signs = useMemo(() => {
    if (!layer.neon) return [];
    const rand = seeded(`${layer.seed}-n`);
    return city.buildings
      .filter(() => rand() < 0.45)
      .map((bd, i) => ({
        x: bd.x + bd.w * 0.2,
        y: layer.base - bd.h + 6 + rand() * 6,
        w: Math.max(4, bd.w * 0.5),
        color: layer.neon![i % layer.neon!.length],
        dl: -rand() * 4,
      }));
  }, [city, layer]);
  return (
    <PanSvg pan={layer.pan} opacity={layer.opacity} blur={layer.blur}>
      <path d={city.body} fill={layer.fill} />
      {[0, PERIOD].map((off) => (
        <g key={off} fill={layer.lit}>
          {city.windows.map((w, i) => (
            <rect
              key={i}
              x={fx(w.x + off)}
              y={fx(w.y)}
              width={1.7}
              height={2.3}
              opacity={0.85}
              className={w.blink ? b.window : undefined}
              style={w.blink ? ({ "--dl": `${w.dl.toFixed(2)}s`, "--d": "7s" } as CSSProperties) : undefined}
            />
          ))}
          {signs.map((sg, i) => (
            <rect
              key={`s${i}`}
              x={fx(sg.x + off)}
              y={fx(sg.y)}
              width={fx(sg.w)}
              height={1.6}
              rx={0.8}
              fill={sg.color}
              className={b.neonSign}
              style={{ "--dl": `${sg.dl.toFixed(2)}s`, filter: `drop-shadow(0 0 1.5px ${sg.color})` } as CSSProperties}
            />
          ))}
        </g>
      ))}
    </PanSvg>
  );
}

function CloudsLayer({ layer }: { layer: Extract<SceneLayer, { kind: "clouds" }> }) {
  const d = useMemo(() => cloudsFor(layer.seed, layer.base, layer.scale ?? 1, layer.count ?? 4), [layer]);
  return (
    <PanSvg pan={layer.pan} opacity={layer.opacity} blur="soft">
      <path d={d} fill={layer.fill} />
    </PanSvg>
  );
}

function GlintLayer({ layer }: { layer: Extract<SceneLayer, { kind: "glint" }> }) {
  const rows = useMemo(() => {
    const rand = seeded(`glint-${layer.x}-${layer.top}`);
    const out: Array<{ y: number; w: number; dx: number; dl: number; d: number }> = [];
    for (let y = layer.top; y < 99; y += 2.6) {
      const t = (y - layer.top) / (100 - layer.top);
      out.push({ y, w: 3 + t * 16 * (0.6 + rand() * 0.6), dx: (rand() - 0.5) * 6 * (0.4 + t), dl: -rand() * 3, d: 2 + rand() * 2 });
    }
    return out;
  }, [layer]);
  return (
    <svg className={b.svgLayer} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {rows.map((r, i) => (
        <rect
          key={i}
          x={fx(layer.x + r.dx - r.w / 2)}
          y={fx(r.y)}
          width={fx(r.w)}
          height={0.7}
          rx={0.35}
          fill={layer.color}
          className={b.glint}
          style={{ "--dl": `${r.dl.toFixed(2)}s`, "--d": `${r.d.toFixed(2)}s` } as CSSProperties}
        />
      ))}
    </svg>
  );
}

function FloorLayer({ layer }: { layer: Extract<SceneLayer, { kind: "floor" }> }) {
  return (
    <>
      <div className={b.floor} style={{ "--grid-c": layer.color, "--floor-h": `${layer.height}%` } as CSSProperties} />
      {layer.horizon && (
        <div
          className={b.horizon}
          style={{ top: `${100 - layer.height}%`, background: layer.horizon, boxShadow: `0 0 10px 2px ${layer.horizon}` }}
        />
      )}
    </>
  );
}

function SakuraLayer({ layer }: { layer: Extract<SceneLayer, { kind: "sakura" }> }) {
  const clusters = useMemo(() => {
    const rand = seeded("sakura-tree");
    const anchors: Array<[number, number, number]> = [
      [150, 30, 20], [128, 22, 16], [172, 20, 17], [112, 40, 14], [186, 40, 15], [140, 8, 13], [166, 4, 12], [196, 22, 12], [98, 26, 11],
    ];
    const out: Array<{ x: number; y: number; r: number; c: number }> = [];
    for (const [ax, ay, ar] of anchors) {
      for (let i = 0; i < 9; i += 1) {
        const a = rand() * Math.PI * 2;
        const dist = rand() * ar;
        out.push({ x: ax + Math.cos(a) * dist, y: ay + Math.sin(a) * dist * 0.7, r: 3 + rand() * 5, c: Math.floor(rand() * 3) });
      }
    }
    return out;
  }, []);
  return (
    <svg className={b.svgLayer} viewBox="0 0 220 100" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
      <path
        d="M160 104 C158 86 156 74 150 62 C146 54 138 48 128 42 M150 62 C156 52 166 44 178 38 M154 72 C166 66 178 58 190 52 M146 56 C142 42 144 28 150 18 M150 30 C158 22 166 14 170 6 M138 48 C128 44 116 38 104 30"
        stroke={layer.trunk}
        strokeWidth={3.4}
        strokeLinecap="round"
        fill="none"
      />
      <path d="M152 104 C153 90 152 78 148 66 L158 66 C160 80 162 92 166 104Z" fill={layer.trunk} />
      <g className={b.sway} style={{ "--d": "6s" } as CSSProperties}>
        {clusters.map((c, i) => (
          <circle key={i} cx={fx(c.x)} cy={fx(c.y)} r={fx(c.r)} fill={layer.blossom[c.c % layer.blossom.length]} opacity={0.82} />
        ))}
      </g>
    </svg>
  );
}

function PalmsLayer({ layer }: { layer: Extract<SceneLayer, { kind: "palms" }> }) {
  const frond = (x: number, y: number, rot: number, len: number) => {
    const rad = (rot * Math.PI) / 180;
    const ex = x + Math.cos(rad) * len;
    const ey = y + Math.sin(rad) * len;
    const mx = x + Math.cos(rad) * len * 0.5;
    const my = y + Math.sin(rad) * len * 0.5 - len * 0.22;
    return `M${fx(x)} ${fx(y)} Q${fx(mx)} ${fx(my - 4)} ${fx(ex)} ${fx(ey)} Q${fx(mx)} ${fx(my + 4)} ${fx(x)} ${fx(y)}Z`;
  };
  const crown = (x: number, y: number, s: number) =>
    [-170, -140, -110, -70, -40, -10, 20, 160].map((r) => frond(x, y, r, 24 * s)).join(" ");
  return (
    <svg className={b.svgLayer} viewBox="0 0 220 100" preserveAspectRatio="xMinYMax meet" aria-hidden="true">
      <path d="M20 104 C22 80 30 56 42 34 L45 35 C34 58 28 82 28 104Z" fill={layer.fill} />
      <path d="M48 104 C49 86 54 66 64 50 L66 51 C58 68 55 86 55 104Z" fill={layer.fill} opacity={0.85} />
      <g className={b.sway} style={{ "--d": "4.6s" } as CSSProperties}>
        <path d={crown(43, 34, 1)} fill={layer.fill} />
      </g>
      <g className={b.sway} style={{ "--d": "5.4s", "--dl": "-2s" } as CSSProperties}>
        <path d={crown(65, 50, 0.75)} fill={layer.fill} opacity={0.85} />
      </g>
    </svg>
  );
}

function RooftopLayer({ layer }: { layer: Extract<SceneLayer, { kind: "rooftop" }> }) {
  return (
    <svg className={b.svgLayer} viewBox="0 0 220 100" preserveAspectRatio="xMinYMax meet" aria-hidden="true">
      <path d="M0 86 L132 86 L132 104 L0 104Z" fill={layer.fill} />
      <path d="M0 83 L136 83 L136 87 L0 87Z" fill={layer.fill} />
      {/* water tower */}
      <path d="M22 58 L42 58 L42 76 L22 76Z M20 56 L32 48 L44 56Z M24 76 L26 83 M40 76 L38 83" fill={layer.fill} stroke={layer.fill} strokeWidth={1.4} />
      {/* string lights */}
      <path d="M50 66 Q80 76 112 66" stroke={layer.fill} strokeWidth={0.6} fill="none" />
      {[56, 64, 72, 80, 88, 96, 104].map((x, i) => (
        <circle
          key={x}
          cx={x}
          cy={66 + Math.sin(((x - 50) / 62) * Math.PI) * 7.5 + 1.4}
          r={1.2}
          fill={layer.lit}
          className={b.glint}
          style={{ "--d": "2.6s", "--dl": `${-i * 0.37}s`, filter: `drop-shadow(0 0 2px ${layer.lit})` } as CSSProperties}
        />
      ))}
      {/* cat */}
      <path
        d="M114 83 C113 78 114 74 117 72 L116 67 L119 70 L122 70 L124 67 L124 72 C126 74 127 78 126 83Z M126 82 C130 82 132 79 131 76"
        fill={layer.fill}
        stroke={layer.fill}
        strokeWidth={1}
        strokeLinecap="round"
      />
      <path d="M150 104 L150 92 L220 92 L220 104Z" fill={layer.fill} opacity={0.9} />
    </svg>
  );
}

function SceneLayerView({ layer }: { layer: SceneLayer }) {
  switch (layer.kind) {
    case "ridge":
      return <RidgeLayer layer={layer} />;
    case "pines":
      return <PinesLayer layer={layer} />;
    case "waves":
      return <WavesLayer layer={layer} />;
    case "skyline":
      return <SkylineLayer layer={layer} />;
    case "clouds":
      return <CloudsLayer layer={layer} />;
    case "glint":
      return <GlintLayer layer={layer} />;
    case "floor":
      return <FloorLayer layer={layer} />;
    case "sakura":
      return <SakuraLayer layer={layer} />;
    case "palms":
      return <PalmsLayer layer={layer} />;
    case "rooftop":
      return <RooftopLayer layer={layer} />;
    default:
      return null;
  }
}

// ─── Orbs ────────────────────────────────────────────────────────────────────

function OrbView({ orb }: { orb: Orb }) {
  const uid = useId().replace(/:/g, "");
  const pos: CSSProperties = { left: `${orb.x}%`, top: `${orb.y}%`, width: `${orb.size}%` };
  switch (orb.kind) {
    case "sun":
      return (
        <div
          className={cx(b.orb, orb.rise ? b.orbRise : b.orbPulse)}
          style={{
            ...pos,
            background: `radial-gradient(circle at 50% 50%, ${orb.core} 0%, ${orb.core} 38%, ${orb.edge} 70%)`,
            boxShadow: `0 0 18px 6px ${orb.glow}, 0 0 60px 22px ${orb.glow}`,
          }}
        />
      );
    case "moon":
      return (
        <div
          className={cx(b.orb, b.orbPulse)}
          style={{
            ...pos,
            background: [
              "radial-gradient(circle at 62% 36%, rgba(148,163,184,0.45) 0 9%, transparent 10%)",
              "radial-gradient(circle at 38% 64%, rgba(148,163,184,0.35) 0 12%, transparent 13%)",
              "radial-gradient(circle at 70% 70%, rgba(148,163,184,0.3) 0 6%, transparent 7%)",
              `radial-gradient(circle at 36% 34%, #ffffff 0%, ${orb.tint ?? "#e0e7ff"} 48%, #a5b4fc 100%)`,
            ].join(","),
            boxShadow: `0 0 14px 4px ${orb.glow}, 0 0 48px 16px ${orb.glow}`,
          }}
        />
      );
    case "seal":
      return (
        <div
          className={b.orb}
          style={{ ...pos, background: orb.color, opacity: 0.88, boxShadow: `0 0 0 1px ${orb.color}` }}
        />
      );
    case "striped-sun":
      return (
        <div
          className={cx(b.orb, b.orbPulse)}
          style={{ ...pos, filter: `drop-shadow(0 0 14px ${orb.glow})` }}
        >
          <div className={cx(b.fill, b.stripedSun)} style={{ borderRadius: 999, background: `linear-gradient(180deg, ${orb.top}, ${orb.bottom})` }} />
        </div>
      );
    case "eclipse":
      return (
        <div className={b.orb} style={{ ...pos, background: "#050403", boxShadow: `0 0 0 1.5px ${orb.corona[0]}, 0 0 22px 8px ${orb.corona[1]}aa, 0 0 70px 24px ${orb.corona[0]}55` }}>
          <div
            className={b.corona}
            style={{ background: `conic-gradient(from 0deg, ${orb.corona[0]}, transparent 12%, ${orb.corona[1]} 22%, transparent 34%, ${orb.corona[0]} 50%, transparent 60%, ${orb.corona[1]} 74%, transparent 86%, ${orb.corona[0]})` }}
          />
          <div className={b.fill} style={{ borderRadius: 999, background: "radial-gradient(circle at 40% 36%, #1c1917, #000 70%)" }} />
        </div>
      );
    case "galaxy":
      return (
        <>
          <div
            className={b.galaxy}
            style={{
              ...pos,
              background: `conic-gradient(from 0deg, transparent 0%, ${orb.arms[0]} 8%, transparent 22%, ${orb.arms[1]} 33%, transparent 47%, ${orb.arms[0]} 58%, transparent 72%, ${orb.arms[1]} 83%, transparent 97%)`,
            }}
          />
          <div
            className={cx(b.orb, b.orbPulse)}
            style={{ left: `${orb.x}%`, top: `${orb.y}%`, width: `${orb.size * 0.09}%`, background: orb.core, boxShadow: `0 0 16px 8px ${orb.core}, 0 0 46px 18px ${orb.arms[1]}` }}
          />
        </>
      );
    case "planet":
      return (
        <svg
          className={cx(b.orb, b.orbPulse)}
          style={{ ...pos, borderRadius: 0, overflow: "visible", filter: `drop-shadow(0 0 16px ${orb.body[0]}66)` }}
          viewBox="-60 -60 120 120"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={`pl-${uid}`} cx="35%" cy="30%" r="80%">
              <stop offset="0%" stopColor="#fff7ed" />
              <stop offset="30%" stopColor={orb.body[0]} />
              <stop offset="100%" stopColor={orb.body[1]} />
            </radialGradient>
            <clipPath id={`pc-${uid}`}>
              <circle r="30" />
            </clipPath>
          </defs>
          <ellipse rx="54" ry="13" fill="none" stroke={orb.ring} strokeOpacity={0.45} strokeWidth={5} transform="rotate(-16)" />
          <circle r="30" fill={`url(#pl-${uid})`} />
          <g clipPath={`url(#pc-${uid})`} opacity={0.35}>
            <path d="M-34 -10 Q0 -4 34 -14 M-34 4 Q0 10 34 0 M-34 16 Q0 22 34 12" stroke={orb.body[1]} strokeWidth={3} fill="none" />
          </g>
          <path d="M-52 2.5 A54 13 0 0 0 52 -2.5" transform="rotate(-16)" fill="none" stroke={orb.ring} strokeOpacity={0.85} strokeWidth={5} />
          <path d="M-46 3 A47 10 0 0 0 46 -3" transform="rotate(-16)" fill="none" stroke="#ffffff" strokeOpacity={0.35} strokeWidth={1.2} />
        </svg>
      );
    default:
      return null;
  }
}

function AuroraView({ colors }: { colors: readonly string[] }) {
  const uid = useId().replace(/:/g, "");
  const shapes = [
    "M0 34 C80 14 150 46 240 26 S420 6 520 30 S600 40 600 40 L600 90 C520 70 420 86 320 70 S120 84 0 74Z",
    "M0 20 C100 40 180 8 280 24 S460 44 600 14 L600 62 C480 82 380 56 280 70 S90 56 0 66Z",
    "M0 46 C120 24 200 54 320 36 S500 22 600 44 L600 84 C500 96 380 74 260 88 S80 80 0 92Z",
  ];
  return (
    <>
      {colors.map((c, i) => (
        <svg
          key={c + i}
          className={b.aurora}
          style={{ "--d": `${11 + i * 3}s`, "--dl": `${-i * 2.5}s` } as CSSProperties}
          viewBox="0 0 600 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`au-${uid}-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c} stopOpacity={0.05} />
              <stop offset="35%" stopColor={c} stopOpacity={0.75} />
              <stop offset="100%" stopColor={c} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={shapes[i % shapes.length]} fill={`url(#au-${uid}-${i})`} />
        </svg>
      ))}
    </>
  );
}

function TextureView({ texture, light }: { texture: Texture; light?: boolean }) {
  switch (texture) {
    case "silk":
      return (
        <>
          <div className={b.silk} />
          <div className={cx(b.silk, b.silk2)} />
        </>
      );
    case "caustics":
      return (
        <>
          <div className={b.caustics} />
          <div className={cx(b.caustics, b.caustics2)} />
        </>
      );
    case "holo":
      return (
        <>
          <div className={b.holo} />
          <div className={b.holoSheen} />
        </>
      );
    case "vignette":
      return <div className={cx(b.vignette, light && b.lightVignette)} />;
    case "shine":
      return <div className={b.shine} />;
    default:
      return null;
  }
}

// ─── Public components ───────────────────────────────────────────────────────

export interface AnimatedBannerSceneProps {
  id: BannerAnimatedId;
  density?: EffectDensity;
  className?: string;
}

export const AnimatedBannerScene = memo(function AnimatedBannerScene({ id, density = "balanced", className }: AnimatedBannerSceneProps) {
  const spec = BANNER_SCENES[id] ?? BANNER_SCENES["aurora-waves"];
  return (
    <div aria-hidden="true" className={cx(b.scene, className)} style={{ background: spec.sky }} data-banner-scene={id}>
      {spec.textures?.filter((t) => t === "holo").map((t) => <TextureView key={t} texture={t} />)}
      {spec.blobs?.map((blob, i) => (
        <span
          key={i}
          className={cx(b.blob, blob.soft && b.blobSoft)}
          style={{
            left: `${blob.x}%`,
            top: `${blob.y}%`,
            width: `${blob.size}%`,
            aspectRatio: "1",
            background: `radial-gradient(circle, ${blob.color} 0%, transparent 68%)`,
            "--d": `${blob.d}s`,
            "--dl": `${-i * 3}s`,
          } as CSSProperties}
        />
      ))}
      {spec.aurora && <AuroraView colors={spec.aurora} />}
      {spec.orb && <OrbView orb={spec.orb} />}
      {spec.lava?.map((blob, i) => (
        <span
          key={`l${i}`}
          className={b.lava}
          style={{
            left: `${blob.x}%`,
            top: `${blob.y}%`,
            width: `${blob.size}%`,
            aspectRatio: "1.3",
            background: `radial-gradient(circle at 45% 40%, ${blob.color}, transparent 70%)`,
            "--d": `${blob.d}s`,
            "--dl": `${-i * 2.2}s`,
          } as CSSProperties}
        />
      ))}
      {spec.textures?.filter((t) => t === "silk" || t === "caustics").map((t) => <TextureView key={t} texture={t} />)}
      {spec.layers?.map((layer, i) => <SceneLayerView key={i} layer={layer} />)}
      {(spec.particles?.length || spec.ambient?.length) && (
        <ParticleField seedKey={`banner:${id}`} groups={spec.particles ?? []} ambient={spec.ambient} density={density} />
      )}
      {spec.textures?.filter((t) => t === "vignette" || t === "shine").map((t) => <TextureView key={t} texture={t} light={spec.light} />)}
    </div>
  );
});

// ─── Pattern overlay tiles ───────────────────────────────────────────────────

interface PatternTile {
  w: number;
  h: number;
  svg: (ink: string) => string;
  mask?: string;
}

const S = (w: number, h: number, body: string) =>
  `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`;

function flowerSvg(cx0: number, cy0: number, r: number, ink: string): string {
  let out = "";
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    out += `<circle cx='${fx(cx0 + Math.cos(a) * r)}' cy='${fx(cy0 + Math.sin(a) * r)}' r='${fx(r * 0.78)}' fill='${ink}' fill-opacity='0.8'/>`;
  }
  return `${out}<circle cx='${cx0}' cy='${cy0}' r='${fx(r * 0.55)}' fill='${ink}'/>`;
}

const PATTERN_TILES: Record<Exclude<BannerPatternId, "none">, PatternTile> = {
  dots: { w: 14, h: 14, svg: (i) => S(14, 14, `<circle cx='7' cy='7' r='1.2' fill='${i}'/>`) },
  grid: { w: 22, h: 22, svg: (i) => S(22, 22, `<path d='M22 0V22H0' fill='none' stroke='${i}' stroke-width='0.8'/>`) },
  hex: {
    w: 28,
    h: 48.5,
    svg: (i) => S(28, 48.5, `<path d='M14 0L28 8.08V24.25L14 32.33L0 24.25V8.08Z M14 32.33V48.5' fill='none' stroke='${i}' stroke-width='0.9'/>`),
  },
  diagonal: { w: 10, h: 10, svg: (i) => S(10, 10, `<path d='M-1 1l2-2M0 10L10 0M9 11l2-2' stroke='${i}' stroke-width='0.9'/>`) },
  crosshatch: { w: 9, h: 9, svg: (i) => S(9, 9, `<path d='M0 0L9 9M9 0L0 9' stroke='${i}' stroke-width='0.6'/>`) },
  checker: { w: 20, h: 20, svg: (i) => S(20, 20, `<rect width='10' height='10' fill='${i}' fill-opacity='0.55'/><rect x='10' y='10' width='10' height='10' fill='${i}' fill-opacity='0.55'/>`) },
  triangles: { w: 24, h: 21, svg: (i) => S(24, 21, `<path d='M0 21L12 0L24 21M0 0H24' fill='none' stroke='${i}' stroke-width='0.8'/>`) },
  diamonds: { w: 24, h: 24, svg: (i) => S(24, 24, `<path d='M12 0L24 12L12 24L0 12Z' fill='none' stroke='${i}' stroke-width='0.8'/><circle cx='12' cy='12' r='1.3' fill='${i}'/>`) },
  isometric: {
    w: 20,
    h: 34.64,
    svg: (i) =>
      S(
        20,
        34.64,
        `<path d='M0 0L20 11.55M0 11.55L20 23.09M0 23.09L20 34.64M0 11.55L20 0M0 23.09L20 11.55M0 34.64L20 23.09M0 0V34.64' fill='none' stroke='${i}' stroke-width='0.7'/><path d='M0 11.55L10 5.77L20 11.55L10 17.32Z' fill='${i}' fill-opacity='0.22'/>`
      ),
  },
  plus: { w: 20, h: 20, svg: (i) => S(20, 20, `<path d='M10 6.5V13.5M6.5 10H13.5' stroke='${i}' stroke-width='1.4' stroke-linecap='round'/>`) },
  chevron: { w: 28, h: 14, svg: (i) => S(28, 14, `<path d='M0 11L14 3L28 11' fill='none' stroke='${i}' stroke-width='1.5'/>`) },
  zigzag: { w: 20, h: 12, svg: (i) => S(20, 12, `<path d='M0 9L5 3L10 9L15 3L20 9' fill='none' stroke='${i}' stroke-width='1.1' stroke-linejoin='round'/>`) },
  waves: { w: 40, h: 16, svg: (i) => S(40, 16, `<path d='M0 8Q10 2 20 8T40 8' fill='none' stroke='${i}' stroke-width='1.1'/>`) },
  topo: {
    w: 72,
    h: 72,
    svg: (i) => {
      const rings = [10, 18, 26, 33].map((r, k) => polarWave(r, 2.2 + k * 0.5, 4 + k, k * 40, 72).replace(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g, (_m, x, y) => `${fx(Number(x) - 50 + 36)} ${fx(Number(y) - 50 + 36)}`));
      return S(72, 72, `<path d='${rings.join(" ")}' fill='none' stroke='${i}' stroke-width='0.7'/>`);
    },
  },
  scales: {
    w: 40,
    h: 20,
    svg: (i) =>
      S(40, 20, `<path d='M0 20A20 20 0 0 1 40 20M-20 10A20 20 0 0 1 20 10M20 10A20 20 0 0 1 60 10M8 20A12 12 0 0 1 32 20' fill='none' stroke='${i}' stroke-width='0.8'/>`),
  },
  rings: {
    w: 30,
    h: 30,
    svg: (i) =>
      S(30, 30, `<g fill='none' stroke='${i}' stroke-width='0.7'><circle r='15'/><circle cx='30' r='15'/><circle cy='30' r='15'/><circle cx='30' cy='30' r='15'/><circle cx='15' cy='15' r='15'/></g>`),
  },
  bricks: { w: 32, h: 16, svg: (i) => S(32, 16, `<path d='M0 0.5H32M0 8.5H32M8 0.5V8.5M24 8.5V16.5' fill='none' stroke='${i}' stroke-width='0.9'/>`) },
  blossoms: { w: 44, h: 44, svg: (i) => S(44, 44, flowerSvg(11, 11, 2.6, i) + flowerSvg(33, 31, 2, i) + `<circle cx='34' cy='8' r='1' fill='${i}'/><circle cx='8' cy='34' r='1' fill='${i}'/>`) },
  grain: {
    w: 140,
    h: 140,
    svg: (i) => {
      const dark = i !== "#ffffff";
      const v = dark ? 0 : 1;
      return S(140, 140, `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${v} 0 0 0 0 ${v} 0 0 0 0 ${v} 0 0 0 0.75 -0.15'/></filter><rect width='140' height='140' filter='url(#n)'/>`);
    },
  },
  stars: {
    w: 64,
    h: 64,
    svg: (i) =>
      S(64, 64, `<path d='${sparklePath(14, 16, 4)} ${sparklePath(46, 44, 3)}' fill='${i}'/><circle cx='40' cy='12' r='0.9' fill='${i}'/><circle cx='22' cy='48' r='1.1' fill='${i}'/><circle cx='56' cy='26' r='0.7' fill='${i}'/><circle cx='6' cy='34' r='0.7' fill='${i}'/>`),
  },
  constellation: {
    w: 90,
    h: 64,
    svg: (i) =>
      S(90, 64, `<path d='M8 14L26 22L40 12L58 28L76 20M40 12L46 44L66 52' fill='none' stroke='${i}' stroke-width='0.6' stroke-dasharray='2 1.6'/><g fill='${i}'><circle cx='8' cy='14' r='1.4'/><circle cx='26' cy='22' r='1'/><circle cx='40' cy='12' r='1.6'/><circle cx='58' cy='28' r='1.1'/><circle cx='76' cy='20' r='1.4'/><circle cx='46' cy='44' r='1'/><circle cx='66' cy='52' r='1.3'/><circle cx='16' cy='50' r='0.7'/><circle cx='84' cy='46' r='0.7'/></g>`),
  },
  confetti: {
    w: 52,
    h: 52,
    svg: (i) =>
      S(52, 52, `<g fill='${i}'><rect x='6' y='8' width='6' height='2.4' rx='1' transform='rotate(30 9 9)'/><rect x='34' y='6' width='5' height='2.2' rx='1' transform='rotate(-40 36 7)'/><circle cx='24' cy='26' r='1.6'/><rect x='40' y='34' width='6' height='2.4' rx='1' transform='rotate(70 43 35)'/><circle cx='10' cy='42' r='1.3'/><path d='M22 44l3 -3 3 3 3 -3' fill='none' stroke='${i}' stroke-width='1.1' stroke-linecap='round'/></g>`),
  },
  polka: { w: 26, h: 26, svg: (i) => S(26, 26, `<circle cx='6.5' cy='6.5' r='3.4' fill='${i}'/><circle cx='19.5' cy='19.5' r='3.4' fill='${i}'/>`) },
  circuit: {
    w: 56,
    h: 56,
    svg: (i) =>
      S(56, 56, `<g fill='none' stroke='${i}' stroke-width='0.9'><path d='M0 14H16L22 20V34M56 40H40L34 34V24M28 0V8L36 16H48M28 56V48L20 40H8'/></g><g fill='${i}'><circle cx='22' cy='34' r='1.8'/><circle cx='34' cy='24' r='1.8'/><circle cx='48' cy='16' r='1.8'/><circle cx='8' cy='40' r='1.8'/><rect x='42' y='44' width='6' height='4' rx='0.8'/></g>`),
  },
  scanlines: { w: 4, h: 4, svg: (i) => S(4, 4, `<rect width='4' height='1.2' fill='${i}'/>`) },
  halftone: {
    w: 9,
    h: 9,
    svg: (i) => S(9, 9, `<circle cx='4.5' cy='4.5' r='2.1' fill='${i}'/>`),
    mask: "linear-gradient(115deg, transparent 15%, #000 85%)",
  },
};

export function patternBackground(pattern: BannerPatternId, ink: string): { image: string; w: number; h: number; mask?: string } | null {
  if (pattern === "none") return null;
  const tile = PATTERN_TILES[pattern];
  if (!tile) return null;
  const svg = tile.svg(ink);
  return { image: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, w: tile.w, h: tile.h, mask: tile.mask };
}

export interface BannerPatternLayerProps {
  pattern: BannerPatternId;
  light?: boolean;
  motion?: boolean;
  className?: string;
}

export const BannerPatternLayer = memo(function BannerPatternLayer({ pattern, light = false, motion = false, className }: BannerPatternLayerProps) {
  const ink = light ? "#0f172a" : "#ffffff";
  const bg = useMemo(() => patternBackground(pattern, ink), [pattern, ink]);
  if (!bg) return null;
  return (
    <div
      aria-hidden="true"
      data-banner-pattern={pattern}
      className={cx(b.pattern, motion && b.patternPan, className)}
      style={{
        backgroundImage: bg.image,
        backgroundSize: `${bg.w}px ${bg.h}px`,
        WebkitMaskImage: bg.mask,
        maskImage: bg.mask,
        "--tw": `${bg.w * 2}px`,
        "--th": `${bg.h}px`,
      } as CSSProperties}
    />
  );
});
