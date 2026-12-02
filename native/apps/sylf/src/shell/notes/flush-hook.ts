// Tiny zero-dependency hook so App.tsx can flush open Notes on backgrounding without statically
// importing @sylf/notes (and Yjs) into the cold-boot bundle. `shell/notes/library.ts` registers
// its real flusher only once Notes actually loads.
export type NotesFlusher = () => Promise<unknown>;

let activeFlusher: NotesFlusher | null = null;

export function registerNotesFlusher(flusher: NotesFlusher | null): void {
  activeFlusher = flusher;
}

export function flushLoadedNotes(): Promise<void> {
  if (!activeFlusher) return Promise.resolve();
  try {
    return Promise.resolve(activeFlusher())
      .then(() => undefined)
      .catch(() => undefined);
  } catch {
    return Promise.resolve();
  }
}
