import { describe, expect, it } from "vitest";
import { CANVAS_TURNS, buildTurns, livePlaces, type ThreadMessage } from "./turns";

const reply = ':::card id=topics title="Topics"\n- a\n:::\nAnd that is the answer.';
const thread = (turns: number): ThreadMessage[] => Array.from({ length: turns }, (_, index) => [
  { id: index * 2 + 1, type: "USER", content: `Question ${index + 1}` },
  { id: index * 2 + 2, type: "INFO", content: reply },
]).flat();

describe("buildTurns", () => {
  it("makes one row per turn: the question, her answer, then her cards", () => {
    const { turns, last } = buildTurns({ messages: thread(2), live: null, prefix: "lx", proposal: null });
    expect(turns.map((row) => row.map((card) => `${card.kind}:${card.key}`))).toEqual([
      ["question:1:q", "answer:2:answer", "card:2:topics"],
      ["question:3:q", "answer:4:answer", "card:4:topics"],
    ]);
    expect(turns[0]![2]).toMatchObject({ title: "Topics", body: "- a" });
    expect(last).toEqual({ question: "3", reply: "4" });
  });

  it("keeps only the most recent turns", () => {
    const { turns } = buildTurns({ messages: thread(CANVAS_TURNS + 3), live: null, prefix: "lx", proposal: null });
    expect(turns).toHaveLength(CANVAS_TURNS);
    expect(turns[0]![0]!.key).toBe(`${3 * 2 + 1}:q`);
  });

  it("shows a reply while it arrives under its own prefix, with a status card before any text", () => {
    const waiting = buildTurns({ messages: thread(1), live: { asked: "Next?", text: "", working: true, status: "Reading your stats" }, prefix: "l9", proposal: null });
    expect(waiting.turns[1]!.map((card) => `${card.kind}:${card.key}:${card.open}`)).toEqual(["question:l9:q:false", "status:l9:status:true"]);
    expect(waiting.turns[1]![1]!.body).toBe("Reading your stats");
    const writing = buildTurns({ messages: thread(1), live: { asked: "Next?", text: ':::card id=plan title="Plan"\n- one', working: true, status: null }, prefix: "l9", proposal: null });
    expect(writing.turns[1]!.map((card) => `${card.key}:${card.open}`)).toEqual(["l9:q:false", "l9:plan:true"]);
  });

  it("adds a proposal to the newest turn once she has finished, never while she writes", () => {
    const done = buildTurns({ messages: thread(1), live: null, prefix: "lx", proposal: { summary: "Move the quest to Friday" } });
    expect(done.turns[0]!.at(-1)).toMatchObject({ kind: "proposal", key: "2:proposal", body: "Move the quest to Friday" });
    const writing = buildTurns({ messages: thread(1), live: { asked: "x", text: "y", working: true, status: null }, prefix: "l1", proposal: { summary: "s" } });
    expect(writing.turns.flat().some((card) => card.kind === "proposal")).toBe(false);
  });

  it("titles a question by its first words, and a picture with no words as a picture", () => {
    const long = buildTurns({ messages: [{ id: 1, type: "USER", content: "word ".repeat(40) }], live: null, prefix: "l", proposal: null });
    expect(long.turns[0]![0]!.title.length).toBeLessThanOrEqual(48);
    expect(buildTurns({ messages: [{ id: 1, type: "USER", content: "" }], live: null, prefix: "l", proposal: null }).turns[0]![0]!.title).toBe("Picture");
  });
});

describe("livePlaces", () => {
  it("hands a saved reply the places its live cards had, and nothing while the live row still shows", () => {
    const placed = { "l9:q": {}, "l9:topics": {}, "l9:answer": {} };
    const saved = buildTurns({ messages: thread(2), live: null, prefix: "l9", proposal: null });
    expect(livePlaces(saved, "l9", placed)).toEqual({ "3:q": "l9:q", "4:answer": "l9:answer", "4:topics": "l9:topics" });
    const showing = buildTurns({ messages: thread(1), live: { asked: "x", text: "", working: true, status: null }, prefix: "l9", proposal: null });
    expect(livePlaces(showing, "l9", placed)).toEqual({});
    expect(livePlaces(saved, "l9", {})).toEqual({});
    expect(livePlaces(saved, "l9", { ...placed, "3:q": {} })).toEqual({ "4:answer": "l9:answer", "4:topics": "l9:topics" });
  });
});
