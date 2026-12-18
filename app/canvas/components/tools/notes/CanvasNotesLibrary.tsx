"use client";
// One Notes library for the whole canvas page. It costs nothing until something asks for it: a notes/pdfs/whiteboard window calling
// useCanvasNotesLibrary(), or the screen calling ensure()/importPdf() from useCanvasNotesActions() (a dropped PDF). The request mounts
// the bootstrap, which is a separate chunk (CanvasLibraryBootstrap) so the notes engine is not part of the page's first load.
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { LibrarySnapshot, NotesLibrary } from "@/lib/notes/library";
import { isBoard } from "./constants";

export type CanvasLibraryStatus = "idle" | "opening" | "ready" | "signed-out" | "connect" | "locked" | "error";

export interface LiveLibrary {
  library?: NotesLibrary;
  ownsLibrary: boolean;
  opening: boolean;
  error: string;
  signedOut: boolean;
  locked: boolean;
  /** The bootstrap finished without a library or an error: Google Drive is not connected for this address (Notes shows Connect Drive). */
  connect: boolean;
  retry: () => void;
}
interface Ctx {
  request: () => void;
  requested: boolean;
  live: LiveLibrary | null;
  ensure: () => Promise<NotesLibrary>;
  documentKind: (id: string) => DocumentKind | null;
}

export type DocumentKind = "notes" | "pdfs" | "whiteboard";

export const CONNECT_MESSAGE = "Connect Google Drive in Notes to open your library here.";

const emptySnapshot: LibrarySnapshot = { notes: [], folders: [], ready: false, syncing: false, pending: 0, searchIndexed: 0, searchTotal: 0 };
const noopSubscribe = () => () => {};
const CanvasContext = createContext<Ctx | null>(null);
const ENSURE_TIMEOUT_MS = 30_000;

const Bootstrapper = lazy(() => import("./CanvasLibraryBootstrap"));

export const MAX_PDF_BYTES = 50 * 1024 * 1024;

export function CanvasNotesLibraryProvider({ children }: { children: ReactNode }) {
  const [requested, setRequested] = useState(false);
  const [live, setLive] = useState<LiveLibrary | null>(null);
  const liveRef = useRef<LiveLibrary | null>(null);
  const listeners = useRef(new Set<() => void>());
  const request = useCallback(() => setRequested(true), []);
  const publish = useCallback((next: LiveLibrary) => {
    liveRef.current = next;
    setLive(next);
    for (const listener of [...listeners.current]) listener();
  }, []);

  /** Boots the library if nothing has yet, and resolves with it once it is open for this owner. Rejects when it cannot open. */
  const ensure = useCallback(
    () =>
      new Promise<NotesLibrary>((resolve, reject) => {
        const settle = () => {
          const current = liveRef.current;
          if (!current) return false;
          if (current.ownsLibrary && current.library) return done(() => resolve(current.library!));
          if (current.signedOut) return done(() => reject(new Error("Sign in to open your library.")));
          if (!current.opening && current.connect) return done(() => reject(new Error(CONNECT_MESSAGE)));
          if (!current.opening && (current.locked || current.error))
            return done(() => reject(new Error(current.error || "Your library is locked. Open Notes to confirm your sign-in.")));
          return false;
        };
        const done = (finish: () => void) => {
          listeners.current.delete(settle);
          clearTimeout(timer);
          finish();
          return true;
        };
        const timer = setTimeout(() => done(() => reject(new Error("Your library took too long to open."))), ENSURE_TIMEOUT_MS);
        listeners.current.add(settle);
        setRequested(true);
        settle();
      }),
    []
  );

  const documentKind = useCallback((id: string): DocumentKind | null => {
    const note = liveRef.current?.library?.snapshot().notes.find((entry) => entry.id === id);
    if (!note) return null;
    const kind = note.view.descriptor.kind;
    return kind === "pdf" ? "pdfs" : kind === "notebook" && isBoard(note) ? "whiteboard" : "notes";
  }, []);

  const value = useMemo(() => ({ request, requested, live, ensure, documentKind }), [request, requested, live, ensure, documentKind]);
  return (
    <CanvasContext.Provider value={value}>
      {children}
      {requested ? (
        <Suspense fallback={null}>
          <Bootstrapper publish={publish} />
        </Suspense>
      ) : null}
    </CanvasContext.Provider>
  );
}

async function importPdfInto(library: NotesLibrary, file: File): Promise<string> {
  if (file.size > MAX_PDF_BYTES) throw new Error("Choose a PDF up to 50 MiB.");
  const { inspectPdf } = await import("@/lib/notes/pdf-reader");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pages = await inspectPdf(bytes, library.session.signal);
  return library.importPdf(bytes, pages, file.name, null);
}

export interface CanvasNotesActions {
  /** Opens the library if it is not open yet, and resolves once it is ready. Rejects (with words to show) if it cannot open. */
  ensure(): Promise<void>;
  /** Opens the library if needed, imports a PDF into it and returns the document id. */
  importPdf(file: File): Promise<string>;
  /** What an open document is, as a tool id's kind; null when the library is not open or does not hold it. */
  documentKind(id: string): DocumentKind | null;
}

/** The library's actions for the screen. Unlike useCanvasNotesLibrary, this never boots the library by itself. */
export function useCanvasNotesActions(): CanvasNotesActions {
  const ctx = useContext(CanvasContext);
  if (!ctx) throw new Error("useCanvasNotesActions needs a CanvasNotesLibraryProvider.");
  const { ensure, documentKind } = ctx;
  return useMemo(
    () => ({
      ensure: async () => {
        await ensure();
      },
      importPdf: async (file: File) => importPdfInto(await ensure(), file),
      documentKind,
    }),
    [ensure, documentKind]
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

/** For tool windows: boots the library on first use (tools are lazy chunks, so this costs nothing until one is open). */
export function useCanvasNotesLibrary(): CanvasNotesLibrary {
  const ctx = useContext(CanvasContext);
  if (!ctx) throw new Error("useCanvasNotesLibrary needs a CanvasNotesLibraryProvider.");
  const { request, live, ensure } = ctx;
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
          : live.connect
            ? "connect"
            : live.locked || live.error
            ? live.error && !live.locked ? "error" : "locked"
            : "locked";
  const importPdf = useCallback(async (file: File) => importPdfInto(await ensure(), file), [ensure]);
  return { status, library, snapshot, error: live?.error ?? "", retry: live?.retry ?? (() => {}), importPdf };
}

/**
 * For the composer / drop zones. Opens a PDF file as a new "pdfs" window: waits for the shared library, imports the file,
 * then calls `open("pdfs", { document: id, title })`. Pass `useWorkspaceModel().open` (or any opener with that shape).
 */
export async function openOrImport(
  lib: Pick<CanvasNotesLibrary, "importPdf">,
  file: File,
  open: (tool: "pdfs", initial: Record<string, string>) => unknown
): Promise<string> {
  const id = await lib.importPdf(file);
  open("pdfs", { document: id, title: file.name.replace(/\.pdf$/i, "") });
  return id;
}
