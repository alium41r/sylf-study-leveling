// The engine lives in lib/aloft (shared with the web app); these re-exports keep the design system's import paths stable.
import { aloft } from "@sylf/shared";

export const THEME_PRESETS = aloft.THEME_PRESETS;
export const PRESET_ORDER = aloft.PRESET_ORDER;
export const DEFAULT_PRESET_ID = aloft.DEFAULT_PRESET_ID;
export const ACCENT_SWATCHES = aloft.ACCENT_SWATCHES;
export const NIGHT_GROUND_SWATCHES = aloft.NIGHT_GROUND_SWATCHES;
export const DAY_GROUND_SWATCHES = aloft.DAY_GROUND_SWATCHES;
export type PresetId = aloft.PresetId;
export type ThemePreset = aloft.ThemePreset;
