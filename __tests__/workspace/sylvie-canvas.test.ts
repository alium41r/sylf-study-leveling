import { describe, expect, it } from "vitest";
import { createSnapshotStore } from "@/lib/workspace/store";
import { GRID, WORLD, intersects, type Frame, type Rect } from "@/lib/workspace/canvas";
import { createWorkspaceModel } from "@/lib/workspace/model";
import { INITIAL_WORKSPACE, applyLayout, minimizeWindow, openWindow, setToolState } from "@/lib/workspace/windows";
import {
  CARD_GAP, CARD_SIZE, GROWING_ROOM, ROW_WIDTH, INITIAL_SYLVIE_CANVAS, canvasSylvieWindow, presencePatches, shiftCards, NEW_THREAD, SYLVIE_CANVAS_LIMITS, createSylvieCanvasModel, ensureThread, hideCard, layoutThread, moveCard,
  parseSylvieCanvas, placeCard, placeCards, renameCards, renameThread, setFollow, threadKey, widenCards, type FlowCard, type SylvieCanvasState,
} from "@/lib/workspace/sylvie-canvas";

const memory = () => { const values = new Map<string, string>(); return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), values }; };
const card = (key: string, size = CARD_SIZE.card): FlowCard => ({ key, size });
const turn = (id: number, ...cards: string[]): FlowCard[] => [card(`${id}:q`, CARD_SIZE.question), ...cards.map((name) => card(`${id + 1}:${name}`)), card(`${id + 1}:answer`, CARD_SIZE.answer)];
const withThread = (anchor = { x: 560, y: 560 }) => ensureThread(INITIAL_SYLVIE_CANVAS, "7", anchor);
const overlaps = (rects: Rect[]) => rects.some((a, i) => rects.some((b, j) => i !== j && intersects(a, b)));

describe("Sylvie canvas record", () => {
  it("starts empty, following, and parses its own output back unchanged", () => {
    expect(parseSylvieCanvas(undefined)).toEqual(INITIAL_SYLVIE_CANVAS);
    const state = placeCards(withThread(), "7", { "1:q": { x: 560, y: 560, width: CARD_SIZE.question.width, height: 112 } });
    expect(parseSylvieCanvas(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it("drops malformed records, keys and places, and keeps cards inside the world", () => {
    expect(parseSylvieCanvas({ version: 2 })).toEqual(INITIAL_SYLVIE_CANVAS);
    expect(parseSylvieCanvas("nonsense")).toEqual(INITIAL_SYLVIE_CANVAS);
    const parsed = parseSylvieCanvas({
      version: 1, follow: false, sequence: 3,
      threads: {
        "7": { anchor: { x: -500, y: 99999 }, used: 3, cards: { "1:q": { x: 99999, y: -5, width: 99999 }, "bad key!": { x: 1, y: 1, width: 300 }, "2:a": { x: "1", y: 1, width: 1 } } },
        "<script>": { anchor: { x: 1, y: 1 }, cards: {} },
        "8": { anchor: "nope", cards: {} },
      },
    });
    expect(parsed.follow).toBe(false);
    expect(Object.keys(parsed.threads)).toEqual(["7"]);
    const thread = parsed.threads["7"]!;
    expect(thread.anchor.x).toBe(0);
    expect(thread.anchor.y).toBeLessThanOrEqual(WORLD.height);
    expect(Object.keys(thread.cards)).toEqual(["1:q"]);
    expect(thread.cards["1:q"]).toMatchObject({ width: CARD_SIZE.max, y: 0, moved: false, hidden: false });
    expect(thread.cards["1:q"]!.x + thread.cards["1:q"]!.width).toBeLessThanOrEqual(WORLD.width);
  });

  it("keeps only the most recent conversations and the newest card places", () => {
    let state = INITIAL_SYLVIE_CANVAS;
    for (let id = 1; id <= SYLVIE_CANVAS_LIMITS.threads + 2; id++) state = ensureThread(state, String(id), { x: 0, y: 0 });
    expect(Object.keys(state.threads).sort()).toEqual(["3", "4", "5"]);
    const places = Object.fromEntries(Array.from({ length: SYLVIE_CANVAS_LIMITS.cards + 10 }, (_, index) => [`m:${index}`, { x: 0, y: 0, width: 420, height: 100 }]));
    state = placeCards(state, "5", places);
    const keys = Object.keys(state.threads["5"]!.cards);
    expect(keys).toHaveLength(SYLVIE_CANVAS_LIMITS.cards);
    expect(keys[0]).toBe("m:10");
  });

  it("never re-places a card, moves one onto the grid for good, hides one, and changes nothing for a no-op", () => {
    let state: SylvieCanvasState = placeCards(withThread(), "7", { "1:q": { x: 561, y: 559, width: 300, height: 100 } });
    expect(state.threads["7"]!.cards["1:q"]).toMatchObject({ x: 560, y: 560, width: 308 });
    const again = placeCards(state, "7", { "1:q": { x: 2000, y: 2000, width: 300, height: 100 } });
    expect(again).toBe(state);
    state = moveCard(state, "7", "1:q", 1000, 1010);
    expect(state.threads["7"]!.cards["1:q"]).toMatchObject({ x: 1008, y: 1008, moved: true });
    expect(moveCard(state, "7", "1:q", 1000, 1010)).toBe(state);
    expect(moveCard(state, "7", "missing", 1, 1)).toBe(state);
    state = hideCard(state, "7", "1:q");
    expect(state.threads["7"]!.cards["1:q"]!.hidden).toBe(true);
    expect(hideCard(state, "7", "1:q")).toBe(state);
    expect(setFollow(state, true)).toBe(state);
    expect(setFollow(state, false).follow).toBe(false);
  });

  it("gives a saved reply its live cards' places, and a new conversation its id", () => {
    let state = placeCards(ensureThread(INITIAL_SYLVIE_CANVAS, NEW_THREAD, { x: 0, y: 0 }), NEW_THREAD, { "live:q": { x: 280, y: 280, width: 308, height: 100 }, "live:answer": { x: 700, y: 280, width: 420, height: 100 } });
    state = renameThread(state, NEW_THREAD, "42");
    expect(Object.keys(state.threads)).toEqual(["42"]);
    state = placeCards(state, "42", { "live:status": { x: 700, y: 280, width: 308, height: 100 } });
    state = renameCards(state, "42", { "live:q": "11:q", "live:answer": "12:answer", "live:status": null });
    expect(state.threads["42"]!.cards).toEqual({ "11:q": expect.objectContaining({ x: 280 }), "12:answer": expect.objectContaining({ x: 700 }) });
    expect(threadKey(null)).toBe(NEW_THREAD);
    expect(threadKey(42)).toBe("42");
  });

  it("never lets a passing new-conversation record replace a conversation's saved places", () => {
    let state = placeCards(ensureThread(INITIAL_SYLVIE_CANVAS, "42", { x: 560, y: 560 }), "42", { "11:q": { x: 560, y: 560, width: 308, height: 100 } });
    state = moveCard(state, "42", "11:q", 840, 840);
    // While her conversations load, or while she shows as a window, the canvas briefly has no conversation id.
    state = ensureThread(state, NEW_THREAD, { x: 0, y: 0 });
    state = renameThread(state, NEW_THREAD, "42");
    expect(Object.keys(state.threads)).toEqual(["42"]);
    expect(state.threads["42"]!.anchor).toEqual({ x: 560, y: 560 });
    expect(state.threads["42"]!.cards["11:q"]).toMatchObject({ x: 840, y: 840, moved: true });
  });
});

describe("placeCard", () => {
  it("lands on the grid, inside the world, clear of every obstacle", () => {
    const window = { x: 560, y: 560, width: 420, height: 616 };
    const rect = placeCard({ x: 600, y: 600 }, CARD_SIZE.card, [window]);
    expect(rect.x % GRID).toBe(0);
    expect(rect.y % GRID).toBe(0);
    expect(intersects(rect, window, GRID - 1)).toBe(false);
    const edge = placeCard({ x: WORLD.width + 400, y: WORLD.height + 400 }, CARD_SIZE.card, []);
    expect(edge.x + edge.width).toBeLessThanOrEqual(WORLD.width);
    expect(edge.y).toBeLessThanOrEqual(WORLD.height);
  });
  it("always returns a place, even on a full canvas", () => {
    const everything = [{ x: 0, y: 0, width: WORLD.width, height: WORLD.height }];
    expect(placeCard({ x: 100, y: 100 }, CARD_SIZE.card, everything)).toMatchObject({ width: CARD_SIZE.card.width });
  });
});

describe("layoutThread", () => {
  it("reads left to right in rows: question, cards, answer, each row below the last, with nothing overlapping", () => {
    const thread = withThread().threads["7"]!;
    const turns = [turn(1, "diagram", "chart"), turn(3, "quiz")];
    const heights = { "2:diagram": 400, "2:chart": 300 };
    const { rects, added } = layoutThread({ thread, turns, heights, obstacles: [] });
    expect(Object.keys(added)).toEqual(Object.keys(rects));
    const first = turns[0]!.map((item) => rects[item.key]!);
    expect(first.map((rect) => rect.y)).toEqual(first.map(() => 560));
    for (let index = 1; index < first.length; index++) expect(first[index]!.x).toBe(first[index - 1]!.x + first[index - 1]!.width + CARD_GAP);
    expect(rects["3:q"]!.y).toBeGreaterThanOrEqual(560 + 400 + CARD_GAP);
    expect(rects["3:q"]!.x).toBe(560);
    expect(overlaps(Object.values(rects))).toBe(false);
  });

  it("keeps placed and moved cards where they are, steps around windows, and leaves hidden cards out", () => {
    const window = { x: 1288, y: 560, width: 420, height: 616 };
    let state = placeCards(withThread(), "7", { "1:q": { x: 560, y: 560, width: 308, height: 112 } });
    state = moveCard(state, "7", "1:q", 2800, 2800);
    state = placeCards(state, "7", { "2:answer": { x: 924, y: 560, width: 420, height: 168 } });
    state = hideCard(state, "7", "2:answer");
    const { rects, added } = layoutThread({ thread: state.threads["7"]!, turns: [turn(1, "chart"), turn(3)], heights: {}, obstacles: [window] });
    expect(rects["1:q"]).toMatchObject({ x: 2800, y: 2800 });
    expect(rects["2:answer"]).toBeUndefined();
    expect(added["2:answer"]).toBeUndefined();
    expect(intersects(rects["2:chart"]!, window, CARD_GAP - 1)).toBe(false);
    // The moved question does not pull the next row down to it.
    expect(rects["3:q"]!.y).toBeLessThan(2800);
  });

  it("adds a new card to the right of everything in its row, never under a card that is still being written", () => {
    // The answer arrived first and took the place beside the question; the diagram comes later and goes to its right.
    let state = placeCards(withThread(), "7", { "1:q": { x: 560, y: 560, width: 308, height: 112 }, "2:answer": { x: 924, y: 560, width: 420, height: 168 } });
    const row = [card("1:q", CARD_SIZE.question), card("2:diagram"), card("2:answer", CARD_SIZE.answer)];
    const { added } = layoutThread({ thread: state.threads["7"]!, turns: [row], heights: { "2:answer": 168 }, obstacles: [], growing: ["2:answer"] });
    expect(added["2:diagram"]).toMatchObject({ x: 924 + 420 + CARD_GAP, y: 560 });
    // With the row's right side blocked, it still keeps clear of the room the growing answer needs below it.
    state = placeCards(state, "7", {});
    const wall = { x: 1400, y: 0, width: 4200, height: 3640 };
    const blocked = layoutThread({ thread: state.threads["7"]!, turns: [row], heights: { "2:answer": 168 }, obstacles: [wall], growing: ["2:answer"] }).added["2:diagram"]!;
    expect(intersects(blocked, { x: 924, y: 560, width: 420, height: 168 + GROWING_ROOM }, CARD_GAP - 1)).toBe(false);
    expect(intersects(blocked, wall, CARD_GAP - 1)).toBe(false);
  });

  it("hangs her steps in a column under the question, keeps the row reading on from the question, and starts the next row below the steps", () => {
    const thread = withThread().threads["7"]!;
    const row = [card("1:q", CARD_SIZE.question), { ...card("2:step-a", CARD_SIZE.step), below: "1:q" }, { ...card("2:step-b", CARD_SIZE.step), below: "2:step-a" }, card("2:answer", CARD_SIZE.answer), card("2:ask", CARD_SIZE.ask)];
    const heights = { "1:q": 112, "2:step-a": 64, "2:step-b": 96, "2:answer": 300 };
    const { rects } = layoutThread({ thread, turns: [row, turn(3)], heights, obstacles: [] });
    const q = rects["1:q"]!;
    expect(rects["2:step-a"]).toMatchObject({ x: q.x, y: q.y + 112 + CARD_GAP });
    expect(rects["2:step-b"]!.x).toBe(q.x);
    expect(rects["2:step-b"]!.y).toBe(Math.ceil((rects["2:step-a"]!.y + 64 + CARD_GAP) / GRID) * GRID);
    // The answer sits beside the question, not beside the last step.
    expect(rects["2:answer"]).toMatchObject({ x: q.x + q.width + CARD_GAP, y: q.y });
    expect(rects["2:ask"]!.x).toBeGreaterThan(rects["2:answer"]!.x);
    // The next turn starts below the tallest part of the row: here, the answer.
    expect(rects["3:q"]!.y).toBeGreaterThanOrEqual(Math.max(rects["2:step-b"]!.y + 96, q.y + 300) + CARD_GAP);
    expect(overlaps(Object.values(rects))).toBe(false);
  });

  it("puts a step's sources to its right, level with it, even under her answer while the turn is live; a card after them reads on at the row's top", () => {
    let state = placeCards(withThread(), "7", { "1:q": { x: 560, y: 560, width: 308, height: 72 }, "2:answer": { x: 924, y: 560, width: 420, height: 60 }, "2:step-a": { x: 560, y: 700, width: 308, height: 64 } });
    const sources = { ...card("2:src-a", CARD_SIZE.source), after: "2:step-a" };
    const row = [card("1:q", CARD_SIZE.question), { ...card("2:step-a", CARD_SIZE.step), below: "1:q" }, sources, { ...card("2:step-b", CARD_SIZE.step), below: "2:step-a" }, card("2:answer", CARD_SIZE.answer), card("2:topics")];
    const heights = { "1:q": 72, "2:answer": 60, "2:step-a": 64, "2:src-a": 90, "2:step-b": 40 };
    // Her answer is open (the turn is live), but she is searching: the sources still sit level with their step, under it.
    const live = layoutThread({ thread: state.threads["7"]!, turns: [row], heights, obstacles: [], growing: ["2:answer"] });
    expect(live.added["2:src-a"]).toEqual({ x: 560 + 308 + CARD_GAP, y: 700, width: CARD_SIZE.source.width, height: 90 });
    // Her next card reads on from her answer, not from the sources.
    expect(live.rects["2:topics"]).toMatchObject({ x: 924 + 420 + CARD_GAP, y: 560 });
    expect(overlaps(Object.values(live.rects))).toBe(false);
    // When her answer grows into them, they move down rather than overlap, and their step comes down with them, so the two stay level.
    state = placeCards(state, "7", live.added);
    const grown = layoutThread({ thread: state.threads["7"]!, turns: [row], heights: { ...heights, "2:answer": 400 }, obstacles: [] });
    expect(grown.shifted["2:src-a"]!.y).toBeGreaterThanOrEqual(560 + 400 + CARD_GAP);
    expect(grown.rects["2:step-a"]).toMatchObject({ x: 560, y: grown.rects["2:src-a"]!.y });
    expect(grown.rects["2:step-b"]!.y).toBeGreaterThanOrEqual(grown.rects["2:step-a"]!.y + 64 + CARD_GAP);
    expect(overlaps(Object.values(grown.rects))).toBe(false);
    // Laid out from nothing (a saved reply on a fresh canvas, or sources that came before her words): the sources sit beside their step,
    // and her answer reads on to their right at the top of the row, so the row reads question, steps and sources, then her words.
    const fresh = layoutThread({ thread: withThread().threads["7"]!, turns: [row], heights, obstacles: [] });
    const q = fresh.rects["1:q"]!;
    expect(fresh.rects["2:src-a"]).toMatchObject({ x: fresh.rects["2:step-a"]!.x + 308 + CARD_GAP, y: fresh.rects["2:step-a"]!.y });
    expect(fresh.rects["2:answer"]).toMatchObject({ x: fresh.rects["2:src-a"]!.x + CARD_SIZE.source.width + CARD_GAP, y: q.y });
    expect(overlaps(Object.values(fresh.rects))).toBe(false);
  });

  it("keeps each step level with its own sources: a source card taller than its step takes the next step and its sources down with it", () => {
    const thread = withThread().threads["7"]!;
    const row = [
      card("1:q", CARD_SIZE.question),
      { ...card("2:step-a", CARD_SIZE.step), below: "1:q" }, { ...card("2:src-a", CARD_SIZE.source), after: "2:step-a" },
      { ...card("2:step-b", CARD_SIZE.step), below: "2:step-a" }, { ...card("2:src-b", CARD_SIZE.source), after: "2:step-b" },
      card("2:answer", CARD_SIZE.answer),
    ];
    const heights = { "1:q": 72, "2:step-a": 60, "2:src-a": 200, "2:step-b": 60, "2:src-b": 120, "2:answer": 60 };
    const { rects } = layoutThread({ thread, turns: [row], heights, obstacles: [] });
    expect(rects["2:src-a"]!.y).toBe(rects["2:step-a"]!.y);
    expect(rects["2:step-b"]!.y).toBeGreaterThanOrEqual(rects["2:src-a"]!.y + 200 + CARD_GAP);
    expect(rects["2:src-b"]!.y).toBe(rects["2:step-b"]!.y);
    expect(overlaps(Object.values(rects))).toBe(false);
    // Her "Thinking" card (about to give way to her words) does not push a step's sources off their step.
    const live = [card("l:q", CARD_SIZE.question), { ...card("l:step-a", CARD_SIZE.step), below: "l:q" }, { ...card("l:status", CARD_SIZE.question), transient: true }, { ...card("l:src-a", CARD_SIZE.source), after: "l:step-a" }];
    const withStatus = layoutThread({ thread, turns: [live], heights: { "l:q": 72, "l:step-a": 60, "l:status": 100, "l:src-a": 120 }, obstacles: [] });
    expect(withStatus.rects["l:src-a"]!.y).toBe(withStatus.rects["l:step-a"]!.y);
  });

  it("keeps her steps in her order with each one's sources beside it, whichever step's sources arrive first", () => {
    // The Stage 6 live run: she ran two searches at once and the second step's pages came back first. The first step's sources were then
    // placed two steps lower, the second step was pushed under them, and the third step ended above the second.
    let state = placeCards(withThread({ x: 2688, y: 1568 }), "7", {
      "1:q": { x: 2688, y: 1568, width: 308, height: 112 }, "2:answer": { x: 3052, y: 1568, width: 420, height: 106 },
      "2:step-spec": { x: 2688, y: 1736, width: 308, height: 84 }, "2:step-papers": { x: 2688, y: 1876, width: 308, height: 84 }, "2:step-summary": { x: 2688, y: 2016, width: 308, height: 44 },
    });
    const spec = { ...card("2:step-spec", CARD_SIZE.step), below: "1:q" };
    const papers = { ...card("2:step-papers", CARD_SIZE.step), below: "2:step-spec" };
    const summary = { ...card("2:step-summary", CARD_SIZE.step), below: "2:step-papers" };
    const specPages = { ...card("2:src-spec", CARD_SIZE.source), after: "2:step-spec" };
    const papersPages = { ...card("2:src-papers", CARD_SIZE.source), after: "2:step-papers" };
    const heights: Record<string, number> = { "1:q": 112, "2:answer": 106, "2:step-spec": 84, "2:step-papers": 84, "2:step-summary": 44, "2:src-spec": 112, "2:src-papers": 130 };
    const settled = (rects: Record<string, Rect>) => {
      expect(rects["2:src-spec"]?.y ?? rects["2:step-spec"]!.y).toBe(rects["2:step-spec"]!.y);
      expect(rects["2:src-papers"]!.y).toBe(rects["2:step-papers"]!.y);
      expect(rects["2:step-papers"]!.y).toBeGreaterThanOrEqual(rects["2:step-spec"]!.y + rects["2:step-spec"]!.height + CARD_GAP);
      expect(rects["2:step-summary"]!.y).toBeGreaterThanOrEqual(rects["2:step-papers"]!.y + rects["2:step-papers"]!.height + CARD_GAP);
      expect(rects["2:step-summary"]!.y).toBeGreaterThanOrEqual(rects["2:src-papers"]!.y + rects["2:src-papers"]!.height + CARD_GAP);
      expect(overlaps(Object.values(rects))).toBe(false);
    };
    // The second step's pages first: beside it.
    const first = layoutThread({ thread: state.threads["7"]!, turns: [[card("1:q", CARD_SIZE.question), spec, papers, papersPages, summary, card("2:answer", CARD_SIZE.answer)]], heights, obstacles: [], growing: ["2:answer"] });
    expect(first.added["2:src-papers"]).toMatchObject({ x: 3052, y: 1876 });
    settled(first.rects);
    state = placeCards(state, "7", first.added);
    // Then the first step's: beside the first step, with the second step and its pages moved down for them, and the steps still in order.
    const row = [card("1:q", CARD_SIZE.question), spec, specPages, papers, papersPages, summary, card("2:answer", CARD_SIZE.answer)];
    const second = layoutThread({ thread: state.threads["7"]!, turns: [row], heights, obstacles: [], growing: ["2:answer"] });
    expect(second.added["2:src-spec"]).toMatchObject({ x: 3052, y: 1736 });
    settled(second.rects);
    state = placeCards(state, "7", second.added);
    // The first step did not work, so it grows (its reason and Try again): everything under it moves down together.
    const failed = layoutThread({ thread: state.threads["7"]!, turns: [row], heights: { ...heights, "2:step-spec": 164 }, obstacles: [] });
    settled(failed.rects);
    expect(failed.rects["2:step-papers"]!.y).toBeGreaterThanOrEqual(1736 + 164 + CARD_GAP);
    // Places kept by the layout before this fix (the first step's sources two steps down): the sources go back beside their step.
    const legacy = placeCards(withThread({ x: 2688, y: 1568 }), "7", {
      "1:q": { x: 2688, y: 1568, width: 308, height: 112 }, "2:answer": { x: 3052, y: 1568, width: 420, height: 106 },
      "2:step-spec": { x: 2688, y: 1736, width: 308, height: 84 }, "2:step-papers": { x: 2688, y: 1876, width: 308, height: 84 }, "2:step-summary": { x: 2688, y: 2016, width: 308, height: 44 },
      "2:src-papers": { x: 3052, y: 1876, width: 364, height: 130 }, "2:src-spec": { x: 3052, y: 2072, width: 364, height: 112 },
    });
    expect(legacy.threads["7"]!.cards["2:src-spec"]!.y).toBe(2072);
    const healed = layoutThread({ thread: legacy.threads["7"]!, turns: [row], heights, obstacles: [] });
    expect(healed.rects["2:step-spec"]!.y).toBe(1736);
    expect(healed.rects["2:src-spec"]!.y).toBe(1736);
    settled(healed.rects);
    // Sources the student dragged away stay where they put them, and no longer hold their step or the next one down.
    const moved = moveCard(state, "7", "2:src-spec", 4200, 2800);
    const free = layoutThread({ thread: moved.threads["7"]!, turns: [row], heights, obstacles: [] });
    expect(free.rects["2:src-spec"]).toMatchObject({ x: 4200, y: 2800 });
    expect(free.rects["2:step-spec"]!.y).toBe(1736);
    expect(free.rects["2:step-papers"]!.y).toBe(1876);
    expect(free.rects["2:src-papers"]!.y).toBe(1876);
  });

  it("puts a card she wrote for a window beside that window, level with its top, without moving the rest of her row", () => {
    const thread = withThread({ x: 560, y: 560 }).threads["7"]!;
    const pdf: Rect = { x: 2240, y: 840, width: 588, height: 756 };
    const plain = layoutThread({ thread, turns: [[card("1:q", CARD_SIZE.question), card("2:answer", CARD_SIZE.answer), card("2:more")], turn(3)], heights: {}, obstacles: [pdf] });
    const row = [card("1:q", CARD_SIZE.question), card("2:answer", CARD_SIZE.answer), { ...card("2:q3"), beside: pdf }, card("2:more")];
    const { rects, added } = layoutThread({ thread, turns: [row, turn(3)], heights: { "2:q3": 300 }, obstacles: [pdf] });
    expect(added["2:q3"]).toMatchObject({ x: pdf.x + pdf.width + CARD_GAP, y: pdf.y });
    expect(intersects(rects["2:q3"]!, pdf)).toBe(false);
    // The row reads on from her answer as if the window card were not there, and the next row starts where it did.
    expect(rects["2:more"]).toEqual(plain.rects["2:more"]);
    expect(rects["3:q"]).toEqual(plain.rects["3:q"]);
    expect(overlaps(Object.values(rects))).toBe(false);
  });

  it("puts a card for a window on its left, level with it, when another window stands on its right", () => {
    const thread = withThread({ x: 560, y: 560 }).threads["7"]!;
    const pdf: Rect = { x: 2156, y: 1512, width: 588, height: 756 };
    const calculator: Rect = { x: 3052, y: 1512, width: 336, height: 532 };
    const { rects } = layoutThread({ thread, turns: [[card("1:q", CARD_SIZE.question), { ...card("2:q1"), beside: pdf }]], heights: {}, obstacles: [pdf, calculator] });
    expect(rects["2:q1"]!.y).toBe(pdf.y);
    expect(rects["2:q1"]!.x + rects["2:q1"]!.width).toBeLessThanOrEqual(pdf.x);
    expect(intersects(rects["2:q1"]!, calculator)).toBe(false);
  });

  it("puts a card for a window at the world's right edge on the window's left", () => {
    const thread = withThread({ x: 560, y: 560 }).threads["7"]!;
    const edge: Rect = { x: WORLD.width - 600, y: 1120, width: 588, height: 600 };
    const { rects } = layoutThread({ thread, turns: [[card("1:q", CARD_SIZE.question), { ...card("2:near"), beside: edge }]], heights: {}, obstacles: [edge] });
    expect(rects["2:near"]!.x + rects["2:near"]!.width).toBeLessThanOrEqual(edge.x);
    expect(rects["2:near"]!.y).toBe(edge.y);
  });

  it("puts steps that arrive after the answer under the question too, and pushes the next row down when a step grows", () => {
    let state = placeCards(withThread(), "7", { "1:q": { x: 560, y: 560, width: 308, height: 112 }, "2:answer": { x: 924, y: 560, width: 420, height: 112 }, "3:q": { x: 560, y: 784, width: 308, height: 112 } });
    const rows = [[card("1:q", CARD_SIZE.question), { ...card("2:step-a", CARD_SIZE.step), below: "1:q" }, card("2:answer", CARD_SIZE.answer)], [card("3:q", CARD_SIZE.question)]];
    const first = layoutThread({ thread: state.threads["7"]!, turns: rows, heights: { "1:q": 112, "2:answer": 112, "3:q": 112, "2:step-a": 56 }, obstacles: [] });
    // It claims the place under the question; the row below, already there, is pushed down rather than jumped over.
    expect(first.added["2:step-a"]).toMatchObject({ x: 560, y: 560 + 112 + CARD_GAP });
    expect(first.shifted["3:q"]!.y).toBeGreaterThanOrEqual(560 + 112 + CARD_GAP + 56 + CARD_GAP);
    state = placeCards(state, "7", first.added);
    // The step grows (a note and Try again): the next row moves down so nothing overlaps.
    const grown = layoutThread({ thread: state.threads["7"]!, turns: rows, heights: { "1:q": 112, "2:answer": 112, "3:q": 112, "2:step-a": 200 }, obstacles: [] });
    expect(overlaps(Object.values(grown.rects))).toBe(false);
    expect(grown.shifted["3:q"]!.y).toBeGreaterThanOrEqual(grown.rects["2:step-a"]!.y + 200 + CARD_GAP);
  });

  it("pushes cards down when a card above them grows, and never moves a card the student moved", () => {
    let state = placeCards(withThread(), "7", { "1:q": { x: 560, y: 560, width: 308, height: 112 }, "3:q": { x: 560, y: 784, width: 308, height: 112 }, "5:q": { x: 560, y: 1008, width: 308, height: 112 } });
    state = moveCard(state, "7", "5:q", 560, 1008);
    const turns = [[card("1:q", CARD_SIZE.question)], [card("3:q", CARD_SIZE.question)], [card("5:q", CARD_SIZE.question)]];
    const { rects, shifted } = layoutThread({ thread: state.threads["7"]!, turns, heights: { "1:q": 600 }, obstacles: [] });
    expect(shifted["3:q"]!.y).toBeGreaterThanOrEqual(560 + 600 + CARD_GAP);
    expect(rects["3:q"]!.y % GRID).toBe(0);
    expect(shifted["5:q"]).toBeUndefined();
    expect(rects["5:q"]).toMatchObject({ x: 560, y: 1008 });
    state = shiftCards(state, "7", shifted);
    expect(state.threads["7"]!.cards["3:q"]).toMatchObject({ y: shifted["3:q"]!.y, moved: false });
    expect(shiftCards(state, "7", shifted)).toBe(state);
    expect(shiftCards(state, "7", { "5:q": { x: 0, y: 0 } })).toBe(state);
  });

  it("moves a card of hers out from under a card the student dropped on it, and never the student's card", () => {
    let state = placeCards(withThread(), "7", { "1:q": { x: 560, y: 560, width: 308, height: 112 }, "2:answer": { x: 560, y: 1120, width: 420, height: 168 } });
    state = moveCard(state, "7", "1:q", 560, 1092);
    const { rects, shifted } = layoutThread({ thread: state.threads["7"]!, turns: [[card("1:q", CARD_SIZE.question), card("2:answer", CARD_SIZE.answer)]], heights: { "1:q": 112 }, obstacles: [] });
    expect(rects["1:q"]).toMatchObject({ x: 560, y: 1092 });
    expect(shifted["2:answer"]!.y).toBeGreaterThanOrEqual(1092 + 112 + CARD_GAP);
    expect(overlaps(Object.values(rects))).toBe(false);
  });

  it("lets a saved reply borrow its live cards' places until they are renamed", () => {
    const state = placeCards(withThread(), "7", { "live:q": { x: 1400, y: 1400, width: 308, height: 112 } });
    const { rects, added } = layoutThread({ thread: state.threads["7"]!, turns: [[card("9:q", CARD_SIZE.question)]], heights: {}, obstacles: [], fallback: { "9:q": "live:q" } });
    expect(rects["9:q"]).toMatchObject({ x: 1400, y: 1400 });
    expect(added).toEqual({});
  });

  it("wraps a long reply onto new lines and starts a new column when the world runs out below, with nothing overlapping", () => {
    const thread = withThread({ x: 2604, y: 1512 }).threads["7"]!;
    const turns = Array.from({ length: 6 }, (_, index) => turn(index * 2 + 1, "a", "b", "c", "d", "e"));
    const heights = Object.fromEntries(turns.flat().map((item) => [item.key, 560]));
    const { rects } = layoutThread({ thread, turns, heights, obstacles: [] });
    const all = Object.values(rects);
    expect(all).toHaveLength(42);
    expect(overlaps(all)).toBe(false);
    for (const rect of all) {
      expect(rect.x + rect.width).toBeLessThanOrEqual(WORLD.width);
      expect(rect.y).toBeLessThanOrEqual(WORLD.height - GRID * 2);
    }
    // Every reply reads from its question to the right; none jumps back past its question to wherever there is room.
    for (const row of turns) for (const item of row) expect(rects[item.key]!.x).toBeGreaterThanOrEqual(rects[row[0]!.key]!.x);
  });

  it("wraps a reply that has room below within one row's width", () => {
    const thread = withThread({ x: 560, y: 560 }).threads["7"]!;
    const turns = [turn(1, "a", "b", "c", "d", "e")];
    const heights = Object.fromEntries(turns.flat().map((item) => [item.key, 380]));
    const { rects } = layoutThread({ thread, turns, heights, obstacles: [] });
    const row = turns[0]!.map((item) => rects[item.key]!);
    expect(overlaps(row)).toBe(false);
    expect(Math.max(...row.map((rect) => rect.x + rect.width)) - row[0]!.x).toBeLessThanOrEqual(ROW_WIDTH);
    expect(new Set(row.map((rect) => rect.y)).size).toBeGreaterThan(1);
  });

  it("near the world's bottom, a reply reads on to the right of its question instead of wrapping where there is no room", () => {
    const thread = withThread({ x: 2604, y: WORLD.height - 700 }).threads["7"]!;
    const turns = [turn(1, "a", "b", "c")];
    const heights = Object.fromEntries(turns.flat().map((item) => [item.key, 380]));
    const { rects } = layoutThread({ thread, turns, heights, obstacles: [] });
    const row = turns[0]!.map((item) => rects[item.key]!);
    expect(overlaps(row)).toBe(false);
    for (const rect of row) {
      expect(rect.x).toBeGreaterThanOrEqual(row[0]!.x);
      expect(rect.y).toBe(row[0]!.y);
      expect(rect.x + rect.width).toBeLessThanOrEqual(WORLD.width);
      expect(rect.y + rect.height).toBeLessThanOrEqual(WORLD.height);
    }
    // In reading order, left to right.
    for (let index = 1; index < row.length; index++) expect(row[index]!.x).toBeGreaterThan(row[index - 1]!.x);
  });

  it("lays out forty cards quickly", () => {
    const thread = withThread({ x: 280, y: 280 }).threads["7"]!;
    const turns = Array.from({ length: 6 }, (_, index) => turn(index * 2 + 1, "a", "b", "c", "d", "e"));
    const started = performance.now();
    const { rects } = layoutThread({ thread, turns, heights: {}, obstacles: [{ x: 3000, y: 300, width: 588, height: 644 }] });
    expect(Object.keys(rects)).toHaveLength(42);
    expect(overlaps(Object.values(rects))).toBe(false);
    expect(performance.now() - started).toBeLessThan(150);
  });
});

describe("Sylvie canvas model", () => {
  it("persists under its own snapshot key and survives a restart", () => {
    const storage = memory();
    const store = createSnapshotStore(storage);
    const model = createSylvieCanvasModel(store);
    model.ensureThread("7", { x: 560, y: 560 });
    model.place("7", { "1:q": { x: 560, y: 560, width: 308, height: 112 } });
    model.move("7", "1:q", 840, 840);
    model.setFollow(false);
    store.flush();
    const saved = JSON.parse(storage.values.get("sylf.web.workspace.v1")!);
    expect(saved.snapshots.sylvieCanvas.threads["7"].cards["1:q"]).toMatchObject({ x: 840, y: 840, moved: true });
    expect(saved.snapshots.workspace).toBeUndefined();
    const reborn = createSylvieCanvasModel(createSnapshotStore(storage));
    expect(reborn.state().threads["7"]!.cards["1:q"]).toMatchObject({ x: 840, y: 840 });
    expect(reborn.state().follow).toBe(false);
  });
  it("tells listeners only when something changed", () => {
    const model = createSylvieCanvasModel(createSnapshotStore(memory()));
    let calls = 0;
    model.subscribe(() => calls++);
    model.ensureThread("7", { x: 0, y: 0 });
    model.ensureThread("7", { x: 0, y: 0 });
    model.setFollow(true);
    expect(calls).toBe(1);
  });
});

describe("revealArea", () => {
  const frame: Frame = { viewport: { width: 1280, height: 820 }, insets: { top: 72, right: 16, bottom: 96, left: 16 } };
  it("moves the camera only as far as it must to show an area clear of the chrome", () => {
    const model = createWorkspaceModel(createSnapshotStore(memory()));
    model.setFrame(frame);
    const before = model.state().camera;
    model.revealArea({ x: before.x - 100, y: before.y - 100, width: 200, height: 200 });
    expect(model.state().camera).toEqual(before);
    model.revealArea({ x: before.x + 2000, y: before.y, width: 420, height: 300 });
    const after = model.state().camera;
    expect(after.x).toBeGreaterThan(before.x);
    expect(after.zoom).toBe(before.zoom);
  });
});

describe("Sylvie's presence", () => {
  const frame: Frame = { viewport: { width: 1280, height: 820 }, insets: { top: 72, right: 16, bottom: 96, left: 16 } };
  it("is a window by default, on the canvas only in the free layout, and gone while minimized", () => {
    let state = openWindow(openWindow(INITIAL_WORKSPACE, "sylvie", frame).state, "sylvie", frame).state;
    const [first, second] = state.windows;
    expect(canvasSylvieWindow(state)).toBeNull();
    state = setToolState(state, first!.id, { presence: "canvas" });
    expect(canvasSylvieWindow(state)?.id).toBe(first!.id);
    expect(canvasSylvieWindow(applyLayout(state, "split", frame))).toBeNull();
    expect(canvasSylvieWindow(minimizeWindow(state, first!.id))).toBeNull();
    expect(presencePatches(state, second!.id, "canvas")).toEqual([{ id: first!.id, presence: "window" }, { id: second!.id, presence: "canvas" }]);
    expect(presencePatches(state, first!.id, "window")).toEqual([{ id: first!.id, presence: "window" }]);
  });
});

describe("her branches (Stage 6)", () => {
  const lane = (key: string, name: string, size: { width: number; height: number } = CARD_SIZE.card): FlowCard => ({ key, size, lane: name });
  const row = () => [card("1:q", CARD_SIZE.question), card("2:answer", CARD_SIZE.answer), lane("2:a1", "learn"), lane("2:b1", "practise"), lane("2:a2", "learn"), lane("2:b2", "practise"), lane("2:c1", "check")];

  it("puts each branch on a line of its own under the turn, in the order she started them, lined up with her answer", () => {
    const { rects } = layoutThread({ thread: withThread().threads["7"]!, turns: [row()], heights: {}, obstacles: [] });
    const answer = rects["2:answer"]!;
    for (const key of ["2:a1", "2:b1", "2:c1"]) expect(rects[key]!.x).toBe(answer.x);
    expect(rects["2:a1"]!.y).toBeGreaterThanOrEqual(answer.y + answer.height + CARD_GAP);
    expect(rects["2:b1"]!.y).toBeGreaterThanOrEqual(rects["2:a1"]!.y + rects["2:a1"]!.height + CARD_GAP);
    expect(rects["2:c1"]!.y).toBeGreaterThanOrEqual(rects["2:b1"]!.y + rects["2:b1"]!.height + CARD_GAP);
    // Each next card of a branch reads on to the right of the one before it, level with it, whatever she wrote in between.
    expect(rects["2:a2"]).toMatchObject({ x: rects["2:a1"]!.x + rects["2:a1"]!.width + CARD_GAP, y: rects["2:a1"]!.y });
    expect(rects["2:b2"]).toMatchObject({ x: rects["2:b1"]!.x + rects["2:b1"]!.width + CARD_GAP, y: rects["2:b1"]!.y });
    expect(overlaps(Object.values(rects))).toBe(false);
  });

  it("keeps a branch one level line when a card above it grows, and puts the next turn below every branch", () => {
    const first = layoutThread({ thread: withThread().threads["7"]!, turns: [row()], heights: {}, obstacles: [] });
    const thread = placeCards(withThread(), "7", first.added).threads["7"]!;
    const { rects } = layoutThread({ thread, turns: [row(), turn(3)], heights: { "2:a1": 700 }, obstacles: [] });
    expect(rects["2:b1"]!.y).toBeGreaterThanOrEqual(rects["2:a1"]!.y + 700 + CARD_GAP);
    expect(rects["2:b2"]!.y).toBe(rects["2:b1"]!.y);
    expect(rects["3:q"]!.y).toBeGreaterThanOrEqual(rects["2:c1"]!.y + rects["2:c1"]!.height + CARD_GAP);
    expect(overlaps(Object.values(rects))).toBe(false);
  });

  it("widens a card she is still writing when its content needs it, moving the rest of its branch to the right", () => {
    const first = layoutThread({ thread: withThread().threads["7"]!, turns: [row()], heights: {}, obstacles: [] });
    const state = placeCards(withThread(), "7", first.added);
    const wide = row().map((item) => (item.key === "2:a1" ? { ...item, size: { width: GRID * 24, height: CARD_SIZE.card.height } } : item));
    const grown = layoutThread({ thread: state.threads["7"]!, turns: [wide], heights: {}, obstacles: [], growing: ["2:a1"] });
    expect(grown.widened).toEqual({ "2:a1": GRID * 24 });
    expect(grown.rects["2:a2"]!.x).toBeGreaterThanOrEqual(grown.rects["2:a1"]!.x + GRID * 24 + CARD_GAP);
    expect(overlaps(Object.values(grown.rects))).toBe(false);
    // Kept once, only ever wider, and never for a card the student moved.
    const kept = widenCards(state, "7", grown.widened);
    expect(kept.threads["7"]!.cards["2:a1"]!.width).toBe(GRID * 24);
    expect(widenCards(kept, "7", grown.widened)).toBe(kept);
    expect(widenCards(kept, "7", { "2:a1": GRID * 10 })).toBe(kept);
    const moved = moveCard(state, "7", "2:b1", 2000, 2000);
    expect(widenCards(moved, "7", { "2:b1": GRID * 24 })).toBe(moved);
    // A finished card is not widened again by the layout.
    expect(layoutThread({ thread: state.threads["7"]!, turns: [wide], heights: {}, obstacles: [] }).widened).toEqual({});
  });

  it("finds a free place quickly in the large world", () => {
    const crowd: Rect[] = Array.from({ length: 60 }, (_, index) => ({ x: 560 + (index % 10) * 476, y: 560 + Math.floor(index / 10) * 336, width: 420, height: 300 }));
    const started = performance.now();
    const rect = placeCard({ x: 560, y: 560 }, CARD_SIZE.card, crowd, CARD_GAP);
    expect(performance.now() - started).toBeLessThan(50);
    expect(crowd.some((other) => intersects(rect, other))).toBe(false);
    // With no room nearby, the search ranges over the whole world and still ends quickly.
    const wall: Rect[] = [{ x: 0, y: 0, width: GRID * 200, height: GRID * 200 }];
    const later = performance.now();
    const far = placeCard({ x: 560, y: 560 }, CARD_SIZE.card, wall, CARD_GAP);
    expect(performance.now() - later).toBeLessThan(80);
    expect(intersects(far, wall[0]!)).toBe(false);
  });
});

