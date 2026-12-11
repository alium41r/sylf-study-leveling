// Tidies the question finder's crops using each page's picture, so every crop on a worksheet starts and ends cleanly:
//
// - Mark-scheme crops snap to the table's own ruled lines, top and bottom, and take the table's full width with its outer
//   borders, so a row block reads as a complete piece of table instead of one cut off mid-row. A crop left with nothing between
//   its lines (the foot of a repeated header) is dropped.
// - Any crop whose edge runs through ink (the foot of the barcode printed above a question paper's content) moves to the
//   nearest clear row, so no stray line is left at its edge.
//
// Pure: it works on an ink map of the page (one byte per pixel: 2 dark, 1 faint, 0 paper), which the ingest script renders.
// Ruled lines are found from dark pixels only; an edge counts as clear only where there is no faint ink either, so not even the
// soft fringe of a printed mark is left at a crop's edge.
// Regions use the finder's space: the page viewport at scale 1, top-left origin.
import type { Region } from "./types";

export interface InkMap {
  width: number;
  height: number;
  /** Pixels per page unit. */
  scale: number;
  /** 2 dark, 1 faint, 0 paper. */
  ink: Uint8Array;
}

export interface Rule {
  /** Centre of the line. */
  y: number;
  thickness: number;
  x0: number;
  x1: number;
}

/** Horizontal ruled lines: rows with a near-continuous dark run across at least `minShare` of the page. Merged by thickness. */
export function horizontalRules(map: InkMap, minShare = 0.3): Rule[] {
  const rules: Rule[] = [];
  const need = map.width * minShare;
  let open: { top: number; bottom: number; x0: number; x1: number } | null = null;
  const close = () => {
    if (open) rules.push({ y: (open.top + open.bottom + 1) / 2 / map.scale, thickness: (open.bottom - open.top + 1) / map.scale, x0: open.x0 / map.scale, x1: (open.x1 + 1) / map.scale });
    open = null;
  };
  for (let y = 0; y < map.height; y++) {
    let run = 0, gap = 0, start = 0, best = 0, bestStart = 0;
    const row = y * map.width;
    for (let x = 0; x < map.width; x++) {
      if (map.ink[row + x] >= 2) {
        if (run === 0) start = x;
        run += 1 + gap;
        gap = 0;
        if (run > best) { best = run; bestStart = start; }
      } else if (run && gap < 2) gap += 1;
      else { run = 0; gap = 0; }
    }
    if (best >= need) {
      if (open && y - open.bottom <= 1) { open.bottom = y; open.x0 = Math.min(open.x0, bestStart); open.x1 = Math.max(open.x1, bestStart + best - 1); }
      else { close(); open = { top: y, bottom: y, x0: bestStart, x1: bestStart + best - 1 }; }
    } else if (open && y - open.bottom > 1) close();
  }
  close();
  return rules;
}

/** True when no pixel of the row at y, between x0 and x1, has any ink. */
function clearRow(map: InkMap, y: number, x0: number, x1: number): boolean {
  const py = Math.round(y * map.scale);
  if (py < 0 || py >= map.height) return true;
  const a = Math.max(0, Math.floor(x0 * map.scale));
  const b = Math.min(map.width, Math.ceil(x1 * map.scale));
  for (let x = a; x < b; x++) if (map.ink[py * map.width + x]) return false;
  return true;
}

const STEP = 0.5;

/**
 * Moves an edge that runs through ink to the nearest clear row inside the crop, at most `maxShift` units in. An edge already on
 * clear paper, or one that would have to move further (ink that really belongs to the question), is left alone.
 */
export function clearEdges(region: Region, map: InkMap, maxShift = 8): Region {
  const x0 = region.x, x1 = region.x + region.width;
  let top = region.y, bottom = region.y + region.height;
  // Half a unit of margin past the first clear row, so the fringe of the mark cut off cannot show at the edge.
  if (!clearRow(map, top, x0, x1)) {
    for (let y = top + STEP; y <= top + maxShift; y += STEP) if (clearRow(map, y, x0, x1)) { top = y + STEP; break; }
  }
  if (!clearRow(map, bottom, x0, x1)) {
    for (let y = bottom - STEP; y >= bottom - maxShift; y -= STEP) if (clearRow(map, y, x0, x1)) { bottom = y - STEP; break; }
  }
  if (bottom - top < 6) return region;
  return { ...region, y: round(top), height: round(bottom - top) };
}

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Snaps a mark-scheme crop to the table lines around it: its top to the nearest rule at or just above it, its bottom to the
 * nearest rule at or just below it, its sides to the table's outer borders. Returns null when the two rules are the same line
 * (nothing of the table lies between them), and the crop unchanged when the page has no table lines near it.
 */
export function snapToTable(region: Region, rules: readonly Rule[]): Region | null {
  if (!rules.length) return region;
  const top = region.y, bottom = region.y + region.height;
  const above = rules.filter((r) => r.y >= top - 12 && r.y <= top + 8).sort((a, b) => b.y - a.y)[0];
  const below = rules.filter((r) => r.y >= bottom - 8 && r.y <= bottom + 14).sort((a, b) => a.y - b.y)[0];
  if (above && below && below.y - above.y < 10) return null;
  const left = Math.min(...rules.map((r) => r.x0));
  const right = Math.max(...rules.map((r) => r.x1));
  // Just past each line's own thickness: the whole line shows, the next row's column lines do not.
  const y0 = above ? above.y - above.thickness / 2 - 0.3 : top;
  const y1 = below ? below.y + below.thickness / 2 + 0.3 : bottom;
  // Only widen to the table when the crop already sits inside it; a page whose lines are something else keeps its crop.
  const inside = left <= region.x + 30 && right >= region.x + region.width - 30;
  const x0 = inside ? left - 1.5 : region.x;
  const x1 = inside ? right + 1.5 : region.x + region.width;
  return { page: region.page, x: round(x0), y: round(y0), width: round(x1 - x0), height: round(y1 - y0) };
}

/** Mark-scheme crops: snapped to the table, then any cut ink cleared; empty pieces dropped. */
const rulesCache = new WeakMap<InkMap, Rule[]>();
const rulesOf = (map: InkMap) => {
  if (!rulesCache.has(map)) rulesCache.set(map, horizontalRules(map));
  return rulesCache.get(map)!;
};

export function refineSchemeRegions(regions: readonly Region[], inkFor: (page: number) => InkMap | null): Region[] {
  const out: Region[] = [];
  for (const region of regions) {
    const map = inkFor(region.page);
    if (!map) { out.push(region); continue; }
    const snapped = snapToTable(region, rulesOf(map));
    if (snapped) out.push(snapped);
  }
  return out;
}

/** Question-paper crops: only edges cut through ink move. */
export function refineQuestionRegions(regions: readonly Region[], inkFor: (page: number) => InkMap | null): Region[] {
  return regions.map((region) => {
    const map = inkFor(region.page);
    return map ? clearEdges(region, map) : region;
  });
}
