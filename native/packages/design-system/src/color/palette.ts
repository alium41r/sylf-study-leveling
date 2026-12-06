// The engine lives in lib/aloft (shared with the web app); these re-exports keep the design system's import paths stable.
import { aloft } from "@sylf/shared";

export const contrast = aloft.contrast;
export const composite = aloft.composite;
export const groundPolarity = aloft.groundPolarity;
export const resolvePalette = aloft.resolvePalette;
export type Polarity = aloft.Polarity;
export type Presence = aloft.Presence;
export type PaletteInput = aloft.PaletteInput;
export type ToneColors = aloft.ToneColors;
export type PaletteColors = aloft.PaletteColors;
export type PaletteShadows = aloft.PaletteShadows;
export type PaletteReport = aloft.PaletteReport;
export type Palette = aloft.Palette;
