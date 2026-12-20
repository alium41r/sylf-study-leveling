/**
 * The light behind each rank. There are only seven promotions, so each one gets its own sky. This is authored art, like World's skies:
 * it keeps its colors in every theme and mode, and the words on it are always light on dark.
 */

export interface RankSky {
  /** Top of the sky, its middle, the horizon, and the light source. */
  top: string;
  middle: string;
  horizon: string;
  light: string;
  cloudLit: string;
  cloudShade: string;
  /** 0..1: how far the sun is covered. Only Monarch is a full eclipse. */
  eclipse: number;
  /** 0..1: curtains of light high in the sky. */
  aurora: number;
}

const SKIES: readonly RankSky[] = [
  // E is where everyone starts, so it is only ever seen in a replay.
  { top: "#141b33", middle: "#3c4a6e", horizon: "#9fb0c8", light: "#e6eefb", cloudLit: "#c3cfe2", cloudShade: "#2b3655", eclipse: 0, aurora: 0 },
  // D: first light.
  { top: "#16204a", middle: "#5a5f9e", horizon: "#f0a9a0", light: "#ffe0c2", cloudLit: "#f7c3bd", cloudShade: "#3d4179", eclipse: 0, aurora: 0 },
  // C: clear morning.
  { top: "#0b2c63", middle: "#2c74b8", horizon: "#a9dcec", light: "#fff4d8", cloudLit: "#e2f3fa", cloudShade: "#2f6596", eclipse: 0, aurora: 0 },
  // B: golden hour.
  { top: "#2a1f55", middle: "#a4557a", horizon: "#ffc46b", light: "#ffe9a8", cloudLit: "#ffc9bd", cloudShade: "#7a3f78", eclipse: 0, aurora: 0 },
  // A: the sky on fire.
  { top: "#1f0f33", middle: "#8c2340", horizon: "#ff7a3c", light: "#ffd08a", cloudLit: "#ff9a5e", cloudShade: "#54173c", eclipse: 0, aurora: 0 },
  // S: violet dusk with aurora.
  { top: "#0d0a2e", middle: "#3b2a92", horizon: "#b57af0", light: "#f1dcff", cloudLit: "#b99bf5", cloudShade: "#251b63", eclipse: 0, aurora: 0.8 },
  // National: gold through a storm.
  { top: "#07121f", middle: "#17414d", horizon: "#e6b455", light: "#fff0bf", cloudLit: "#d9b66f", cloudShade: "#0e2a36", eclipse: 0, aurora: 0.45 },
  // Monarch: total eclipse.
  { top: "#04030b", middle: "#150f2e", horizon: "#54419c", light: "#f4efff", cloudLit: "#8a7ad0", cloudShade: "#0b0820", eclipse: 1, aurora: 0.3 },
];

export const rankSky = (tier: number): RankSky => SKIES[Math.min(SKIES.length, Math.max(1, Math.round(tier))) - 1];

/** "#rrggbb" to linear-light 0..1 channels, which is what the shaders work in. */
export function linear(hex: string): [number, number, number] {
  const value = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0xffffff;
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return [channel(16), channel(8), channel(0)];
}
