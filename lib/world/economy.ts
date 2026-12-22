/**
 * What a person can build with. Nothing here is stored: what they have is always the allowance their study has earned minus the
 * bill for what stands on their island, so removing something gives it back and undo can never mint anything.
 *
 * One unit is one half metre block, which is 8 cells of the home grid. You start with enough for a cottage and a garden, each
 * study minute adds 6 earth, 5 timber and 4 stone, every 25 minutes adds 1 lumen, each level adds a small bundle, and each echo
 * you find adds 10 lumen.
 */
import { AIR, BLOCKS, type ResourceId } from "./blocks";
import type { Bag, PropKind, WorldDoc } from "./contracts";
import { ECHOES } from "./gen/echoes";
import { PROP_DEFS } from "./props";
import { forEachRun } from "./voxel/codec";

const RESOURCES: readonly ResourceId[] = ["earth", "timber", "stone", "lumen"];
const CELLS_PER_UNIT = 8;

export const STARTER: Readonly<Bag> = { earth: 2600, timber: 1400, stone: 1200, lumen: 40 };
const PER_MINUTE: Readonly<Bag> = { earth: 6, timber: 5, stone: 4, lumen: 0 };
const MINUTES_PER_LUMEN = 25;
const PER_LEVEL: Readonly<Bag> = { earth: 60, timber: 50, stone: 40, lumen: 2 };
const LUMEN_PER_ECHO = 10;

const emptyBag = (): Bag => ({ earth: 0, timber: 0, stone: 0, lumen: 0 });
const whole = (value: number): number => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

export function allowance(earned: { studyMinutes: number; level: number; echoes: readonly string[] }): Bag {
  const minutes = whole(earned.studyMinutes);
  const levels = Math.max(0, whole(earned.level) - 1);
  const echoes = Math.min(new Set(earned.echoes).size, ECHOES.length);
  const bag = emptyBag();
  for (const id of RESOURCES) bag[id] = STARTER[id] + PER_MINUTE[id] * minutes + PER_LEVEL[id] * levels;
  bag.lumen += Math.floor(minutes / MINUTES_PER_LUMEN) + LUMEN_PER_ECHO * echoes;
  return bag;
}

/** Turns cell counts into units, rounding up once per resource, then adds the objects. */
function price(cells: Bag, props: Iterable<PropKind>): Bag {
  const bag = emptyBag();
  for (const id of RESOURCES) bag[id] = Math.ceil(cells[id] / CELLS_PER_UNIT);
  for (const kind of props) {
    const cost = PROP_DEFS[kind]?.cost;
    if (cost) for (const id of RESOURCES) bag[id] += cost[id] ?? 0;
  }
  return bag;
}

/** The cost of a set of home cells (one block id each, air is free) and of some objects. */
export function costOfCells(blocks: Iterable<number>, props: Iterable<PropKind> = []): Bag {
  const cells = emptyBag();
  for (const block of blocks) {
    const resource = BLOCKS[block]?.resource;
    if (resource) cells[resource]++;
  }
  return price(cells, props);
}

/** Everything standing on an island that was put there by its owner. Natural ground and cleared scenery cost nothing. */
export function bill(doc: Pick<WorldDoc, "edits" | "props">): Bag {
  const cells = emptyBag();
  forEachRun(doc.edits, (_start, length, block) => {
    if (block === AIR) return;
    const resource = BLOCKS[block]?.resource;
    if (resource) cells[resource] += length;
  });
  return price(cells, doc.props.map((prop) => prop.kind));
}

/** What is left. A resource can be negative when a study total has been reset since the island was built. */
export function balance(allow: Bag, spent: Bag): Bag {
  const bag = emptyBag();
  for (const id of RESOURCES) bag[id] = allow[id] - spent[id];
  return bag;
}

/** How much more of each resource `cost` needs than `have` holds. Empty when there is enough. */
export function missing(have: Bag, cost: Partial<Bag>): Partial<Bag> {
  const short: Partial<Bag> = {};
  for (const id of RESOURCES) {
    const gap = (cost[id] ?? 0) - Math.max(0, have[id]);
    if (gap > 0) short[id] = gap;
  }
  return short;
}

export const canAfford = (have: Bag, cost: Partial<Bag>): boolean => Object.keys(missing(have, cost)).length === 0;

/**
 * The rule a save must pass. Each resource may reach the allowance, or stay where it already was, so someone whose study total
 * was reset can always keep or shrink what they built. Empty when the save is allowed.
 */
export function overBudget(allow: Bag, next: Bag, previous: Bag = emptyBag()): Partial<Bag> {
  const over: Partial<Bag> = {};
  for (const id of RESOURCES) {
    const gap = next[id] - Math.max(allow[id], previous[id]);
    if (gap > 0) over[id] = gap;
  }
  return over;
}
