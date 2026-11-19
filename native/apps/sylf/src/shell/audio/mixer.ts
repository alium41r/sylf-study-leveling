export interface AmbientCatalogEntry {
  id: string;
  title: string;
  category: "Nature" | "Cozy" | "Noise" | "Urban";
  audioPath: string;
  defaultVolume: number;
}

export interface AmbientMixLayer {
  id: string;
  volume: number;
}

export interface AmbientMixPreset {
  id: string;
  title: string;
  description: string;
  layers: AmbientMixLayer[];
}

export const MAX_AMBIENT_LAYERS = 5;

export const AMBIENT_CATALOG: readonly AmbientCatalogEntry[] = [
  { id: "rain", title: "Rain", category: "Nature", audioPath: "/audio/ambient/rain.ogg", defaultVolume: 0.6 },
  { id: "storm", title: "Thunderstorm", category: "Nature", audioPath: "/audio/ambient/storm.ogg", defaultVolume: 0.5 },
  { id: "wind", title: "Forest Wind", category: "Nature", audioPath: "/audio/ambient/wind.ogg", defaultVolume: 0.5 },
  { id: "waves", title: "Ocean Waves", category: "Nature", audioPath: "/audio/ambient/waves.ogg", defaultVolume: 0.55 },
  { id: "stream", title: "Mountain Stream", category: "Nature", audioPath: "/audio/ambient/stream.ogg", defaultVolume: 0.5 },
  { id: "birds", title: "Morning Birds", category: "Nature", audioPath: "/audio/ambient/birds.ogg", defaultVolume: 0.45 },
  { id: "summer-night", title: "Summer Night", category: "Nature", audioPath: "/audio/ambient/summer-night.ogg", defaultVolume: 0.45 },
  { id: "fireplace", title: "Fireplace", category: "Cozy", audioPath: "/audio/ambient/fireplace.ogg", defaultVolume: 0.55 },
  { id: "cafe", title: "Coffee Shop", category: "Urban", audioPath: "/audio/ambient/coffee-shop.ogg", defaultVolume: 0.5 },
  { id: "train", title: "Night Train", category: "Urban", audioPath: "/audio/ambient/train.ogg", defaultVolume: 0.45 },
  { id: "city", title: "City Rain & Hum", category: "Urban", audioPath: "/audio/ambient/city.ogg", defaultVolume: 0.45 },
  { id: "keyboard", title: "Typing Room", category: "Cozy", audioPath: "/audio/ambient/keyboard.wav", defaultVolume: 0.4 },
  { id: "brown-noise", title: "Warm Pink Noise", category: "Noise", audioPath: "/audio/ambient/pink-noise.ogg", defaultVolume: 0.45 },
  { id: "white-noise", title: "White Noise", category: "Noise", audioPath: "/audio/ambient/white-noise.ogg", defaultVolume: 0.4 },
];

export const AMBIENT_BY_ID = new Map(AMBIENT_CATALOG.map((entry) => [entry.id, entry]));

export const AMBIENT_MIX_PRESETS: readonly AmbientMixPreset[] = [
  { id: "silent", title: "Silence", description: "Turn off all ambient channels", layers: [] },
  {
    id: "rainy-library",
    title: "Rainy Library",
    description: "Steady rain, crackling hearth & warm noise",
    layers: [
      { id: "rain", volume: 0.65 },
      { id: "fireplace", volume: 0.45 },
      { id: "brown-noise", volume: 0.3 },
    ],
  },
  {
    id: "forest-morning",
    title: "Forest Morning",
    description: "Gentle canopy wind, stream & birdsong",
    layers: [
      { id: "wind", volume: 0.5 },
      { id: "stream", volume: 0.45 },
      { id: "birds", volume: 0.35 },
    ],
  },
  {
    id: "stormy-cabin",
    title: "Stormy Cabin",
    description: "Distant thunder beside a warm fire",
    layers: [
      { id: "storm", volume: 0.55 },
      { id: "rain", volume: 0.45 },
      { id: "fireplace", volume: 0.5 },
    ],
  },
  {
    id: "deep-focus-noise",
    title: "Deep Focus Noise",
    description: "Balanced pink noise & soft rain",
    layers: [
      { id: "brown-noise", volume: 0.55 },
      { id: "rain", volume: 0.3 },
    ],
  },
  {
    id: "cafe-study",
    title: "Late Cafe",
    description: "Coffee shop chatter, typing & soft drizzle",
    layers: [
      { id: "cafe", volume: 0.55 },
      { id: "rain", volume: 0.35 },
      { id: "keyboard", volume: 0.25 },
    ],
  },
];

export function clampAudioVolume(value: number, fallback = 0.5): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function normalizeMixLayers(raw: unknown): AmbientMixLayer[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AmbientMixLayer[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as { id?: unknown; volume?: unknown };
    if (typeof candidate.id !== "string" || seen.has(candidate.id)) continue;
    const entry = AMBIENT_BY_ID.get(candidate.id);
    if (!entry) continue;
    seen.add(candidate.id);
    out.push({
      id: candidate.id,
      volume: clampAudioVolume(typeof candidate.volume === "number" ? candidate.volume : entry.defaultVolume, entry.defaultVolume),
    });
    if (out.length >= MAX_AMBIENT_LAYERS) break;
  }
  return out;
}
