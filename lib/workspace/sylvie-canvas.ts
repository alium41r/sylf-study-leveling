// Ported from native/packages/spaces/src/workspace/sylvie-canvas.ts.
// Keep the two in step; behaviour changes land in both.
// Sylvie on the Workspace canvas: where her cards sit, and nothing else. What the cards say is the conversation's (it reloads from
// the server), and which window she belongs to is the Workspace's (`presence` in the Sylvie window's tool state). This is the third
// piece: a small record of card positions per conversation, kept on this device under its own Spaces snapshot key, with its own
// parser and caps, so it never grows the Workspace record or a window's 2 KB of tool state.
//
// Placement is pure and testable. Cards flow to the right in rows, one row per question and answer, the next row below the last;
// every new card is snapped to the grid, kept in the world, and moved clear of windows and other cards. A card the student moved
// keeps its place, and a card already placed is never recomputed, so cards never jump as other cards grow.
//
// Since Stage 6 the cards she groups into a branch (`lane`) read as a line of their own under the turn, branches one under another in the
// order she started them, each line in the order she wrote it and kept level and in order as its cards grow. A card still being written may
// grow wider as its content arrives (a table's columns): it is `widened`, and the new width is kept like a place.
import { GRID, WORLD, clamp, intersects, snapToGrid, type Point, type Rect, type Size } from "./canvas";
import type { SpacesStore } from "./store";
import type { WorkspaceState, WorkspaceWindow } from "./windows";

export const SYLVIE_CANVAS_LIMITS = { threads: 3, cards: 120, key: 120 } as const;
/** Space between cards, and between a card and anything else on the canvas. */
export const CARD_GAP = GRID * 2;
export const CARD_SIZE = {
  question: { width: GRID * 11, height: GRID * 4 },
  card: { width: GRID * 15, height: GRID * 6 },
  answer: { width: GRID * 15, height: GRID * 6 },
  /** A step she shows: one line, in a column under the question. */
  step: { width: GRID * 11, height: GRID * 2 },
  /** A question she asks, with its choices. */
  ask: { width: GRID * 13, height: GRID * 5 },
  /** The pages she found and read for a step, to its right. */
  source: { width: GRID * 13, height: GRID * 3 },
  min: GRID * 8,
  max: GRID * 24,
} as const;

export interface CardPlace extends Point {
  width: number;
  /** The student put it there: it is never placed again. */
  moved: boolean;
  /** The student removed it from the canvas. The conversation still has it. */
  hidden: boolean;
}
export interface CanvasThread {
  /** Where the conversation's first row starts. */
  anchor: Point;
  /** By card key (`<messageId>:<cardId>`, or `live:<cardId>` while a reply is arriving), in the order they were placed. */
  cards: Record<string, CardPlace>;
  /** When it was last used, for keeping only the most recent conversations. */
  used: number;
}
export interface SylvieCanvasState {
  version: 1;
  threads: Record<string, CanvasThread>;
  /** The camera follows the card Sylvie is writing. A pan turns it off; the Follow button turns it back on. */
  follow: boolean;
  sequence: number;
}

export const INITIAL_SYLVIE_CANVAS: SylvieCanvasState = { version: 1, threads: {}, follow: true, sequence: 0 };
/** A conversation that has not been given an id by the server yet. */
export const NEW_THREAD = "new";
export const threadKey = (id: number | null) => (id === null ? NEW_THREAD : String(id));

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const KEY = /^[\w:-]{1,120}$/;
const cardWidth = (width: number) => clamp(snapToGrid(width), CARD_SIZE.min, CARD_SIZE.max);
const inWorld = (point: Point, width = CARD_SIZE.min): Point => ({ x: clamp(point.x, 0, WORLD.width - width), y: clamp(point.y, 0, WORLD.height - GRID * 2) });

function parsePlace(raw: unknown): CardPlace | null {
  if (!isRecord(raw) || !finite(raw.x) || !finite(raw.y) || !finite(raw.width)) return null;
  const width = cardWidth(raw.width);
  return { ...inWorld({ x: raw.x, y: raw.y }, width), width, moved: raw.moved === true, hidden: raw.hidden === true };
}

function capCards(cards: Record<string, CardPlace>): Record<string, CardPlace> {
  const keys = Object.keys(cards);
  if (keys.length <= SYLVIE_CANVAS_LIMITS.cards) return cards;
  // The oldest go first: they belong to the earliest replies, which the canvas no longer shows.
  return Object.fromEntries(keys.slice(keys.length - SYLVIE_CANVAS_LIMITS.cards).map((key) => [key, cards[key]!]));
}

function capThreads(threads: Record<string, CanvasThread>): Record<string, CanvasThread> {
  const entries = Object.entries(threads);
  if (entries.length <= SYLVIE_CANVAS_LIMITS.threads) return threads;
  return Object.fromEntries(entries.sort((a, b) => b[1].used - a[1].used).slice(0, SYLVIE_CANVAS_LIMITS.threads));
}

/** Reads a stored record. Anything malformed is dropped, never trusted: a bad record must not stop Workspace from opening. */
export function parseSylvieCanvas(raw: unknown): SylvieCanvasState {
  if (!isRecord(raw) || raw.version !== 1) return INITIAL_SYLVIE_CANVAS;
  const threads: Record<string, CanvasThread> = {};
  if (isRecord(raw.threads)) {
    for (const [key, value] of Object.entries(raw.threads)) {
      if (!KEY.test(key) || !isRecord(value) || !isRecord(value.anchor) || !finite(value.anchor.x) || !finite(value.anchor.y)) continue;
      const cards: Record<string, CardPlace> = {};
      if (isRecord(value.cards)) for (const [cardKey, place] of Object.entries(value.cards)) { const parsed = KEY.test(cardKey) ? parsePlace(place) : null; if (parsed) cards[cardKey] = parsed; }
      threads[key] = { anchor: inWorld({ x: value.anchor.x, y: value.anchor.y }), cards: capCards(cards), used: finite(value.used) ? value.used : 0 };
    }
  }
  return { version: 1, threads: capThreads(threads), follow: raw.follow !== false, sequence: finite(raw.sequence) ? raw.sequence : 0 };
}

/** The conversation's record, made with its anchor if it has none, and marked as just used. */
export function ensureThread(state: SylvieCanvasState, key: string, anchor: Point): SylvieCanvasState {
  const sequence = state.sequence + 1;
  const existing = state.threads[key];
  const thread: CanvasThread = existing ? { ...existing, used: sequence } : { anchor: inWorld({ x: snapToGrid(anchor.x), y: snapToGrid(anchor.y) }), cards: {}, used: sequence };
  return { ...state, sequence, threads: capThreads({ ...state.threads, [key]: thread }) };
}

/** Keeps places for cards that have none. A card already placed keeps its place. */
export function placeCards(state: SylvieCanvasState, key: string, places: Record<string, Rect>): SylvieCanvasState {
  const thread = state.threads[key];
  if (!thread) return state;
  const added = Object.entries(places).filter(([cardKey]) => !thread.cards[cardKey] && KEY.test(cardKey));
  if (!added.length) return state;
  const cards = { ...thread.cards };
  for (const [cardKey, rect] of added) cards[cardKey] = { ...inWorld({ x: snapToGrid(rect.x), y: snapToGrid(rect.y) }, rect.width), width: cardWidth(rect.width), moved: false, hidden: false };
  return { ...state, threads: { ...state.threads, [key]: { ...thread, cards: capCards(cards) } } };
}

/** Cards still being written that grew wider with their content keep the wider width. Only ever wider, and never a card the student moved. */
export function widenCards(state: SylvieCanvasState, key: string, widths: Record<string, number>): SylvieCanvasState {
  const thread = state.threads[key];
  if (!thread) return state;
  const changes = Object.entries(widths).filter(([cardKey, width]) => { const card = thread.cards[cardKey]; return card && !card.moved && cardWidth(width) > card.width; });
  if (!changes.length) return state;
  const cards = { ...thread.cards };
  for (const [cardKey, width] of changes) { const card = cards[cardKey]!; const next = cardWidth(width); cards[cardKey] = { ...card, ...inWorld(card, next), width: next }; }
  return { ...state, threads: { ...state.threads, [key]: { ...thread, cards } } };
}

/** Cards pushed down by a card above that grew: their places change, and they stay the canvas's own (not moved by the student). */
export function shiftCards(state: SylvieCanvasState, key: string, places: Record<string, Point>): SylvieCanvasState {
  const thread = state.threads[key];
  if (!thread) return state;
  const changes = Object.entries(places).filter(([cardKey, at]) => { const card = thread.cards[cardKey]; return card && !card.moved && (card.x !== snapToGrid(at.x) || card.y !== snapToGrid(at.y)); });
  if (!changes.length) return state;
  const cards = { ...thread.cards };
  for (const [cardKey, at] of changes) cards[cardKey] = { ...cards[cardKey]!, ...inWorld({ x: snapToGrid(at.x), y: snapToGrid(at.y) }, cards[cardKey]!.width) };
  return { ...state, threads: { ...state.threads, [key]: { ...thread, cards } } };
}

export function moveCard(state: SylvieCanvasState, key: string, cardKey: string, x: number, y: number): SylvieCanvasState {
  const thread = state.threads[key];
  const card = thread?.cards[cardKey];
  if (!thread || !card) return state;
  const at = inWorld({ x: snapToGrid(x), y: snapToGrid(y) }, card.width);
  if (at.x === card.x && at.y === card.y && card.moved) return state;
  return { ...state, threads: { ...state.threads, [key]: { ...thread, cards: { ...thread.cards, [cardKey]: { ...card, ...at, moved: true } } } } };
}

export function hideCard(state: SylvieCanvasState, key: string, cardKey: string): SylvieCanvasState {
  const thread = state.threads[key];
  const card = thread?.cards[cardKey];
  if (!thread || !card || card.hidden) return state;
  return { ...state, threads: { ...state.threads, [key]: { ...thread, cards: { ...thread.cards, [cardKey]: { ...card, hidden: true } } } } };
}

/**
 * A reply that was arriving has been saved: its live cards take their saved keys, keeping their places. A name of null forgets a
 * live card the saved reply has no place for (the "Thinking" card shown before any text arrived).
 */
export function renameCards(state: SylvieCanvasState, key: string, names: Record<string, string | null>): SylvieCanvasState {
  const thread = state.threads[key];
  if (!thread || !Object.keys(names).some((from) => thread.cards[from])) return state;
  const cards: Record<string, CardPlace> = {};
  for (const [cardKey, place] of Object.entries(thread.cards)) {
    if (cardKey in names) {
      const next = names[cardKey];
      if (next && KEY.test(next)) cards[next] = place;
    } else if (!(cardKey in cards)) cards[cardKey] = place;
  }
  return { ...state, threads: { ...state.threads, [key]: { ...thread, cards } } };
}

/** A new conversation got its id from the server. */
/**
 * A new conversation got its id: its record moves under the id. A conversation that already has a record keeps it, and the other
 * one is dropped, so a record made while the conversation was still loading can never replace the places it already has.
 */
export function renameThread(state: SylvieCanvasState, from: string, to: string): SylvieCanvasState {
  const thread = state.threads[from];
  if (!thread || from === to || !KEY.test(to)) return state;
  const rest = { ...state.threads };
  delete rest[from];
  if (rest[to]) return { ...state, threads: rest };
  return { ...state, threads: capThreads({ ...rest, [to]: thread }) };
}

/**
 * The Sylvie window that is on the canvas right now, if any: the first open (not minimized) Sylvie window whose presence is "canvas",
 * and only in the free Canvas layout. In any other layout she shows as a window, and nothing is lost: the canvas draws the same thread.
 */
export function canvasSylvieWindow(state: WorkspaceState): WorkspaceWindow | null {
  if (state.layout !== "free") return null;
  return state.windows.find((window) => window.tool === "sylvie" && !window.minimized && window.state.presence === "canvas") ?? null;
}

/** The patches that put one Sylvie window on the canvas: at most one is there, so any other goes back to a window. */
export function presencePatches(state: WorkspaceState, id: string, presence: "window" | "canvas"): { id: string; presence: "window" | "canvas" }[] {
  const others = presence === "canvas" ? state.windows.filter((window) => window.id !== id && window.tool === "sylvie" && window.state.presence === "canvas").map((window) => ({ id: window.id, presence: "window" as const })) : [];
  return [...others, { id, presence }];
}

export const setFollow = (state: SylvieCanvasState, follow: boolean): SylvieCanvasState => (state.follow === follow ? state : { ...state, follow });

/**
 * The first free place for a card: snapped to the grid, wholly inside the world, and clear of every obstacle by a gap. It looks
 * straight down from `start` first, then in the next columns to the right, and then for the free place nearest the start anywhere
 * in the world, so cards never pile up against an edge. Only a world with no room left at all gets an overlapping place.
 */
export function placeCard(start: Point, size: Size, obstacles: readonly Rect[], gap = GRID): Rect {
  const width = cardWidth(size.width);
  const height = Math.max(GRID, size.height);
  const at = (x: number, y: number): Rect => ({ x: snapToGrid(x), y: snapToGrid(y), width, height: size.height });
  const fits = (rect: Rect) => rect.x >= 0 && rect.y >= 0 && rect.x + width <= WORLD.width && rect.y + height <= WORLD.height && !obstacles.some((obstacle) => intersects({ ...rect, height }, obstacle, gap - 1));
  for (let column = 0; column < 12; column++) {
    const x = start.x + column * (width + CARD_GAP);
    if (snapToGrid(x) + width > WORLD.width) break;
    for (let step = 0; step < 48; step++) {
      const y = start.y + step * GRID;
      if (snapToGrid(y) + height > WORLD.height) break;
      const rect = at(x, y);
      if (fits(rect)) return rect;
    }
  }
  // The free place nearest the start: first within a few screens of it, then anywhere, so a large world costs no more to search.
  let best: Rect | null = null;
  /** The search's places are every fourth cell from two cells in: the first of them at or after `from`. */
  const first = (from: number) => GRID * 2 + Math.max(0, Math.ceil((from - GRID * 2) / (GRID * 4))) * GRID * 4;
  for (const reach of [GRID * 120, Infinity]) {
    let distance = Infinity;
    for (let y = first(start.y - reach); y + height <= Math.min(WORLD.height, start.y + reach + height); y += GRID * 4) {
      for (let x = first(start.x - reach); x + width <= Math.min(WORLD.width, start.x + reach + width); x += GRID * 4) {
        const rect = at(x, y);
        const away = Math.hypot(x - start.x, y - start.y);
        if (away < distance && fits(rect)) { best = rect; distance = away; }
      }
    }
    if (best) break;
  }
  return best ?? { ...inWorld({ x: snapToGrid(start.x), y: snapToGrid(start.y) }, width), width, height: size.height };
}

/**
 * `below` puts a card in a column under another card of its row (her steps, under the question) rather than along the row. `after` puts it
 * to the right of another card of its row, level with it (a step's sources, Stage 5). `beside` puts it next to a window on the canvas (her
 * `near=window:<id>`, Stage 4): to its right, or to its left at the world's edge. None of them leads its row.
 */
export interface FlowCard {
  key: string; size: Size; below?: string; after?: string; beside?: Rect;
  /** About to give way to another card (her "Thinking" card): a step's sources may sit close to it. */
  transient?: boolean;
  /** The branch she put it in: cards of one branch share a line of their own under the turn, in her order. */
  lane?: string;
}
export interface FlowLayout {
  /** Where each card is, including ones that only now got a place. Hidden cards are left out. */
  rects: Record<string, Rect>;
  /** The places to keep for cards that had none. */
  added: Record<string, Rect>;
  /** Cards already placed that a growing card above pushed down, with where they show now. Worked out on every layout, not kept. */
  shifted: Record<string, Rect>;
  /** Cards still being written that their content made wider than their kept width: the width to keep. */
  widened: Record<string, number>;
}

/** How far below a card still being written nothing new is placed, because it is about to grow into that space. */
export const GROWING_ROOM = GRID * 20;
/** A turn wraps onto a new line, under its answer, past this width, so one reply never runs off the side of the world. */
export const ROW_WIDTH = GRID * 64;
/** A new row needs at least this much room above the world's bottom edge, or it starts a new column at the top. */
const ROW_ROOM = GRID * 20;
const below = (value: number) => Math.ceil(value / GRID) * GRID;
const sharesColumn = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width;

/**
 * Lays out a conversation: one row per turn, each row below the one before. A new card joins its row to the right of everything
 * already in it, so it never lands under a card that is still growing. Cards already placed stay where they are, unless a card
 * above them grew into them, in which case they move down just enough; a card the student moved is never moved. `heights` are the
 * cards' measured heights (a card not measured yet counts at its size's height), and `growing` names the cards still being written.
 */
export function layoutThread({ thread, turns, heights, obstacles, fallback = {}, growing = [] }: {
  thread: CanvasThread;
  turns: FlowCard[][];
  heights: Record<string, number>;
  obstacles: readonly Rect[];
  /** Another key whose place a card may borrow (a saved reply borrowing its live cards' places until they are renamed). */
  fallback?: Record<string, string>;
  growing?: readonly string[];
}): FlowLayout {
  const rects: Record<string, Rect> = {};
  const added: Record<string, Rect> = {};
  const shifted: Record<string, Rect> = {};
  const widened: Record<string, number> = {};
  const growingSet = new Set(growing);
  const known = (key: string) => thread.cards[key] ?? (fallback[key] ? thread.cards[fallback[key]!] : undefined);
  const heightOf = (key: string, size: Size) => heights[key] ?? size.height;
  /** A card still being written grows wider when what it holds needs more room; one the student moved keeps its width. */
  const widthOf = (card: FlowCard, place: CardPlace) => (growingSet.has(card.key) && !place.moved ? Math.max(place.width, cardWidth(card.size.width)) : place.width);
  const asObstacle = (key: string, rect: Rect): Rect => (growingSet.has(key) ? { ...rect, height: rect.height + GROWING_ROOM } : rect);
  // Every card that already has a place is an obstacle for new ones, wherever it is in the conversation.
  const taken: Rect[] = [];
  /** The row of each place in `taken`, so a step can claim its column ahead of later rows (which are then pushed down). */
  const takenRow: number[] = [];
  /** The same places at their real size, without the room a growing card keeps below it (see `after`). */
  const takenNow: Rect[] = [];
  /** The card each place in `taken` belongs to. */
  const takenKey: string[] = [];
  const take = (key: string, rect: Rect, row: number, transient = false) => { taken.push(asObstacle(key, rect)); takenRow.push(row); takenKey.push(key); takenNow.push(transient ? { ...rect, width: 0, height: 0 } : rect); };
  turns.forEach((row, index) => { for (const card of row) {
    const place = known(card.key);
    if (place && !place.hidden) take(card.key, { x: place.x, y: place.y, width: widthOf(card, place), height: heightOf(card.key, card.size) }, index, card.transient);
  } });
  /**
   * Her steps hang in a column in the order she listed them, and each step's sources sit beside it. `previous` is the step above a step, `side`
   * its sources. The column is settled from these on every layout (below), because her sources arrive in any order: she runs searches side
   * by side, and a later step's pages often come back first (found by the Stage 6 live run, where a step's sources stood two steps lower and
   * the steps changed places).
   */
  const column: { step: string; previous?: string; side?: string }[] = [];
  /** For a step's sources: the steps under that step and their sources. They give way to it (they are pushed down) rather than stand in its way. */
  const lowerInColumn = new Map<string, Set<string>>();
  for (const row of turns) {
    const hung = new Set(row.filter((card) => card.below).map((card) => card.key));
    const sideOf = (step: string) => row.find((other) => other.after === step)?.key;
    for (const card of row) {
      if (card.below) column.push({ step: card.key, ...(hung.has(card.below) ? { previous: card.below } : {}), ...(sideOf(card.key) ? { side: sideOf(card.key)! } : {}) });
      if (!card.after) continue;
      const lower = new Set<string>();
      for (let next = row.find((other) => other.below === card.after); next && !lower.has(next.key); next = row.find((other) => other.below === next!.key)) {
        lower.add(next.key);
        const side = sideOf(next.key);
        if (side) lower.add(side);
      }
      lowerInColumn.set(card.key, lower);
    }
  }
  let rowTop = thread.anchor.y;
  let rowLeft = thread.anchor.x;
  const rightmost = () => Math.max(thread.anchor.x, ...taken.map((rect) => rect.x + rect.width), ...Object.values(rects).map((rect) => rect.x + rect.width));
  /** The world is finite: a row with no room left below starts a new column at the top, to the right of the conversation (or at the left edge). */
  const roomFor = (top: number) => {
    if (top + ROW_ROOM <= WORLD.height - GRID * 2) return { x: rowLeft, y: top };
    const x = rightmost() + CARD_GAP * 2;
    // The new column needs room for the question and a card beside it, or the reply would have to run back to its left.
    return { x: x + CARD_SIZE.question.width + CARD_GAP + CARD_SIZE.card.width <= WORLD.width - GRID ? x : GRID * 2, y: GRID * 4 };
  };
  // A card that grew pushes the cards under it down, so nothing overlaps. A card the student moved never moves: a card of hers
  // that it sits on goes below it instead.
  const fixed = (key: string) => !!known(key)?.moved;
  // Her "Thinking" card gives way to her words: it pushes nothing, and nothing is placed around it.
  const transient = new Set(turns.flat().filter((card) => card.transient).map((card) => card.key));
  /** Moves a card down to `y` (never up). */
  const lower = (key: string, under: Rect, y: number) => {
    let moved: Rect = { ...under, y };
    // Pushed past the bottom of the world, it goes to the nearest free place instead.
    if (moved.y + under.height > WORLD.height) moved = { ...placeCard(under, under, [...obstacles, ...Object.entries(rects).filter(([other]) => other !== key).map(([, rect]) => rect)], CARD_GAP), height: under.height };
    if (moved.x === under.x && moved.y === under.y) return false;
    rects[key] = moved;
    if (added[key]) added[key] = moved; else shifted[key] = moved;
    return true;
  };
  const push = (key: string, under: Rect, above: Rect) => lower(key, under, below(above.y + above.height + CARD_GAP));
  /** Moves a card right to `x` (never left), within the world. */
  const across = (key: string, rect: Rect, x: number) => {
    const next = Math.min(snapToGrid(x), WORLD.width - rect.width);
    if (next <= rect.x) return false;
    rects[key] = { ...rect, x: next };
    if (added[key]) added[key] = rects[key]!; else shifted[key] = rects[key]!;
    return true;
  };
  /** Settles every card placed so far: cards only move down (and a branch's cards right), so it always ends. */
  const settle = () => {
    const keys = Object.keys(rects).filter((key) => !transient.has(key));
    // A step's sources belong beside it: sources kept lower than their step (they were placed when something stood in the way, or by the
    // layout before Stage 6) start again level with it. Whatever is in the way now pushes them down below, and their step comes with them.
    for (const { step, side } of column) {
      if (!side || !rects[side] || !rects[step] || fixed(side) || fixed(step) || rects[side]!.y <= rects[step]!.y) continue;
      rects[side] = { ...rects[side]!, y: rects[step]!.y };
      if (added[side]) added[side] = rects[side]!; else shifted[side] = rects[side]!;
    }
    for (let pass = 0; pass < 32; pass++) {
      let changed = false;
      keys.sort((a, b) => rects[a]!.y - rects[b]!.y || rects[a]!.x - rects[b]!.x);
      for (let upper = 0; upper < keys.length; upper++) {
        for (let lower = upper + 1; lower < keys.length; lower++) {
          const top = keys[upper]!;
          const bottom = keys[lower]!;
          const above = rects[top]!;
          const under = rects[bottom]!;
          if (!sharesColumn(above, under) || under.y >= above.y + above.height + CARD_GAP) continue;
          if (!fixed(bottom)) changed = push(bottom, under, above) || changed;
          else if (!fixed(top)) changed = push(top, above, under) || changed;
        }
      }
      // Her steps' column. Cards only ever move down here, so it settles.
      for (const { step, previous, side } of column) {
        if (!rects[step]) continue;
        // In her order: a step stays under the step before it, and under that step's sources when they are the taller of the two. Sources the
        // student moved away are no longer beside their step, and hold nothing down.
        const before = previous ? column.find((other) => other.step === previous)?.side : undefined;
        for (const key of [previous, before && !fixed(before) ? before : undefined]) {
          const above = key ? rects[key] : undefined;
          if (above && !fixed(step) && rects[step]!.y < above.y + above.height + CARD_GAP) changed = push(step, rects[step]!, above) || changed;
        }
        // Level with its own sources: whichever of the two is lower, the other comes down to it.
        if (!side || !rects[side] || fixed(side) || fixed(step)) continue;
        const level = Math.max(rects[step]!.y, rects[side]!.y);
        if (rects[step]!.y < level) changed = lower(step, rects[step]!, level) || changed;
        if (rects[side]!.y < level) changed = lower(side, rects[side]!, level) || changed;
      }
      // Each branch stays one level line, in her order: a card pushed down takes the rest of its branch with it, and a card that grew wider
      // moves the ones after it to the right. Cards only move down and right here, so it settles.
      for (const lane of lanes) {
        const free = lane.filter((key) => rects[key] && !fixed(key) && !transient.has(key));
        if (free.length < 2) continue;
        const level = Math.max(...free.map((key) => rects[key]!.y));
        for (const key of free) if (rects[key]!.y < level) changed = lower(key, rects[key]!, level) || changed;
        for (let index = 1; index < free.length; index++) {
          const before = rects[free[index - 1]!]!;
          const rect = rects[free[index]!]!;
          if (rect.x < before.x + before.width + CARD_GAP) changed = across(free[index]!, rect, before.x + before.width + CARD_GAP) || changed;
        }
      }
      if (!changed) break;
    }
  };
  /** Each turn's branches: the cards of one branch, in her order. Kept level and in order after placing (below). */
  const lanes: string[][] = [];
  for (const [rowIndex, row] of turns.entries()) {
    // The row reads on from its rightmost card the student left in place; a card they moved away is not followed.
    const row_: { last: Rect | null; first: Rect | null; bottom: number } = { last: null, first: null, bottom: rowTop };
    /** The last card placed in each of this turn's branches, which the branch's next card follows. */
    const laneLast = new Map<string, Rect>();
    const laneCards = new Map<string, string[]>();
    for (const card of row) if (card.lane && !card.beside) laneCards.set(card.lane, [...(laneCards.get(card.lane) ?? []), card.key]);
    lanes.push(...laneCards.values());
    // A card in a column (`below`) adds to the row's height but never leads it: the row reads on from its other cards. A step's sources
    // (`after`) sit lower, beside their step: a card placed after them reads on to their right, but at the top of the row.
    // A branch's card adds to the turn's height but never sets where the turn's own line reads on.
    const follow = (rect: Rect, how: "row" | "column" | "side" | "lane" = "row") => {
      if (!row_.first) row_.first = rect;
      if (how !== "column" && how !== "lane" && (!row_.last || rect.x + rect.width > row_.last.x + row_.last.width)) row_.last = how === "side" ? { ...rect, y: row_.first.y } : rect;
      row_.bottom = Math.max(row_.bottom, rect.y + rect.height);
    };
    const how = (card: FlowCard) => (card.below ? "column" : card.after ? "side" : card.lane ? "lane" : "row");
    // A card beside a window is wherever that window is: it never sets where its row reads on, or how tall the row is.
    for (const card of row) { const place = known(card.key); if (place && !place.hidden && !place.moved && !card.beside) follow({ x: place.x, y: place.y, width: widthOf(card, place), height: heightOf(card.key, card.size) }, how(card)); }
    for (const card of row) {
      const place = known(card.key);
      const height = heightOf(card.key, card.size);
      if (place) {
        const width = widthOf(card, place);
        if (width > place.width) widened[card.key] = width;
        if (!place.hidden) rects[card.key] = { x: place.x, y: place.y, width, height };
        // A branch reads on from its last card the student left in place.
        if (card.lane && !card.beside && !place.hidden && !place.moved) laneLast.set(card.lane, rects[card.key]!);
        continue;
      }
      let start: Point;
      const from = row_.last;
      const over = card.below ? rects[card.below] : undefined;
      const by = card.after ? rects[card.after] : undefined;
      if (card.beside) {
        // Beside the window, level with its top: to its right, or to its left when something already stands there (or the world ends
        // first). Only when neither side is free at that height does it go lower, from the right.
        const right = card.beside.x + card.beside.width + CARD_GAP;
        const width = cardWidth(card.size.width);
        // The left place is rounded down to the grid, so snapping never pulls the card back into the window.
        const left = Math.floor((card.beside.x - CARD_GAP - width) / GRID) * GRID;
        const blocking = [...obstacles, ...taken];
        const level = (x: number) => { const rect = placeCard({ x, y: card.beside!.y }, { width: card.size.width, height }, blocking, CARD_GAP); return rect.x === snapToGrid(x) && rect.y === snapToGrid(card.beside!.y) ? rect : null; };
        start = { x: right + width <= WORLD.width ? right : Math.max(0, left), y: card.beside.y };
        const rect = (right + width <= WORLD.width ? level(right) : null) ?? (left >= 0 ? level(left) : null) ?? placeCard(start, { width: card.size.width, height }, blocking, CARD_GAP);
        added[card.key] = rect;
        rects[card.key] = rect;
        take(card.key, rect, rowIndex, card.transient);
        continue;
      }
      if (by) {
        // To the right of the card it belongs to, level with it.
        start = { x: by.x + by.width + CARD_GAP, y: by.y };
      } else if (over) {
        // In the column: straight under the card it hangs from.
        start = { x: over.x, y: below(over.y + over.height + CARD_GAP) };
      } else if (card.lane) {
        // A branch: its first card starts a line under everything the turn has so far, lined up with the card after the question; each
        // next card of the branch goes to the right of the one before it.
        const previous = laneLast.get(card.lane);
        const first = row_.first;
        start = previous ? { x: previous.x + previous.width + CARD_GAP, y: previous.y } : { x: first ? first.x + first.width + CARD_GAP : rowLeft, y: below(row_.bottom + CARD_GAP) };
      } else if (!from) {
        const room = roomFor(rowTop);
        rowLeft = room.x;
        start = room;
      } else if (from.x + from.width + CARD_GAP + card.size.width > (row_.first?.x ?? rowLeft) + ROW_WIDTH && below(row_.bottom + CARD_GAP) + height <= WORLD.height - GRID * 2) {
        // Wrap: a new line under the row so far, lined up with the card after the question.
        const first = row_.first ?? from;
        start = { x: first.x + first.width + CARD_GAP, y: below(row_.bottom + CARD_GAP) };
      } else {
        // Along the row; also when there is no room below to wrap into, near the world's bottom, so the reply reads on to the
        // right rather than jumping to wherever there is room.
        start = { x: from.x + from.width + CARD_GAP, y: from.y };
      }
      // A step (and its sources) keeps its place even when a later row is already there: that row is pushed down below, rather than the
      // step jumping past it. A step's sources sit level with it even under her answer while the turn is live: her answer is open
      // then, but she is searching, not writing, and if it does grow it pushes them down like any card below it.
      // The steps under its step, and their sources, never stand in a step's sources' way: they move down for it (the column is settled below).
      const lower = lowerInColumn.get(card.key);
      const blocking = by ? takenNow.filter((_, index) => takenRow[index]! <= rowIndex && !lower?.has(takenKey[index]!)) : over ? taken.filter((_, index) => takenRow[index]! <= rowIndex) : taken;
      const rect = placeCard(start, { width: card.size.width, height }, [...obstacles, ...blocking], CARD_GAP);
      added[card.key] = rect;
      rects[card.key] = rect;
      take(card.key, rect, rowIndex, card.transient);
      follow(rect, over ? "column" : by ? "side" : how(card));
      if (card.lane) laneLast.set(card.lane, rect);
    }
    rowLeft = row_.first?.x ?? rowLeft;
    // The turn settles before the next one starts, so the next starts below where this one's cards end up (a branch pushed down by a
    // card above it that grew), not beside them.
    settle();
    const settledBottom = Math.max(row_.bottom, ...row.filter((card) => !card.beside && !known(card.key)?.moved && !transient.has(card.key) && rects[card.key]).map((card) => rects[card.key]!.y + rects[card.key]!.height));
    rowTop = below(settledBottom + CARD_GAP);
  }
  settle();
  return { rects, added, shifted, widened };
}

export interface SylvieCanvasModel {
  state(): SylvieCanvasState;
  subscribe(listener: () => void): () => void;
  ensureThread(key: string, anchor: Point): void;
  place(key: string, places: Record<string, Rect>): void;
  widen(key: string, widths: Record<string, number>): void;
  move(key: string, cardKey: string, x: number, y: number): void;
  hide(key: string, cardKey: string): void;
  renameCards(key: string, names: Record<string, string | null>): void;
  renameThread(from: string, to: string): void;
  setFollow(follow: boolean): void;
}

/** The owner of the record, outside React like the Workspace model, writing through the Spaces store under `sylvieCanvas`. */
export function createSylvieCanvasModel(store: Pick<SpacesStore, "getSnapshot" | "setSpaceSnapshot" | "subscribe">): SylvieCanvasModel {
  let raw = store.getSnapshot().state.snapshots.sylvieCanvas;
  let current = parseSylvieCanvas(raw);
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  store.subscribe(() => {
    const next = store.getSnapshot().state.snapshots.sylvieCanvas;
    if (next === raw) return;
    raw = next;
    current = parseSylvieCanvas(next);
    notify();
  });
  const write = (next: SylvieCanvasState) => {
    if (next === current) return;
    current = next;
    raw = next;
    store.setSpaceSnapshot("sylvieCanvas", next);
    notify();
  };
  return {
    state: () => current,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    ensureThread: (key, anchor) => { if (!current.threads[key] || current.threads[key]!.used !== current.sequence) write(ensureThread(current, key, anchor)); },
    place: (key, places) => write(placeCards(current, key, places)),
    widen: (key, widths) => write(widenCards(current, key, widths)),
    move: (key, cardKey, x, y) => write(moveCard(current, key, cardKey, x, y)),
    hide: (key, cardKey) => write(hideCard(current, key, cardKey)),
    renameCards: (key, names) => write(renameCards(current, key, names)),
    renameThread: (from, to) => write(renameThread(current, from, to)),
    setFollow: (follow) => write(setFollow(current, follow)),
  };
}
