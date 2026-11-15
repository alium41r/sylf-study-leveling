// Whether Sylvie may see the student's open windows when she is on the canvas (Stage 4). Asked once and remembered on this device (owner,
// Q2): "yes" shares every open window the student has not hidden from her, "no" shares nothing, and no answer yet shares nothing either.
// Kept with the device's other preferences (SharedPreferences on Android, localStorage on desktop), like the note style; a store that cannot
// be read means no answer, so nothing is shared until the student says so. Which windows are hidden is each window's own
// (`hiddenFromSylvie` in its tool state).
import { useSyncExternalStore } from "react";
import { nativePreferences } from "@sylf/native-platform";

export type SylvieConsent = "yes" | "no" | null;
const KEY = "sylf.sylvie.workspace-consent.v1";

const storage = (() => {
  const native = nativePreferences();
  if (native) return native;
  try { if (typeof localStorage !== "undefined") return { getItem: (k: string) => localStorage.getItem(k), setItem: (k: string, v: string) => localStorage.setItem(k, v) }; } catch { /* No storage: never asked. */ }
  return null;
})();

function read(): SylvieConsent {
  try { const raw = storage?.getItem(KEY); return raw === "yes" || raw === "no" ? raw : null; } catch { return null; }
}

let current = read();
const listeners = new Set<() => void>();
export const sylvieConsent = {
  get: (): SylvieConsent => current,
  set(next: "yes" | "no") {
    current = next;
    try { storage?.setItem(KEY, next); } catch { /* Kept for this run. */ }
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
export const useSylvieConsent = () => useSyncExternalStore(sylvieConsent.subscribe, sylvieConsent.get, sylvieConsent.get);
