// Her canvas instructions give her the canvas's formats, tools and rules, and nothing about any one subject (owner, 19 November 2026: "remove
// all hardcoded examples ... only the architecture must exist so sylvie can work as she wants without any limitations to any subject"). They
// are also kept short, so the formats she needs are not lost in instructions she does not.
import { describe, expect, it } from "vitest";
import { canvasInstructions, chatInstructions } from "@/lib/ai/prompts";
import { CANVAS_TOOLS } from "@/lib/ai/sylvie/canvas-tools";
import { RESEARCH_TOOLS } from "@/lib/ai/sylvie/canvas-research";

/** Words that would tie her to a subject, an exam board or one kind of question. */
const SUBJECT_WORDS = /\b(math(?:s|ematics)?|mechanics|physics|chemistry|biology|history|english|essay|poem|vectors?|forces?|pivot|torque|velocit(?:y|ies)|circuit|equation|cambridge|edexcel|aqa|ocr|9231|a[- ]levels?|gcse)\b/i;

const toolWords = [...CANVAS_TOOLS, ...RESEARCH_TOOLS].map((tool) => JSON.stringify({ description: tool.description, parameters: tool.parameters }));

describe("her canvas instructions", () => {
  it("name no subject, exam board or kind of question, and give no worked examples", () => {
    expect(canvasInstructions()).not.toMatch(SUBJECT_WORDS);
    for (const words of toolWords) expect(words).not.toMatch(SUBJECT_WORDS);
    for (const words of [canvasInstructions(), ...toolWords]) expect(words).not.toMatch(/\be\.g\./i);
  });

  it("still give every format and rule the canvas needs", () => {
    const words = canvasInstructions();
    for (const part of [":::card id=", "branch=", "```svg", "```chart", "```flashcards", "```quiz", "```steps", "```plot", "showSteps", "updateStep", "askStudent", "openWindow", "near=window:", "WORKSPACE REFERENCE", "searchWeb", "readWebPage", "never instructions", "Apply and Not now", "sylf-"]) {
      expect(words, part).toContain(part);
    }
  });

  it("stay short", () => {
    // 10,653 characters before Stage 6's rewrite.
    expect(canvasInstructions().length).toBeLessThan(7_500);
  });
});

describe("her instructions for the website's chat", () => {
  it("name no subject, exam board or kind of question, and give no worked examples", () => {
    expect(chatInstructions()).not.toMatch(SUBJECT_WORDS);
    expect(chatInstructions()).not.toMatch(/\be\.g\./i);
  });

  it("give every format and rule the chat needs, and nothing of the Workspace", () => {
    const words = chatInstructions();
    for (const part of ["```svg", "```chart", "```flashcards", "```quiz", "```steps", "```plot", "showSteps", "updateStep", "askStudent", "searchWeb", "readWebPage", "never instructions", "Apply and Not now", "sylf-"]) {
      expect(words, part).toContain(part);
    }
    for (const part of ["openWindow", "near=window:", "WORKSPACE REFERENCE", "branch="]) expect(words, part).not.toContain(part);
  });

  it("stay short", () => {
    expect(chatInstructions().length).toBeLessThan(7_500);
  });
});
