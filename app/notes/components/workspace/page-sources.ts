"use client";
// The pages of one open Notes document that are near the view, each with its streams open. A page is opened when it first comes
// near the view and closed a little after it leaves, flushed first, so a long notebook or PDF costs what a few pages cost. Each open
// page has one InkScene (lib/notes/reader) over its sylf-ink/1 records: a notebook page's ink layer, or a PDF page's `pdf.ink` map,
// exactly as Sylf Native opens them, so nothing is a second format. Notebook pages also open their text layer; PDF pages their
// markup. Writing is refused while a stream is failed, closed or pausing, while unsaved recovery is pending, or after sign-out.
import { InkScene } from "@/lib/notes/reader";
import { INK_ADAPTER, type InkPaper } from "@/lib/notes/ink";
import { PDF_ADAPTER, PdfMarkup, pdfPageMaps } from "@/lib/notes/pdf";
import { PageBoxes } from "@/lib/notes/text-boxes";
import type { NotesLibrary } from "@/lib/notes/library";
import type { NotesStream, SaveState } from "@/lib/notes/engine";
import type { DocumentDescriptor } from "@/lib/notes/contracts";

type Page = DocumentDescriptor["pages"][number];
type Lease = Awaited<ReturnType<NotesLibrary["open"]>>;

export interface OpenPage {
  pageId: string;
  scene: InkScene;
  ink: NotesStream;
  /** A notebook page's text layer: its BlockNote fragments and the boxes and pictures placed on it. */
  text: { stream: NotesStream; boxes: PageBoxes } | null;
  /** A PDF page's highlights, text and comments. */
  markup: PdfMarkup | null;
  writable(): boolean;
}

interface Entry {
  state: "opening" | "open" | "failed";
  page?: OpenPage;
  failure?: string;
  leases: Lease[];
  stop: (() => void)[];
  closeTimer?: ReturnType<typeof setTimeout>;
  touched: number;
}

/** How long a page that left the view stays open, so scrolling back and forth does not reopen it; and how many may stay open. */
export const KEEP_OPEN_MS = 4000, MAX_OPEN = 10;
const PAUSED: SaveState[] = ["failed", "closed", "pausing"];

export interface PageSourcesOptions {
  library: NotesLibrary;
  documentId: string;
  kind: "notebook" | "pdf";
  /** A notebook page's paper as its note style says; the ink stream's own paper is brought in line when it opens. */
  paperFor?(pageId: string): InkPaper | undefined;
  /** A PDF page whose source has not been verified against its page geometry must not be written on. */
  verified?(pageId: string): boolean;
  onError(message: string): void;
}

export class PageSources {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private closed = false;
  private wanted = new Set<string>();
  private failed = false;
  constructor(private readonly options: PageSourcesOptions) {}

  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  /** Changes whenever a page opens, closes, fails or changes its save state: what a view subscribes to. */
  revision = 0;
  private emit() { this.revision++; for (const listener of [...this.listeners]) listener(); }

  get(pageId: string): OpenPage | undefined { return this.entries.get(pageId)?.page; }
  failure(pageId: string): string | undefined { return this.entries.get(pageId)?.failure; }
  isOpening(pageId: string) { return this.entries.get(pageId)?.state === "opening"; }
  openPages() { return [...this.entries.values()].flatMap((entry) => (entry.page ? [entry.page] : [])); }

  /** Keeps these pages open (opening any that are not) and lets the others close a moment after they left. */
  want(pageIds: readonly string[]) {
    if (this.closed) return;
    this.wanted = new Set(pageIds);
    const now = Date.now();
    for (const id of pageIds) {
      const entry = this.entries.get(id);
      if (entry) {
        entry.touched = now;
        if (entry.closeTimer) { clearTimeout(entry.closeTimer); entry.closeTimer = undefined; }
      } else void this.open(id);
    }
    for (const [id, entry] of this.entries) {
      if (this.wanted.has(id) || entry.closeTimer) continue;
      entry.closeTimer = setTimeout(() => { entry.closeTimer = undefined; if (!this.wanted.has(id)) void this.release(id); }, KEEP_OPEN_MS);
    }
    // Never more than MAX_OPEN: the oldest pages out of view close first.
    const extra = [...this.entries.entries()].filter(([id]) => !this.wanted.has(id)).sort((a, b) => a[1].touched - b[1].touched);
    while (this.entries.size > MAX_OPEN && extra.length) void this.release(extra.shift()![0]);
  }

  /** Promptly flush and release a page that was archived or removed from the document. */
  drop(pageId: string) {
    this.wanted.delete(pageId);
    if (this.entries.has(pageId)) void this.release(pageId);
  }

  /** The state the document's save mark shows: a failure anywhere wins, then saving, then saved. */
  status(): SaveState {
    if (this.failed) return "failed";
    let saving = false, pausing = false;
    for (const entry of this.entries.values()) {
      for (const lease of entry.leases) {
        const { state, pending } = lease.stream.status();
        if (state === "failed") return "failed";
        if (state === "pausing") pausing = true;
        if (state === "saving" || pending > 0) saving = true;
      }
    }
    return pausing ? "pausing" : saving ? "saving" : "local-durable";
  }

  async flush() {
    await Promise.all([...this.entries.values()].flatMap((entry) => entry.leases.map((lease) => lease.stream.flush())));
  }

  /** Ends the stroke or sweep under way on every page: a stream asks for this before it saves, and the save keeps what was drawn. */
  interrupt() {
    for (const entry of this.entries.values()) if (entry.page) { entry.page.scene.endSweep(); entry.page.scene.model.finish("interrupted"); }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const id of [...this.entries.keys()]) void this.release(id);
    this.listeners.clear();
  }

  private async open(pageId: string) {
    const entry: Entry = { state: "opening", leases: [], stop: [], touched: Date.now() };
    this.entries.set(pageId, entry);
    const { library, documentId, kind } = this.options;
    const live = () => !this.closed && this.entries.get(pageId) === entry;
    try {
      if (kind === "pdf") {
        const lease = await library.open(documentId, pageId);
        entry.leases.push(lease);
        if (!live()) return this.discard(entry);
        if (lease.stream.adapterId !== PDF_ADAPTER) throw new Error("This page needs its original PDF reader.");
        const writable = this.writableFor(entry, pageId);
        const maps = pdfPageMaps(lease.stream.doc);
        const scene = new InkScene(lease.stream.doc, { records: maps.ink, writable });
        const markup = new PdfMarkup(lease.stream.doc, writable);
        entry.stop.push(() => markup.close(), () => scene.close());
        entry.page = { pageId, scene, ink: lease.stream, text: null, markup, writable };
      } else {
        const layers = await library.ensurePageLayers(documentId, pageId);
        if (!live()) return this.discard(entry);
        const ink = await library.open(documentId, layers.page.pageId, "ink");
        entry.leases.push(ink);
        if (!live()) return this.discard(entry);
        if (ink.stream.adapterId !== INK_ADAPTER) throw new Error("This page needs a different editor. Its originals were kept.");
        const text = await library.open(documentId, layers.page.pageId, "text");
        entry.leases.push(text);
        if (!live()) return this.discard(entry);
        const writable = this.writableFor(entry, pageId);
        const scene = new InkScene(ink.stream.doc, { writable });
        const boxes = new PageBoxes(text.stream.doc, layers.page as Page, writable);
        entry.stop.push(() => boxes.close(), () => scene.close());
        const paper = this.options.paperFor?.(pageId);
        if (paper && writable()) {
          const now = scene.paper();
          if (now.template !== paper.template || now.color !== paper.color || now.rule !== paper.rule || now.spacing !== paper.spacing) scene.setPaper(paper);
        }
        entry.page = { pageId, scene, ink: ink.stream, text: { stream: text.stream, boxes }, markup: null, writable };
      }
      const page = entry.page!;
      for (const lease of entry.leases) {
        entry.stop.push(lease.stream.registerInputBoundary(() => { page.scene.endSweep(); page.scene.model.finish("interrupted"); }));
        entry.stop.push(lease.stream.subscribe((state) => {
          if (state === "pausing" || state === "failed" || state === "closed") { page.scene.endSweep(); page.scene.model.finish("interrupted"); }
          if (state === "failed" && !this.failed) {
            this.failed = true;
            this.options.onError("Writing is paused to protect unsaved changes. Retry, or export a recovery copy before leaving.");
          }
          this.emit();
        }));
      }
      entry.state = "open";
    } catch (error) {
      if (!live()) return this.discard(entry);
      entry.state = "failed";
      entry.failure = (error as Error).message || "This page could not be opened. Its originals were kept.";
      for (const stop of entry.stop.splice(0)) stop();
      entry.page = undefined;
      for (const lease of entry.leases.splice(0)) lease.release();
    }
    this.emit();
  }

  private writableFor(entry: Entry, pageId: string) {
    const { library, verified } = this.options;
    return () => !this.closed && entry.state !== "failed" && !library.session.signal.aborted && !library.snapshot().memoryPending
      && (!verified || verified(pageId)) && entry.leases.every((lease) => !PAUSED.includes(lease.stream.status().state));
  }

  private discard(entry: Entry) {
    for (const stop of entry.stop.splice(0)) stop();
    for (const lease of entry.leases.splice(0)) void lease.stream.flush().catch(() => undefined).finally(() => lease.release());
  }

  private async release(pageId: string) {
    const entry = this.entries.get(pageId);
    if (!entry) return;
    this.entries.delete(pageId);
    if (entry.closeTimer) clearTimeout(entry.closeTimer);
    // The stroke under way is kept, then every stream is saved before it is let go; a failed save keeps its recovery copy.
    entry.page?.scene.endSweep();
    entry.page?.scene.model.finish("interrupted");
    const leases = entry.leases.splice(0);
    await Promise.all(leases.map((lease) => lease.stream.flush().catch((error: Error) => this.options.onError(error.message || "A page could not be saved. Keep your recovery copy."))));
    for (const stop of entry.stop.splice(0)) stop();
    for (const lease of leases) lease.release();
    if (!this.closed) this.emit();
  }
}
