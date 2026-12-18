"use client";
// Whether Sylvie may see the student's open windows when she is on the canvas. Asked once and remembered on this device: "yes" shares every
// open window the student has not hidden from her, "no" shares nothing, and no answer yet shares nothing either. Kept in localStorage
// under the web prefix; a store that cannot be read means no answer, so nothing is shared until the student says so.
import { useSyncExternalStore } from "react";

export type SylvieConsent = "yes" | "no" | null;
export const CONSENT_KEY = "sylf.web.sylvie.workspace-consent.v1";

function storage(): Pick<Storage, "getItem" | "setItem"> | null {
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; }
}
function read(): SylvieConsent {
  try { const raw = storage()?.getItem(CONSENT_KEY); return raw === "yes" || raw === "no" ? raw : null; } catch { return null; }
}

let current: SylvieConsent | undefined;
const listeners = new Set<() => void>();
export const sylvieConsent = {
  get(): SylvieConsent { if (current === undefined) current = read(); return current; },
  set(next: "yes" | "no") {
    current = next;
    try { storage()?.setItem(CONSENT_KEY, next); } catch { /* Kept for this run. */ }
    listeners.forEach((listener) => listener());
  },
  /** Forgets what was read (tests, and a storage change from another tab). */
  reload() { current = undefined; listeners.forEach((listener) => listener()); },
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
export const useSylvieConsent = (): SylvieConsent => useSyncExternalStore(sylvieConsent.subscribe, sylvieConsent.get, () => null);
