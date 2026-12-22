/**
 * An open draft, kept on this device only, so closing the tab does not throw experiments away. It is never sent: the server
 * only ever holds what the person decided to keep.
 */
import type { SavedIsland } from "../build/session";

interface StoredDraft { island: SavedIsland; cells: number; savedAt: number }

const storageKey = (userKey: string): string => `sylf:world:draft:${userKey}`;

// Storage can be full, blocked or missing; the draft then only lasts as long as the page.
export function writeDraft(userKey: string, draft: StoredDraft): void {
  try {
    localStorage.setItem(storageKey(userKey), JSON.stringify(draft));
  } catch {}
}

export function readDraft(userKey: string): StoredDraft | null {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(userKey)) ?? "null") as Partial<StoredDraft> | null;
    const island = value?.island;
    if (!value || !island || typeof island.edits !== "string" || !Array.isArray(island.props)) return null;
    if (!Number.isFinite(value.cells) || !Number.isFinite(value.savedAt)) return null;
    return value as StoredDraft;
  } catch {
    return null;
  }
}

export function clearDraft(userKey: string): void {
  try {
    localStorage.removeItem(storageKey(userKey));
  } catch {}
}
