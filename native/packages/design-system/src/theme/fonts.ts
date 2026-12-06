// The engine lives in lib/aloft (shared with the web app); these re-exports keep the design system's import paths stable.
import { aloft } from "@sylf/shared";

export const FONT_FAMILIES = aloft.FONT_FAMILIES;
export const fontsForRole = aloft.fontsForRole;
export const ALL_FONT_FILES = aloft.ALL_FONT_FILES;
export const tabularVariant = aloft.tabularVariant;
export type FontRole = aloft.FontRole;
export type FontId = aloft.FontId;
export type FontFaces = aloft.FontFaces;
export type FontFamily = aloft.FontFamily;
