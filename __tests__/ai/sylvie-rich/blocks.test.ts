// Splitting a reply into Markdown and the website's own blocks (`lib/ai/sylvie/rich/blocks.ts`).
import { describe, expect, it } from "vitest";
import { hasRichSegments, splitRichBlocks } from "@/lib/ai/sylvie/rich/blocks";

const cards = '```flashcards\n[{"front":"Newton\'s first law","back":"An object stays at rest or in uniform motion unless a force acts."}]\n```';

describe("splitRichBlocks", () => {
  it("leaves plain Markdown as one segment", () => {
    const text = "## Heading\n\nSome **bold** text and $x^2$.\n\n- a\n- b";
    expect(splitRichBlocks(text)).toEqual([{ kind: "markdown", text }]);
    expect(hasRichSegments(splitRichBlocks(text))).toBe(false);
  });

  it("draws a checked payload between the Markdown around it", () => {
    const segments = splitRichBlocks(`Before.\n\n${cards}\n\nAfter.`);
    expect(segments.map((segment) => segment.kind)).toEqual(["markdown", "payload", "markdown"]);
    expect(segments[1]).toMatchObject({ kind: "payload", payload: { kind: "flashcards", cards: [{ front: "Newton's first law" }] } });
    expect(hasRichSegments(segments)).toBe(true);
  });

  it("keeps a refused payload as code, exactly as written", () => {
    const bad = '```quiz\n{"not":"a quiz"}\n```';
    expect(splitRichBlocks(`Look:\n${bad}`)).toEqual([{ kind: "markdown", text: `Look:\n${bad}` }]);
  });

  it("waits on an unclosed payload while live, and shows it as code once finished", () => {
    const open = 'Here:\n\n```plot\n{"functions":["x^2"';
    expect(splitRichBlocks(open, { live: true })).toEqual([{ kind: "markdown", text: "Here:" }, { kind: "pending", payload: "plot" }]);
    const done = splitRichBlocks(open);
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ kind: "markdown" });
    expect((done[0] as { text: string }).text.endsWith("```")).toBe(true);
  });

  it("never reads payloads or callouts inside another code fence", () => {
    const text = "````markdown\n```quiz\n[]\n```\n> [!tip] Not a callout\n````";
    expect(splitRichBlocks(text)).toEqual([{ kind: "markdown", text }]);
  });

  it("reads callouts, their synonyms and their bodies, two levels deep", () => {
    const segments = splitRichBlocks("> [!hint] Remember\n> Units matter.\n>\n> > [!warning]\n> > Check signs.\n\nDone.");
    expect(segments[0]).toMatchObject({ kind: "callout", tone: "tip", title: "Remember" });
    const inner = (segments[0] as { segments: unknown[] }).segments;
    expect(inner[0]).toEqual({ kind: "markdown", text: "Units matter." });
    expect(inner[1]).toMatchObject({ kind: "callout", tone: "warning", title: "" });
    expect(segments[1]).toEqual({ kind: "markdown", text: "Done." });
    expect(splitRichBlocks("> [!whatever] Hi\n> body")[0]).toMatchObject({ tone: "note" });
  });

  it("reads fence aliases, 4-backtick and tilde fences, and keeps invalid alias fences as code", () => {
    expect(splitRichBlocks('```graph\n{"functions":["x^2"]}\n```')[0]).toMatchObject({ kind: "payload", payload: { kind: "plot" } });
    expect(splitRichBlocks('````diagram\n<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>\n````')[0]).toMatchObject({ kind: "payload", payload: { kind: "svg" } });
    expect(splitRichBlocks('~~~worked-steps json\n{"steps":["First step"]}\n~~~')[0]).toMatchObject({ kind: "payload", payload: { kind: "steps" } });
    expect(splitRichBlocks('```flashcard\n[{"front":"Q","back":"A"}]\n```')[0]).toMatchObject({ kind: "payload", payload: { kind: "flashcards" } });
    const rawGraph = "```graph\nA -> B\n```";
    expect(splitRichBlocks(rawGraph)).toEqual([{ kind: "markdown", text: rawGraph }]);
  });

  it("never throws on anything", () => {
    for (const raw of [undefined, null, 3, {}, "```", "> [!", "```svg\n<svg"]) expect(() => splitRichBlocks(raw as string, { live: true })).not.toThrow();
  });
});
