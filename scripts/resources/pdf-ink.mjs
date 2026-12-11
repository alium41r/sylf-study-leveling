/**
 * Renders pages of a local PDF into ink maps (one byte per pixel: 2 dark, 1 faint, 0 paper), for tidying the question finder's
 * crops (lib/resources/segment/refine.ts). Pages are rendered once and kept for the current document only.
 */
import { readFile } from "node:fs/promises";

const SCALE = 2;
/** Darker than the light greys Cambridge uses for header fills and watermarks, so only print and ruled lines count as dark. */
const DARK = 200;
/** Anything visibly off-white: the soft edge of printed marks, which a crop edge must not cut either. */
const FAINT = 246;

let pdfjs;
let canvasModule;

export async function inkReader(file) {
  pdfjs ??= await import("pdfjs-dist/legacy/build/pdf.mjs");
  canvasModule ??= await import("@napi-rs/canvas");
  const task = pdfjs.getDocument({ data: new Uint8Array(await readFile(file)), verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  const maps = new Map();
  return {
    /** Renders the given pages (1-based); call before reading them with `map`. */
    async load(pages) {
      for (const n of pages) {
        if (maps.has(n) || n < 1 || n > doc.numPages) continue;
        const page = await doc.getPage(n);
        const viewport = page.getViewport({ scale: SCALE });
        const canvas = canvasModule.createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: context, canvas, viewport }).promise;
        const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
        const ink = new Uint8Array(width * height);
        for (let i = 0, p = 0; p < ink.length; i += 4, p++) {
          const light = 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
          ink[p] = light < DARK ? 2 : light < FAINT ? 1 : 0;
        }
        maps.set(n, { width, height, scale: SCALE, ink });
        page.cleanup();
      }
    },
    map: (n) => maps.get(n) ?? null,
    async close() {
      maps.clear();
      await task.destroy();
    },
  };
}
