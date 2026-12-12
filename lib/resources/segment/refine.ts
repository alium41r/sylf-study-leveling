// Tidies the question finder's crops using each page's picture, so every crop on a worksheet starts and ends cleanly:
//
// - Mark-scheme crops snap to the table's own ruled lines, top and bottom, and take the table's full width with its outer
//   borders, so a row block reads as a complete piece of table instead of one cut off mid-row. A crop left with nothing between
//   its lines (the foot of a repeated header) is dropped.
// - Any crop whose edge runs through ink moves to the nearest clear row, in or out: past the foot of the barcode printed above a
//   question paper's content, or out to the top of a superscript or the foot of a fraction the text's line heights miss.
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

/** True when no pixel of the row at y, between x0 and x1, has ink at or above `level` (1: any ink, 2: dark ink only). */
function clearRow(map: InkMap, y: number, x0: number, x1: number, level: 1 | 2 = 1): boolean {
  const py = Math.round(y * map.scale);
  if (py < 0 || py >= map.height) return true;
  const a = Math.max(0, Math.floor(x0 * map.scale));
  const b = Math.min(map.width, Math.ceil(x1 * map.scale));
  for (let x = a; x < b; x++) if (map.ink[py * map.width + x] >= level) return false;
  return true;
}

const STEP = 0.5;

/**
 * Moves an edge that runs through ink to the nearest clear row, at most `maxShift` units either way: inward past the foot of the
 * barcode or a neighbour's descender, outward to take in the rest of a raised superscript or a fraction's denominator, which the
 * text's line heights do not reach. An edge already on clear paper, or one with no clear row near it (ink that really belongs to
 * the question, like a diagram the edge runs through), is left alone.
 *
 * Some copies carry a faint watermark across the whole page, so no row is ever free of faint ink. A cut through dark ink is
 * therefore judged by dark ink, then nudged past the mark's soft fringe where the paper allows; an edge through faint ink alone
 * moves only inward to truly clear paper, as before.
 */
export function clearEdges(region: Region, map: InkMap, maxShift = 8): Region {
  const x0 = region.x, x1 = region.x + region.width;
  const find = (from: number, dir: 1 | -1, level: 1 | 2, limit = maxShift) => {
    for (let d = STEP; d <= limit; d += STEP) if (clearRow(map, from + dir * d, x0, x1, level)) return from + dir * d;
    return null;
  };
  /** `inward` is the direction into the crop: +1 for its top edge, -1 for its bottom. */
  const move = (edge: number, inward: 1 | -1) => {
    if (clearRow(map, edge, x0, x1)) return edge;
    if (clearRow(map, edge, x0, x1, 2)) {
      const clear = find(edge, inward, 1);
      return clear === null ? edge : clear + inward * STEP;
    }
    const inside = find(edge, inward, 2), outside = find(edge, -inward as 1 | -1, 2);
    if (inside === null && outside === null) return edge;
    const goIn = outside === null || (inside !== null && Math.abs(inside - edge) <= Math.abs(outside - edge));
    const row = goIn ? inside! : outside!, dir = (goIn ? inward : -inward) as 1 | -1;
    // Half a unit past the first clear row (and past the fringe, when the paper is truly clear just beyond), so nothing of the
    // mark shows at the edge.
    const paper = clearRow(map, row, x0, x1) ? row : find(row, dir, 1, 2) ?? row;
    return paper + dir * STEP;
  };
  const top = move(region.y, 1);
  const bottom = move(region.y + region.height, -1);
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

/**
 * Where one crop ends exactly where another begins on the same page (a question's lead-in and its first part), the shared line can
 * run through a fraction or a brace that neither edge alone can get clear of. Both move together to the nearest row free of dark
 * ink: first downward (up to 14 units), so the lead-in keeps all of its own text, otherwise upward (up to 8). Every copy of a
 * region (a lead-in is listed under each part it introduces) moves alike. Changes the lists in place.
 */
export function splitSharedEdges(lists: Region[][], inkFor: (page: number) => InkMap | null): void {
  const all = lists.flat();
  const moves = new Map<string, number>();
  const key = (page: number, y: number) => `${page}:${round(y)}`;
  for (const a of all) {
    const edge = a.y + a.height;
    if (moves.has(key(a.page, edge))) continue;
    const shared = all.some((b) => b !== a && b.page === a.page && Math.abs(b.y - edge) < 0.15 && b.x < a.x + a.width && a.x < b.x + b.width);
    const map = shared ? inkFor(a.page) : null;
    if (!map || clearRow(map, edge, a.x, a.x + a.width, 2)) continue;
    let to: number | null = null;
    for (let d = STEP; d <= 14 && to === null; d += STEP) if (clearRow(map, edge + d, a.x, a.x + a.width, 2)) to = edge + d;
    for (let d = STEP; d <= 8 && to === null; d += STEP) if (clearRow(map, edge - d, a.x, a.x + a.width, 2)) to = edge - d;
    if (to !== null) moves.set(key(a.page, edge), round(to));
  }
  if (!moves.size) return;
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const top = moves.get(key(r.page, r.y)), bottom = moves.get(key(r.page, r.y + r.height));
      if (top === undefined && bottom === undefined) continue;
      const y0 = top ?? r.y, y1 = bottom ?? r.y + r.height;
      if (y1 - y0 >= 6) list[i] = { ...r, y: round(y0), height: round(y1 - y0) };
    }
  }
}

/** Question-paper crops: only edges cut through ink move. */
export function refineQuestionRegions(regions: readonly Region[], inkFor: (page: number) => InkMap | null): Region[] {
  return regions.map((region) => {
    const map = inkFor(region.page);
    return map ? clearEdges(region, map) : region;
  });
}
