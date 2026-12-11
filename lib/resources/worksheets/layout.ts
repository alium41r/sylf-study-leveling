// Worksheet page layout: where every question, mark scheme and heading goes on A4 pages. Pure, so a worksheet lays out the same
// on every device and the ink saved against it (`worksheet:<id>`) always lines up. The composer (compose.ts) draws the result.
//
// Crops are rectangles in the reader's own page units (pdf.js at scale 1: origin top-left, the page's rotation applied), exactly as
// the question finder stored them. Pages are spacious on purpose: the question's own answer space comes with it, every
// question starts with room around it, and in the question-then-answer template each mark scheme starts on a fresh page so the
// answer is never in view while working.
import type { WorksheetTemplate } from "./contracts";

export const A4 = { width: 595.28, height: 841.89 } as const;
export const MARGIN = { x: 40, top: 52, bottom: 48 } as const;
export const CONTENT_WIDTH = A4.width - 2 * MARGIN.x;
const CONTENT_BOTTOM = A4.height - MARGIN.bottom;
const HEADING = 26; // a question's number row
const GAP = 8; // between crops of one item
const ITEM_GAP = 34; // between items
const SECTION = 44; // a section title ("Mark scheme")

export interface Crop {
  /** Which source document (a key the composer resolves to PDF bytes). */
  doc: string;
  /** 1-based page in that document. */
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutItem {
  /** "1", "2", … as printed. */
  number: string;
  /** Small source line: "9231/12 · May/June 2021 · Q4(b) · 7 marks". */
  source: string;
  marks: number;
  chapter: string;
  question: Crop[];
  scheme: Crop[];
}

export interface LayoutInput {
  title: string;
  /** One quiet line under the title: "12 questions · 86 marks · about 2 h". */
  summary: string;
  template: WorksheetTemplate;
  answersAt: "chapter" | "end";
  items: LayoutItem[];
}

export type Block =
  | { kind: "crop"; crop: Crop; x: number; y: number; scale: number }
  | { kind: "text"; text: string; x: number; y: number; size: number; bold?: boolean; muted?: boolean; align?: "left" | "right" }
  | { kind: "rule"; x: number; y: number; width: number };

export interface LayoutPage {
  blocks: Block[];
}

/** Scale that fits a crop in the content width (never enlarged) and, if it is taller than a page, in the content height. */
export function cropScale(crop: Crop, room = CONTENT_BOTTOM - MARGIN.top - HEADING): number {
  return Math.min(1, CONTENT_WIDTH / crop.width, room / crop.height);
}

/** Smallest share of its normal size a crop may be shrunk to, to use the space left on a page instead of starting a new one. */
const MIN_SHRINK = 0.85;

/** The scale for a crop in `room` points of height: its normal scale, a little smaller if that fits, or null for a new page. */
function fitIn(crop: Crop, room: number): number | null {
  const normal = cropScale(crop);
  if (crop.height * normal <= room) return normal;
  if (crop.height * normal * MIN_SHRINK <= room) return room / crop.height;
  return null;
}

class Pager {
  pages: LayoutPage[] = [];
  y = 0;
  constructor() {
    this.newPage();
  }
  get page() {
    return this.pages[this.pages.length - 1];
  }
  get fresh() {
    return this.page.blocks.length === 0;
  }
  newPage() {
    if (this.pages.length && this.fresh) return;
    this.pages.push({ blocks: [] });
    this.y = MARGIN.top;
  }
  room() {
    return CONTENT_BOTTOM - this.y;
  }
  push(block: Block) {
    this.page.blocks.push(block);
  }
}

function placeCrops(pager: Pager, crops: readonly Crop[]) {
  for (const crop of crops) {
    let scale = fitIn(crop, pager.room());
    if (scale === null) {
      pager.newPage();
      scale = cropScale(crop);
    }
    const height = crop.height * scale;
    pager.push({ kind: "crop", crop, x: MARGIN.x + (CONTENT_WIDTH - crop.width * scale) / 2, y: pager.y, scale });
    pager.y += height + GAP;
  }
}

function heading(pager: Pager, number: string, right: string, firstCrop: Crop | undefined) {
  // Keep the heading with the whole first crop it labels, so a number never sits alone at the foot of a page.
  if (firstCrop ? fitIn(firstCrop, pager.room() - HEADING) === null : pager.room() < HEADING) pager.newPage();
  pager.push({ kind: "text", text: number, x: MARGIN.x, y: pager.y + 13, size: 13, bold: true });
  pager.push({ kind: "text", text: right, x: A4.width - MARGIN.x, y: pager.y + 13, size: 8, muted: true, align: "right" });
  pager.y += HEADING;
}

function section(pager: Pager, title: string, onNewPage = true) {
  if (onNewPage) pager.newPage();
  pager.push({ kind: "text", text: title, x: MARGIN.x, y: pager.y + 16, size: 15, bold: true });
  pager.push({ kind: "rule", x: MARGIN.x, y: pager.y + 28, width: CONTENT_WIDTH });
  pager.y += SECTION;
}

function questionBlock(pager: Pager, item: LayoutItem) {
  heading(pager, item.number, item.source, item.question[0]);
  placeCrops(pager, item.question);
  pager.y += ITEM_GAP - GAP;
}

function schemeBlock(pager: Pager, item: LayoutItem) {
  heading(pager, item.number, `Mark scheme · ${item.source}`, item.scheme[0]);
  if (item.scheme.length) placeCrops(pager, item.scheme);
  else {
    pager.push({ kind: "text", text: "No mark scheme was found for this question.", x: MARGIN.x, y: pager.y + 10, size: 9, muted: true });
    pager.y += 20;
  }
  pager.y += ITEM_GAP - GAP;
}

export function layoutWorksheet(input: LayoutInput): LayoutPage[] {
  const pager = new Pager();
  pager.push({ kind: "text", text: input.title, x: MARGIN.x, y: pager.y + 18, size: 18, bold: true });
  pager.push({ kind: "text", text: input.summary, x: MARGIN.x, y: pager.y + 36, size: 9, muted: true });
  pager.push({ kind: "rule", x: MARGIN.x, y: pager.y + 48, width: CONTENT_WIDTH });
  pager.y += 70;

  if (input.template === "question-answer") {
    input.items.forEach((item, i) => {
      if (i > 0) pager.newPage();
      questionBlock(pager, item);
      pager.newPage();
      schemeBlock(pager, item);
    });
  } else {
    const groups: LayoutItem[][] = [];
    for (const item of input.items) {
      const last = groups[groups.length - 1];
      if (input.template === "questions-then-answers" && input.answersAt === "chapter" && last && last[0].chapter === item.chapter) last.push(item);
      else if (input.template === "questions-then-answers" && input.answersAt === "chapter") groups.push([item]);
      else if (last) last.push(item);
      else groups.push([item]);
    }
    groups.forEach((group, g) => {
      if (g > 0) section(pager, group[0].chapter);
      else if (groups.length > 1) section(pager, group[0].chapter, false);
      for (const item of group) questionBlock(pager, item);
      if (input.template === "questions-then-answers") {
        section(pager, input.answersAt === "chapter" ? `Mark scheme · ${group[0].chapter}` : "Mark scheme");
        for (const item of group) schemeBlock(pager, item);
      }
    });
  }
  // Page numbers, quietly, at the foot.
  pager.pages.forEach((page, i) =>
    page.blocks.push({ kind: "text", text: `${i + 1} / ${pager.pages.length}`, x: A4.width - MARGIN.x, y: A4.height - 22, size: 8, muted: true, align: "right" }),
  );
  return pager.pages.filter((p) => p.blocks.length);
}

// ─── from the reader's page units to PDF space ──────────────────────────────

/** A source page as PDF stores it: its visible box [x0, y0, x1, y1] (crop box) and rotation. */
export interface SourcePage {
  box: readonly [number, number, number, number];
  rotate: number;
}

export interface Placement {
  /** The part of the source page to embed, in its own unrotated PDF space. */
  bbox: { left: number; bottom: number; right: number; top: number };
  /** Where to draw the embedded piece on the output page (PDF space, origin bottom-left) and how far to turn it (degrees, CCW). */
  x: number;
  y: number;
  width: number;
  height: number;
  rotate: 0 | 90 | 180 | 270;
}

/**
 * Turns a crop (top-left origin, rotation applied, as pdf.js shows the page) into the box to embed from the unrotated PDF page
 * and the transform that draws it upright at (left, top) of the output page with the given scale.
 */
export function placeCrop(crop: Crop, source: SourcePage, left: number, top: number, scale: number, outputHeight = A4.height): Placement {
  const [x0, y0, x1, y1] = source.box;
  const r = (((Math.round(source.rotate / 90) * 90) % 360) + 360) % 360 as 0 | 90 | 180 | 270;
  const { x: vx, y: vy, width: vw, height: vh } = crop;
  const bbox =
    r === 0 ? { left: x0 + vx, right: x0 + vx + vw, bottom: y1 - vy - vh, top: y1 - vy }
    : r === 90 ? { left: x0 + vy, right: x0 + vy + vh, bottom: y0 + vx, top: y0 + vx + vw }
    : r === 180 ? { left: x1 - vx - vw, right: x1 - vx, bottom: y0 + vy, top: y0 + vy + vh }
    : { left: x1 - vy - vh, right: x1 - vy, bottom: y1 - vx - vw, top: y1 - vx };
  const w = vw * scale; // on-screen size of the upright crop
  const h = vh * scale;
  const bottom = outputHeight - top - h;
  // The embedded piece is drawn at its unrotated size, then turned about (x, y) so it lands upright on [left, left+w] × [bottom, bottom+h].
  const unrotated = r === 90 || r === 270 ? { width: h, height: w } : { width: w, height: h };
  const origin =
    r === 0 ? { x: left, y: bottom }
    : r === 90 ? { x: left, y: bottom + h } // turned 90° clockwise
    : r === 180 ? { x: left + w, y: bottom + h }
    : { x: left + w, y: bottom }; // turned 90° anticlockwise
  return { bbox, ...origin, ...unrotated, rotate: (r === 90 ? 270 : r === 270 ? 90 : r) as Placement["rotate"] };
}
