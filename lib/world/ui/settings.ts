/** How World looks and sounds on this device, and the one reader for the stored copy. */
import type { Quality, SkyMode, Weather, WorldSettings } from "../contracts";

export const QUALITIES: readonly { value: Quality; label: string }[] = [
  { value: "auto", label: "Automatic" }, { value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" },
];
export const SKIES: readonly { value: SkyMode; label: string }[] = [
  { value: "cycle", label: "Day cycle" }, { value: "local", label: "My clock" }, { value: "dawn", label: "Dawn" }, { value: "day", label: "Day" },
  { value: "sunset", label: "Sunset" }, { value: "dusk", label: "Dusk" }, { value: "night", label: "Night" },
];
export const WEATHERS: readonly { value: Weather | "auto"; label: string }[] = [
  { value: "auto", label: "Changes on its own" }, { value: "clear", label: "Clear" }, { value: "cloudy", label: "Cloudy" },
  { value: "overcast", label: "Overcast" }, { value: "rain", label: "Rain" }, { value: "mist", label: "Mist" }, { value: "petals", label: "Falling petals" },
];

export const DEFAULT_SETTINGS: Readonly<WorldSettings> = {
  quality: "auto", sky: "cycle", weather: "auto", volume: 0.6, muted: false, sensitivity: 1, invertY: false, reducedMotion: false,
};

export function parseSettings(text: string | null, reducedMotion: boolean): WorldSettings {
  const base = { ...DEFAULT_SETTINGS, reducedMotion };
  let raw: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(text ?? "{}");
    if (value && typeof value === "object") raw = value as Record<string, unknown>;
  } catch {
    return base;
  }
  const oneOf = <T>(options: readonly { value: T }[], value: unknown, fallback: T): T => options.find((option) => option.value === value)?.value ?? fallback;
  const within = (value: unknown, low: number, high: number, fallback: number) => (typeof value === "number" && value >= low && value <= high ? value : fallback);
  const flag = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
  return {
    quality: oneOf(QUALITIES, raw.quality, base.quality),
    sky: oneOf(SKIES, raw.sky, base.sky),
    weather: oneOf(WEATHERS, raw.weather, base.weather),
    volume: within(raw.volume, 0, 1, base.volume),
    muted: flag(raw.muted, base.muted),
    sensitivity: within(raw.sensitivity, 0.2, 3, base.sensitivity),
    invertY: flag(raw.invertY, base.invertY),
    reducedMotion: flag(raw.reducedMotion, base.reducedMotion),
  };
}
