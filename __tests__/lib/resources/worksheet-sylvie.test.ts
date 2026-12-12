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

  it("takes every builder choice: subtopics, years, sessions, answers, chosen questions, focus and time", () => {
    const id = "0b5b2c7e-4a7f-4f5e-9d42-6a1c2f3e4d5a";
    const resolved = resolveWorksheetRequest({
      subject: "9231", subtopics: ["Invariance"], fromYear: 2022, toYear: 2024, sessions: ["May/June", "oct/nov", "nonsense"],
      template: "questions-then-answers", answersAt: "chapter", questionIds: [id, "not-an-id"], focus: "cover-all", minutes: 45,
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.request.concepts).toEqual(["9231.1.4.4.1"]);
    expect(resolved.request.chapters).toEqual(["9231.1.4"]);
    expect(resolved.request.years).toEqual([2022, 2024]);
    expect(resolved.request.sessions).toEqual(["s", "w"]);
    expect(resolved.request.answersAt).toBe("chapter");
    expect(resolved.request.prefer).toEqual([id]);
    expect([resolved.focus, resolved.minutes, resolved.questionsAsked]).toEqual(["cover-all", 45, false]);
    expect(worksheetRequestSchema.safeParse(resolved.request).success).toBe(true);
  });

  it("reaches older sittings only when asked for by year", () => {
    const older = resolveWorksheetRequest({ subject: "9231", chapters: ["Matrices"], paper: "1", fromYear: 2016 });
    expect(older.ok && older.request.includeOlder).toBe(true);
    expect(older.ok && older.request.years).toEqual([2016, 2100]);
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
    expect(names("my exam is soon, give me questions on circular motion")).toEqual(expect.arrayContaining(["findQuestions", "buildWorksheet"]));
  });
});
