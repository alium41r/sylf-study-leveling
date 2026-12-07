// The engine lives in lib/aloft (shared with the web app); these re-exports keep the design system's import paths stable.
import { aloft } from "@sylf/shared";

export const compressedRange = aloft.compressedRange;
export const glassBackdrops = aloft.glassBackdrops;
export const solveLight = aloft.solveLight;
export const fillSheenPeak = aloft.fillSheenPeak;
export const resolveGlass = aloft.resolveGlass;
export type GlassBackdrop = aloft.GlassBackdrop;
export type ResolvedGlass = aloft.ResolvedGlass;
export type GlassLight = aloft.GlassLight;
export type GlassContext = aloft.GlassContext;
