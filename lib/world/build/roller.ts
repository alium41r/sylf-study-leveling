/** The paint roller: one click changes the whole joined face of a block, up to a limit, as a plan priced before it happens. */
import { AIR, BLOCKS } from "../blocks";
import type { BuildUi, CellChange } from "../contracts";
import { aimedCell, anchorCells, finish, inCells, indexIn, isTerrain, REASONS, refuse, within, type Aim, type Plan, type ToolContext } from "./tools";

export const ROLLER_CELLS = 400;

export function rollerPlan(ctx: ToolContext, aim: Aim, ui: BuildUi): Plan {
  const { grid } = ctx;
  const label = "Roll paint";
  if (!BLOCKS[ui.block]?.resource) return refuse(label, REASONS.nothing);
  const start = aimedCell(grid, aim);
  if (!within(grid, start.x, start.y, start.z)) return refuse(label, REASONS.outside);
  const block = grid.data[indexIn(grid, start.x, start.y, start.z)];
  if (block === AIR || block === ui.block || isTerrain(block) !== isTerrain(ui.block)) return refuse(label, REASONS.nothing);

  const n = [aim.normal.x, aim.normal.y, aim.normal.z];
  const axis = [0, 1, 2].reduce((best, a) => (Math.abs(n[a]) > Math.abs(n[best]) ? a : best), 1);
  const out = n[axis] < 0 ? -1 : 1;
  const [u, v] = [0, 1, 2].filter((a) => a !== axis);
  const sides = [grid.nx, grid.ny, grid.nz];
  const cellOf = (c: readonly number[]): number => indexIn(grid, c[0], c[1], c[2]);
  /** Part of the face: the same block, with nothing in front of it. */
  const faces = (c: readonly number[]): boolean => {
    if (c.some((value, a) => value < 0 || value >= sides[a]) || grid.data[cellOf(c)] !== block) return false;
    const front = c.map((value, a) => (a === axis ? value + out : value));
    return front[axis] < 0 || front[axis] >= sides[axis] || grid.data[cellOf(front)] === AIR;
  };

  const anchor = anchorCells(grid);
  const changes: CellChange[] = [];
  const queue = [[start.x, start.y, start.z]];
  const seen = new Set([cellOf(queue[0])]);
  // Breadth first, so a face over the limit is painted outwards from where it was touched.
  for (let head = 0; head < queue.length && changes.length < ROLLER_CELLS; head++) {
    const c = queue[head];
    if (!faces(c) || inCells(anchor, c[0], c[1], c[2])) continue;
    changes.push({ i: cellOf(c), from: block, to: ui.block });
    for (const [a, by] of [[u, 1], [u, -1], [v, 1], [v, -1]]) {
      const next = c.map((value, k) => (k === a ? value + by : value));
      if (next[a] < 0 || next[a] >= sides[a]) continue;
      const i = cellOf(next);
      if (!seen.has(i)) {
        seen.add(i);
        queue.push(next);
      }
    }
  }
  return finish(ctx, label, { changes });
}
