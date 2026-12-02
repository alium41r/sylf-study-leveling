// Pure metadata for built-in Focus scenes (no eager JPEG/asset imports so cold launch stays lean).
// Actual photo assets live in `./photos.ts`, loaded only inside the lazy `FocusEnvironment` chunk.

export type BuiltinSceneId =
  | "lake"
  | "cedars"
  | "daybreak"
  | "aurora-drift"
  | "deep-night"
  | "rain-glass"
  | "dusk-sky"
  | "forest-calm"
  | "midnight-mist";

export interface BuiltinSceneMeta {
  id: BuiltinSceneId;
  kind: "photo" | "ambient";
  title: string;
  subtitle: string;
  polarity: "dark" | "light";
  previewColors: readonly [string, string];
  photoSource?: number;
}

export const BUILTIN_SCENES: readonly BuiltinSceneMeta[] = [
  {
    id: "lake",
    kind: "photo",
    title: "Alpine dawn",
    subtitle: "Still mountain lake & rose horizon",
    polarity: "dark",
    previewColors: ["#3b4c72", "#9e88a6"],
  },
  {
    id: "cedars",
    kind: "photo",
    title: "Cedar mist",
    subtitle: "Hushed old-growth evergreens",
    polarity: "dark",
    previewColors: ["#2d4438", "#6d8475"],
  },
  {
    id: "daybreak",
    kind: "ambient",
    title: "Daybreak",
    subtitle: "Warm twilight amethyst glow",
    polarity: "dark",
    previewColors: ["#2d234a", "#4e3368"],
  },
  {
    id: "aurora-drift",
    kind: "ambient",
    title: "Aurora drift",
    subtitle: "Slow boreal curtains over deep indigo",
    polarity: "dark",
    previewColors: ["#17142e", "#2b5266"],
  },
  {
    id: "deep-night",
    kind: "ambient",
    title: "Deep Night",
    subtitle: "Ultra-dark obsidian starlight",
    polarity: "dark",
    previewColors: ["#07070b", "#131325"],
  },
  {
    id: "rain-glass",
    kind: "ambient",
    title: "Rain Glass",
    subtitle: "Slate blue storm ambience",
    polarity: "dark",
    previewColors: ["#121c2c", "#203349"],
  },
  {
    id: "dusk-sky",
    kind: "ambient",
    title: "Dusk Sky",
    subtitle: "Evening plum to horizon amber",
    polarity: "dark",
    previewColors: ["#221738", "#643a4d"],
  },
  {
    id: "forest-calm",
    kind: "ambient",
    title: "Forest Calm",
    subtitle: "Deep moss canopies & twilight haze",
    polarity: "dark",
    previewColors: ["#102019", "#1d3a2f"],
  },
  {
    id: "midnight-mist",
    kind: "ambient",
    title: "Midnight Mist",
    subtitle: "Velvet fog & quiet cool slate",
    polarity: "dark",
    previewColors: ["#12131c", "#24283b"],
  },
];

export const BUILTIN_SCENE_MAP = new Map(BUILTIN_SCENES.map((scene) => [scene.id, scene]));
export const BUILTIN_SCENE_IDS: ReadonlySet<string> = new Set(BUILTIN_SCENES.map((scene) => scene.id));
export const isBuiltinSceneId = (id: unknown): id is BuiltinSceneId =>
  typeof id === "string" && BUILTIN_SCENE_IDS.has(id);
export const PHOTO_SCENES = BUILTIN_SCENES.filter((scene) => scene.kind === "photo");
export const AMBIENT_SCENES = BUILTIN_SCENES.filter((scene) => scene.kind === "ambient");
