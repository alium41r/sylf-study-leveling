"use client";

import type { WorldSettings } from "@/lib/world/contracts";
import { parseSettings } from "@/lib/world/ui/settings";

const SETTINGS_KEY = "sylf:world:settings";

// Storage may be blocked or full; World then simply forgets these between visits.
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function readSettings(): WorldSettings {
  return parseSettings(readStored(SETTINGS_KEY), window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

export const writeSettings = (settings: WorldSettings): void => store(SETTINGS_KEY, JSON.stringify(settings));
