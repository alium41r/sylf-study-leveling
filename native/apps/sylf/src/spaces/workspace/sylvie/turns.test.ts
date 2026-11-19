import { describe, expect, it } from "vitest";
import { CARD_SIZE, GRID } from "@sylf/spaces";
import { CANVAS_TURNS, branchLabel, buildTurns, contentWidth, livePlaces, type ThreadMessage } from "./turns";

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

describe("steps and questions", () => {
  const steps = [{ id: "topics", title: "Find the topics", status: "done" as const }, { id: "plan", title: "Make a plan", status: "failed" as const, note: "Not finished" }];
  const question = { id: "board", text: "Which exam board?", choices: ["AQA", "OCR"], allowFree: true };

  it("hang her steps in a column under the question and end the row on her question", () => {
    const { turns } = buildTurns({ messages: [{ id: 1, type: "USER", content: "Help" }, { id: 2, type: "INFO", content: "Here is a start.", steps, question }], live: null, prefix: "lx", proposal: null });
    expect(turns[0]!.map((card) => `${card.kind}:${card.key}:${card.below ?? ""}`)).toEqual(["question:1:q:", "step:2:step-topics:1:q", "step:2:step-plan:2:step-topics", "answer:2:answer:", "ask:2:ask:"]);
    expect(turns[0]![4]!.ask).toEqual({ question, answerable: true, answer: null });
  });

  it("leave out an answer card that only repeats her question", () => {
    const { turns } = buildTurns({ messages: [{ id: 1, type: "USER", content: "Help" }, { id: 2, type: "INFO", content: "Which exam board?", question }], live: null, prefix: "lx", proposal: null });
    expect(turns[0]!.map((card) => card.kind)).toEqual(["question", "ask"]);
  });

  it("offer the choices only while nothing has come after the question, and show the answer under it", () => {
    const answered = buildTurns({ messages: [{ id: 2, type: "INFO", content: "Which exam board?", question: { ...question, answer: "AQA" } }, { id: 3, type: "USER", content: "AQA" }, { id: 4, type: "INFO", content: "Great." }], live: null, prefix: "lx", proposal: null });
    expect(answered.turns[0]!.find((card) => card.kind === "ask")!.ask).toMatchObject({ answerable: false, answer: "AQA" });
    const sending = buildTurns({ messages: [{ id: 2, type: "INFO", content: "Which exam board?", question }], live: { asked: "OCR", text: "", working: true, status: null, answering: "board" }, prefix: "l1", proposal: null });
    expect(sending.turns[0]!.find((card) => card.kind === "ask")!.ask).toMatchObject({ answerable: false, answer: "OCR" });
  });

  it("show a live turn's steps and question as they arrive, answerable once she has finished", () => {
    const live = { asked: "Help", text: "", working: true, status: "Working on Find the topics", steps: [{ id: "topics", title: "Find the topics", status: "searching" as const }] };
    const working = buildTurns({ messages: [], live, prefix: "l1", proposal: null });
    expect(working.turns[0]!.map((card) => `${card.kind}:${card.key}`)).toEqual(["question:l1:q", "step:l1:step-topics", "status:l1:status"]);
    const asked = buildTurns({ messages: [], live: { ...live, working: false, text: "Which exam board?", question }, prefix: "l1", proposal: null });
    expect(asked.turns[0]!.map((card) => `${card.kind}:${card.key}`)).toEqual(["question:l1:q", "step:l1:step-topics", "ask:l1:ask"]);
    expect(asked.turns[0]![2]!.ask!.answerable).toBe(true);
  });

  it("are redrawn from a reloaded thread: the stored reply's trailers become the same cards", async () => {
    const { readSylvieTrailers } = await import("@sylf/backend");
    const stored = ["Here is a start.", "", "```sylf-trail", JSON.stringify({ steps }), "```", "", "```sylf-question", JSON.stringify({ ...question, answer: "AQA" }), "```"].join("\n");
    const read = readSylvieTrailers(stored);
    const reloaded = buildTurns({ messages: [{ id: 1, type: "USER", content: "Help" }, { id: 2, type: "INFO", content: read.content, steps: read.steps, question: read.question ?? undefined }], live: null, prefix: "lx", proposal: null });
    expect(reloaded.turns[0]!.map((card) => card.key)).toEqual(["1:q", "2:step-topics", "2:step-plan", "2:answer", "2:ask"]);
    expect(reloaded.turns[0]![2]!.step).toEqual(steps[1]);
    expect(reloaded.turns[0]![3]!.body).toBe("Here is a start.");
    expect(reloaded.turns[0]![4]!.ask).toEqual({ question: { ...question, answer: "AQA" }, answerable: false, answer: "AQA" });
  });

  it("hand the saved reply the places its live steps and question had", () => {
    const placed = { "l9:q": {}, "l9:step-topics": {}, "l9:ask": {} };
    const saved = buildTurns({ messages: [{ id: 3, type: "USER", content: "Help" }, { id: 4, type: "INFO", content: "Which exam board?", steps, question }], live: null, prefix: "l9", proposal: null });
    expect(livePlaces(saved, "l9", placed)).toEqual({ "3:q": "l9:q", "4:step-topics": "l9:step-topics", "4:ask": "l9:ask" });
  });
});

describe("cards for a window", () => {
  it("remember the window she wrote them for, and only a window", () => {
    const content = [':::card id=q3 title="Question 3" near=window:w2', "Resolve along the slope.", ":::", ':::card id=other title="Other" near=card:q3', "x", ":::"].join("\n");
    const { turns } = buildTurns({ messages: [{ id: 1, type: "USER", content: "What is question 3?" }, { id: 2, type: "INFO", content }], live: null, prefix: "l1", proposal: null });
    const cards = turns[0]!.filter((card) => card.kind === "card");
    expect(cards.map((card) => card.nearWindow)).toEqual(["w2", undefined]);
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

  it("puts a step's sources on a card to its right (read pages first), and sources for no step on one card after her words", () => {
    const steps = [{ id: "syllabus", title: "Syllabus", status: "done" as const }, { id: "papers", title: "Past papers", status: "failed" as const, note: "Search took too long" }];
    const sources = [
      { step: "syllabus", url: "https://example.org/notes", site: "example.org", title: "Notes" },
      { step: "syllabus", url: "https://cambridgeinternational.org/9231.pdf", site: "cambridgeinternational.org", title: "9231 syllabus", read: true as const },
      { url: "https://loose.example/", site: "loose.example", title: "Loose" },
      { step: "gone", url: "https://gone.example/", site: "gone.example", title: "Step she never showed" },
    ];
    const messages: ThreadMessage[] = [{ id: 1, type: "USER", content: "Help me with M1" }, { id: 2, type: "INFO", content: "Here is the plan.", steps, sources }];
    const { turns } = buildTurns({ messages, live: null, prefix: "lx", proposal: null });
    expect(turns[0]!.map((card) => `${card.kind}:${card.key}`)).toEqual(["question:1:q", "step:2:step-syllabus", "source:2:src-syllabus", "step:2:step-papers", "answer:2:answer", "source:2:sources"]);
    const card = turns[0]![2]!;
    expect(card).toMatchObject({ title: "cambridgeinternational.org · +1 more", after: "2:step-syllabus" });
    expect(card.sources!.map((source) => source.title)).toEqual(["9231 syllabus", "Notes"]);
    expect(turns[0]![1]!.sources).toHaveLength(2);
    expect(turns[0]![3]).toMatchObject({ below: "2:step-syllabus" });
    expect(turns[0]![3]!.sources).toBeUndefined();
    expect(turns[0]![5]).toMatchObject({ title: "loose.example · +1 more" });
    expect(turns[0]![5]!.after).toBeUndefined();
    // While she works, the live turn shows them the same way.
    const live = buildTurns({ messages: [], live: { asked: "Help me with M1", text: "Let me look.", working: true, status: null, steps, sources: sources.slice(0, 2) }, prefix: "l9", proposal: null });
    expect(live.turns[0]!.map((item) => item.key)).toEqual(["l9:q", "l9:step-syllabus", "l9:src-syllabus", "l9:step-papers", "l9:answer"]);
  });
});

describe("her branches and card widths (Stage 6)", () => {
  it("numbers each card within its branch, whatever case she wrote the name in", () => {
    const content = [
      "Here is a plan.",
      ':::card id=idea title="The idea" branch=Understand', "a", ":::",
      ':::card id=deck title="Deck one" branch=Practise', "b", ":::",
      ':::card id=more title="More" branch=understand', "c", ":::",
      ':::card id=free title="Loose"', "d", ":::",
    ].join("\n");
    const { turns } = buildTurns({ messages: [{ id: 1, type: "USER", content: "Teach me" }, { id: 2, type: "INFO", content }], live: null, prefix: "lx", proposal: null });
    const branches = Object.fromEntries(turns[0]!.map((card) => [card.key, card.branch ?? null]));
    expect(branches["2:idea"]).toEqual({ name: "Understand", key: "understand", at: 1, of: 2, branches: 2 });
    expect(branches["2:more"]).toEqual({ name: "understand", key: "understand", at: 2, of: 2, branches: 2 });
    expect(branches["2:deck"]).toEqual({ name: "Practise", key: "practise", at: 1, of: 1, branches: 2 });
    expect(branchLabel(branches["2:more"]!)).toBe("understand · 2 of 2");
    expect(branchLabel(branches["2:deck"]!)).toBe("Practise");
    expect(branchLabel({ name: "Drawing", key: "drawing", at: 1, of: 1, branches: 1 })).toBeNull();
    expect(branchLabel(undefined)).toBeNull();
    expect(branches["2:free"]).toBeNull();
    expect(branches["2:answer"]).toBeNull();
  });

  it("makes a card wide enough for a table of many columns, a wide drawing or a graph, and no wider than the canvas allows", () => {
    expect(contentWidth("Just words.")).toBe(CARD_SIZE.card.width);
    expect(contentWidth("| a | b |\n| - | - |\n| 1 | 2 |")).toBe(CARD_SIZE.card.width);
    expect(contentWidth("| Term | Meaning | Example | Where it is used |\n| - | - | - | - |")).toBeGreaterThan(CARD_SIZE.card.width);
    expect(contentWidth(`| ${Array.from({ length: 9 }, (_, index) => `Column ${index}`).join(" | ")} |`)).toBe(CARD_SIZE.max);
    expect(contentWidth('```svg\n<svg viewBox="0 0 600 300"><rect/></svg>\n```')).toBe(GRID * 21);
    expect(contentWidth('```svg\n<svg viewBox="0 0 300 300"><rect/></svg>\n```')).toBe(CARD_SIZE.card.width);
    expect(contentWidth('```plot\n{}\n```')).toBe(GRID * 19);
    expect(contentWidth("x") % GRID).toBe(0);
  });
});

