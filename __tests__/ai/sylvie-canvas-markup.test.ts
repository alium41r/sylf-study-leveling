import { describe, expect, it } from "vitest";
import { plainCanvasMarkup } from "@/lib/ai/sylvie/canvas-markup";

describe("plainCanvasMarkup", () => {
  it("leaves an ordinary reply exactly as it was", () => {
    for (const reply of ["Hello **there**.", "| a |\n| - |\n| 1 |", "```ts\nconst a = 1;\n```", "Price: $5 and $10", ""]) expect(plainCanvasMarkup(reply)).toBe(reply);
  });

  it("turns card directives into bold titles and keeps every word", () => {
    const reply = 'Intro.\n\n:::card id=topics title="Mechanics topics" near=answer\n- Projectiles\n- Moments\n:::\n\n:::card id=x\nNo title here.\n:::\nBye.';
    expect(plainCanvasMarkup(reply)).toBe("Intro.\n\n**Mechanics topics**\n\n- Projectiles\n- Moments\n\nNo title here.\nBye.");
  });

  it("leaves out sylf data blocks but keeps drawings, charts and other fences as code", () => {
    const reply = 'Done.\n```sylf-trail\n{"steps":[]}\n```\n```svg\n<svg/>\n```\n```chart\n{"type":"bar"}\n```';
    expect(plainCanvasMarkup(reply)).toBe('Done.\n```svg\n<svg/>\n```\n```chart\n{"type":"bar"}\n```');
  });

  it("does not read directives inside code, and survives unclosed cards and fences", () => {
    expect(plainCanvasMarkup("```md\n:::card title=\"x\"\n:::\n```")).toBe("```md\n:::card title=\"x\"\n:::\n```");
    expect(plainCanvasMarkup(':::card title="Open"\nstill writing')).toBe("**Open**\n\nstill writing");
    expect(plainCanvasMarkup("```sylf-question\n{\"id\":1}")).toBe("");
    expect(plainCanvasMarkup('A line with ::: inside it')).toBe("A line with ::: inside it");
  });

  it("escapes stars in a title so it cannot break the bold", () => {
    expect(plainCanvasMarkup(':::card title="a*b"\nx\n:::')).toBe("**a\\*b**\n\nx");
  });
});
