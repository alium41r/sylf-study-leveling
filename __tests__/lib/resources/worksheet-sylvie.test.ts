import { describe, expect, it } from "vitest";
import { selectSylvieTools } from "@/lib/ai/sylvie/turn-context";
import { worksheetRequestSchema } from "@/lib/resources/worksheets/contracts";
import { findSubject, resolveWorksheetRequest, worksheetTopics } from "@/lib/resources/worksheets/sylvie";

describe("Sylvie's worksheet requests", () => {
  it("finds a subject by code or name", () => {
    expect(findSubject("9231")?.code).toBe("9231");
    expect(findSubject("further maths, please")).toBeNull();
    expect(findSubject("Further Mathematics")?.code).toBe("9231");
    expect(findSubject("Underwater basket weaving")).toBeNull();
  });

  it("turns chapter names in words into a valid builder request", () => {
    const resolved = resolveWorksheetRequest({ subject: "9231", chapters: ["polar coords", "complex numbers"], questions: 10, practice: 8, difficulty: "Hard" });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.request.chapters).toEqual(["9231.1.5", "9231.2.5"]);
    expect(resolved.request.difficulty).toBe("hard");
    expect(worksheetRequestSchema.safeParse(resolved.request).success).toBe(true);
  });

  it("keeps an ambiguous chapter to the paper asked for", () => {
    const both = resolveWorksheetRequest({ subject: "9231", chapters: ["Matrices"] });
    const paper2 = resolveWorksheetRequest({ subject: "9231", paper: "2", chapters: ["Matrices"] });
    expect(both.ok && both.request.chapters).toEqual(["9231.1.4", "9231.2.2"]);
    expect(paper2.ok && paper2.request.chapters).toEqual(["9231.2.2"]);
  });

  it("matches concepts, choosing their chapters too", () => {
    const resolved = resolveWorksheetRequest({ subject: "9231", concepts: ["invariant lines"] });
    expect(resolved.ok && resolved.request.concepts).toEqual(["9231.1.4.4.1"]);
    expect(resolved.ok && resolved.request.chapters).toEqual(["9231.1.4"]);
  });

  it("says what exists when nothing matches", () => {
    const resolved = resolveWorksheetRequest({ subject: "9231", chapters: ["Thermodynamics"] });
    expect(resolved.ok).toBe(false);
    expect(!resolved.ok && resolved.options).toContain("Matrices");
  });

  it("gives Sylvie names only, never question data", () => {
    const topics = worksheetTopics(findSubject("9231")!);
    expect(topics).toHaveLength(4);
    expect(JSON.stringify(topics)).not.toMatch(/9231\.\d/);
  });

  it("offers the worksheet tools only when a turn asks for worksheets or practice questions", () => {
    const names = (query: string) => selectSylvieTools("general", query).map((t) => t.name);
    expect(names("make me a worksheet on matrices")).toContain("buildWorksheet");
    expect(names("give me some past paper questions on polar curves")).toContain("buildWorksheet");
    expect(names("what is my streak?")).not.toContain("buildWorksheet");
  });
});
