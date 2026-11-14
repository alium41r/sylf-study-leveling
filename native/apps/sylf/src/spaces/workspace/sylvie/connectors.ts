// How a line runs from one card to the next: only across and down, like a branch, never a diagonal. Cards side by side are joined at
// their title bars, with one step down or up halfway between them when they do not line up; a card below another (the next turn) is
// joined from the bottom of the first, down its left side. The result is a list of straight runs in world points, each with the way
// the line flows along it, so the dots can slide from the first card towards the second.
import type { Rect } from "@sylf/spaces";

export interface Run {
  x: number;
  y: number;
  length: number;
  vertical: boolean;
  /** The line flows towards smaller x (or y) along this run. */
  backwards: boolean;
}
interface Point { x: number; y: number }

/** Where a line meets a card's title bar, and how far in from a card's left edge a line leaves its bottom. */
export const BAR_Y = 20;
export const TRUNK_X = 28;

function runs(points: Point[]): Run[] {
  const list: Run[] = [];
  for (let at = 1; at < points.length; at++) {
    const a = points[at - 1]!;
    const b = points[at]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    if (Math.abs(dy) < 0.5) list.push({ x: Math.min(a.x, b.x), y: a.y, length: Math.abs(dx), vertical: false, backwards: dx < 0 });
    else list.push({ x: a.x, y: Math.min(a.y, b.y), length: Math.abs(dy), vertical: true, backwards: dy < 0 });
  }
  return list;
}

export function routeConnector(from: Rect, to: Rect): Run[] {
  const right = to.x >= from.x + from.width;
  const left = to.x + to.width <= from.x;
  if (right || left) {
    const a = { x: right ? from.x + from.width : from.x, y: from.y + BAR_Y };
    const b = { x: right ? to.x : to.x + to.width, y: to.y + BAR_Y };
    if (a.y === b.y) return runs([a, b]);
    const middle = Math.round((a.x + b.x) / 2);
    return runs([a, { x: middle, y: a.y }, { x: middle, y: b.y }, b]);
  }
  const down = to.y >= from.y;
  const a = { x: from.x + TRUNK_X, y: down ? from.y + from.height : from.y };
  const b = { x: to.x + TRUNK_X, y: down ? to.y : to.y + to.height };
  if (a.x === b.x) return runs([a, b]);
  const middle = Math.round((a.y + b.y) / 2);
  return runs([a, { x: a.x, y: middle }, { x: b.x, y: middle }, b]);
}
