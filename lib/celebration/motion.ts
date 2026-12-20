/** Timing and easing shared by every celebration. All of them are pure functions of time, so a sequence can be seeked to any moment. */

export const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** How far `t` is through [from, to], clamped to 0..1. */
export const span = (t: number, from: number, to: number): number => (to <= from ? (t >= to ? 1 : 0) : clamp01((t - from) / (to - from)));

export const smooth = (x: number): number => x * x * (3 - 2 * x);
export const easeIn = (x: number, power = 3): number => Math.pow(clamp01(x), power);
export const easeOut = (x: number, power = 3): number => 1 - Math.pow(1 - clamp01(x), power);
export const easeInOut = (x: number): number => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** A hit: instantly full at `at`, then gone by `at + fade`. */
export const pulse = (t: number, at: number, fade: number): number => (t < at ? 0 : Math.pow(1 - clamp01((t - at) / fade), 2));

/** Camera shake in -1..1, decaying from `at`. Deterministic, so seeking back gives the same frame. */
export function shake(t: number, at: number, fade: number, seed = 0): number {
  const strength = pulse(t, at, fade);
  return strength === 0 ? 0 : strength * (Math.sin(t * 61 + seed * 7.3) * 0.6 + Math.sin(t * 97 + seed * 3.1) * 0.4);
}

/** Small seeded generator (mulberry32): the same seed always builds the same sky, dust and fractures. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
