import { describe, expect, it } from "vitest";
import { buildPaper, type SubjectSyllabus } from "@/lib/resources/syllabus/types";
import { worksheetRequestSchema, type WorksheetRequestInput } from "@/lib/resources/worksheets/contracts";
import { bankItems, conceptFrequency, planWorksheet, swapCandidate, type BankPart, type BankQuestion, type EngineContext } from "@/lib/resources/worksheets/engine";
import { conceptRatings } from "@/lib/resources/worksheets/mastery";
import { assignBands, assignFamilies, distinctQuestions } from "@/lib/resources/worksheets/families";

// A made-up subject, so the engine is tested on its rules rather than on one real syllabus.
const syllabus: SubjectSyllabus = {
  code: "9999",
  edition: "test",
  firstYear: 2020,
  papers: [
    buildPaper("9999", "1", "Paper One", 120, 75, [
      ["Algebra", 2, 2, [["Roots", ["roots-a", "roots-b"]], ["Series", ["series-a", "series-b"]]]],
      ["Vectors", 3, 3, [["Planes", ["planes-a", "planes-b", "planes-c"]]]],
      ["Proof", 1, 2, [["Induction", ["induction-a"]]]],
    ]),
  ],
};
const ALGEBRA = "9999.1.1";
const VECTORS = "9999.1.2";
const PROOF = "9999.1.3";
const concepts = {
  roots: ["9999.1.1.1.1", "9999.1.1.1.2"],
  series: ["9999.1.1.2.1", "9999.1.1.2.2"],
  planes: ["9999.1.2.1.1", "9999.1.2.1.2", "9999.1.2.1.3"],
  induction: ["9999.1.3.1.1"],
};
const algebraConcepts = [...concepts.roots, ...concepts.series];

// Each sitting sets one question per chapter. The most examined concept (roots-a) appears in every sitting; others rotate.
// Families: questions on the same concept in the same "style" (one of three) across years.
let serial = 0;
const part = (questionId: string, label: string, position: number, conceptIds: string[], chapterId: string, marks: number, difficulty: number, family: string, standalone = false): BankPart => ({
  id: `p${++serial}`, questionId, label, position, marks, conceptIds, chapterId, skills: ["solve"], difficulty, band: null, familyId: family, standalone, status: "CONFIRMED",
});
const questions: BankQuestion[] = [];
const years = [2020, 2021, 2022, 2023, 2024, 2025];
const sessions = ["s", "w"] as const;
let sitting = 0;
for (const year of years) for (const session of sessions) for (const variant of ["1", "2", "3"]) {
  const style = sitting % 3;
  const add = (number: number, parts: (id: string) => BankPart[]) => {
    const id = `q${year}${session}${variant}-${number}`;
    questions.push({ id, subject: "9999", component: "1", year, session, variant, number, parts: parts(id) });
  };
  const rotating = algebraConcepts[1 + (sitting % 3)];
  const rotatingStyle = Math.floor(sitting / 3) % 3;
  add(1, (id) => [
    part(id, "1(a)", 0, [concepts.roots[0]], ALGEBRA, 3, 0.25 + 0.05 * style, `roots-a-${style}`, true),
    part(id, "1(b)", 1, [rotating], ALGEBRA, 4, 0.45 + 0.05 * style, `${rotating}-${rotatingStyle}`),
  ]);
  const plane = concepts.planes[sitting % 3];
  add(2, (id) => [part(id, "2", 0, [plane, concepts.planes[(sitting + 1) % 3]], VECTORS, 8, 0.55 + 0.1 * style, `${plane}-${style}`)]);
  add(3, (id) => [part(id, "3", 0, [concepts.induction[0]], PROOF, 6, 0.5, `induction-${style}`)]);
  sitting += 1;
}
const context: EngineContext = { questions, syllabus };
const request = (input: Partial<WorksheetRequestInput>) => worksheetRequestSchema.parse({ subject: "9999", chapters: [ALGEBRA], ...input });

describe("worksheet engine", () => {
  it("covers every concept of the chosen chapters before repeating any, at every practice level", () => {
    for (const practice of [0, 5, 10]) {
      const plan = planWorksheet(request({ practice, questions: 10 }), context);
      expect(plan.items).toHaveLength(10);
      expect(plan.left).toEqual([]);
      for (const c of algebraConcepts) expect(plan.concepts.find((x) => x.id === c)!.count).toBeGreaterThan(0);
      expect(plan.items.filter((i) => i.reason === "cover").length).toBeLessThanOrEqual(algebraConcepts.length);
    }
  });

  it("never puts the same question on a worksheet twice", () => {
    const plan = planWorksheet(request({ practice: 10, questions: 30, chapters: [ALGEBRA, VECTORS, PROOF] }), context);
    const ids = plan.items.map((i) => i.questionId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("spreads practice across kinds of question at 0 and repeats the most examined kind at 10", () => {
    const familiesOf = (practice: number) => {
      const plan = planWorksheet(request({ practice, questions: 10 }), context); // the bank holds 12 kinds of algebra question
      const counts = new Map<string, number>();
      for (const i of plan.items) if (i.familyId) counts.set(i.familyId, (counts.get(i.familyId) ?? 0) + 1);
      return { counts, plan };
    };
    const low = familiesOf(0);
    const high = familiesOf(10);
    expect(Math.max(...low.counts.values())).toBe(1);
    expect(Math.max(...high.counts.values())).toBeGreaterThanOrEqual(3);
    expect(Math.max(...high.counts.values())).toBeLessThanOrEqual(4);
    // The most examined concept gets the most questions at 10.
    const onRoots = (p: typeof high.plan) => p.items.filter((i) => i.anchor === concepts.roots[0]).length;
    expect(onRoots(high.plan)).toBeGreaterThan(onRoots(low.plan));
  });

  it("gives the same worksheet for the same seed, and a different one after Shuffle", () => {
    const a = planWorksheet(request({ seed: 42, questions: 8 }), context);
    const b = planWorksheet(request({ seed: 42, questions: 8 }), context);
    const c = planWorksheet(request({ seed: 43, questions: 8 }), context);
    expect(b.items.map((i) => i.key)).toEqual(a.items.map((i) => i.key));
    expect(c.items.map((i) => i.key)).not.toEqual(a.items.map((i) => i.key));
    // Without a seed, the request itself fixes one.
    expect(planWorksheet(request({ questions: 8 }), context).seed).toBe(planWorksheet(request({ questions: 8 }), context).seed);
    // The template is presentation only: it never changes which questions are chosen.
    expect(planWorksheet(request({ questions: 8, template: "questions" }), context).seed).toBe(planWorksheet(request({ questions: 8, template: "question-answer" }), context).seed);
  });

  it("covers the most examined concepts first when the count is too small, and says what was left out", () => {
    const plan = planWorksheet(request({ questions: 3, chapters: [ALGEBRA, VECTORS, PROOF] }), context);
    expect(plan.items).toHaveLength(3);
    expect(plan.left.length).toBeGreaterThan(0);
    expect(plan.concepts.find((c) => c.id === concepts.roots[0])!.count).toBeGreaterThan(0);
    expect(plan.notes.join(" ")).toMatch(/left out/);
  });

  it("keeps to the difficulty asked for, within one band", () => {
    const plan = planWorksheet(request({ difficulty: "easy", questions: 6 }), context);
    expect(plan.items.length).toBeGreaterThan(0);
    for (const i of plan.items) expect(i.band).toBeLessThanOrEqual(2);
  });

  it("never treats an unknown concept as weak, and gives a known weak concept more practice", () => {
    const plain = planWorksheet(request({ questions: 12, practice: 5 }), context);
    expect(plain.items.some((i) => i.reason === "weak")).toBe(false);
    const weakSeries = new Map([[concepts.series[1], { mastery: 0.1, known: true }]]);
    const focused = planWorksheet(request({ questions: 12, practice: 5 }), { ...context, mastery: weakSeries });
    const count = (p: typeof plain) => p.items.filter((i) => i.anchor === concepts.series[1]).length;
    expect(count(focused)).toBeGreaterThanOrEqual(count(plain));
    expect(focused.items.some((i) => i.reason === "weak")).toBe(true);
  });

  it("picks random chapters that have questions, weakest first once known", () => {
    const plan = planWorksheet(request({ chapters: [], randomChapters: 2, questions: 8 }), context);
    expect(plan.chapters).toHaveLength(2);
    const weakProof = new Map([[concepts.induction[0], { mastery: 0.05, known: true }]]);
    const picks = Array.from({ length: 12 }, (_, seed) => planWorksheet(request({ chapters: [], randomChapters: 1, questions: 3, seed }), { ...context, mastery: weakProof }).chapters[0]);
    expect(picks.filter((c) => c === PROOF).length).toBeGreaterThan(6);
  });

  it("keeps to chosen concepts under Advanced, using standalone parts where they fit", () => {
    const plan = planWorksheet(request({ concepts: [concepts.roots[0]], questions: 5, practice: 10 }), context);
    expect(plan.items).toHaveLength(5);
    for (const i of plan.items) expect(i.primaries).toContain(concepts.roots[0]);
    expect(plan.items.some((i) => i.kind === "part")).toBe(true);
  });

  it("finds a swap on the same concept that is not already on the worksheet", () => {
    const r = request({ questions: 6 });
    const plan = planWorksheet(r, context);
    const swap = swapCandidate(r, context, plan, 0)!;
    expect(swap.concepts).toContain(plan.items[0].anchor);
    expect(plan.items.map((i) => i.questionId)).not.toContain(swap.questionId);
  });

  it("only uses confirmed parts, and counts how often each concept is examined", () => {
    const withProposed = questions.map((q, i) => (i === 0 ? { ...q, parts: q.parts.map((p) => ({ ...p, status: "PROPOSED" })) } : q));
    expect(bankItems(withProposed).some((i) => i.questionId === questions[0].id)).toBe(false);
    const freq = conceptFrequency(questions);
    expect(freq.get(concepts.roots[0])).toBe(36);
  });

  it("rejects a request without chapters or a chapter count", () => {
    expect(worksheetRequestSchema.safeParse({ subject: "9999" }).success).toBe(false);
    expect(worksheetRequestSchema.safeParse({ subject: "9999", chapters: [ALGEBRA], questions: 100 }).success).toBe(false);
  });
});

describe("mastery", () => {
  const at = (days: number) => new Date(Date.UTC(2026, 11, 11) - days * 86_400_000);
  const now = at(0);
  it("rises with full marks, falls with none, and stays unknown on thin or old evidence", () => {
    const good = conceptRatings([1, 2, 3].map((d) => ({ conceptIds: ["c"], difficulty: 0.5, marks: 5, maxMarks: 5, at: at(d) })), now).get("c")!;
    const bad = conceptRatings([1, 2, 3].map((d) => ({ conceptIds: ["c"], difficulty: 0.5, marks: 0, maxMarks: 5, at: at(d) })), now).get("c")!;
    expect(good.mastery).toBeGreaterThan(0.6);
    expect(bad.mastery).toBeLessThan(0.4);
    expect(good.known).toBe(true);
    expect(conceptRatings([{ conceptIds: ["c"], difficulty: 0.5, marks: 5, maxMarks: 5, at: at(1) }], now).get("c")!.known).toBe(false);
    const old = conceptRatings([200, 201, 202].map((d) => ({ conceptIds: ["c"], difficulty: 0.5, marks: 5, maxMarks: 5, at: at(d) })), now).get("c")!;
    expect(old.known).toBe(false);
  });
});

describe("families and bands", () => {
  it("groups the same kind of question across years, not different concepts", () => {
    const families = assignFamilies([
      { id: "a", component: "1", conceptIds: ["x"], skills: ["solve"], text: "Find the shortest distance between the skew lines l1 and l2." },
      { id: "b", component: "1", conceptIds: ["x"], skills: ["solve"], text: "Find the shortest distance between the lines l1 and l2, which are skew." },
      { id: "c", component: "1", conceptIds: ["x"], skills: ["proof"], text: "Prove by induction that the matrix power has the given form." },
      { id: "d", component: "1", conceptIds: ["y"], skills: ["solve"], text: "Find the shortest distance between the skew lines l1 and l2." },
    ]);
    expect(families.get("a")).toBe(families.get("b"));
    expect(families.get("c")).not.toBe(families.get("a"));
    expect(families.get("d")).not.toBe(families.get("a"));
  });

  it("does not chain unlike questions into one family through a run of neighbours", () => {
    const base = "Find the eigenvalues and corresponding eigenvectors of the matrix A and hence write down a matrix P";
    const drift = [base, `${base} and a diagonal matrix D`, "Write down a matrix P and a diagonal matrix D such that A equals PDP inverse, then find A to the power n", "Use the Cayley Hamilton theorem to find A to the power n and the inverse of A"];
    const families = assignFamilies(drift.map((text, i) => ({ id: `p${i}`, component: "2", conceptIds: ["x"], skills: ["solve"], text, year: 2020 + i })));
    expect(families.get("p1")).toBe(families.get("p0"));
    expect(families.get("p3")).not.toBe(families.get("p0"));
  });

  it("keeps one copy of a question set as two variants", () => {
    const text = "Show that the system of equations x - y + 2z = 4, x - y - 3z = a, x - y + 7z = 13 does not have a unique solution.";
    const kept = distinctQuestions([{ id: "v1", text }, { id: "v3", text: text.replace(/ /g, "  ") }, { id: "short", text: "Sketch C." }, { id: "short2", text: "Sketch C." }]);
    expect(kept.map((q) => q.id)).toEqual(["v1", "short", "short2"]);
  });

  it("bands each paper into quarters", () => {
    const parts = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, component: "1", difficulty: i / 8 }));
    const bands = assignBands(parts);
    expect(parts.map((p) => bands.get(p.id))).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });
});
