// What Sylvie is shown of a paper or worksheet, as little as will do: the question's own regions cut from their pages and stacked
// into one picture, at most two pages' worth, scaled so its longest side is about 1200 px. Pure maths here; the pixels are drawn
// by lib/resources/question-image.ts. Regions are in pdf.js scale-1 page units, top-left origin (lib/resources/segment/types.ts).
import type { WorksheetIndexChapter } from "./worksheets/views";

export interface PageRegion { page: number; x: number; y: number; width: number; height: number }
export interface PageSize { width: number; height: number }

/** The longest side of the picture, in pixels. */
export const ATTACH_MAX_SIDE = 1200;
/** Text is never shrunk below this many pixels per page unit, even if that lets two full pages pass the longest side a little. */
export const ATTACH_MIN_SCALE = 0.75;
export const ATTACH_MAX_SCALE = 2;
export const ATTACH_MAX_PAGES = 2;
export const ATTACH_JPEG_QUALITY = 0.7;
/** Room kept around a question, in page units, so a crop never clips its edge. */
const PAD = 6;
/** Page units between two stacked pieces. */
const GAP = 8;

export interface CropSlice {
  /** 1-based page and the rectangle to read from it, in page units. */
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Where it is drawn in the picture, in pixels. */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}
export interface CropPlan { width: number; height: number; scale: number; slices: CropSlice[] }

/**
 * One picture for these regions: each page's regions become one piece (their bounding box, padded and kept on the page), pieces are
 * stacked in page order, and only the first two pages are used. Null when no region lands on a page of this document.
 */
export function planCrop(regions: readonly PageRegion[], sizeOf: (page: number) => PageSize | undefined): CropPlan | null {
  const byPage = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();
  for (const r of regions) {
    const size = sizeOf(r.page);
    if (!size || !(r.width > 0) || !(r.height > 0) || ![r.x, r.y, r.width, r.height].every(Number.isFinite)) continue;
    const box = byPage.get(r.page) ?? { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    box.x0 = Math.min(box.x0, r.x); box.y0 = Math.min(box.y0, r.y);
    box.x1 = Math.max(box.x1, r.x + r.width); box.y1 = Math.max(box.y1, r.y + r.height);
    byPage.set(r.page, box);
  }
  const pieces = [...byPage.entries()].sort((a, b) => a[0] - b[0]).slice(0, ATTACH_MAX_PAGES).flatMap(([page, box]) => {
    const size = sizeOf(page)!;
    const x = Math.max(0, box.x0 - PAD), y = Math.max(0, box.y0 - PAD);
    const width = Math.min(size.width, box.x1 + PAD) - x, height = Math.min(size.height, box.y1 + PAD) - y;
    return width > 1 && height > 1 ? [{ page, x, y, width, height }] : [];
  });
  if (!pieces.length) return null;
  const unitsWide = Math.max(...pieces.map((p) => p.width));
  const unitsHigh = pieces.reduce((sum, p) => sum + p.height, 0) + GAP * (pieces.length - 1);
  const scale = Math.min(ATTACH_MAX_SCALE, Math.max(ATTACH_MIN_SCALE, ATTACH_MAX_SIDE / Math.max(unitsWide, unitsHigh)));
  let top = 0;
  const slices = pieces.map((p) => {
    const slice = { ...p, dx: 0, dy: Math.round(top * scale), dw: Math.round(p.width * scale), dh: Math.round(p.height * scale) };
    top += p.height + GAP;
    return slice;
  });
  return { width: Math.round(unitsWide * scale), height: Math.round(unitsHigh * scale), scale, slices };
}

/** A whole page as a one-piece region, for "this page" and for a question the bank does not know. */
export function wholePage(page: number, size: PageSize): PageRegion {
  return { page, x: 0, y: 0, width: size.width, height: size.height };
}

/**
 * The 1-based pages of a worksheet that hold question `number`: the page it starts on, and the next if it can run on, never past
 * the next question's page or its own mark scheme's, and never more than two. Null when the worksheet has no such question.
 */
export function worksheetQuestionPages(index: readonly WorksheetIndexChapter[], number: number, pageCount: number): number[] | null {
  const all = index.flatMap((chapter) => chapter.questions);
  const at = all.findIndex((q) => q.number === String(number));
  if (at < 0) return null;
  const q = all[at];
  if (q.page < 1 || q.page > pageCount) return null;
  const next = all[at + 1];
  let last = Math.min(q.page + ATTACH_MAX_PAGES - 1, pageCount);
  if (next && next.page > q.page) last = Math.min(last, next.page - 1);
  if (next && next.page === q.page) last = q.page;
  if (q.scheme !== null && q.scheme > q.page) last = Math.min(last, q.scheme - 1);
  return Array.from({ length: last - q.page + 1 }, (_, i) => q.page + i);
}

/** Region labels the question bank holds for a message's reference: exact, then its sub-parts ("2(b)" covers "2(b)(i)"). */
export function labelMatches(label: string, wanted: string): boolean {
  return label === wanted || label.startsWith(`${wanted}(`);
}
