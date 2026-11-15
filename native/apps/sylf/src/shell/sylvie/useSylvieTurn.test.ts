import { describe, expect, it } from "vitest";
import { mergeStep } from "./useSylvieTurn";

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
