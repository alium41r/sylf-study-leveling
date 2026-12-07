// Reading the steps, question and pages a stored reply carries after her words (`lib/ai/sylvie/rich/trailers.ts`), with the server's writer.
import { describe, expect, it } from "vitest";
import { attachCanvasTrailers } from "@/lib/ai/sylvie/canvas-tools";
import { mergeSource, mergeStep, readSylvieTrailers } from "@/lib/ai/sylvie/rich/trailers";

describe("readSylvieTrailers", () => {
  it("returns a reply without trailers exactly as it was", () => {
    expect(readSylvieTrailers("Plain words.\n\n```js\nx\n```")).toEqual({ content: "Plain words.\n\n```js\nx\n```", steps: [], question: null, sources: [] });
  });

  it("reads back exactly what the server stored", () => {
    const steps = [{ id: "find", title: "Find the topics", status: "done" as const }];
    const question = { id: "board", text: "Which exam board?", choices: ["AQA", "OCR"], allowFree: true };
    const sources = [{ step: "find", url: "https://example.org/spec", site: "example.org", title: "Spec", read: true }];
    const stored = attachCanvasTrailers("Here is the plan.", { steps, question, sources });
    expect(stored).toContain("```sylf-trail");
    expect(readSylvieTrailers(stored)).toEqual({ content: "Here is the plan.", steps, question, sources });
  });

  it("drops what fails the server's own checks instead of repairing it", () => {
    const stored = "Words.\n\n```sylf-trail\n{\"steps\":[{\"id\":\"a\",\"title\":\"A\",\"status\":\"exploding\"},{\"id\":\"b\",\"title\":\"B\",\"status\":\"done\"}]}\n```\n\n```sylf-sources\n{\"sources\":[{\"url\":\"javascript:alert(1)\",\"site\":\"x\",\"title\":\"x\"}]}\n```\n\n```sylf-question\nnot json\n```";
    expect(readSylvieTrailers(stored)).toEqual({ content: "Words.", steps: [{ id: "b", title: "B", status: "done" }], question: null, sources: [] });
  });

  it("keeps the student's answer under the question", () => {
    const stored = 'Pick one.\n\n```sylf-question\n{"id":"q","text":"Which?","choices":["A","B"],"allowFree":false,"answer":"A"}\n```';
    expect(readSylvieTrailers(stored).question).toEqual({ id: "q", text: "Which?", choices: ["A", "B"], allowFree: false, answer: "A" });
  });
});

describe("merging live events", () => {
  it("adds a step with its title, updates it after, and ignores an update for a step never shown", () => {
    let steps = mergeStep([], { id: "a", title: "Read", status: "pending" });
    steps = mergeStep(steps, { id: "a", status: "reading", note: "Page 1" });
    steps = mergeStep(steps, { id: "ghost", status: "done" });
    expect(steps).toEqual([{ id: "a", title: "Read", status: "reading", note: "Page 1" }]);
  });

  it("marks a found page read when it is read, without listing it twice", () => {
    let sources = mergeSource([], { step: "a", url: "https://example.org/", site: "example.org", title: "Example" });
    sources = mergeSource(sources, { step: "a", url: "https://example.org/", site: "example.org", title: "Example", read: true });
    expect(sources).toEqual([{ step: "a", url: "https://example.org/", site: "example.org", title: "Example", read: true }]);
  });
});
