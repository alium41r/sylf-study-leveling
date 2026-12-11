import { describe, expect, it } from "vitest";
import { A4, CONTENT_WIDTH, MARGIN, layoutWithIndex, layoutWorksheet, placeCrop, type Crop, type LayoutItem, type LayoutPage } from "@/lib/resources/worksheets/layout";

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

describe("worksheet index", () => {
  // A mixed worksheet: tall and short crops, several crops per item, one item without a mark scheme, chapters in runs.
  const heights = [300, 520, 140, 690, 410, 260, 760, 90, 350];
  const chapters = ["Matrices", "Matrices", "Vectors", "Vectors", "Vectors", "Complex numbers", "Complex numbers", "Proof", "Proof"];
  const at = (doc: string, page: number, height: number, width = 512): Crop => ({ doc, page, x: 41, y: 60, width, height });
  const mixed: LayoutItem[] = heights.map((h, i) => ({
    number: String(i + 1),
    source: `9231/1${i % 3}/M/J/2${i} Q${i + 2} · ${i + 3} marks`,
    marks: i + 3,
    chapter: chapters[i],
    question: i % 4 === 1 ? [at("qp", i + 1, h), at("qp", i + 2, 200)] : [at("qp", i + 1, h)],
    scheme: i === 4 ? [] : i % 3 === 0 ? [at("ms", i + 1, 160, 722), at("ms", i + 2, 240, 722)] : [at("ms", i + 1, 120 + i * 20, 722)],
  }));
  const layouts = [
    ["questions", "end"],
    ["questions-then-answers", "end"],
    ["questions-then-answers", "chapter"],
    ["question-answer", "end"],
  ] as const;
  const mixedInput = (template: (typeof layouts)[number][0], answersAt: "chapter" | "end") => ({ title: "Further Pure", summary: "9 questions · 63 marks · about 2 h", template, answersAt, items: mixed });
  const fnv = (text: string) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  };
  /** The 1-based page holding a text block that matches. */
  const pageWith = (pages: LayoutPage[], match: (text: string, size: number) => boolean) =>
    pages.findIndex((p) => p.blocks.some((b) => b.kind === "text" && match(b.text, b.size))) + 1;

  it("leaves the pages exactly as they were laid out before the index (ink saved against a worksheet keeps lining up)", () => {
    // Digests of the pages from the layout before the index was recorded; a change here moves every student's ink.
    const before: Record<string, string> = {
      "questions/end": "8:de7c3625",
      "questions-then-answers/end": "12:303ada81",
      "questions-then-answers/chapter": "12:43e7f06d",
      "question-answer/end": "18:3ebbcbcc",
    };
    for (const [template, answersAt] of layouts) {
      const { pages } = layoutWithIndex(mixedInput(template, answersAt));
      expect(`${pages.length}:${fnv(JSON.stringify(pages))}`, `${template}/${answersAt}`).toBe(before[`${template}/${answersAt}`]);
      expect(layoutWorksheet(mixedInput(template, answersAt))).toEqual(pages);
    }
  });

  it("points every question and mark scheme at the page its heading is on, for every template", () => {
    for (const [template, answersAt] of layouts) {
      const { pages, index } = layoutWithIndex(mixedInput(template, answersAt));
      const questions = index.flatMap((c) => c.questions);
      expect(questions.map((q) => q.number)).toEqual(mixed.map((i) => i.number));
      expect(questions.map((q) => q.source)).toEqual(mixed.map((i) => i.source));
      for (const q of questions) {
        expect(q.page, `${template} Q${q.number}`).toBe(pageWith(pages, (text, size) => text === q.number && size === 13));
        if (template === "questions") expect(q.scheme).toBeNull();
        else {
          expect(q.scheme, `${template} MS${q.number}`).toBe(pageWith(pages, (text) => text === `Mark scheme · ${q.source}`));
          expect(q.scheme!).toBeGreaterThan(q.page);
        }
      }
      // Chapters lead, in reading order, one entry per run of questions.
      expect(index.map((c) => c.name)).toEqual(["Matrices", "Vectors", "Complex numbers", "Proof"]);
      expect(index.map((c) => c.questions.length)).toEqual([2, 3, 2, 2]);
      for (const chapter of index) expect(chapter.page).toBeLessThanOrEqual(chapter.questions[0].page);
      if (template === "questions-then-answers" && answersAt === "chapter")
        for (const chapter of index) expect(chapter.page).toBe(pageWith(pages, (text, size) => text === chapter.name && size === 15));
      else for (const chapter of index) expect(chapter.page).toBe(chapter.questions[0].page);
    }
  });

  it("question-answer: each question on its own page and its mark scheme on the next", () => {
    const { index } = layoutWithIndex(input("question-answer", [item(1), item(2), item(3)]));
    expect(index).toEqual([
      {
        name: "Matrices",
        page: 1,
        questions: [
          { number: "1", source: "9231/12 · Q1", page: 1, scheme: 2 },
          { number: "2", source: "9231/12 · Q2", page: 3, scheme: 4 },
          { number: "3", source: "9231/12 · Q3", page: 5, scheme: 6 },
        ],
      },
    ]);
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
