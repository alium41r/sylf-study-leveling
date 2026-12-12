// Turning pdf.js text runs into lines, and finding each page's running header and footer so they never end up in a
// question. Layout-only: nothing here knows a subject or a paper.
import type { Line, PageText, TextItem } from "./types";

const MARGIN = /^DO NOT WRITE (?:IN|ON) THIS (?:MARGIN|PAGE)$/i;
/** Watermarks some copies carry (set diagonally across the page, or in an extra footer). */
const WATERMARK = /papa\s*cambridge/i;

/** Groups a page's text into lines by baseline. Superscripts and subscripts, set a few points off, form their own lines. */
export function pageLines(page: PageText, pageNumber: number): Line[] {
  // Margin notices ("DO NOT WRITE IN THIS MARGIN", set sideways) and anything running off the page are not content.
  const items = page.items
    .filter((i) => i.str.trim() && !MARGIN.test(i.str.trim()) && !WATERMARK.test(i.str) && i.x >= -2 && i.x + i.width <= page.width + 2)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: TextItem[][] = [];
  for (const item of items) {
    const tolerance = Math.max(1.5, 0.3 * (item.height || 10));
    const line = lines.find((l) => Math.abs(l[0].y - item.y) <= tolerance);
    if (line) line.push(item);
    else lines.push([item]);
  }
  return lines
    .map((row) => {
      row.sort((a, b) => a.x - b.x);
      let text = "";
      let end = -Infinity;
      for (const item of row) {
        const gap = item.x - end;
        text += text && gap > 0.15 * (item.height || 10) ? ` ${item.str}` : item.str;
        end = item.x + item.width;
      }
      const height = Math.max(...row.map((i) => i.height || 10));
      const y = row[0].y;
      return { page: pageNumber, y, top: y - height, bottom: y + 0.25 * height, x: row[0].x, right: Math.max(...row.map((i) => i.x + i.width)), text: text.replace(/\s+/g, " ").trim(), items: row };
    })
    .sort((a, b) => a.y - b.y);
}

const RUNNING = [
  /UCLES|©|Cambridge University Press/,
  /Turn over/i,
  /^\d{4}\/\d{2}(?:\/[A-Z]{1,2}\/[A-Z]{1,2}\/\d{2})?$/,
  /^Page \d+ of \d+$/i,
  /^PUBLISHED$/,
  /Mark Scheme/i,
  /^(?:February\/March|May\/June|October\/November) \d{4}$/,
];

export interface ContentBand {
  top: number;
  bottom: number;
}

/**
 * Where a page's content sits between its running header and footer: lines in the top or bottom tenth that look like page
 * furniture (copyright, page numbers, paper codes, "Turn over") bound it. A bare number counts only when centred, so a
 * question number near the top is never mistaken for a page number.
 */
export function contentBand(page: PageText, lines: Line[]): ContentBand {
  // A bare page number sits in the outer 7%, centred; a fraction's numerator near the top of the content is neither.
  const pageNumber = (l: Line) => /^\d{1,3}$/.test(l.text) && Math.abs((l.x + l.right) / 2 - page.width / 2) < 0.08 * page.width && (l.bottom < 0.07 * page.height || l.top > 0.93 * page.height);
  const furniture = (l: Line) => RUNNING.some((r) => r.test(l.text)) || pageNumber(l);
  let top = 0.05 * page.height;
  let bottom = 0.95 * page.height;
  for (const line of lines) {
    if (!furniture(line)) continue;
    if (line.bottom < 0.12 * page.height) top = Math.max(top, line.bottom + 4);
    if (line.top > 0.88 * page.height) bottom = Math.min(bottom, line.top - 4);
  }
  return { top, bottom };
}

/** Every content line of a document in reading order, with each page's band. */
export function documentLines(pages: PageText[]): { lines: Line[]; bands: ContentBand[] } {
  const bands: ContentBand[] = [];
  const lines: Line[] = [];
  pages.forEach((page, index) => {
    const all = pageLines(page, index + 1);
    const band = contentBand(page, all);
    bands.push(band);
    // A lone mark bracket (alone, or ending the last answer line) at the foot of a full page can sit lower than the footer's top edge (Computer Science answer lines
    // run to the bottom); it is never page furniture, so it stays.
    const lowMark = (line: Line) => /^[.…\s]*\[\d{1,2}\]$/.test(line.text) && line.top >= band.top && line.top < 0.965 * page.height;
    for (const line of all) if ((line.top >= band.top - 2 && line.bottom <= band.bottom + 2) || lowMark(line)) lines.push(line);
  });
  return { lines, bands };
}
