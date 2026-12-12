import { describe, it, expect } from "vitest";
import { ATTACH_MAX_SIDE, labelMatches, planCrop, wholePage, worksheetQuestionPages } from "@/lib/resources/question-crop";
import type { WorksheetIndexChapter } from "@/lib/resources/worksheets/views";

const A4 = { width: 595, height: 842 };
const size = (page: number) => (page >= 1 && page <= 10 ? A4 : undefined);

describe("planCrop", () => {
  it("crops one region, padded and kept on the page, scaled to the longest side", () => {
    const plan = planCrop([{ page: 3, x: 40, y: 100, width: 500, height: 700 }], size)!;
    expect(plan.slices).toHaveLength(1);
    expect(plan.slices[0]).toMatchObject({ page: 3, x: 34, y: 94, width: 512, height: 712 });
    expect(Math.max(plan.width, plan.height)).toBeLessThanOrEqual(ATTACH_MAX_SIDE + 1);
    expect(plan.scale).toBeCloseTo(ATTACH_MAX_SIDE / 712, 2);
  });

  it("never enlarges small regions past twice their size", () => {
    expect(planCrop([{ page: 1, x: 10, y: 10, width: 100, height: 50 }], size)!.scale).toBe(2);
  });

  it("clamps to the page and merges a page's regions into one piece", () => {
    const plan = planCrop([{ page: 1, x: 0, y: 0, width: 600, height: 100 }, { page: 1, x: 20, y: 700, width: 500, height: 200 }], size)!;
    expect(plan.slices).toHaveLength(1);
    expect(plan.slices[0]).toMatchObject({ x: 0, y: 0, width: 595, height: 842 });
  });

  it("stacks pieces in page order and uses at most two pages", () => {
    const plan = planCrop([
      { page: 5, x: 30, y: 30, width: 500, height: 200 },
      { page: 4, x: 30, y: 500, width: 500, height: 300 },
      { page: 6, x: 30, y: 30, width: 500, height: 200 },
    ], size)!;
    expect(plan.slices.map((s) => s.page)).toEqual([4, 5]);
    expect(plan.slices[1].dy).toBeGreaterThanOrEqual(plan.slices[0].dy + plan.slices[0].dh);
    expect(plan.height).toBeGreaterThanOrEqual(plan.slices[1].dy + plan.slices[1].dh - 1);
  });

  it("keeps two full pages legible: a floor on scale lets them pass the longest side a little", () => {
    const plan = planCrop([wholePage(1, A4), wholePage(2, A4)], size)!;
    expect(plan.scale).toBeCloseTo(0.75, 5);
    expect(plan.height).toBeLessThan(1300);
  });

  it("ignores regions off the document or empty, and returns null when nothing is left", () => {
    expect(planCrop([{ page: 99, x: 0, y: 0, width: 10, height: 10 }, { page: 1, x: 0, y: 0, width: 0, height: 10 }], size)).toBeNull();
    expect(planCrop([], size)).toBeNull();
  });
});

const q = (number: string, page: number, scheme: number | null) => ({ number, source: "", page, scheme });
const chapters = (template: "qa" | "qa-end" | "questions"): WorksheetIndexChapter[] =>
  template === "qa" ? [{ name: "c", page: 2, questions: [q("1", 2, 3), q("2", 4, 5), q("3", 6, 7)] }]
  : template === "qa-end" ? [{ name: "c", page: 1, questions: [q("1", 1, 5), q("2", 1, 6), q("3", 2, 7), q("4", 3, 8)] }]
  : [{ name: "c", page: 1, questions: [q("1", 1, null), q("2", 1, null), q("3", 2, null)] }];

describe("worksheetQuestionPages", () => {
  it("is the question's own page when its mark scheme follows on the next", () => {
    expect(worksheetQuestionPages(chapters("qa"), 2, 7)).toEqual([4]);
  });
  it("keeps a page shared with the next question to that page, and lets a long one run on", () => {
    expect(worksheetQuestionPages(chapters("qa-end"), 1, 8)).toEqual([1]);
    expect(worksheetQuestionPages(chapters("qa-end"), 2, 8)).toEqual([1]);
    expect(worksheetQuestionPages(chapters("qa-end"), 3, 8)).toEqual([2]);
    expect(worksheetQuestionPages(chapters("qa-end"), 4, 8)).toEqual([3, 4]);
  });
  it("never passes the last page or two pages", () => {
    expect(worksheetQuestionPages(chapters("questions"), 3, 2)).toEqual([2]);
    expect(worksheetQuestionPages(chapters("questions"), 3, 9)).toEqual([2, 3]);
  });
  it("is null for a question the worksheet does not have", () => {
    expect(worksheetQuestionPages(chapters("qa"), 9, 7)).toBeNull();
  });
});

describe("labelMatches", () => {
  it("matches the part and what is inside it", () => {
    expect(labelMatches("2(b)", "2(b)")).toBe(true);
    expect(labelMatches("2(b)(ii)", "2(b)")).toBe(true);
    expect(labelMatches("2(a)", "2(b)")).toBe(false);
    expect(labelMatches("12", "1")).toBe(false);
  });
});
