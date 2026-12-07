// The engine lives in lib/aloft (shared with the web app); these re-exports keep the design system's import paths stable.
import { aloft } from "@sylf/shared";

export const APPEARANCE_STORAGE_KEY = aloft.APPEARANCE_STORAGE_KEY;
export const createAppearanceStore = aloft.createAppearanceStore;
export type PreferenceStorage = aloft.PreferenceStorage;
export type AppearanceSnapshot = aloft.AppearanceSnapshot;
export type AppearanceStore = aloft.AppearanceStore;
