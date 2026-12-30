// The three themes sold in Sylf World's Market, as ordinary theme data. Choosing one that is owned adds it to the person's
// saved themes, so account sync, undo and Sylf Native treat it like any theme they made themselves.
import type { ThemeAxes } from "./axes";
import type { SavedTheme } from "./preference";
import type { PresetId } from "./presets";

export interface MarketTheme extends SavedTheme {
  /** The Market id that owns it. */
  sku: "theme:lantern-night" | "theme:golden-tree" | "theme:moon-garden";
  id: string;
  name: string;
  baseId: PresetId;
  axes: ThemeAxes;
}

export const MARKET_THEMES: readonly MarketTheme[] = [
  {
    // The Library after dark: deep blue walls, one warm lamp.
    sku: "theme:lantern-night", id: "market-lantern-night", name: "Lantern Night", baseId: "cozy",
    axes: { accentHex: "#c2761a", groundDay: "#e9edf8", groundNight: "#0c1330", presence: "vivid", fontVoice: "fraunces", fontInterface: "instrument-sans", fontInstrument: "instrument-sans", ramp: "editorial", shape: "soft", material: "aloft", marker: "mote", density: "comfortable", motion: "glide", intensity: "standard", icons: "round" },
  },
  {
    // Honey light on bark and old gold leaf.
    sku: "theme:golden-tree", id: "market-golden-tree", name: "Golden Tree", baseId: "student",
    axes: { accentHex: "#a87408", groundDay: "#fbf1d9", groundNight: "#211809", presence: "vivid", fontVoice: "literata", fontInterface: "alegreya-sans", fontInstrument: "alegreya-sans", ramp: "book", shape: "folio", material: "plush", marker: "bead", density: "comfortable", motion: "turn", intensity: "standard", icons: "pen" },
  },
  {
    // Pale lilac and blossom under a quiet moon.
    sku: "theme:moon-garden", id: "market-moon-garden", name: "Moon Garden", baseId: "cozy",
    axes: { accentHex: "#b45a9a", groundDay: "#f3effb", groundNight: "#17132b", presence: "vivid", fontVoice: "fraunces", fontInterface: "nunito", fontInstrument: "nunito", ramp: "friendly", shape: "pillow", material: "plush", marker: "droplet", density: "comfortable", motion: "mystic", intensity: "standard", icons: "round" },
  },
];

/** Presets that are sold. Whoever is wearing one keeps it. */
export const SOLD_PRESETS: Readonly<Partial<Record<PresetId, "unlock:liquid" | "unlock:arcane">>> = { liquid: "unlock:liquid", arcane: "unlock:arcane" };
