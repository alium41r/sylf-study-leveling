// How a line runs from one card to the next, and which cards are joined (`treeBranches`): only across and down, like a branch, never a diagonal. Cards side by side are joined at
// their title bars, with one step down or up halfway between them when they do not line up; a card below another (the next turn) is
// joined from the bottom of the first, down its left side. The result is a list of straight runs in world points, each with the way
// the line flows along it, so the dots can slide from the first card towards the second.
import type { Rect } from "@/lib/workspace/canvas";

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

/**
 * A number in [0, 1) that is always the same for the same branch and part of it, so a branch's bends are irregular, like a tree's, but
 * never move between one drawing and the next. (FNV-1a over the branch's key.)
 */
export function wobble(seed: string, part: number): number {
  let hash = 2166136261 ^ part;
  for (let index = 0; index < seed.length; index++) { hash ^= seed.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  hash ^= hash >>> 13; hash = Math.imul(hash, 0x5bd1e995); hash ^= hash >>> 15;
  return (hash >>> 0) / 4294967296;
}
/** A long straight run down the left side steps aside once, a few points and back, as a branch does: never across a card. */
const JOG_FROM = 140;
const JOG = { min: 5, max: 11, length: 22 };

/**
 * The runs from one card to another. With a `seed` (the branch's key) the bend between two cards falls somewhere in the middle third of
 * the gap rather than exactly halfway, and a long straight run down the left side has one small step aside: still only across and down
 * (owner, Stage 2), but grown rather than ruled (owner, Stage 6). Without a seed it is the plain route.
 */
export function routeConnector(from: Rect, to: Rect, seed = ""): Run[] {
  const bend = (part: number) => (seed ? 0.35 + 0.3 * wobble(seed, part) : 0.5);
  const right = to.x >= from.x + from.width;
  const left = to.x + to.width <= from.x;
  if (right || left) {
    const a = { x: right ? from.x + from.width : from.x, y: from.y + BAR_Y };
    const b = { x: right ? to.x : to.x + to.width, y: to.y + BAR_Y };
    if (a.y === b.y) return runs([a, b]);
    const middle = Math.round(a.x + (b.x - a.x) * bend(1));
    return runs([a, { x: middle, y: a.y }, { x: middle, y: b.y }, b]);
  }
  const down = to.y >= from.y;
  const a = { x: from.x + TRUNK_X, y: down ? from.y + from.height : from.y };
  const b = { x: to.x + TRUNK_X, y: down ? to.y : to.y + to.height };
  if (a.x === b.x) {
    const length = Math.abs(b.y - a.y);
    if (!seed || length < JOG_FROM) return runs([a, b]);
    const sign = down ? 1 : -1;
    const at = Math.round(a.y + sign * length * (0.3 + 0.4 * wobble(seed, 2)));
    const aside = Math.round((JOG.min + (JOG.max - JOG.min) * wobble(seed, 3)) * (wobble(seed, 4) < 0.5 ? -1 : 1));
    const back = at + sign * JOG.length;
    return runs([a, { x: a.x, y: at }, { x: a.x + aside, y: at }, { x: a.x + aside, y: back }, { x: a.x, y: back }, b]);
  }
  const middle = Math.round(a.y + (b.y - a.y) * bend(5));
  return runs([a, { x: a.x, y: middle }, { x: b.x, y: middle }, b]);
}

/** How much a branch carries: the trunk (from turn to turn, and from a question to her answer), a branch, or a twig (to a step's pages). */
export type BranchWeight = "trunk" | "branch" | "twig";
export interface BranchCard {
  key: string; kind: string; after?: string; rect: Rect; provisional?: boolean;
  /** The window she wrote it for. */
  nearWindow?: string;
  /** The branch she put it in (its key). */
  branch?: { key: string };
}
/** `seed` shapes the line's bends (`routeConnector`); lines that share one run together, as a turn's branches do from its question. */
export interface Branch { from: Rect; to: Rect; key: string; seed: string; active: boolean; weight: BranchWeight }

const GRID = 28;
const sharesColumn = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width;
/** How far apart two cards are, edge to edge (0 when they touch or overlap). */
const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width)), Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height)));

/**
 * How a conversation's cards are joined, as a tree. Each turn grows from its question: her steps hang from it one under another, each
 * step's pages branch off that step, and her reply grows from it across: her answer from the question, and each card she wrote from the
 * card it follows on from on the canvas (the one before it on its line, the one above it when it wrapped to a new line, or else the
 * earlier card nearest to it); a card she wrote for an open window grows from that window. Her question
 * and a change she proposes are cards of her reply. Turns join down the trunk, from the foot of one turn's column to the next question,
 * while they share a column. Before Stage 6 her cards were joined in order of their left edges, so one that wrapped under her steps was
 * joined straight from the student's question, across the canvas (owner: "all coming out of the original prompt").
 */
export function treeBranches(rows: readonly (readonly BranchCard[])[], working: boolean, reach = GRID * 8, windows: Readonly<Record<string, Rect>> = {}): Branch[] {
  const list: Branch[] = [];
  const link = (from: BranchCard, to: BranchCard, active: boolean, weight: BranchWeight, seed?: string) => list.push({ from: from.rect, to: to.rect, key: `${from.key}>${to.key}`, seed: seed ?? `${from.key}>${to.key}`, active, weight });
  const roots: (BranchCard | undefined)[] = [];
  const feet: (BranchCard | undefined)[] = [];
  rows.forEach((row, index) => {
    const active = working && index === rows.length - 1;
    const settled = row.filter((card) => !card.provisional);
    const root = settled.find((card) => card.kind === "question");
    const steps = settled.filter((card) => card.kind === "step").sort((a, b) => a.rect.y - b.rect.y);
    // Her steps, one under another, from the question.
    let foot = root;
    for (const step of steps) { if (foot) link(foot, step, active, foot === root ? "branch" : "trunk"); foot = step; }
    // Each step's pages, from their step.
    for (const card of settled) { const owner = card.after ? settled.find((other) => other.key === card.after) : undefined; if (owner) link(owner, card, active, "twig"); }
    // Her reply, in the order she wrote it, each card from the card it follows on from.
    const all = settled.filter((card) => card !== root && card.kind !== "step" && !card.after);
    // A card she wrote for an open window, placed beside it, grows from that window rather than across the canvas from her answer.
    const besideWindow = (card: BranchCard) => (card.nearWindow ? windows[card.nearWindow] : undefined);
    // Her branches (Stage 6): each grows from the question, all of them down one shared line beside it, and each card of a branch from the
    // card before it in that branch, so the branches read as limbs of one tree in her order.
    const lastInBranch = new Map<string, BranchCard>();
    for (const card of all) {
      if (!card.branch || besideWindow(card)) continue;
      const previous = lastInBranch.get(card.branch.key);
      if (previous) link(previous, card, active, "twig");
      else if (root) link(root, card, active, "branch", `${root.key}>branches`);
      lastInBranch.set(card.branch.key, card);
    }
    const reply = all.filter((card) => !card.branch || besideWindow(card));
    reply.forEach((card, at) => {
      const window = besideWindow(card);
      if (window && at > 0) { list.push({ from: window, to: card.rect, key: `window:${card.nearWindow}>${card.key}`, seed: `window:${card.nearWindow}>${card.key}`, active, weight: "twig" }); return; }
      const earlier = reply.slice(0, at);
      const sameLine = earlier.filter((other) => Math.abs(other.rect.y - card.rect.y) < GRID && other.rect.x + other.rect.width <= card.rect.x).sort((a, b) => b.rect.x - a.rect.x)[0];
      const above = earlier.filter((other) => sharesColumn(other.rect, card.rect) && other.rect.y + other.rect.height <= card.rect.y).sort((a, b) => b.rect.y - a.rect.y)[0];
      // Otherwise (a card placed elsewhere, beside a window or past other cards) from the earlier card nearest to it.
      const nearest = [...earlier].sort((a, b) => gap(a.rect, card.rect) - gap(b.rect, card.rect))[0];
      const parent = at === 0 ? root : sameLine ?? above ?? nearest;
      if (parent) link(parent, card, active, parent === root ? "trunk" : "branch");
    });
    roots.push(root ?? settled[0]);
    feet.push(foot ?? root ?? settled[0]);
  });
  // The trunk: a turn joins the turn above it while both are in one column. A turn that starts a new column starts a new tree.
  roots.forEach((root, index) => {
    const above = feet[index - 1];
    const head = roots[index - 1];
    if (root && above && head && root.rect.y > above.rect.y && Math.abs(root.rect.x - head.rect.x) <= reach) link(above, root, working && index === rows.length - 1, "trunk");
  });
  return list;
}
