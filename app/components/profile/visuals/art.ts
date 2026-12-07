/**
 * Shared vector helpers for Sylf profile art (decorations, effects, banners).
 * Pure functions only — every path is generated deterministically so server
 * and client renders match.
 */

import type { CSSProperties } from "react";

export const CENTER = 50;

export const fx = (n: number): number => Math.round(n * 100) / 100;

export function pol(r: number, deg: number, cx = CENTER, cy = CENTER): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [fx(cx + r * Math.cos(a)), fx(cy + r * Math.sin(a))];
}

/** Mulberry32 seeded PRNG so particle layouts are stable across renders. */
export function seeded(seedText: string): () => number {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i += 1) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let t = h >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function between(rand: () => number, [min, max]: readonly [number, number]): number {
  return min + (max - min) * rand();
}

export function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length) % items.length];
}

export function starPath(cx: number, cy: number, ro: number, ri: number, points = 5, rot = -90): string {
  const step = 180 / points;
  let d = "";
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? ro : ri;
    const [x, y] = pol(r, rot + i * step, cx, cy);
    d += `${i === 0 ? "M" : "L"}${x} ${y} `;
  }
  return `${d}Z`;
}

/** Four-point curved sparkle. */
export function sparklePath(cx: number, cy: number, r: number): string {
  return `M${fx(cx)} ${fx(cy - r)} Q${fx(cx)} ${fx(cy)} ${fx(cx + r)} ${fx(cy)} Q${fx(cx)} ${fx(cy)} ${fx(cx)} ${fx(cy + r)} Q${fx(cx)} ${fx(cy)} ${fx(cx - r)} ${fx(cy)} Q${fx(cx)} ${fx(cy)} ${fx(cx)} ${fx(cy - r)}Z`;
}

export function heartPath(cx: number, cy: number, s: number): string {
  const k = s / 2;
  return `M${fx(cx)} ${fx(cy + k * 0.95)} C${fx(cx - k * 1.55)} ${fx(cy - k * 0.05)} ${fx(cx - k * 0.95)} ${fx(cy - k * 1.35)} ${fx(cx)} ${fx(cy - k * 0.45)} C${fx(cx + k * 0.95)} ${fx(cy - k * 1.35)} ${fx(cx + k * 1.55)} ${fx(cy - k * 0.05)} ${fx(cx)} ${fx(cy + k * 0.95)}Z`;
}

/** Petal/leaf shape pointing up from the origin (0,0) to (0,-len). */
export function petalPath(len: number, wid: number, notch = 0): string {
  const tip = notch > 0
    ? `L${fx(wid * 0.18)} ${fx(-len)} L0 ${fx(-len + notch)} L${fx(-wid * 0.18)} ${fx(-len)}`
    : `L0 ${fx(-len)}`;
  return `M0 0 C${fx(wid)} ${fx(-len * 0.25)} ${fx(wid * 0.85)} ${fx(-len * 0.8)} ${fx(wid * 0.18)} ${fx(-len * 0.97)} ${tip} C${fx(-wid * 0.85)} ${fx(-len * 0.8)} ${fx(-wid)} ${fx(-len * 0.25)} 0 0Z`;
}

/** Pointed leaf (almond) from origin up to (0,-len). */
export function leafPath(len: number, wid: number): string {
  return `M0 0 Q${fx(wid)} ${fx(-len * 0.5)} 0 ${fx(-len)} Q${fx(-wid)} ${fx(-len * 0.5)} 0 0Z`;
}

/** Flame tongue with base centred at the origin. */
export function flamePath(w: number, h: number): string {
  return `M${fx(-w / 2)} 0 C${fx(-w / 2)} ${fx(-h * 0.42)} ${fx(-w * 0.08)} ${fx(-h * 0.58)} 0 ${fx(-h)} C${fx(w * 0.2)} ${fx(-h * 0.55)} ${fx(w / 2)} ${fx(-h * 0.42)} ${fx(w / 2)} 0 Q0 ${fx(h * 0.16)} ${fx(-w / 2)} 0Z`;
}

export const MAPLE_PATH =
  "M0 -7 L1.6 -3.6 L4.4 -4.6 L3.6 -1.4 L7 -0.4 L4 1.6 L5 4.6 L1.4 3.6 L0.7 6 L-0.7 6 L-1.4 3.6 L-5 4.6 L-4 1.6 L-7 -0.4 L-3.6 -1.4 L-4.4 -4.6 L-1.6 -3.6 Z";

/** Radial sine wave as a closed path. */
export function polarWave(r: number, amp: number, waves: number, phase = 0, steps = 144): string {
  let d = "";
  for (let i = 0; i <= steps; i += 1) {
    const deg = (i / steps) * 360;
    const rr = r + amp * Math.sin(((deg * waves + phase) * Math.PI) / 180);
    const [x, y] = pol(rr, deg);
    d += `${i === 0 ? "M" : "L"}${x} ${y} `;
  }
  return `${d}Z`;
}

/** Spiky aura path with seeded jitter. */
export function spikePath(rIn: number, rOut: number, spikes: number, seed: string): string {
  const rand = seeded(seed);
  let d = "";
  for (let i = 0; i < spikes * 2; i += 1) {
    const deg = (i / (spikes * 2)) * 360 - 90;
    const r = i % 2 === 0 ? rOut - rand() * (rOut - rIn) * 0.55 : rIn;
    const [x, y] = pol(r, deg);
    d += `${i === 0 ? "M" : "L"}${x} ${y} `;
  }
  return `${d}Z`;
}

/** Arc segment along a circle around the centre. */
export function arcPath(r: number, startDeg: number, endDeg: number): string {
  const [x1, y1] = pol(r, startDeg);
  const [x2, y2] = pol(r, endDeg);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg > startDeg ? 1 : 0;
  return `M${x1} ${y1} A${r} ${r} 0 ${large} ${sweep} ${x2} ${y2}`;
}

/** Animation timing helper: base duration (s) and optional delay (s). */
export function tm(d: number, dl = 0, extra?: Record<string, string | number>): CSSProperties {
  return { "--d": `${d}s`, "--dl": `${dl}s`, ...(extra ?? {}) } as CSSProperties;
}

/** Joins truthy class names. */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Simple rune glyphs as polylines in a 6×10 box centred on the origin. */
export const RUNE_GLYPHS: readonly string[] = [
  "M0 -5 L0 5 M0 -5 L3 -2 M0 -1 L3 2",
  "M-2 5 L-2 -5 L2 -1 L2 5",
  "M0 -5 L0 5 M0 -3 L3 -1 L0 1",
  "M-2 -5 L-2 5 M-2 -5 L2 -2 M-2 0 L2 -2",
  "M0 -5 L0 5 M-3 -2 L3 2",
  "M-3 -5 L3 5 M3 -5 L-3 5",
  "M0 -5 L0 5 M0 -5 L3 -3 L0 -1",
  "M-3 -2 L0 -5 L3 -2 M0 -5 L0 5",
  "M-3 5 L0 -5 L3 5 M-2 1 L2 1",
  "M-3 -5 L3 -1 L-3 3 M0 -3 L0 5",
] as const;

/** Polar layout helper for repeated motifs. */
export function around(count: number, startDeg = -90, spanDeg = 360): number[] {
  const out: number[] = [];
  const step = spanDeg / (spanDeg >= 360 ? count : Math.max(1, count - 1));
  for (let i = 0; i < count; i += 1) out.push(fx(startDeg + i * step));
  return out;
}
