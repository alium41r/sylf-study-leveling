// Draws a laid-out worksheet (layout.ts) as a PDF: every crop is embedded from its source paper as vector content, so text and
// diagrams stay sharp at any zoom and the file stays small. Runs in the browser (a worker) and in Node alike.
import { PDFDocument, StandardFonts, degrees, rgb, type PDFEmbeddedPage, type PDFPage } from "pdf-lib";
import { A4, placeCrop, type LayoutPage } from "./layout";

export interface ComposeJob {
  pages: LayoutPage[];
  /** Source document key (Crop.doc) → its PDF bytes. */
  sources: Record<string, Uint8Array>;
  title: string;
}

/** Standard PDF fonts only cover Windows-1252; anything else is replaced so a title never breaks the file. */
const printable = (text: string) =>
  text.replace(/[‐‑‒–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7e\xa0-\xff·•…›‹€]/g, "?");

export async function composeWorksheet(job: ComposeJob, onProgress?: (page: number, total: number) => void): Promise<Uint8Array> {
  // No app name, link or account details anywhere in the file (documentation/resources/README.md, Phase 5): only the title.
  const out = await PDFDocument.create({ updateMetadata: false });
  out.setTitle(printable(job.title));
  out.setCreator("");
  out.setProducer("");
  const regular = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.13, 0.13, 0.15);
  const muted = rgb(0.45, 0.45, 0.5);

  const docs = new Map<string, PDFDocument>();
  const source = async (key: string) => {
    if (!docs.has(key)) {
      const bytes = job.sources[key];
      if (!bytes) throw new Error(`A source paper is missing (${key}).`);
      docs.set(key, await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }));
    }
    return docs.get(key)!;
  };

  // Each source page is copied into the output once and every crop of it embeds that copy, so its fonts and images are stored
  // once however many crops use it.
  const copies = new Map<string, PDFPage>();
  const sourcePage = async (key: string, page: number) => {
    const id = `${key}#${page}`;
    if (!copies.has(id)) {
      const [copy] = await out.copyPages(await source(key), [page - 1]);
      copies.set(id, copy);
    }
    return copies.get(id)!;
  };

  for (const [index, layoutPage] of job.pages.entries()) {
    const page: PDFPage = out.addPage([A4.width, A4.height]);
    for (const block of layoutPage.blocks) {
      if (block.kind === "text") {
        const font = block.bold ? bold : regular;
        const text = printable(block.text);
        const width = font.widthOfTextAtSize(text, block.size);
        page.drawText(text, {
          x: block.align === "right" ? block.x - width : block.x,
          y: A4.height - block.y,
          size: block.size,
          font,
          color: block.muted ? muted : ink,
        });
      } else if (block.kind === "rule") {
        page.drawLine({ start: { x: block.x, y: A4.height - block.y }, end: { x: block.x + block.width, y: A4.height - block.y }, thickness: 0.5, color: muted, opacity: 0.5 });
      } else {
        const from = await sourcePage(block.crop.doc, block.crop.page);
        const box = from.getCropBox();
        const placement = placeCrop(block.crop, { box: [box.x, box.y, box.x + box.width, box.y + box.height], rotate: from.getRotation().angle }, block.x, block.y, block.scale);
        const embedded: PDFEmbeddedPage = await out.embedPage(from, placement.bbox);
        page.drawPage(embedded, { x: placement.x, y: placement.y, width: placement.width, height: placement.height, rotate: degrees(placement.rotate) });
      }
    }
    onProgress?.(index + 1, job.pages.length);
  }
  return out.save({ useObjectStreams: true });
}
