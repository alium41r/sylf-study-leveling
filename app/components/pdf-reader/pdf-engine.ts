// PDF.js for the Resources reader, ported from Sylf Native's desktop engine (native/.../notes/pdf/pdf-engine.web.ts): the web's pinned
// 6.4.299 with its local worker and resources, page units as pdf.js's scale-1 viewport, and open documents shared by key and
// closed when no page needs them. A source is bytes (a file from the device) or a URL that pdf.js streams with range requests, so
// the first pages show before the whole file has arrived.
import type { PDFDocumentProxy } from "pdfjs-dist";

const BASE = "/notes-pdf/6.4.299/";
export const PDF_MAX_PAGES = 1000;
let runtime: Promise<typeof import("pdfjs-dist")> | undefined;
const pdfjs = () => (runtime ??= import("pdfjs-dist").then((pdf) => { pdf.GlobalWorkerOptions.workerSrc = `${BASE}pdf.worker.min.mjs`; return pdf; }));

export type PdfInput = { key: string; bytes: () => Promise<Uint8Array> } | { key: string; url: string };
export interface PdfPageSize { width: number; height: number }

async function open(input: PdfInput): Promise<{ doc: PDFDocumentProxy; close(): Promise<void> }> {
  const pdf = await pdfjs();
  const common = { enableXfa: false, cMapUrl: `${BASE}cmaps/`, cMapPacked: true, standardFontDataUrl: `${BASE}standard_fonts/`, wasmUrl: `${BASE}wasm/`, iccUrl: `${BASE}iccs/`, useSystemFonts: false };
  // A library URL is presigned and dies after SIGNED_URL_SECONDS, so after the first pages arrive pdf.js keeps fetching the rest in
  // the background (R2 charges nothing for it); a page reached after the URL expired is then already here.
  const task = "url" in input ? pdf.getDocument({ ...common, url: input.url, disableAutoFetch: false }) : pdf.getDocument({ ...common, data: (await input.bytes()).slice() });
  try {
    return { doc: await task.promise, close: () => task.destroy() };
  } catch (error) {
    void task.destroy();
    if ((error as Error).name === "PasswordException") throw new Error("This PDF is password protected. Open an unlocked copy.");
    throw new Error("This file could not be read as a PDF.");
  }
}

export interface PdfSource {
  /** Every page's size in page units (the scale-1 viewport, rotation applied). */
  pages(): Promise<PdfPageSize[]>;
  /** One page's size in page units (O(1), without scanning the whole PDF). */
  pageSize(index: number): Promise<PdfPageSize>;
  /** `current` is asked just before the pixels are swapped in; false drops them, so a slow old render never covers a newer one. */
  render(index: number, canvas: HTMLCanvasElement, pixelWidth: number, current?: () => boolean): Promise<void>;
  /**
   * The page's words as pdf.js's selectable text layer, laid into `container` at `scale` pixels per page unit. Returns what stops it.
   * Only Notes asks for it, for the page being read; it is never drawn for pages scrolled past.
   */
  textLayer(index: number, container: HTMLElement, scale: number): Promise<() => void>;
  /** One rectangle of a page (page units, top-left origin) drawn at `scale` pixels per unit into a new canvas, without drawing the rest of the page. */
  renderRect(index: number, rect: { x: number; y: number; width: number; height: number }, scale: number): Promise<HTMLCanvasElement>;
  /** Runs `use` with the open pdf.js document, for work over the whole file such as search. */
  withDocument<T>(use: (doc: PDFDocumentProxy) => Promise<T>): Promise<T>;
  release(): void;
}

interface PoolEntry {
  refs: number;
  doc: Promise<{ doc: PDFDocumentProxy; close(): Promise<void> }>;
  sizes?: Promise<PdfPageSize[]>;
  pageSizes: Map<number, PdfPageSize>;
  pageRefs: Map<number, number>;
}

const pool = new Map<string, PoolEntry>();
const activeRenders = new WeakMap<HTMLCanvasElement, { cancel?: () => void }>();

function isCancelledRender(error: unknown) {
  return !!error && typeof error === "object" && "name" in error && (error as { name?: string }).name === "RenderingCancelledException";
}

export function openPdfSource(input: PdfInput): PdfSource {
  let entry = pool.get(input.key);
  if (!entry) {
    const created: PoolEntry = {
      refs: 0,
      doc: open(input),
      pageSizes: new Map(),
      pageRefs: new Map(),
    };
    // Evict a failed open from the pool so subsequent retries can actually reopen the PDF.
    void created.doc.catch(() => {
      if (pool.get(input.key) === created) pool.delete(input.key);
    });
    pool.set(input.key, created);
    entry = created;
  }
  entry.refs += 1;
  const held = entry;
  let released = false;

  const withPage = async <T>(index: number, fn: (page: Awaited<ReturnType<PDFDocumentProxy["getPage"]>>) => Promise<T>): Promise<T> => {
    const { doc } = await held.doc;
    const page = await doc.getPage(index + 1);
    held.pageRefs.set(index, (held.pageRefs.get(index) ?? 0) + 1);
    try {
      return await fn(page);
    } finally {
      const remaining = (held.pageRefs.get(index) ?? 1) - 1;
      if (remaining <= 0) {
        held.pageRefs.delete(index);
        try { page.cleanup(); } catch { /* Already cleaned or closed. */ }
      } else {
        held.pageRefs.set(index, remaining);
      }
    }
  };

  return {
    pages() {
      held.sizes ??= held.doc.then(async ({ doc }) => {
        if (doc.numPages > PDF_MAX_PAGES) throw new Error(`Choose a PDF with at most ${PDF_MAX_PAGES} pages.`);
        const sizes: PdfPageSize[] = [];
        for (let i = 1; i <= doc.numPages; i++) {
          const cached = held.pageSizes.get(i - 1);
          if (cached) { sizes.push(cached); continue; }
          const size = await withPage(i - 1, async (page) => {
            const viewport = page.getViewport({ scale: 1 });
            return { width: viewport.width, height: viewport.height };
          });
          held.pageSizes.set(i - 1, size);
          sizes.push(size);
        }
        return sizes;
      }).catch((error) => {
        held.sizes = undefined;
        throw error;
      });
      return held.sizes;
    },
    async pageSize(index) {
      const cached = held.pageSizes.get(index);
      if (cached) return cached;
      if (released) throw new Error("This PDF is closed.");
      const size = await withPage(index, async (page) => {
        const viewport = page.getViewport({ scale: 1 });
        return { width: viewport.width, height: viewport.height };
      });
      held.pageSizes.set(index, size);
      return size;
    },
    async render(index, canvas, pixelWidth, current = () => true) {
      if (released || !current() || !Number.isFinite(pixelWidth) || pixelWidth <= 0) return;
      // Cancel any superseded in-flight render targeting this same canvas.
      activeRenders.get(canvas)?.cancel?.();
      activeRenders.delete(canvas);
      const scratch = document.createElement("canvas");
      let rendered = false;
      try {
        await withPage(index, async (page) => {
          if (released || !current()) return;
          const base = page.getViewport({ scale: 1 });
          if (base.width <= 0 || base.height <= 0) return;
          const viewport = page.getViewport({ scale: Math.min(4, Math.max(0.1, pixelWidth / base.width)) });
          scratch.width = Math.max(1, Math.ceil(viewport.width));
          scratch.height = Math.max(1, Math.ceil(viewport.height));
          const task = page.render({ canvas: scratch, viewport, background: "#ffffff" } as Parameters<typeof page.render>[0]);
          activeRenders.set(canvas, task);
          try {
            await task.promise;
            rendered = true;
          } catch (error) {
            if (isCancelledRender(error)) return;
            throw error;
          } finally {
            if (activeRenders.get(canvas) === task) activeRenders.delete(canvas);
          }
        });
        if (!rendered || released || !current()) return;
        // Swap in one step, so a re-render at a new zoom never flashes blank.
        canvas.width = scratch.width;
        canvas.height = scratch.height;
        canvas.getContext("2d")?.drawImage(scratch, 0, 0);
      } finally {
        // Release the scratch GPU/backing store immediately after swapping pixels.
        scratch.width = 0;
        scratch.height = 0;
      }
    },
    async renderRect(index, rect, scale) {
      if (released) throw new Error("This PDF is closed.");
      return withPage(index, async (page) => {
        if (released) throw new Error("This PDF is closed.");
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.ceil(rect.width * scale));
        canvas.height = Math.max(1, Math.ceil(rect.height * scale));
        // The whole page's viewport, shifted so the rectangle's corner is the canvas's: only that part is painted.
        await page.render({ canvas, viewport: page.getViewport({ scale }), transform: [1, 0, 0, 1, -rect.x * scale, -rect.y * scale], background: "#ffffff" } as Parameters<typeof page.render>[0]).promise;
        return canvas;
      });
    },
    async withDocument(run) {
      if (released) throw new Error("This PDF is closed.");
      return run((await held.doc).doc);
    },
    async textLayer(index, container, scale) {
      if (released) return () => undefined;
      const [pdf, { doc }] = await Promise.all([pdfjs(), held.doc]);
      if (released) return () => undefined;
      const page = await doc.getPage(index + 1);
      held.pageRefs.set(index, (held.pageRefs.get(index) ?? 0) + 1);
      let cleaned = false;
      const releasePage = () => {
        if (cleaned) return;
        cleaned = true;
        const remaining = (held.pageRefs.get(index) ?? 1) - 1;
        if (remaining <= 0) {
          held.pageRefs.delete(index);
          try { page.cleanup(); } catch { /* Already cleaned or closed. */ }
        } else {
          held.pageRefs.set(index, remaining);
        }
      };
      let layer: InstanceType<typeof pdf.TextLayer> | null = null;
      let stopped = false;
      const stop = () => {
        if (stopped) return;
        stopped = true;
        try { layer?.cancel(); } catch { /* Already finished. */ }
        releasePage();
      };
      try {
        const viewport = page.getViewport({ scale });
        const content = await page.getTextContent();
        if (released || stopped) { releasePage(); return () => undefined; }
        container.replaceChildren();
        container.style.setProperty("--total-scale-factor", String(scale * page.userUnit));
        container.style.setProperty("--scale-factor", String(scale));
        container.style.setProperty("--user-unit", String(page.userUnit));
        container.style.setProperty("--scale-round-x", "1px");
        container.style.setProperty("--scale-round-y", "1px");
        layer = new pdf.TextLayer({ textContentSource: content, container, viewport });
        await layer.render().catch((error: Error) => { if (error?.name !== "AbortException") throw error; });
        if (released || stopped) { stop(); return () => undefined; }
        return stop;
      } catch (error) {
        stop();
        throw error;
      }
    },
    release() {
      if (released) return;
      released = true;
      held.refs -= 1;
      if (held.refs <= 0) {
        // Only this entry: a document opened again under the same key after it must stay in the pool.
        if (pool.get(input.key) === held) pool.delete(input.key);
        void held.doc.then((d) => d.close(), () => undefined);
      }
    },
  };
}

/** The SHA-256 of a file's bytes, as lowercase hex: the name a PDF's ink is kept under. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
