import { describe, expect, it } from "vitest";
import { CARD_LIMITS, splitCards } from "@/lib/ai/sylvie/rich/cards";

describe("splitCards", () => {
  it("leaves a reply with no cards as its answer", () => {
    expect(splitCards("Hello.\n\n- a\n- b\n")).toEqual({ segments: [{ kind: "text", body: "Hello.\n\n- a\n- b" }], cards: [], answer: "Hello.\n\n- a\n- b" });
    expect(splitCards("")).toEqual({ segments: [], cards: [], answer: "" });
  });

  it("reads complete cards in order, with their attributes, and the text around them as the answer", () => {
    const split = splitCards([
      "Here is a plan.",
      ':::card id=topics title="Mechanics topics" near=answer',
      "| Topic | Paper |", "| --- | --- |", "| Projectiles | 4 |",
      ":::",
      "Between the cards.",
      ":::card id='diagram' title='Forces' near=card:topics",
      "```svg", "<svg/>", "```",
      ":::",
      "Good luck!",
    ].join("\n"));
    expect(split.segments.map((segment) => segment.kind === "card" ? `card:${segment.id}` : `text:${segment.body}`)).toEqual(["text:Here is a plan.", "card:topics", "text:Between the cards.", "card:diagram", "text:Good luck!"]);
    expect(split.cards[0]).toEqual({ kind: "card", id: "topics", title: "Mechanics topics", near: { kind: "answer" }, branch: null, body: "| Topic | Paper |\n| --- | --- |\n| Projectiles | 4 |", open: false, truncated: false });
    expect(split.cards[1]).toMatchObject({ id: "diagram", title: "Forces", near: { kind: "card", id: "topics" }, body: "```svg\n<svg/>\n```" });
    expect(split.answer).toBe("Here is a plan.\n\nBetween the cards.\n\nGood luck!");
  });

  it("returns a card still being written as open, and holds back a half-written directive while live", () => {
    const partial = 'Intro\n:::card id=a title="Checklist"\n- [ ] one\n- [ ] tw';
    expect(splitCards(partial, { live: true }).cards).toEqual([{ kind: "card", id: "a", title: "Checklist", near: null, branch: null, body: "- [ ] one\n- [ ] tw", open: true, truncated: false }]);
    expect(splitCards("Intro\n:::ca", { live: true })).toMatchObject({ answer: "Intro", cards: [] });
    expect(splitCards('Intro\n:::card id=a\nbody\n::', { live: true }).cards[0]).toMatchObject({ body: "body", open: true });
    expect(splitCards("Intro\n:::ca").answer).toBe("Intro\n:::ca");
  });

  it("is tolerant: a missing close, missing or duplicate ids, unknown hints and spacing", () => {
    const split = splitCards([":::card title=One", "a", "::: card id=x near=elsewhere", "b", ":::", ":::CARD id=x", "c", ":::", ":::card id=\"Weird ID!!\"", "d"].join("\n"));
    expect(split.cards.map((card) => [card.id, card.title, card.near, card.body, card.open])).toEqual([
      ["card-1", "One", null, "a", false], ["x", "", null, "b", false], ["x-2", "", null, "c", false], ["weird-id", "", null, "d", true],
    ]);
  });

  it("treats directives inside a code fence as code, and a fence inside a card as the card's", () => {
    const split = splitCards(["```md", ":::card id=no", ":::", "```", ":::card id=yes", "```", ":::", "```", ":::"].join("\n"));
    expect(split.cards.map((card) => [card.id, card.body])).toEqual([["yes", "```\n:::\n```"]]);
    expect(split.answer).toBe("```md\n:::card id=no\n:::\n```");
  });

  it("bounds hostile input: titles, ids, card count and card size", () => {
    const longTitle = splitCards(`:::card id=${"i".repeat(200)} title="${"t".repeat(500)}"\nx\n:::`).cards[0]!;
    expect(longTitle.id).toHaveLength(CARD_LIMITS.id);
    expect(longTitle.title.length).toBeLessThanOrEqual(CARD_LIMITS.title);
    const many = splitCards(Array.from({ length: CARD_LIMITS.cards + 3 }, (_, index) => `:::card id=c${index} title="T${index}"\nbody ${index}\n:::`).join("\n"));
    expect(many.cards).toHaveLength(CARD_LIMITS.cards);
    expect(many.answer).toContain("**T21**\n\nbody 21");
    expect(many.answer).toContain("body 22");
    const huge = splitCards(`:::card id=big\n${"x".repeat(CARD_LIMITS.body + 50)}\n:::`).cards[0]!;
    expect(huge.body).toHaveLength(CARD_LIMITS.body);
    expect(huge.truncated).toBe(true);
    expect(splitCards(':::card id=a title="<script>alert(1)</script>" near=window:../../etc\nx\n:::').cards[0]).toMatchObject({ title: "<script>alert(1)</script>", near: null });
    expect(() => splitCards(null as unknown as string)).not.toThrow();
  });

  it("reads quickly even for a long reply", () => {
    const text = Array.from({ length: 2000 }, (_, index) => (index % 50 === 0 ? `:::card id=c${index}` : index % 50 === 49 ? ":::" : `line ${index} with some words`)).join("\n");
    const started = performance.now();
    splitCards(text, { live: true });
    expect(performance.now() - started).toBeLessThan(100);
  });
  it("reads a title whose closing quote was cut off as the rest of its line", () => {
    // Stage 6 live run: a reply stopped mid-directive showed a card titled "\"Launch,".
    const [card] = splitCards(':::card id=launch title="Launch, peak and landing conditions\nWords.\n:::').cards;
    expect(card).toMatchObject({ id: "launch", title: "Launch, peak and landing conditions" });
    expect(splitCards(':::card id=a title="Two words" near=answer\nx\n:::').cards[0]).toMatchObject({ title: "Two words", near: { kind: "answer" } });
  });
  it("holds a card back while its first line is still arriving, so its place is chosen knowing which window it is for", () => {
    const full = 'Question 1 asks about a block.\n\n:::card id=q1 near=window:w29 title="Question 1 summary"\n**Setup:** block.';
    const start = full.indexOf(":::card");
    const end = full.indexOf("\n", start);
    for (let cut = start; cut < end; cut++) expect(splitCards(full.slice(0, cut), { live: true }).cards, full.slice(start, cut)).toEqual([]);
    expect(splitCards(full.slice(0, end + 1), { live: true }).cards[0]).toMatchObject({ id: "q1", near: { kind: "window", id: "w29" }, title: "Question 1 summary", open: true });
    // A finished reply reads its last line as it stands.
    expect(splitCards(':::card id=z near=answer', {}).cards[0]).toMatchObject({ id: "z" });
  });
  it("reads the branch she put a card in as plain words", () => {
    const read = (attributes: string) => splitCards(`:::card id=a ${attributes}\nx\n:::`).cards[0]!.branch;
    expect(read('branch=Practice')).toBe("Practice");
    expect(read('branch="Test yourself" title="Quiz"')).toBe("Test yourself");
    expect(read("branch=worked_examples")).toBe("worked examples");
    // Unquoted words run to the next attribute or the end of the line (Stage 6 live run: "Dots and angles" read as "Dots").
    expect(read("branch=Dots and angles")).toBe("Dots and angles");
    expect(splitCards(":::card id=dot branch=Dots and angles near=answer title=Scalar product\nx\n:::").cards[0]).toMatchObject({ id: "dot", branch: "Dots and angles", near: { kind: "answer" }, title: "Scalar product" });
    expect(read('branch="**$x^2$** <b>"')).toBe("x2 b");
    expect(read('branch="---"')).toBeNull();
    expect(read('title="No branch"')).toBeNull();
    expect(read(`branch="${"long ".repeat(20)}"`)!.length).toBeLessThanOrEqual(CARD_LIMITS.branch);
  });
});
