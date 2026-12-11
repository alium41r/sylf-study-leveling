/**
 * Reads a PDF's text with positions, for the question finder in lib/resources/segment/. Positions are in each page's
 * viewport at scale 1 (top-left origin, rotation applied), the same space the reader shows.
 */
import { readFile } from "node:fs/promises";

let pdfjs;
export async function readPdfText(file) {
  pdfjs ??= await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(await readFile(file));
  const task = pdfjs.getDocument({ data, verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = [];
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      const size = Math.hypot(item.transform[2], item.transform[3]) || item.height || 10;
      items.push({ str: item.str, x, y, width: item.width, height: size });
    }
    pages.push({ width: viewport.width, height: viewport.height, items });
    page.cleanup();
  }
  await task.destroy();
  return pages;
}
