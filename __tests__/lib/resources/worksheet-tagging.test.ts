import { describe, expect, it } from "vitest";
import { syllabusPaper } from "@/lib/resources/syllabus";
import { conceptList, needsImage, readTags, taggingSystemPrompt } from "@/lib/resources/worksheets/tagging";

const paper = syllabusPaper("9231", "1")!;
const input = { subjectName: "Further Mathematics", paper, text: "4 The matrix M ... (a) Find M inverse. [3] (b) Find the invariant lines. [4]", parts: [{ label: "4(a)", marks: 3 }, { label: "4(b)", marks: 4 }] };

describe("question tagging", () => {
  it("offers the model only the paper's own concepts", () => {
    expect(conceptList(paper).split("\n")).toHaveLength(paper.chapters.flatMap((c) => c.subtopics.flatMap((s) => s.concepts)).length);
    expect(taggingSystemPrompt("Further Mathematics", paper)).toContain("9231.1.4.4.1 | Matrices › Invariance");
  });

  it("keeps valid tags, derives chapter and subtopic from the main concept, and drops invented ids", () => {
    const reply = JSON.stringify({ parts: [
      { label: "4(a)", concepts: ["9231.1.4.2.2", "9999.9.9.9.9"], skills: ["calculate", "juggling"], difficulty: 2, standalone: true, confidence: 0.9 },
      { label: "4 (b)", concepts: ["9231.1.4.4.1"], skills: [], difficulty: 9, confidence: 2 },
    ] });
    const { tags, problems } = readTags(reply, input);
    expect(problems).toEqual([]);
    expect(tags[0]).toMatchObject({ conceptIds: ["9231.1.4.2.2"], chapterId: "9231.1.4", subtopicId: "9231.1.4.2", skills: ["calculate"], difficulty: 2, standalone: true });
    expect(tags[1]).toMatchObject({ label: "4(b)", chapterId: "9231.1.4", subtopicId: "9231.1.4.4", skills: ["solve"], difficulty: 5, confidence: 1 });
  });

  it("reports labels left untagged and replies that are not JSON", () => {
    expect(readTags(JSON.stringify({ parts: [{ label: "4(a)", concepts: ["nope"] }] }), input).problems).toEqual(["4(a): no valid concept.", "4(b): not tagged."]);
    expect(readTags("not json", input).problems).toEqual(["The reply was not JSON."]);
  });

  it("sends a picture when text is thin or a diagram is mentioned", () => {
    expect(needsImage("Find x.", 1)).toBe(true);
    expect(needsImage("The diagram shows a uniform lamina ABCD with a long description of its shape and dimensions given here.", 1)).toBe(true);
    expect(needsImage("Prove by mathematical induction that 2^(4n) + 31n - 2 is divisible by 15 for all positive integers n, carefully.", 1)).toBe(false);
  });
});
