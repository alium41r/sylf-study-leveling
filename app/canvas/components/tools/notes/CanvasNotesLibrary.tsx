"use client";
// One Notes library for the whole canvas page. It costs nothing until the first notes/pdfs/whiteboard window calls
// useCanvasNotesLibrary(); that request mounts the bootstrap, and every later window shares the same library instance.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import { useNotesLibraryBootstrap } from "@/app/notes/hooks/useNotesLibraryBootstrap";
import type { LibrarySnapshot, NotesLibrary } from "@/lib/notes/library";

export type CanvasLibraryStatus = "idle" | "opening" | "ready" | "signed-out" | "locked" | "error";

interface Live {
  library?: NotesLibrary;
  ownsLibrary: boolean;
  opening: boolean;
  error: string;
  signedOut: boolean;
  locked: boolean;
  retry: () => void;
}
interface Ctx { request: () => void; requested: boolean; live: Live | null }

const emptySnapshot: LibrarySnapshot = { notes: [], folders: [], ready: false, syncing: false, pending: 0, searchIndexed: 0, searchTotal: 0 };
const noopSubscribe = () => () => {};
const CanvasContext = createContext<Ctx | null>(null);

/** Mounts the bootstrap, only once something asked for the library. Renders nothing; publishes its state upward. */
function Bootstrapper({ publish }: { publish: (live: Live) => void }) {
  const { user, isLoading, refreshStats } = useAuth();
  const ownerId = user ? String(user.id) : "";
  const [retry, setRetry] = useState(0);
  const { library, opening, error, owner } = useNotesLibraryBootstrap({ ownerId, retry });
  const ownsLibrary = !!library && library.session.ownerId === ownerId && !library.session.signal.aborted;
  const revalidated = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!library?.session.signal.aborted || !ownerId || revalidated.current === library.session.epoch) return;
    revalidated.current = library.session.epoch;
    let cancelled = false;
    void refreshStats().then(() => {
      if (!cancelled && owner.current === ownerId) setRetry((value) => value + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [library, ownerId, refreshStats, owner]);
  const locked = !ownsLibrary && !!library?.session.signal.aborted;
  const doRetry = useCallback(() => setRetry((value) => value + 1), []);
  useEffect(() => {
    publish({
      library,
      ownsLibrary,
      opening: isLoading || (opening && !ownsLibrary),
      error,
      signedOut: !isLoading && !user,
      locked,
      retry: doRetry,
    });
  }, [publish, library, ownsLibrary, opening, isLoading, error, user, locked, doRetry]);
  return null;
}

export function CanvasNotesLibraryProvider({ children }: { children: ReactNode }) {
  const [requested, setRequested] = useState(false);
  const [live, setLive] = useState<Live | null>(null);
  const request = useCallback(() => setRequested(true), []);
  const value = useMemo(() => ({ request, requested, live }), [request, requested, live]);
  return (
    <CanvasContext.Provider value={value}>
      {children}
      {requested ? <Bootstrapper publish={setLive} /> : null}
    </CanvasContext.Provider>
  );
}

export interface CanvasNotesLibrary {
  status: CanvasLibraryStatus;
  library: NotesLibrary | undefined;
  snapshot: LibrarySnapshot;
  error: string;
  retry: () => void;
  /**
   * Import a dropped/attached PDF into the shared library and return its document id (null if the file is not an
   * acceptable PDF). Use `openDocument(tool, id)` from the workspace model to show it; see `openOrImport`.
   */
  importPdf: (file: File) => Promise<string>;
}

export const MAX_PDF_BYTES = 50 * 1024 * 1024;

export function useCanvasNotesLibrary(): CanvasNotesLibrary {
  const ctx = useContext(CanvasContext);
  if (!ctx) throw new Error("useCanvasNotesLibrary needs a CanvasNotesLibraryProvider.");
  const { request, live } = ctx;
  useEffect(() => request(), [request]);
  const library = live?.ownsLibrary ? live.library : undefined;
  const snapshot = useSyncExternalStore(library ? library.subscribe : noopSubscribe, library ? library.snapshot : () => emptySnapshot, () => emptySnapshot);
  const status: CanvasLibraryStatus = !live
    ? "opening"
    : library
      ? "ready"
      : live.signedOut
        ? "signed-out"
        : live.opening
          ? "opening"
          : live.locked || live.error
            ? live.error && !live.locked ? "error" : "locked"
            : "locked";
  const importPdf = useCallback(
    async (file: File) => {
      if (!library) throw new Error("Your library is not open yet.");
      if (file.size > MAX_PDF_BYTES) throw new Error("Choose a PDF up to 50 MiB.");
      const { inspectPdf } = await import("@/lib/notes/pdf-reader");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pages = await inspectPdf(bytes, library.session.signal);
      return library.importPdf(bytes, pages, file.name, null);
    },
    [library]
  );
  return { status, library, snapshot, error: live?.error ?? "", retry: live?.retry ?? (() => {}), importPdf };
}

/**
 * For the composer / drop zones. Opens a PDF file as a new "pdfs" window: waits for the shared library, imports the file,
 * then calls `open("pdfs", { document: id, title })`. Pass `useWorkspaceModel().open` (or any opener with that shape).
 */
export async function openOrImport(
  lib: CanvasNotesLibrary,
  file: File,
  open: (tool: "pdfs", initial: Record<string, string>) => unknown
): Promise<string> {
  const id = await lib.importPdf(file);
  open("pdfs", { document: id, title: file.name.replace(/\.pdf$/i, "") });
  return id;
}
