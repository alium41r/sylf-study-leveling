// What Sylvie can see on the canvas, as one hook for the "Sylvie can see" strip and her canvas session (Stage 4). It reads the device's
// consent, lists the open windows she could be shown (each can be hidden from her: `hiddenFromSylvie` in its tool state), builds the
// `workspace` payload at the moment a turn is sent (never before, never without consent), and makes "Show Sylvie" pictures of a PDF page or
// a page of ink. Reading a PDF page's words uses pdf.js where it runs (desktop); Android has no text layer, so a PDF there gives its page
// number and, when shown, its picture.
import { useCallback, useMemo } from "react";
import { Platform } from "react-native";
import type { PickedFile, SylvieWorkspace } from "@sylf/backend";
import { InkScene, type NotesLibrary } from "@sylf/notes";
import { calculator } from "@sylf/shared";
import type { WorkspaceWindow } from "@sylf/spaces";
import { useLibrarySnapshot, useNotesLibrary } from "../../../shell/notes/library";
import { useStudySession, useWorkspaceModel, useWorkspaceState } from "../../../shell/context";
import { SESSION_STATUS_LABELS } from "../../../shell/session/SessionParts";
import { pdfPageText, renderPdfThumbnail } from "../notes/pdf/pdf-engine";
import { buildSylvieWorkspace, isShared, shareLabel, shareableWindows } from "../sylvie-context";
import { sylvieConsent, useSylvieConsent, type SylvieConsent } from "./consent";

/** How long one page's words may take to read before the turn goes without them. */
const PAGE_TEXT_MS = 2_000;
const PICTURE_PIXELS = 1_400;
const within = <T,>(work: Promise<T>, ms: number, fallback: T) => Promise.race([work, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]).catch(() => fallback);

export interface ShareItem { window: WorkspaceWindow; label: string; shared: boolean; /** "Show Sylvie" can make a picture of it here. */ picture: boolean }

const pageIndexOf = (window: WorkspaceWindow) => (typeof window.state.page === "number" && window.state.page >= 0 ? Math.floor(window.state.page) : 0);
const documentOf = (window: WorkspaceWindow) => (typeof window.state.document === "string" ? window.state.document : null);

/** The page a window shows, opened just long enough to read what it needs. */
async function withPage<T>(library: NotesLibrary, documentId: string, index: number, read: (page: { originalAssetId?: string | null; sourcePage?: number | null; streamId: string; extensions: Record<string, unknown>; width: number; height: number }, open: Awaited<ReturnType<NotesLibrary["open"]>>) => Promise<T>): Promise<T | null> {
  const open = await library.open(documentId);
  try {
    const pages = open.descriptor().pages;
    const page = pages[Math.min(index, pages.length - 1)];
    return page ? await read(page as never, open) : null;
  } finally { open.release(); }
}

/** A page of ink drawn as a picture (desktop): its paper, then its strokes. A whiteboard is cropped to what is drawn on it. */
async function inkPicture(library: NotesLibrary, documentId: string, index: number, board: boolean): Promise<Blob | null> {
  if (Platform.OS !== "web" || typeof document === "undefined") return null;
  return withPage(library, documentId, index, async (page, open) => {
    const streamId = typeof page.extensions.inkStreamId === "string" ? page.extensions.inkStreamId : page.streamId;
    const scene = new InkScene(open.stream(streamId));
    try {
      const strokes = scene.strokes();
      if (board && !strokes.length) return null;
      const pad = 40;
      const area = board
        ? strokes.reduce((box, stroke) => ({ x0: Math.min(box.x0, stroke.bounds.x), y0: Math.min(box.y0, stroke.bounds.y), x1: Math.max(box.x1, stroke.bounds.x + stroke.bounds.width), y1: Math.max(box.y1, stroke.bounds.y + stroke.bounds.height) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity })
        : { x0: 0, y0: 0, x1: page.width, y1: page.height };
      const x = area.x0 - (board ? pad : 0), y = area.y0 - (board ? pad : 0);
      const width = area.x1 - area.x0 + (board ? pad * 2 : 0), height = area.y1 - area.y0 + (board ? pad * 2 : 0);
      const scale = Math.min(1, PICTURE_PIXELS / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.fillStyle = scene.paper().color || "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.scale(scale, scale);
      context.translate(-x, -y);
      for (const stroke of strokes) { context.globalAlpha = stroke.opacity; context.fillStyle = stroke.color; context.fill(new Path2D(stroke.d)); }
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    } finally { scene.close(); }
  });
}

function fileOf(uri: string, name: string): PickedFile {
  // Desktop renders to a data URL, which the upload needs as a Blob (decoded here: the desktop app's policy lets `fetch` reach only its own
  // origin); Android renders to a file the upload reads itself.
  const data = /^data:([^;,]+);base64,(.*)$/.exec(uri);
  if (data) {
    const bytes = Uint8Array.from(atob(data[2]!), (character) => character.charCodeAt(0));
    const blob = new Blob([bytes], { type: data[1] });
    return { uri, name, mimeType: data[1]!, size: blob.size, blob };
  }
  return { uri, name, mimeType: /\.jpe?g$/i.test(uri) ? "image/jpeg" : "image/png" };
}

export function useWorkspaceShare(sylvieId: string | null) {
  const consent = useSylvieConsent();
  const state = useWorkspaceState();
  const model = useWorkspaceModel();
  const library = useNotesLibrary();
  const snapshot = useLibrarySnapshot(library);
  const session = useStudySession();

  const items = useMemo<ShareItem[]>(() => shareableWindows(state, sylvieId).map((window) => {
    const entry = snapshot.entries.find((item) => item.id === documentOf(window));
    const picture = !!entry && !entry.trashed && (entry.kind === "pdf" || ((entry.kind === "board" || entry.kind === "handwriting" || entry.kind === "note") && Platform.OS === "web"));
    return { window, label: shareLabel(window, snapshot.entries), shared: isShared(window, consent), picture };
  }), [state, sylvieId, snapshot.entries, consent]);

  const answer = useCallback((next: "yes" | "no") => sylvieConsent.set(next), []);
  const setShared = useCallback((windowId: string, shared: boolean) => model.patchTool(windowId, { hiddenFromSylvie: shared ? null : true }), [model]);

  /** The payload for the turn being sent now, or null: nothing without consent, nothing hidden, inside the bounds. */
  const collect = useCallback(async (): Promise<SylvieWorkspace | null> => {
    const agreed: SylvieConsent = sylvieConsent.get();
    if (agreed !== "yes") return null;
    const now = model.state();
    const entries = library.getSnapshot().entries;
    const pageTexts: Record<string, string | null> = {};
    const reader = pdfPageText;
    if (reader) {
      await Promise.all(shareableWindows(now, sylvieId).filter((window) => isShared(window, agreed)).map(async (window) => {
        const id = documentOf(window);
        const entry = id ? entries.find((item) => item.id === id) : undefined;
        if (!entry || entry.kind !== "pdf") return;
        const index = pageIndexOf(window);
        pageTexts[`${entry.id}:${index}`] = await within(withPage(library, entry.id, index, async (page) => (page.originalAssetId ? reader(page.originalAssetId, () => library.asset(page.originalAssetId!), page.sourcePage ?? 0) : null)), PAGE_TEXT_MS, null);
      }));
    }
    const status = session.status();
    const { active, plan } = session.state();
    const subjectId = active?.subjectId ?? plan?.subjectId ?? null;
    const words = status === "idle" ? (plan ? `Ready to start: ${plan.title ?? plan.subject ?? "a session"}` : "No study session") : `${SESSION_STATUS_LABELS[status]}: ${active?.title ?? "Study session"}${active?.subject ? ` (${active.subject})` : ""}`;
    return buildSylvieWorkspace(agreed, {
      state: now, sylvieId, entries, pageTexts,
      evaluate: (expression, angle, ans) => { const result = calculator.evaluateMath(expression, angle, ans); return { success: result.success, result: String(result.result) }; },
      session: words,
      studying: subjectId != null ? String(subjectId) : null,
    });
  }, [model, library, session, sylvieId]);

  /** "Show Sylvie": a picture of the page a window shows, to send with the next message. Null where it cannot be made here. */
  const picture = useCallback(async (window: WorkspaceWindow): Promise<{ file: PickedFile; label: string } | null> => {
    const id = documentOf(window);
    const entry = id ? library.getSnapshot().entries.find((item) => item.id === id) : undefined;
    if (!entry) return null;
    const index = entry.kind === "board" ? 0 : pageIndexOf(window);
    const label = `${entry.title}${entry.kind === "board" ? "" : `, page ${index + 1}`}`;
    const name = `${entry.title.replace(/[^\w-]+/g, "-").slice(0, 40) || "page"}-${index + 1}`;
    if (entry.kind === "pdf") {
      const uri = await withPage(library, entry.id, index, async (page) => (page.originalAssetId ? renderPdfThumbnail(page.originalAssetId, () => library.asset(page.originalAssetId!), page.sourcePage ?? 0, PICTURE_PIXELS) : null));
      return uri ? { file: fileOf(uri, `${name}.${uri.startsWith("data:image/png") || uri.endsWith(".png") ? "png" : "jpg"}`), label } : null;
    }
    const blob = await inkPicture(library, entry.id, index, entry.kind === "board");
    return blob ? { file: { uri: `${name}.png`, name: `${name}.png`, mimeType: "image/png", size: blob.size, blob }, label } : null;
  }, [library]);

  return { consent, items, answer, setShared, collect, picture };
}
export type WorkspaceShare = ReturnType<typeof useWorkspaceShare>;
