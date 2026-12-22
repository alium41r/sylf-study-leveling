/**
 * The world's sky, for the map behind its islands. render/sky.ts owns these values but needs three.js, so they are copied
 * here and a test holds the two together.
 */
import type { SkyState } from "../contracts";

export interface MapSky { zenith: number; middle: number; horizon: number; cloud: number; night: number }

export const MAP_SKY_KEYS: Record<SkyState, MapSky> = {
  dawn: { zenith: 0x9fb6e4, middle: 0xd9cbe4, horizon: 0xffdfc9, cloud: 0xfff0e6, night: 0.15 },
  day: { zenith: 0x78acea, middle: 0x95c1f2, horizon: 0xc6e1f8, cloud: 0xffffff, night: 0 },
  sunset: { zenith: 0x9896d4, middle: 0xe3b3d8, horizon: 0xffd3b0, cloud: 0xffd6d0, night: 0.12 },
  dusk: { zenith: 0x575894, middle: 0x9679ad, horizon: 0xeaa4a6, cloud: 0xe0a9bc, night: 0.65 },
  night: { zenith: 0x111a44, middle: 0x1d2b60, horizon: 0x374980, cloud: 0x8a97cc, night: 1 },
};

const STOPS: readonly (readonly [number, SkyState])[] = [
  [0, "night"], [0.185, "night"], [0.225, "dusk"], [0.262, "dawn"], [0.3, "dawn"], [0.38, "day"], [0.63, "day"],
  [0.71, "sunset"], [0.755, "sunset"], [0.81, "dusk"], [0.875, "night"], [1, "night"],
];

const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encoded = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Blends in linear light, as the world does. */
function blend(a: number, b: number, t: number): number {
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const from = linear(((a >> shift) & 255) / 255), to = linear(((b >> shift) & 255) / 255);
    out |= Math.round(encoded(from + (to - from) * t) * 255) << shift;
  }
  return out;
}

/** The sky at a time of day: 0 is midnight, 0.5 noon. */
export function mapSky(time: number): MapSky {
  const t = time - Math.floor(time);
  let next = 1;
  while (next < STOPS.length - 1 && t >= STOPS[next][0]) next++;
  const [t0, from] = STOPS[next - 1];
  const [t1, to] = STOPS[next];
  const part = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  const f = part * part * (3 - 2 * part);
  const a = MAP_SKY_KEYS[from], b = MAP_SKY_KEYS[to];
  return { zenith: blend(a.zenith, b.zenith, f), middle: blend(a.middle, b.middle, f), horizon: blend(a.horizon, b.horizon, f), cloud: blend(a.cloud, b.cloud, f), night: a.night + (b.night - a.night) * f };
}
