// The engine lives in lib/aloft (shared with the web app); these re-exports keep the design system's import paths stable.
import { aloft } from "@sylf/shared";

export const hexToOklch = aloft.hexToOklch;
export const oklchToHex = aloft.oklchToHex;
export const mixColors = aloft.mixColors;
export const withAlpha = aloft.withAlpha;
export type Oklch = aloft.Oklch;
