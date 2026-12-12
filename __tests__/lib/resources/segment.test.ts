import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pairMarkScheme, segmentMarkScheme, segmentQuestionPaper, type PageText, type TextItem } from "@/lib/resources/segment";

// A4 portrait, laid out like a Cambridge structured paper: question numbers at x=50, parts at 72, sub-parts at 95,
// mark brackets at 532, page number centred at the top and the copyright line at the bottom.
const W = 595;
const H = 842;
const t = (str: string, x: number, y: number, width = str.length * 5): TextItem => ({ str, x, y, width, height: 10 });
const furniture = (n: number) => [t(String(n), 295, 47, 6), t("© UCLES 2024", 50, 805), t("9231/12/M/J/24", 272, 805), t("[Turn over", 493, 805, 40)];
const dots = (y: number) => t(".".repeat(90), 73, y, 450);
const page = (n: number, items: TextItem[]): PageText => ({ width: W, height: H, items: [...furniture(n), ...items] });

const cover = page(1, [t("READ THESE INSTRUCTIONS FIRST", 57, 360), t("1", 300, 400, 6)]);
const paper: PageText[] = [
  cover,
  page(2, [t("BLANK PAGE", 260, 72)]),
  page(3, [
    t("1", 50, 76, 6), t("Prove by induction that 2 + 31 is divisible by 15.", 72, 76, 300), t("[6]", 532, 76, 14),
    t("1", 300, 60, 5), // a fraction's numerator near the top must not move the content band
    dots(102), dots(128),
    t("DO NOT WRITE IN THIS MARGIN", 588, 300, 120),
  ]),
  page(4, [
    t("2", 50, 84, 6), t("(a)", 72, 84, 14), t("Find the sum of the first n terms.", 95, 84, 200), t("[3]", 532, 84, 14),
    dots(110), dots(136),
    t("1 0", 140, 300, 20), // a matrix row starting with 1, indented: never a question number
    t("(b)", 72, 400, 14), t("The matrix M is given by", 95, 400, 150),
    t("(i)", 95, 430, 12), t("Find M squared. [2]", 118, 430, 420), // bracket in the same run as the text
    dots(456),
    t("(ii)", 95, 500, 14), t("Find M inverse.", 118, 500, 120), t("[3]", 532, 500, 14),
    dots(526),
  ]),
  page(5, [
    dots(80), dots(106),
    t("The curve C has equation y = x².", 72, 150, 200), // the lead-in to (c), after (b)'s answer lines
    t("(c)", 72, 176, 14), t("Sketch C.", 95, 176, 60), t("[1]", 532, 176, 14),
    dots(202),
    t("If you use the following lined page, you must write the question number.", 72, 700, 400),
  ]),
  page(6, [t("ADDITIONAL PAGE", 230, 72), dots(100)]),
];

describe("question finder", () => {
  const result = segmentQuestionPaper(paper, { expectedTotal: 15 });

  it("finds the questions, parts and sub-parts with their marks", () => {
    expect(result.issues).toEqual([]);
    expect(result.questions.map((q) => [q.label, q.marks])).toEqual([["1", 6], ["2", 9]]);
    expect(result.questions[1].parts.map((p) => [p.label, p.marks])).toEqual([["2(a)", 3], ["2(b)(i)", 2], ["2(b)(ii)", 3], ["2(c)", 1]]);
    expect(result.totalMarks).toBe(15);
  });

  it("keeps the cover, blank pages, margins and furniture out of every crop", () => {
    const all = result.questions.flatMap((q) => q.regions);
    expect(all.some((r) => r.page === 1 || r.page === 2 || r.page === 6)).toBe(false);
    for (const r of all) {
      expect(r.y).toBeGreaterThan(50);
      expect(r.y + r.height).toBeLessThan(805);
      expect(r.x + r.width).toBeLessThan(588);
    }
  });

  it("runs a crop across a page break, keeps answer space, and stops at the lined page", () => {
    const q2 = result.questions[1];
    expect(q2.regions.map((r) => r.page)).toEqual([4, 5]);
    expect(q2.regions[1].y + q2.regions[1].height).toBeLessThan(700);
    const ii = q2.parts[2];
    expect(ii.regions.map((r) => r.page)).toEqual([4, 5]);
  });

  it("gives each part the stems it reads after, and moves a lead-in to the part it introduces", () => {
    const [, bi, , c] = result.questions[1].parts;
    // Question 2 opens straight into (a), so its own stem is empty; (b)(i) reads after part (b)'s stem.
    expect(bi.context).toHaveLength(1);
    expect(bi.context[0].y).toBeLessThan(390);
    expect(bi.context[0].y + bi.context[0].height).toBeGreaterThan(400);
    expect(c.text.startsWith("The curve C has equation")).toBe(true);
    expect(result.questions[1].parts[2].text).not.toContain("The curve C");
  });

  it("reports a paper whose marks do not add up", () => {
    expect(segmentQuestionPaper(paper, { expectedTotal: 75 }).issues.map((i) => i.code)).toEqual(["total-mismatch"]);
  });

  // Computer Science answer space runs to the foot of the page, so a part's bracket can sit below the footer's top edge,
  // alone or at the end of the last dotted line.
  it("keeps a mark bracket that sits in the footer zone at the foot of a full page", () => {
    const result = segmentQuestionPaper([
      cover,
      page(2, [t("1", 50, 76, 6), t("(a)", 72, 76, 14), t("Write the five steps.", 95, 76, 120), dots(102), t("[5]", 533, 792, 12)]),
      page(3, [t("(b)", 72, 76, 14), t("Declare the queue.", 95, 76, 120), t(".".repeat(90), 95, 793, 438), t("[3]", 533, 793, 12)]),
    ], { expectedTotal: 8 });
    expect(result.issues).toEqual([]);
    expect(result.questions[0].parts.map((p) => [p.label, p.marks])).toEqual([["1(a)", 5], ["1(b)", 3]]);
  });

  it("reads array indexes, a table row ending in 'instructions' and a pointer-only page as what they are", () => {
    const result = segmentQuestionPaper([
      cover,
      page(2, [
        t("1", 50, 76, 6), t("Complete the trace table.", 72, 76, 140),
        t("Index Value Mix[1] Mix[2] Mix[3] Mix[4]", 100, 110, 361), // a trace table's heading
        t("Target [1] [2] [3] [4]", 316, 140, 182), // array index columns
        t("uses a split cache for data and", 99, 170, 200), t("instructions", 99, 183, 60), // a table row, not the cover
        t("[4]", 532, 220, 14),
      ]),
      page(3, [t("BLANK PAGE", 262, 62), t("Question 2 starts on page 4.", 214, 424, 150)]),
      page(4, [t("2", 50, 76, 6), t("Describe a stack.", 72, 76, 100), t("[2]", 532, 100, 14)]),
    ], { expectedTotal: 6 });
    expect(result.issues).toEqual([]);
    expect(result.questions.map((q) => [q.label, q.marks])).toEqual([["1", 4], ["2", 2]]);
  });
});

// Landscape, as Cambridge mark schemes are: Question | Answer | Marks | Guidance, totals in the Marks column.
const msPage = (n: number, items: TextItem[]): PageText => ({
  width: 842,
  height: 595,
  items: [t("9231/12", 30, 30), t(`Page ${n} of 9`, 400, 580), t("© UCLES 2024", 30, 580), t("Question", 68, 66, 45), t("Answer", 300, 66, 35), t("Marks", 520, 66, 28), t("Guidance", 640, 66, 45), ...items],
});
const scheme: PageText[] = [
  msPage(6, [
    t("1", 87, 90, 6), t("Checks base case", 122, 90, 90), t("B1", 525, 90, 12), t("Any error seen is A0.", 600, 90, 100),
    t("Completes the induction", 122, 120, 120), t("M1 A1", 518, 120, 26), t("2", 690, 117, 4),
    t("6", 528, 150, 6), t("SC B3 for a partial proof", 600, 150, 120),
    t("2(a)", 81, 180, 20), t("Uses standard results", 122, 180, 100), t("M1", 525, 180, 12),
    t("Available marks", 122, 210, 72), t("3", 528, 210, 6),
    t("2(b)(i)", 78, 240, 30), t("Multiplies", 122, 240, 60), t("B2", 525, 240, 12), t("2", 528, 270, 6),
  ]),
  msPage(7, [
    t("Continues the working for (b)(i)", 122, 90, 150),
    t("2(b)(ii)", 78, 120, 34), t("Finds the inverse", 122, 120, 90), t("M1 A1 A1", 512, 120, 40), t("3", 528, 150, 6),
    t("2(c)", 81, 180, 20), t("Correct sketch", 122, 180, 80), t("B1", 525, 180, 12),
  ]),
];

describe("mark scheme finder", () => {
  const ms = segmentMarkScheme(scheme);

  it("finds each label's rows and reads totals only from the Marks column", () => {
    expect(ms.entries.map((e) => [e.label, e.total])).toEqual([["1", 6], ["2(a)", 3], ["2(b)(i)", 2], ["2(b)(ii)", 3], ["2(c)", null]]);
    expect(ms.entries[2].regions.map((r) => r.page)).toEqual([1, 2]);
  });

  it("pairs every part with its rows and agrees on marks", () => {
    const { questions } = segmentQuestionPaper(paper, { expectedTotal: 15 });
    const paired = pairMarkScheme(questions, ms.entries);
    expect(paired.issues).toEqual([]);
    expect([...paired.schemes.keys()]).toEqual(["1", "2(a)", "2(b)(i)", "2(b)(ii)", "2(c)"]);
  });

  it("ends a block with its own rows when a new table starts lower on the same page", () => {
    const page = msPage(8, [
      t("5(b)", 81, 90, 20), t("Compares the sum with an integral", 122, 90, 150), t("M1 A1", 518, 90, 26),
      t("Integrates by parts", 122, 130, 100), t("A1", 525, 130, 12), t("6", 528, 170, 6),
      t("Question", 68, 300, 45), t("Answer", 300, 300, 35), t("Marks", 520, 300, 28), t("Guidance", 640, 300, 45),
      t("6(a)", 81, 330, 20), t("States the result", 122, 330, 100), t("B1", 525, 330, 12),
    ]);
    const [block] = segmentMarkScheme([page]).entries;
    expect([block.label, block.total, block.regions.length]).toEqual(["5(b)", 6, 1]);
    const [region] = block.regions;
    expect(region.y).toBeLessThan(85);
    expect(region.y + region.height).toBeGreaterThan(170);
    expect(region.y + region.height).toBeLessThan(290);
  });

  it("reads a heading split over several lines as a heading, not as rows of the block above it", () => {
    const page = msPage(8, [
      t("3", 87, 90, 6), t("Expands and groups", 122, 90, 100), t("M1 A1", 518, 90, 26), t("7", 528, 130, 6),
      t("Partial", 498, 290, 30), t("Question", 68, 296, 45), t("Answer", 300, 296, 35), t("Guidance", 640, 296, 45), t("Marks", 499, 303, 28),
      t("4(a)", 81, 330, 20), t("Auxiliary equation", 122, 330, 100), t("B1", 525, 330, 12),
    ]);
    const [block] = segmentMarkScheme([page]).entries;
    expect([block.label, block.total]).toEqual(["3", 7]);
    expect(block.regions[0].y + block.regions[0].height).toBeLessThan(280);
  });

  it("gives a row's raised superscript to that row, so the block above stops before the next table's heading", () => {
    // 9231/22/O/N/25: the next table's first row has an exponent ("1 4") that sits just above its label "2".
    const page = msPage(9, [
      t("1", 87, 90, 6), t("Forms length of C correctly.", 122, 90, 150), t("M1 A1", 518, 90, 26), t("4", 528, 200, 6),
      t("Question", 68, 250, 45), t("Answer", 300, 250, 35), t("Marks", 520, 250, 28), t("Guidance", 640, 250, 45),
      { str: "1 4", x: 150, y: 269, width: 20, height: 6 }, // smaller type on a raised baseline
      t("2", 87, 275, 6), t("Finds the modulus and argument", 122, 275, 160), t("B1", 525, 275, 12),
    ]);
    const [first, second] = segmentMarkScheme([page]).entries;
    expect([first.label, first.total, second.label]).toEqual(["1", 4, "2"]);
    expect(first.regions[0].y + first.regions[0].height).toBeLessThan(240);
    expect(second.text.split("\n")[0]).toBe("1 4");
  });

  it("reads a scheme label missing a bracket, 3(b(iii), as 3(b)(iii)", () => {
    const entries = segmentMarkScheme([msPage(6, [
      t("3(b)(ii)", 78, 90, 34), t("One mark each", 122, 90, 70), t("M1 A1 A1", 512, 90, 40), t("3", 528, 120, 6),
      t("3(b(iii)", 78, 150, 32), t("One mark for screenshot", 122, 150, 110), t("B1", 525, 150, 12), t("1", 528, 180, 6),
    ])]).entries;
    expect(entries.map((e) => [e.label, e.total])).toEqual([["3(b)(ii)", 3], ["3(b)(iii)", 1]]);
  });

  it("notices a scheme that marks a question the paper finder missed", () => {
    const { questions } = segmentQuestionPaper(paper, { expectedTotal: 15 });
    const extra = [...ms.entries, { label: "3", regions: [], total: 4, text: "" }];
    expect(pairMarkScheme(questions, extra).issues.map((i) => i.code)).toEqual(["numbering"]);
  });
});

// When the library's papers are on this machine (they are never committed), every Further Mathematics paper must pass.
const LIBRARY = join(process.cwd(), "a-level-resources", "question-bank", "9231");
describe.skipIf(!existsSync(LIBRARY))("Further Mathematics question bank on this machine", () => {
  it("has every paper passing its checks", async () => {
    const { readFile } = await import("node:fs/promises");
    const files = readdirSync(LIBRARY).filter((f) => f.endsWith(".json") && !f.startsWith("_"));
    const failing: string[] = [];
    for (const file of files) {
      const record = JSON.parse(await readFile(join(LIBRARY, file), "utf8")) as { passed: boolean; stem: string };
      if (!record.passed) failing.push(record.stem);
    }
    expect(failing).toEqual([]);
  });
});
