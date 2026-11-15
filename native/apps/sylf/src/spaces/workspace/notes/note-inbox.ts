// Blocks waiting to be added to the end of a typed note ("Add to my note", from one of Sylvie's cards, Stage 4). Only the note's own open
// editor writes them, through BlockNote, so the note stays valid for the web: the card puts the blocks here when the student presses Apply,
// the note's window is brought forward, and its editor takes them once and appends them. Nothing waits across a restart, and nothing is
// written without that press.
import { useSyncExternalStore } from "react";

const waiting = new Map<string, readonly unknown[]>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const noteInbox = {
  /** Blocks for a note, replacing any not yet taken. */
  put(documentId: string, blocks: readonly unknown[]) { waiting.set(documentId, blocks); notify(); },
  /** Takes a note's blocks once: a second editor on the same note gets nothing. */
  take(documentId: string): readonly unknown[] | null {
    const blocks = waiting.get(documentId) ?? null;
    if (blocks) { waiting.delete(documentId); notify(); }
    return blocks;
  },
  has: (documentId: string) => waiting.has(documentId),
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};

/** Whether blocks are waiting for this note. */
export const useNoteInbox = (documentId: string) => useSyncExternalStore(noteInbox.subscribe, () => noteInbox.has(documentId), () => false);
