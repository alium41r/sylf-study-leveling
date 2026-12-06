// The engine lives in lib/aloft (shared with the web app); these re-exports keep the design system's import paths stable.
import { aloft } from "@sylf/shared";

export const MAX_SAVED_THEMES = aloft.MAX_SAVED_THEMES;
export const MAX_RECENTS = aloft.MAX_RECENTS;
export const TEXT_SCALE_RANGE = aloft.TEXT_SCALE_RANGE;
export const DEFAULT_PREFERENCE = aloft.DEFAULT_PREFERENCE;
export const normalizeAxes = aloft.normalizeAxes;
export const normalizePreference = aloft.normalizePreference;
export const resolveAxes = aloft.resolveAxes;
export const themeName = aloft.themeName;
export const activeGround = aloft.activeGround;
export const companionGround = aloft.companionGround;
export const fromWebAccount = aloft.fromWebAccount;
export const toWebAccount = aloft.toWebAccount;
export type ModePreference = aloft.ModePreference;
export type AccessPreference = aloft.AccessPreference;
export type SavedTheme = aloft.SavedTheme;
export type AppearancePreference = aloft.AppearancePreference;
export type WebAccountAppearance = aloft.WebAccountAppearance;
