import { describe, expect, it } from "vitest";
import { A4, CONTENT_WIDTH, MARGIN, layoutWorksheet, placeCrop, type Crop, type LayoutItem } from "@/lib/resources/worksheets/layout";

const crop = (doc: string, height: number, width = 512): Crop => ({ doc, page: 3, x: 41, y: 60, width, height });
const item = (n: number, chapter = "Matrices"): LayoutItem => ({
  number: String(n),
  source: `9231/12 · Q${n}`,
  marks: 6,
  chapter,
  question: [crop("qp", 300)],
  scheme: [crop("ms", 120, 722)],
});
const input = (template: "questions" | "questions-then-answers" | "question-answer", items: LayoutItem[], answersAt: "chapter" | "end" = "end") => ({
  title: "Matrices",
  summary: "3 questions",
  template,
  answersAt,
  items,
});
const crops = (pages: ReturnType<typeof layoutWorksheet>) => pages.map((p) => p.blocks.filter((b) => b.kind === "crop").map((b) => (b.kind === "crop" ? b.crop.doc : "")));

describe("worksheet layout", () => {
  it("keeps every crop inside the page and its margins", () => {
    for (const template of ["questions", "questions-then-answers", "question-answer"] as const) {
      for (const page of layoutWorksheet(input(template, [1, 2, 3, 4, 5].map((n) => item(n))))) {
        for (const b of page.blocks) {
          if (b.kind !== "crop") continue;
          expect(b.x).toBeGreaterThanOrEqual(MARGIN.x - 0.01);
          expect(b.x + b.crop.width * b.scale).toBeLessThanOrEqual(A4.width - MARGIN.x + 0.01);
          expect(b.y).toBeGreaterThanOrEqual(MARGIN.top);
          expect(b.y + b.crop.height * b.scale).toBeLessThanOrEqual(A4.height - MARGIN.bottom + 0.01);
        }
      }
    }
  });

  it("shrinks wide mark schemes to the page width and very tall crops to the page height", () => {
    const pages = layoutWorksheet(input("questions-then-answers", [{ ...item(1), question: [crop("qp", 2000)] }]));
    const all = pages.flatMap((p) => p.blocks).filter((b) => b.kind === "crop");
    const scheme = all.find((b) => b.kind === "crop" && b.crop.doc === "ms")!;
    expect(scheme.kind === "crop" && scheme.scale).toBeCloseTo(CONTENT_WIDTH / 722, 5);
    const tall = all.find((b) => b.kind === "crop" && b.crop.doc === "qp")!;
    expect(tall.kind === "crop" && tall.crop.height * tall.scale).toBeLessThan(A4.height - MARGIN.top - MARGIN.bottom);
  });

  it("question-answer: each mark scheme on its own page, after its question, never beside the question", () => {
    const pages = crops(layoutWorksheet(input("question-answer", [item(1), item(2)])));
    expect(pages).toEqual([["qp"], ["ms"], ["qp"], ["ms"]]);
  });

  it("questions-then-answers: mark schemes after all questions, or after each chapter", () => {
    const items = [item(1, "Matrices"), item(2, "Matrices"), item(3, "Vectors")];
    const end = crops(layoutWorksheet(input("questions-then-answers", items))).flat();
    expect(end).toEqual(["qp", "qp", "qp", "ms", "ms", "ms"]);
    const byChapter = crops(layoutWorksheet(input("questions-then-answers", items, "chapter"))).flat();
    expect(byChapter).toEqual(["qp", "qp", "ms", "ms", "qp", "ms"]);
  });

  it("questions only: no mark schemes at all", () => {
    expect(crops(layoutWorksheet(input("questions", [item(1), item(2)]))).flat()).toEqual(["qp", "qp"]);
  });
});

describe("placing a crop from a rotated page", () => {
  // Maps a point of the embedded piece (in its unrotated PDF space) to the output page, as pdf-lib draws it.
  const draw = (p: ReturnType<typeof placeCrop>, px: number, py: number) => {
    const u = ((px - p.bbox.left) / (p.bbox.right - p.bbox.left)) * p.width;
    const v = ((py - p.bbox.bottom) / (p.bbox.top - p.bbox.bottom)) * p.height;
    const t = (p.rotate * Math.PI) / 180;
    return [p.x + u * Math.cos(t) - v * Math.sin(t), p.y + u * Math.sin(t) + v * Math.cos(t)];
  };
  // pdf.js's view of a PDF point, at scale 1, for a page with this box and rotation.
  const view = (box: number[], rotate: number, x: number, y: number) => {
    const [x0, y0, x1, y1] = box;
    return rotate === 0 ? [x - x0, y1 - y] : rotate === 90 ? [y - y0, x - x0] : rotate === 180 ? [x1 - x, y - y0] : [y1 - y, x1 - x];
  };

  it.each([0, 90, 180, 270])("puts the crop's top-left corner at the target and keeps it upright (rotation %i)", (rotate) => {
    const box = [10, 20, 852, 615] as const; // a landscape-sized box with an offset origin
    const c: Crop = { doc: "ms", page: 1, x: 50, y: 70, width: 300, height: 120 };
    const p = placeCrop(c, { box, rotate }, 40, 100, 0.5);
    // Every corner of the bbox must land at the output position of the view point it shows.
    for (const [px, py] of [[p.bbox.left, p.bbox.bottom], [p.bbox.right, p.bbox.top], [p.bbox.left, p.bbox.top]]) {
      const [vx, vy] = view([...box], rotate, px, py);
      const [ox, oy] = draw(p, px, py);
      expect(ox).toBeCloseTo(40 + (vx - c.x) * 0.5, 6);
      expect(oy).toBeCloseTo(A4.height - (100 + (vy - c.y) * 0.5), 6);
    }
  });
});
