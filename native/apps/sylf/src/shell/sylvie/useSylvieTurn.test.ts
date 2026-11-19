import { describe, expect, it } from "vitest";
import { keepsAfterStop, mergeStep } from "./useSylvieTurn";

describe("mergeStep", () => {
  it("adds a step she shows, and updates it in place while keeping what was shown", () => {
    let steps = mergeStep([], { id: "topics", title: "Find the topics", detail: "From the syllabus", status: "pending" });
    steps = mergeStep(steps, { id: "plan", title: "Make a plan", status: "pending" });
    steps = mergeStep(steps, { id: "topics", status: "failed", note: "Not finished" });
    expect(steps).toEqual([
      { id: "topics", title: "Find the topics", detail: "From the syllabus", status: "failed", note: "Not finished" },
      { id: "plan", title: "Make a plan", status: "pending" },
    ]);
    // A later update without a note clears the old one.
    expect(mergeStep(steps, { id: "topics", status: "done" })[0]).toEqual({ id: "topics", title: "Find the topics", detail: "From the syllabus", status: "done" });
  });

  it("drops an update for a step it never saw, and a ninth step", () => {
    expect(mergeStep([], { id: "ghost", status: "done" })).toEqual([]);
    const eight = Array.from({ length: 8 }, (_, index) => ({ id: `s${index}`, title: `S${index}`, status: "pending" as const }));
    expect(mergeStep(eight, { id: "s8", title: "One more", status: "pending" })).toHaveLength(8);
  });
});

describe("keepsAfterStop", () => {
  it("keeps a stopped turn that showed something, and drops one stopped before she showed anything", () => {
    // Stage 6 live run: a Stop while she was still thinking left her "Thinking" card on the canvas for good.
    expect(keepsAfterStop({ reply: "", steps: 0, sources: 0, question: false })).toBe(false);
    expect(keepsAfterStop({ reply: "   ", steps: 0, sources: 0, question: false })).toBe(false);
    expect(keepsAfterStop({ reply: "Projectiles move", steps: 0, sources: 0, question: false })).toBe(true);
    expect(keepsAfterStop({ reply: "", steps: 2, sources: 0, question: false })).toBe(true);
    expect(keepsAfterStop({ reply: "", steps: 0, sources: 3, question: false })).toBe(true);
    expect(keepsAfterStop({ reply: "", steps: 0, sources: 0, question: true })).toBe(true);
  });
});
