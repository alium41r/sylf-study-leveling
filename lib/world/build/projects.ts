/** Blueprints being built step by step. A project stays translucent until its cells are on the island. */
import { AIR } from "../blocks";
import { HOME, type Blueprint, type BlueprintProject, type CellChange, type PlacedProp, type Rot, type SavedBlueprint } from "../contracts";
import { DOC_LIMITS } from "../doc";
import { getBlueprint } from "../gen/blueprints";
import { PROP_DEFS } from "../props";
import { decodeCells } from "../voxel/codec";
import { rotateCells } from "../voxel/stamp";
import { turnPoint } from "./selection";
import { anchorCells, boundsOf, boxesMeet, buries, finish, inCells, indexIn, isTerrain, nextPropId, propBox, propProblem, REASONS, refuse, type Aim, type Box, type Plan, type ToolContext } from "./tools";

/** A player's design, cut into layers about a metre high so it goes up from the ground. */
function splitIntoSteps(saved: SavedBlueprint): Blueprint {
  const { id, name, nx, ny, nz } = saved;
  const data = decodeCells(saved.cells, nx * ny * nz);
  const band = Math.max(4, Math.ceil(ny / 8));
  const step = new Uint8Array(data.length);
  const used: number[] = [];
  for (let y = 0; y < ny; y++) {
    const from = y * nx * nz;
    const layer = Math.floor(y / band);
    if (!data.subarray(from, from + nx * nz).some((block) => block !== AIR)) continue;
    if (used[used.length - 1] !== layer) used.push(layer);
    step.fill(used.length - 1, from, from + nx * nz);
  }
  const steps = used.map((_, n) => (n === 0 ? "Base" : n === used.length - 1 ? "Top" : `Layer ${n + 1}`));
  return { id, name, summary: "Your own design", nx, ny, nz, data, step, steps: steps.length ? steps : ["Objects"], props: saved.props };
}

export function findDesign(id: string, saved: readonly SavedBlueprint[]): Blueprint | null {
  const own = saved.find((entry) => entry.id === id);
  return own ? splitIntoSteps(own) : getBlueprint(id);
}

/** A design turned to face the way it was placed. Object positions stay relative to the minimum corner. */
export function turnDesign(design: Blueprint, rot: Rot): Blueprint {
  if (!rot) return design;
  const cells = rotateCells(design.nx, design.ny, design.nz, design.data, rot);
  const steps = rotateCells(design.nx, design.ny, design.nz, design.step, rot);
  const props = design.props.map((prop) => ({ ...prop, ...turnPoint(prop.x, prop.z, design.nx * HOME.cell, design.nz * HOME.cell, rot), rot: ((prop.rot + rot) % 4) as Rot }));
  return { ...design, nx: cells.nx, nz: cells.nz, data: cells.data, step: steps.data, props };
}

/** The project's design as it stands on the island. */
export function placedDesign(project: BlueprintProject, saved: readonly SavedBlueprint[]): Blueprint | null {
  const design = findDesign(project.blueprint, saved);
  return design && turnDesign(design, project.rot);
}

export function projectBox(ctx: ToolContext, project: BlueprintProject, design: Blueprint): Box {
  const { origin, cell } = ctx.grid;
  const x0 = origin.x + project.cx * cell;
  const y0 = origin.y + project.cy * cell;
  const z0 = origin.z + project.cz * cell;
  return { x0, y0, z0, x1: x0 + design.nx * cell, y1: y0 + design.ny * cell, z1: z0 + design.nz * cell };
}

/** Where a design would stand if put down here, centred on the point and sitting on it. */
export function placeProject(ctx: ToolContext, aim: Aim, blueprint: string, saved: readonly SavedBlueprint[], rot: Rot, snap: number, projects: readonly BlueprintProject[]): { plan: Plan; project: BlueprintProject | null; design: Blueprint | null } {
  const { grid } = ctx;
  const label = "Place blueprint";
  const flat = findDesign(blueprint, saved);
  if (!flat) return { plan: refuse(label, "That design is gone"), project: null, design: null };
  const design = turnDesign(flat, rot);
  const step = Math.max(1, Math.round(snap / grid.cell));
  const at = (point: number, origin: number, side: number): number => Math.round(((point - origin) / grid.cell - side / 2) / step) * step;
  let n = 1;
  while (projects.some((entry) => entry.id === `job${n}`)) n++;
  const project: BlueprintProject = { id: `job${n}`, blueprint, cx: at(aim.point.x, grid.origin.x, design.nx), cy: Math.round((aim.point.y - grid.origin.y) / grid.cell), cz: at(aim.point.z, grid.origin.z, design.nz), rot, done: [] };
  const box = projectBox(ctx, project, design);
  const no = (reason: string) => ({ plan: refuse(label, reason, box), project: null, design });
  if (projects.length >= DOC_LIMITS.projects) return no("Finish or cancel a project first");
  const { cx, cy, cz } = project;
  const anchor = anchorCells(grid);
  if (cx < anchor.x1 && cx + design.nx > anchor.x0 && cy < anchor.y1 && cy + design.ny > anchor.y0 && cz < anchor.z1 && cz + design.nz > anchor.z0) return no(REASONS.anchor);
  if (cx < 0 || cy < 0 || cz < 0 || cx + design.nx > grid.nx || cy + design.ny > grid.ny || cz + design.nz > grid.nz) return no(REASONS.outside);
  for (let y = 0; y < design.ny; y++)
    for (let z = 0; z < design.nz; z++)
      for (let x = 0; x < design.nx; x++) {
        const want = design.data[x + design.nx * (z + design.nz * y)];
        if (want === AIR) continue;
        const now = grid.data[indexIn(grid, cx + x, cy + y, cz + z)];
        if (now !== AIR && now !== want && !isTerrain(now)) return no(REASONS.taken);
      }
  for (const prop of ctx.props.values()) if (PROP_DEFS[prop.kind].solid && boxesMeet(box, propBox(prop))) return no(REASONS.taken);
  const plan: Plan = { label, changes: [], add: [], remove: [], clear: [], box, ok: true, reason: null, cost: {} };
  return { plan, project, design };
}

export interface Remaining {
  /** Per step: the cells still to be written. */
  changes: CellChange[][];
  /** Objects not yet standing. They go up with the last step. */
  props: PlacedProp[];
  total: number;
  built: number;
}

/**
 * What a project still lacks. A cell counts as built when it holds the design's block, or when the player has since put
 * something of their own there: a project never overwrites what was built by hand.
 */
export function remaining(ctx: ToolContext, project: BlueprintProject, design: Blueprint): Remaining {
  const { grid } = ctx;
  const changes: CellChange[][] = design.steps.map(() => []);
  const anchor = anchorCells(grid);
  let total = design.props.length;
  let built = 0;
  for (let y = 0; y < design.ny; y++)
    for (let z = 0; z < design.nz; z++)
      for (let x = 0; x < design.nx; x++) {
        const c = x + design.nx * (z + design.nz * y);
        const to = design.data[c];
        if (to === AIR) continue;
        total++;
        const gx = project.cx + x;
        const gy = project.cy + y;
        const gz = project.cz + z;
        const i = indexIn(grid, gx, gy, gz);
        const from = gx < grid.nx && gy < grid.ny && gz < grid.nz && !inCells(anchor, gx, gy, gz) ? grid.data[i] : to;
        if (from === to || (from !== AIR && !isTerrain(from))) built++;
        else changes[Math.min(design.steps.length - 1, design.step[c])].push({ i, from, to });
      }

  const corner = { x: grid.origin.x + project.cx * grid.cell, y: grid.origin.y + project.cy * grid.cell, z: grid.origin.z + project.cz * grid.cell };
  const nextId = nextPropId(ctx.props, ctx.scenery);
  const taken = new Set<string>();
  const props: PlacedProp[] = [];
  for (const prop of design.props) {
    const x = corner.x + prop.x;
    const y = corner.y + prop.y;
    const z = corner.z + prop.z;
    let there = false;
    for (const other of ctx.props.values()) if (other.kind === prop.kind && Math.hypot(other.x - x, other.y - y, other.z - z) < 0.2) there = true;
    if (there) {
      built++;
      continue;
    }
    let id = nextId();
    while (taken.has(id)) id = `p${Number(id.slice(1)) + 1}`;
    taken.add(id);
    props.push({ id, kind: prop.kind, x, y, z, rot: prop.rot });
  }
  return { changes, props, total, built };
}

const stepOpen = (left: Remaining, step: number): boolean => left.changes[step].length > 0 || (step === left.changes.length - 1 && left.props.length > 0);

/** The first step still to build, or null when the whole design stands. */
export function nextStep(project: BlueprintProject, left: Remaining): number | null {
  for (let step = 0; step < left.changes.length; step++) if (!project.done.includes(step) && stepOpen(left, step)) return step;
  return null;
}

export const percentBuilt = (left: Remaining): number => (left.total ? Math.floor((left.built / left.total) * 100) : 100);

/**
 * Builds the next step, or every step left. The returned projects list has the project moved on, or gone once nothing is
 * left to do.
 */
export function buildPlan(ctx: ToolContext, projects: readonly BlueprintProject[], id: string, saved: readonly SavedBlueprint[], all: boolean): { plan: Plan; projects: BlueprintProject[] } {
  const label = all ? "Build blueprint" : "Build step";
  const same = [...projects];
  const project = projects.find((entry) => entry.id === id);
  const design = project && placedDesign(project, saved);
  if (!project || !design) return { plan: refuse(label, REASONS.nothing), projects: same };
  const left = remaining(ctx, project, design);
  const first = nextStep(project, left);
  const steps = first === null ? [] : all ? design.steps.map((_, n) => n).filter((n) => !project.done.includes(n)) : [first];
  const changes = steps.flatMap((n) => left.changes[n]);
  const last = steps.includes(design.steps.length - 1);
  // An object with no room is left out rather than stopping the whole step.
  const add = last ? left.props.filter((prop) => PROP_DEFS[prop.kind].cost && !propProblem(ctx, prop, new Set(), () => AIR)) : [];
  if (buries(ctx, changes)) return { plan: refuse(label, REASONS.taken, boundsOf(ctx.grid, changes)), projects: same };

  const done = [...project.done, ...steps];
  for (let n = 0; n < design.steps.length; n++) if (!done.includes(n) && !stepOpen(left, n)) done.push(n);
  const next = done.length >= design.steps.length ? projects.filter((entry) => entry.id !== id) : projects.map((entry) => (entry.id === id ? { ...entry, done: done.sort((a, b) => a - b) } : entry));
  const plan = changes.length || add.length ? finish(ctx, label, { changes, add }) : { ...refuse(label, REASONS.nothing), ok: true, reason: null };
  return { plan, projects: next };
}
