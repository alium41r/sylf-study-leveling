"use client";
// Whether Sylvie may see the student's open windows when she is on the canvas. Asked once and remembered on this device: "yes" shares every
// open window the student has not hidden from her, "no" shares nothing, and no answer yet shares nothing either. Kept in localStorage
// under the web prefix; a store that cannot be read means no answer, so nothing is shared until the student says so.
import { useSyncExternalStore } from "react";
import { onClientCacheClear } from "@/lib/client-data-cache";

export type SylvieConsent = "yes" | "no" | null;
export const CONSENT_KEY = "sylf.web.sylvie.workspace-consent.v1";

// Whose answer this is. Set by the workspace engine once the signed-in user is known, so one person's "yes" is never read as another's.
// With no owner (tests, or before sign-in resolves) the bare key is used.
let owner: string | null = null;
export const consentKey = (): string => (owner === null ? CONSENT_KEY : `${CONSENT_KEY}:${owner}`);

function storage(): Pick<Storage, "getItem" | "setItem"> | null {
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; }
}
function read(): SylvieConsent {
  try { const raw = storage()?.getItem(consentKey()); return raw === "yes" || raw === "no" ? raw : null; } catch { return null; }
}

let current: SylvieConsent | undefined;
const listeners = new Set<() => void>();
export const sylvieConsent = {
  get(): SylvieConsent { if (current === undefined) current = read(); return current; },
  set(next: "yes" | "no") {
    current = next;
    try { storage()?.setItem(consentKey(), next); } catch { /* Kept for this run. */ }
    listeners.forEach((listener) => listener());
  },
  /** Forgets what was read (tests, and a storage change from another tab). */
  reload() { current = undefined; listeners.forEach((listener) => listener()); },
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
/** Scopes the remembered answer to a user (null clears the scope). The in-memory value is dropped when the owner changes. */
export function setConsentOwner(userId: string | number | null): void {
  const next = userId === null ? null : String(userId);
  if (next === owner) return;
  owner = next;
  sylvieConsent.reload();
}
// Logout: forget the owner and the in-memory answer (the stored keys are removed by clearClientCache).
onClientCacheClear(() => { owner = null; current = undefined; listeners.forEach((listener) => listener()); });
export const useSylvieConsent = (): SylvieConsent => useSyncExternalStore(sylvieConsent.subscribe, sylvieConsent.get, () => null);
