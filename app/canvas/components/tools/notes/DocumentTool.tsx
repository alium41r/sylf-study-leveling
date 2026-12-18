"use client";
// Shared body of the notes, pdfs and whiteboard windows (native's DocumentTool): a compact library picker filtered to one kind,
// then the real DocumentWorkspace, lazy, filling the window. The window state holds the document id; the title follows the document.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import WorkspaceSkeleton from "@/app/notes/components/workspace/WorkspaceSkeleton";
import { useWorkspaceModel, useWorkspaceState } from "@/lib/workspace/react";
import type { NoteSummary } from "@/lib/notes/library";
import type { SaveState } from "@/lib/notes/engine";
import { useCanvasNotesLibrary, MAX_PDF_BYTES } from "./CanvasNotesLibrary";
import { isSeen, type ToolProps } from "../contract";
import styles from "./DocumentTool.module.css";

const DocumentWorkspace = lazy(() => import("@/app/notes/components/workspace/DocumentWorkspace"));

export type DocumentMode = "note" | "pdf" | "board";
/** Marks a notebook as a whiteboard in its descriptor, so the whiteboard picker (and only it) lists it. */
export const BOARD_EXTENSION = "canvasBoard";

const isBoard = (n: NoteSummary) => n.view.descriptor.extensions[BOARD_EXTENSION] === true;

/** The documents a window of this mode may show: its kind only, newest first, trashed excluded, optionally searched. */
export function filterDocuments(notes: readonly NoteSummary[], mode: DocumentMode, query = ""): NoteSummary[] {
  const search = query.toLocaleLowerCase().trim();
  return notes
    .filter((n) => {
      if (n.view.state === "trashed") return false;
      const kind = n.view.descriptor.kind;
      const fits = mode === "pdf" ? kind === "pdf" : mode === "board" ? kind === "notebook" && isBoard(n) : kind === "flow" || (kind === "notebook" && !isBoard(n));
      return fits && (!search || n.view.descriptor.title.toLocaleLowerCase().includes(search) || n.searchText.includes(search));
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

const COPY = {
  note: { create: "New note", empty: "No notes yet.", search: "Search notes", untitled: "Untitled note", skeleton: "Opening your note" },
  pdf: { create: "Import PDF", empty: "No PDFs yet.", search: "Search PDFs", untitled: "PDF", skeleton: "Opening your PDF" },
  board: { create: "New whiteboard", empty: "No whiteboards yet.", search: "Search whiteboards", untitled: "Whiteboard", skeleton: "Opening your whiteboard" },
} as const;

export default function DocumentTool({ window: win, lifecycle, patch, mode }: ToolProps & { mode: DocumentMode }) {
  const copy = COPY[mode];
  const lib = useCanvasNotesLibrary();
  const model = useWorkspaceModel();
  const state = useWorkspaceState();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const leave = useRef<(() => Promise<void>) | undefined>(undefined);
  const docId = typeof win.state.document === "string" ? win.state.document : "";
  const note = docId ? lib.snapshot.notes.find((n) => n.id === docId) : undefined;
  const title = note?.view.descriptor.title;

  // The window is named for its document, and follows renames.
  useEffect(() => {
    if (note && title && win.state.title !== title) patch({ title });
  }, [note, title, win.state.title, patch]);
  // A document that no longer exists (deleted elsewhere) returns the window to its picker.
  useEffect(() => {
    if (docId && lib.snapshot.ready && !note) patch({ document: null, title: null });
  }, [docId, lib.snapshot.ready, note, patch]);

  // One document, one window: two live editors on the same note would fight over its stream.
  const openDocument = useCallback(
    (id: string, name: string) => {
      const other = state.windows.find((w) => w.id !== win.id && w.state.document === id);
      if (other) {
        model.focus(other.id);
        model.reveal(other.id);
        return;
      }
      patch({ document: id, title: name });
    },
    [state.windows, win.id, model, patch]
  );

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };
  const create = () =>
    run(async () => {
      if (mode === "pdf") return file.current?.click();
      const library = lib.library;
      if (!library) return;
      const id =
        mode === "board" ? await library.create(copy.untitled, "notebook", null, "ink") : await library.create(copy.untitled, "flow", null, "typed");
      if (mode === "board") await library.mutate(id, (d) => void (d.extensions[BOARD_EXTENSION] = true));
      openDocument(id, copy.untitled);
    });
  const leaveToPicker = async () => {
    await leave.current?.();
    patch({ document: null, title: null });
  };

  const items = useMemo(() => filterDocuments(lib.snapshot.notes, mode, query), [lib.snapshot.notes, mode, query]);
  const registerLeave = useCallback((cb?: () => Promise<void>) => {
    leave.current = cb;
    return () => {
      if (leave.current === cb) leave.current = undefined;
    };
  }, []);

  if (lib.status === "opening") return <WorkspaceSkeleton label="Opening your library" />;
  if (lib.status !== "ready" || !lib.library)
    return (
      <div className={styles.gate} role="status">
        <p className={styles.gateTitle}>{lib.status === "signed-out" ? "Sign in to open your library" : "Your library is locked"}</p>
        <p className={styles.hint}>
          {lib.status === "signed-out"
            ? "Notes live in your private library."
            : lib.error || "Open Notes to confirm your sign-in or connect Google Drive. Your notes on this device are kept."}
        </p>
        <div className={styles.row}>
          {lib.status !== "signed-out" && <button type="button" className={styles.primary} onClick={lib.retry}>Try again</button>}
          <a className={styles.link} href={lib.status === "signed-out" ? "/login" : "/notes"}>{lib.status === "signed-out" ? "Sign in" : "Open Notes"}</a>
        </div>
      </div>
    );

  if (note)
    return (
      <div className={styles.doc} data-seen={isSeen(lifecycle) ? "true" : "false"}>
        <Suspense fallback={<WorkspaceSkeleton label={copy.skeleton} />}>
          <DocumentWorkspace
            library={lib.library}
            note={note}
            onBack={() => void leaveToPicker()}
            onError={setMessage}
            onState={(_state: SaveState) => {}}
            registerLeave={registerLeave}
          />
        </Suspense>
        {message && <p role="alert" className={styles.toast}>{message}</p>}
      </div>
    );

  return (
    <div className={styles.picker}>
      <div className={styles.bar}>
        <input
          className={styles.search}
          type="search"
          value={query}
          placeholder={copy.search}
          aria-label={copy.search}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" className={styles.primary} disabled={busy || !lib.snapshot.ready} onClick={() => void create()}>
          {copy.create}
        </button>
      </div>
      {mode === "pdf" && (
        <input
          ref={file}
          className={styles.hidden}
          type="file"
          accept="application/pdf,.pdf"
          aria-label="Choose PDF file"
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = "";
            if (!chosen) return;
            if (chosen.size > MAX_PDF_BYTES) return setMessage("Choose a PDF up to 50 MiB.");
            void run(async () => {
              const id = await lib.importPdf(chosen);
              openDocument(id, chosen.name.replace(/\.pdf$/i, ""));
            });
          }}
        />
      )}
      {message && <p role="alert" className={styles.error}>{message}</p>}
      {!lib.snapshot.ready ? (
        <p className={styles.hint} role="status">Restoring your library…</p>
      ) : items.length === 0 ? (
        <p className={styles.hint}>{query ? "Nothing matches." : copy.empty}</p>
      ) : (
        <ul className={styles.list}>
          {items.map((n) => (
            <li key={n.id}>
              <button type="button" className={styles.item} onClick={() => openDocument(n.id, n.view.descriptor.title)}>
                <span className={styles.itemTitle}>{n.view.descriptor.title}</span>
                <span className={styles.itemMeta}>{new Date(n.updatedAt).toLocaleDateString()}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
