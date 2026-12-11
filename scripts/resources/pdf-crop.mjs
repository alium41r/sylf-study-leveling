/**
 * Renders page regions of a local PDF into one stacked image, for tagging questions that need their picture (diagrams, tables)
 * and for checking crops by eye. Regions use the question finder's space: each page's viewport at scale 1.
 */
import { readFile } from "node:fs/promises";

let pdfjs;
let canvasModule;
const documents = new Map();

async function open(file) {
  pdfjs ??= await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!documents.has(file)) {
    if (documents.size > 6) {
      const [oldest, task] = documents.entries().next().value;
      documents.delete(oldest);
      await (await task).destroy();
    }
    documents.set(file, readFile(file).then((data) => pdfjs.getDocument({ data: new Uint8Array(data), verbosity: 0, isEvalSupported: false })));
  }
  return (await documents.get(file)).promise;
}

/** Returns the regions stacked top to bottom, as JPEG (default) or PNG bytes. */
export async function renderRegions(file, regions, { scale = 1.2, format = "jpeg", quality = 80 } = {}) {
  canvasModule ??= await import("@napi-rs/canvas");
  const doc = await open(file);
  const width = Math.ceil(Math.max(...regions.map((r) => r.width)) * scale);
  const height = Math.ceil(regions.reduce((h, r) => h + r.height * scale + 6, 0));
  const sheet = canvasModule.createCanvas(width, height);
  const sheetContext = sheet.getContext("2d");
  sheetContext.fillStyle = "#ffffff";
  sheetContext.fillRect(0, 0, width, height);
  let y = 0;
  for (const region of regions) {
    const page = await doc.getPage(region.page);
    const viewport = page.getViewport({ scale });
    const canvas = canvasModule.createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, canvas, viewport }).promise;
    sheetContext.drawImage(canvas, region.x * scale, region.y * scale, region.width * scale, region.height * scale, 0, y, region.width * scale, region.height * scale);
    y += region.height * scale + 6;
    page.cleanup();
  }
  return format === "png" ? sheet.encode("png") : sheet.encode("jpeg", quality);
}

export async function closeAll() {
  for (const task of documents.values()) await (await task).destroy();
  documents.clear();
}
