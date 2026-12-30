/**
 * Super Simple mode (web only).
 *
 * A per-device toggle in System Hub → Appearance that strips the website down to its essentials: far less text, fewer
 * features and flatter layouts. Normal Sylf is untouched; Super Simple is an optional mode layered on top. The choice
 * lives in this browser's localStorage and is mirrored to `<html data-simple="on">` before first paint (boot script),
 * so CSS hooks (app/super-simple.css) apply with no flash and JS (`useSuperSimple`) handles structural changes.
 *
 * Pure TypeScript: no React and no browser globals at import time, so it is tested without a renderer.
 */

import { destinationsFor, type DestinationId, type DestinationOptions, type SpaceDestination, type SpaceId } from "./spaces-navigation";

export const SUPER_SIMPLE_STORAGE_KEY = "sylf.web.superSimple.v1";
export const SUPER_SIMPLE_ATTRIBUTE = "data-simple";
export const MOBILE_SIMPLE_MEDIA_QUERY = "(max-width: 767px)";

/** True only for a stored "1", "true" or "on". Anything else, including null, is off. Never throws. */
export function parseSuperSimple(raw: string | null | undefined): boolean {
  if (typeof raw !== "string") return false;
  const value = raw.trim().toLowerCase();
  return value === "1" || value === "true" || value === "on";
}

export function serializeSuperSimple(on: boolean): string {
  return on ? "1" : "0";
}

/** Runs in <head> before first paint: sets the attribute on mobile viewports or from storage so Super Simple never flashes the full layout. */
export const SUPER_SIMPLE_BOOT_SCRIPT = `(function(){try{var m=typeof window!=="undefined"&&typeof window.matchMedia==="function"&&window.matchMedia(${JSON.stringify(MOBILE_SIMPLE_MEDIA_QUERY)}).matches;var v=localStorage.getItem(${JSON.stringify(SUPER_SIMPLE_STORAGE_KEY)});if(m||v==="1"||v==="true"||v==="on"){document.documentElement.setAttribute(${JSON.stringify(SUPER_SIMPLE_ATTRIBUTE)},"on")}}catch(e){}})();`;

/**
 * The only destinations Super Simple shows in a Space's navigation. The three Spaces stay; Calendar is included with its
 * simplified view, while Resources, Locker and Market remain hidden from navigation (their pages still work by URL).
 */
export const SIMPLE_DESTINATION_IDS: readonly DestinationId[] = ["today", "objectives", "calendar", "timer", "social", "notes", "sylvie"];

export function isSimpleDestination(id: DestinationId): boolean {
  return SIMPLE_DESTINATION_IDS.includes(id);
}

/** A Space's destinations in Super Simple: the normal per-Space list, in its normal order, minus the hidden ones. */
export function simpleDestinationsFor(space: SpaceId, options?: DestinationOptions): SpaceDestination[] {
  return destinationsFor(space, options).filter((destination) => isSimpleDestination(destination.id));
}

/**
 * The System Hub tiles Super Simple keeps, by tile key (the `/settings/<key>` route; "logout" is the logout action).
 * Admin tiles are role-gated and always kept.
 */
export const SIMPLE_SETTINGS_SECTIONS: readonly string[] = [
  "stats",
  "rankings",
  "appearance",
  "focus-backgrounds",
  "modes",
  "account",
  "notifications",
  "logout",
];
