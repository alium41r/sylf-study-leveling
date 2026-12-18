"use client";
// Shared body of the notes, pdfs and whiteboard windows (native's DocumentTool): a compact library picker filtered to one kind,
// then the real DocumentWorkspace, lazy, filling the window. The window state holds the document id; the title follows the document.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import WorkspaceSkeleton from "@/app/notes/components/workspace/WorkspaceSkeleton";
import { useWorkspaceModel, useWorkspaceState } from "@/app/canvas/components/engine";
import type { NoteSummary } from "@/lib/notes/library";
import type { SaveState } from "@/lib/notes/engine";
import { useCanvasNotesLibrary, MAX_PDF_BYTES, CONNECT_MESSAGE } from "./CanvasNotesLibrary";
import { BOARD_EXTENSION, isBoard } from "./constants";
import { isSeen, type ToolProps } from "../contract";
import styles from "./DocumentTool.module.css";

const DocumentWorkspace = lazy(() => import("@/app/notes/components/workspace/DocumentWorkspace"));

export type DocumentMode = "note" | "pdf" | "board";
export { BOARD_EXTENSION };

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
  // One document, one window: when another (earlier) window already shows this document, this one waits at its picker instead of
  // mounting a second live editor. This covers restored state, openOrImport and Sylvie's openWindow, not only the picker.
  const selfIndex = state.windows.findIndex((w) => w.id === win.id);
  const claimedBy = docId ? state.windows.find((w, index) => w.id !== win.id && w.state.document === docId && (selfIndex < 0 || index < selfIndex)) : undefined;

  // The window is named for its document, and follows renames.
  useEffect(() => {
    if (note && title && win.state.title !== title) patch({ title });
  }, [note, title, win.state.title, patch]);
  // A whiteboard is an ink notebook carrying the board tag. If creating one was interrupted before the tag was written, it is
  // tagged here, so it never ends up as an unreachable notebook.
  const repaired = useRef<string>("");
  useEffect(() => {
    const library = lib.library;
    if (mode !== "board" || !note || !library || claimedBy) return;
    if (note.view.descriptor.kind !== "notebook" || isBoard(note) || repaired.current === note.id) return;
    repaired.current = note.id;
    void (async () => {
      try {
        await library.mutate(note.id, (d) => void (d.extensions[BOARD_EXTENSION] = true));
      } catch {
        repaired.current = "";
      }
    })();
  }, [mode, note, lib.library, claimedBy]);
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
      if (mode === "board") {
        // library.create takes no descriptor options, so the tag is a second write. If it fails the board is still opened, and
        // the repair effect above tags it, so a failure here is a notice, not a lost document.
        try {
          await library.mutate(id, (d) => void (d.extensions[BOARD_EXTENSION] = true));
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "The whiteboard was created but could not be marked as one yet.");
        }
      }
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
        <p className={styles.gateTitle}>{lib.status === "signed-out" ? "Sign in to open your library" : lib.status === "connect" ? "Connect Drive" : "Your library is locked"}</p>
        <p className={styles.hint}>
          {lib.status === "signed-out"
            ? "Notes live in your private library."
            : lib.status === "connect"
              ? CONNECT_MESSAGE
              : lib.error || "Open Notes to confirm your sign-in or connect Google Drive. Your notes on this device are kept."}
        </p>
        <div className={styles.row}>
          {lib.status !== "signed-out" && <button type="button" className={styles.primary} onClick={lib.retry}>Try again</button>}
          <a className={styles.link} href={lib.status === "signed-out" ? "/login" : "/notes"}>{lib.status === "signed-out" ? "Sign in" : "Open Notes"}</a>
        </div>
      </div>
    );

  if (note && !claimedBy)
    return (
      <div className={styles.doc} data-owns-wheel={mode === "note" ? "zoom" : "all"} data-seen={isSeen(lifecycle) ? "true" : "false"}>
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
    <div className={styles.picker} data-owns-wheel="scroll">
      {claimedBy && (
        <div className={styles.claimed} role="status">
          <span>{title ?? "This document"} is open in another window.</span>
          <button type="button" className={styles.primary} onClick={() => { model.focus(claimedBy.id); model.reveal(claimedBy.id); }}>
            Open in other window
          </button>
        </div>
      )}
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
