import { describe, expect, it } from "vitest";
import { buildPaper, type SubjectSyllabus } from "@/lib/resources/syllabus/types";
import { worksheetRequestSchema, type WorksheetRequestInput } from "@/lib/resources/worksheets/contracts";
import { planWorksheet, type BankPart, type BankQuestion } from "@/lib/resources/worksheets/engine";
import { applyFocus, scopeItems } from "@/lib/resources/worksheets/focus";

// A made-up subject: Algebra has four concepts, one examined in every sitting (a), one often (b), two rarely (c, d).
const syllabus: SubjectSyllabus = {
  code: "9999", edition: "test", firstYear: 2020,
  papers: [buildPaper("9999", "1", "Paper One", 120, 60, [
    ["Algebra", 2, 2, [["Roots", ["a", "b"]], ["Series", ["c", "d"]]]],
    ["Vectors", 2, 2, [["Planes", ["e"]]]],
  ])],
};
const ALGEBRA = "9999.1.1";
const [A, B, C, D] = ["9999.1.1.1.1", "9999.1.1.1.2", "9999.1.1.2.1", "9999.1.1.2.2"];
let serial = 0;
const part = (q: string, label: string, position: number, conceptIds: string[], chapterId: string, marks: number, family: string): BankPart => ({
  id: `00000000-0000-4000-8000-${String(++serial).padStart(12, "0")}`, questionId: q, label, position, marks, conceptIds, chapterId,
  skills: ["solve"], difficulty: 0.4, band: 2, familyId: family, standalone: true, status: "CONFIRMED",
});
const questions: BankQuestion[] = [];
let n = 0;
for (const year of [2020, 2021, 2022, 2023, 2024]) for (const session of ["s", "w"] as const) {
  const id = `q${year}${session}`;
  const second = n % 3 === 0 ? C : n % 5 === 0 ? D : B;
  questions.push({ id, subject: "9999", component: "1", year, session, variant: "1", number: 1, parts: [part(id, "1(a)", 0, [A], ALGEBRA, 4, "fa"), part(id, "1(b)", 1, [second, A], ALGEBRA, 6, `f${second}`)] });
  const v = `${id}-v`;
  questions.push({ id: v, subject: "9999", component: "1", year, session, variant: "1", number: 2, parts: [part(v, "2", 0, ["9999.1.2.1.1"], "9999.1.2", 8, "fe")] });
  n += 1;
}
const base: WorksheetRequestInput = { subject: "9999", chapters: [ALGEBRA] };
const focus = (input: Parameters<typeof applyFocus>[1], request = base) => applyFocus(request, input, questions, syllabus);

describe("worksheet focus", () => {
  it("cover-all sets the widest variety and enough questions, and the engine then covers every concept", () => {
    const { request } = focus({ focus: "cover-all", questionsAsked: false });
    expect(request.practice).toBe(0);
    expect(request.questions).toBe(3);
    const plan = planWorksheet(worksheetRequestSchema.parse(request), { questions, syllabus });
    expect(plan.left).toEqual([]);
    for (const c of [A, B, C, D]) expect(plan.concepts.find((x) => x.id === c)!.count).toBeGreaterThan(0);
  });

  it("important keeps only the most examined concepts, most examined first", () => {
    const { request, notes } = focus({ focus: "important", questionsAsked: false });
    expect(request.concepts![0]).toBe(A);
    expect(request.concepts).not.toContain(D);
    expect(request.concepts!.length).toBeLessThan(4);
    expect(notes[0]).toMatch(/most examined/);
  });

  it("best prefers questions that join several ideas, within the selection", () => {
    const { request } = focus({ focus: "best", questionsAsked: false });
    const scope = scopeItems(base, questions, syllabus);
    const itemsOf = (id: string) => scope.filter((i) => i.parts[0].id === id);
    expect(request.prefer!.length).toBeGreaterThan(0);
    expect(request.prefer!.length).toBeLessThanOrEqual(10);
    for (const id of request.prefer!) expect(itemsOf(id).length).toBeGreaterThan(0);
    expect(itemsOf(request.prefer![0]).some((i) => i.concepts.length > 1)).toBe(true);
  });

  it("turns minutes into a question count unless the student named one", () => {
    // Paper One gives 2 minutes a mark; Algebra items (10, 4 and 6 marks) average about 13 minutes each.
    expect(focus({ minutes: 60, questionsAsked: false }).request.questions).toBe(5);
    expect(focus({ minutes: 60, questionsAsked: true }, { ...base, questions: 9 }).request.questions).toBe(9);
  });

  it("keeps cover-all within the time and says when it cannot cover everything", () => {
    const wide: WorksheetRequestInput = { subject: "9999", chapters: [ALGEBRA, "9999.1.2"] };
    const { request, notes } = focus({ focus: "cover-all", minutes: 10, questionsAsked: false }, wide);
    expect(request.questions).toBe(3);
    expect(notes.join(" ")).toMatch(/minutes fits about/);
  });

  it("narrows to the years and sessions asked for", () => {
    const items = scopeItems({ ...base, years: [2023, 2024], sessions: ["w"] }, questions, syllabus);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.year >= 2023 && i.session === "w")).toBe(true);
  });
});
