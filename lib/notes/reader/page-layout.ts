// How a paged document (a PDF, a handwritten notebook) is laid out and zoomed: pages one under another, the page under the upper third
// of the view, and where a pinch lands so letting go moves nothing. Pure maths shared by the web's Resources reader and Sylf Native,
// which reaches it through @sylf/shared. Moved here from native/apps/sylf/src/spaces/workspace/notes/pages/.

import type { Point } from "./ink-scene";

export const MIN_ZOOM = 0.5, MAX_ZOOM = 3;
export interface Box { top: number; left: number; width: number; height: number }
/** A paged document laid out: where each page is, and the size of what scrolls. */
export interface Stack { rows: Box[]; width: number; height: number }
export interface Transform { scale: number; x: number; y: number }
export const IDENTITY: Transform = { scale: 1, x: 0, y: 0 };

/** Pages one under another, `gap` apart and around, centred when narrower than the view: the one rule a document renders with and a pinch predicts with. */
export function stackPages(sizes: readonly { width: number; height: number }[], scale: number, view: number, gap: number): Stack {
  const width = Math.max(view, Math.max(1, ...sizes.map((size) => size.width)) * scale + gap * 2);
  let top = gap;
  const rows = sizes.map((size) => {
    const row = { top, left: (width - size.width * scale) / 2, width: size.width * scale, height: size.height * scale };
    top += row.height + gap;
    return row;
  });
  return { rows, width, height: top };
}

export const clampZoom = (zoom: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export function clampPageScroll(offset: Point, content: { width: number; height: number }, view: { width: number; height: number }): Point {
  return { x: clamp(offset.x, 0, content.width - view.width), y: clamp(offset.y, 0, content.height - view.height) };
}

/**
 * Where a pinch leaves the view. The page point that was under `start` (a point of the view, with the content scrolled to `offset`)
 * goes under `point` in the `after` layout, as far as that layout can scroll. `transform` shows the `before` layout on screen exactly
 * so, which is what makes letting go move nothing: at the top of a note, or with pages narrower than the view, the page stays where the
 * layout will keep it rather than following the fingers and jumping back.
 */
export function pinchTarget(before: Stack, after: Stack, view: { width: number; height: number }, offset: Point, start: Point, point: Point): { scroll: Point; transform: Transform } {
  const at = { x: offset.x + start.x, y: offset.y + start.y };
  // The page under the fingers, or the one below the gap they are in: places on a page scale with it, the gaps between pages do not.
  const found = before.rows.findIndex((row) => at.y < row.top + row.height);
  const index = found < 0 ? before.rows.length - 1 : found;
  const from = before.rows[index], to = after.rows[index];
  const there = from && to ? { x: to.left + ((at.x - from.left) / from.width) * to.width, y: to.top + ((at.y - from.top) / from.height) * to.height } : at;
  const scroll = clampPageScroll({ x: there.x - point.x, y: there.y - point.y }, after, view);
  const scale = from && to ? to.width / from.width : 1;
  return { scroll, transform: { scale, x: there.x - scroll.x - scale * start.x, y: there.y - scroll.y - scale * start.y } };
}

/** The first page under the upper third of the view, including when scrolling into the pull area below the last page. */
export function pageAt(rows: readonly Box[], scrollY: number, viewHeight: number) {
  const index = rows.findIndex((row) => row.top + row.height > scrollY + viewHeight / 3);
  return index < 0 ? Math.max(0, rows.length - 1) : index;
}

/** Put the selected page at the top, or as close as the document can scroll. */
export function pageOffset(row: Box, gap: number, contentHeight: number, viewHeight: number) {
  return Math.max(0, Math.min(row.top - gap, contentHeight - viewHeight));
}

// ── Virtualisation ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** How far a surface reaches past the view, in pixels, and the grid its edges snap to, so small scrolls keep the same surface. */
export const SLICE_SNAP = 96, SLICE_MARGIN = 160;

/**
 * Whether a page is near enough to the view to be drawn: one view above it and two below, and while a pinch can zoom out (`reach`,
 * in views) as much more as shrinking can bring in. Pages outside it are cheap placeholders.
 */
export function nearView(row: Box, scrollY: number, viewHeight: number, reach = 0) {
  return row.top + row.height > scrollY - viewHeight * (1 + reach) && row.top < scrollY + viewHeight * (2 + reach);
}

/**
 * The part of a page a writing surface covers, in the page's pixels: what is on screen plus `margin` around it, snapped to `snap`
 * and cut to the page. A long document or a deep zoom therefore costs what one screen costs. Empty when the page is off screen.
 */
export function pageSlice(row: Box, scroll: Point, view: { width: number; height: number }, reach: { x: number; y: number } = { x: SLICE_MARGIN, y: SLICE_MARGIN }, snap = SLICE_SNAP) {
  const x0 = Math.max(0, Math.floor((scroll.x - row.left - reach.x) / snap) * snap), y0 = Math.max(0, Math.floor((scroll.y - row.top - reach.y) / snap) * snap);
  const x1 = Math.min(row.width, Math.ceil((scroll.x + view.width - row.left + reach.x) / snap) * snap), y1 = Math.min(row.height, Math.ceil((scroll.y + view.height - row.top + reach.y) / snap) * snap);
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

/** The zoom that fits the widest page to the view, less its margins, and never wider than `maxWidth` pixels of page. */
export function fitScale(sizes: readonly { width: number }[], viewWidth: number, gap: number, maxWidth = Infinity) {
  const widest = Math.max(1, ...sizes.map((size) => size.width));
  return viewWidth ? Math.max(1, Math.min(viewWidth - gap * 2, maxWidth)) / widest : 0.5;
}
