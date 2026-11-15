import { describe, expect, it } from "vitest";
import { NOTE_BLOCK_LIMITS, alreadyInNote, cardToNoteBlocks } from "./note-blocks";

describe("a card as note blocks", () => {
  it("keeps headings, lists, checklists, quotes, code, tables and inline styles as BlockNote blocks", () => {
    const blocks = cardToNoteBlocks(["Weight is **mg**, *down*, and `F = ma` with $x^2$ and [a link](https://example.com).", "## Steps", "1. Draw it", "2. Resolve", "- [x] Units", "- [ ] Check", "> Keep units in newtons.", "```python", "print(1)", "```", "| Force | Size |", "| --- | --- |", "| Weight | mg |"].join("\n"), "On a slope");
    expect(blocks[0]).toEqual({ type: "heading", props: { level: 2 }, content: [{ type: "text", text: "On a slope", styles: {} }] });
    expect(blocks[1]).toEqual({ type: "paragraph", content: [
      { type: "text", text: "Weight is ", styles: {} }, { type: "text", text: "mg", styles: { bold: true } }, { type: "text", text: ", ", styles: {} }, { type: "text", text: "down", styles: { italic: true } },
      { type: "text", text: ", and ", styles: {} }, { type: "text", text: "F = ma", styles: { code: true } }, { type: "text", text: " with ", styles: {} }, { type: "text", text: "x²", styles: {} },
      { type: "text", text: " and ", styles: {} }, { type: "link", href: "https://example.com", content: [{ type: "text", text: "a link", styles: {} }] }, { type: "text", text: ".", styles: {} },
    ] });
    expect(blocks.map((block) => block.type)).toEqual(["heading", "paragraph", "heading", "numberedListItem", "numberedListItem", "checkListItem", "checkListItem", "quote", "codeBlock", "table"]);
    expect(blocks[5]).toMatchObject({ props: { checked: true } });
    expect(blocks[8]).toMatchObject({ props: { language: "python" }, content: [{ text: "print(1)" }] });
    expect(blocks[9]).toMatchObject({ content: { type: "tableContent", rows: [{ cells: [[{ text: "Force", styles: { bold: true } }], [{ text: "Size", styles: { bold: true } }]] }, { cells: [[{ text: "Weight" }], [{ text: "mg" }]] }] } });
  });

  it("keeps what a note cannot draw as words: callouts, charts, flashcards, a quiz and a drawing's labels", () => {
    const blocks = cardToNoteBlocks([
      "> [!tip] Remember", "> Units first.",
      "```chart", JSON.stringify({ type: "bar", title: "Marks", labels: ["P1", "P2"], series: [{ name: "Score", values: [40, 55] }] }), "```",
      "```flashcards", JSON.stringify([{ front: "Newton", back: "kg m/s²" }]), "```",
      "```quiz", JSON.stringify([{ question: "g on Earth?", choices: ["9.8", "1.6"], answer: 0 }]), "```",
      "```svg", '<svg viewBox="0 0 10 10"><text x="1" y="5">Weight</text><script>alert(1)</script></svg>', "```",
    ].join("\n"));
    const json = JSON.stringify(blocks);
    expect(blocks[0]).toMatchObject({ type: "quote", content: [{ text: "Tip: ", styles: { bold: true } }, { text: "Remember" }] });
    expect(json).toContain('"text":"Marks"');
    expect(blocks.find((block) => block.type === "table")).toMatchObject({ content: { rows: [{}, { cells: [[{ text: "P1" }], [{ text: "40" }]] }, { cells: [[{ text: "P2" }], [{ text: "55" }]] }] } });
    expect(json).toContain("Newton");
    expect(json).toContain("Answer: 9.8");
    expect(json).toContain("Drawing from Sylvie");
    expect(json).toContain(": Weight");
    expect(json).not.toContain("alert");
    expect(json).not.toContain("<svg");
  });

  it("tells when a note already holds a card's words, and never guesses from a short card", () => {
    expect(alreadyInNote("Equidistant points lie on the **perpendicular bisector**.", "Question 1\nFor your note\nEquidistant points lie on the perpendicular bisector.")).toBe(true);
    expect(alreadyInNote("- Equidistant points lie on the perpendicular bisector.", "Question 1")).toBe(false);
    expect(alreadyInNote("Yes.", "Yes. Something else")).toBe(false);
  });

  it("is never empty, and stays bounded however long the card", () => {
    expect(cardToNoteBlocks("", "Just a title")).toEqual([{ type: "heading", props: { level: 2 }, content: [{ type: "text", text: "Just a title", styles: {} }] }]);
    expect(cardToNoteBlocks("")).toEqual([{ type: "paragraph", content: [{ type: "text", text: "From Sylvie", styles: {} }] }]);
    const long = cardToNoteBlocks(Array.from({ length: 600 }, (_, index) => `- item ${index} ${"x".repeat(80)}`).join("\n"));
    expect(long.length).toBeLessThanOrEqual(NOTE_BLOCK_LIMITS.blocks + 1);
    expect(JSON.stringify(long).length).toBeLessThanOrEqual(NOTE_BLOCK_LIMITS.bytes + 200);
    expect(JSON.stringify(long.at(-1))).toContain("too long");
  });
});
