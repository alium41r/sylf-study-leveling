import { describe, expect, it } from "vitest";
import { NO_FILTERS, paperCards, paperDocuments, paperOptions, paperSummary, type LibraryDocument } from "@/lib/resources/papers";
import { parsePastPaperName } from "@/lib/resources/filenames";

const doc = (name: string): LibraryDocument => {
  const p = parsePastPaperName(name)!;
  return { id: name, title: name, pageCount: 10, year: p.year, session: p.session, component: p.component, variant: p.variant, fileType: p.fileType };
};
const docs = [
  "9231_s21_qp_12.pdf", "9231_s21_ms_12.pdf", "9231_s21_qp_11.pdf", "9231_s21_ms_11.pdf",
  "9231_w21_qp_11.pdf", "9231_w21_er.pdf", "9231_s22_qp_41.pdf", "9231_s22_ms_41.pdf", "9231_s23_er.pdf",
].map(doc);

describe("one paper's files", () => {
  it("keeps that paper's files and the shared files of sittings it was set in", () => {
    expect(paperDocuments(docs, "1").map((d) => d.id).sort()).toEqual(
      ["9231_s21_ms_11.pdf", "9231_s21_ms_12.pdf", "9231_s21_qp_11.pdf", "9231_s21_qp_12.pdf", "9231_w21_er.pdf", "9231_w21_qp_11.pdf"],
    );
    // 2023 had no Paper 1 here, so its examiner report does not appear under Paper 1.
    expect(paperDocuments(docs, "1").some((d) => d.id === "9231_s23_er.pdf")).toBe(false);
  });

  it("summarises a paper for its card, and says nothing for one without files", () => {
    expect(paperSummary(docs, "1")).toEqual({ papers: 3, first: 2021, last: 2021 });
    expect(paperSummary(docs, "4")).toEqual({ papers: 1, first: 2022, last: 2022 });
    expect(paperSummary(docs, "3")).toEqual({ papers: 0, first: null, last: null });
  });
});

describe("paper cards", () => {
  const paper1 = paperDocuments(docs, "1");

  it("makes one card per sitting and variant, newest year and Oct/Nov first, question paper before mark scheme", () => {
    const years = paperCards(paper1);
    expect(years.map((y) => y.year)).toEqual([2021]);
    expect(years[0].cards.map((c) => [c.label, c.variant])).toEqual([
      ["October/November 2021", "1"],
      ["October/November 2021", null],
      ["May/June 2021", "1"],
      ["May/June 2021", "2"],
    ]);
    expect(years[0].cards[3].files.map((f) => f.fileType)).toEqual(["qp", "ms"]);
  });

  it("narrows by type, sitting and variant", () => {
    const ms = paperCards(paper1, { ...NO_FILTERS, type: "ms" });
    expect(ms[0].cards.map((c) => c.key)).toEqual(["2021-s-1", "2021-s-2"]);
    expect(ms[0].cards.every((c) => c.files.every((f) => f.fileType === "ms"))).toBe(true);
    expect(paperCards(paper1, { ...NO_FILTERS, session: "w", variant: "1" })[0].cards.map((c) => c.key)).toEqual(["2021-w-1"]);
    expect(paperCards(paper1, { ...NO_FILTERS, year: "2020" })).toEqual([]);
  });

  it("offers only the values the paper has, sittings in calendar order", () => {
    expect(paperOptions(paper1)).toEqual({ years: [2021], sessions: ["s", "w"], variants: ["1", "2"], types: ["qp", "ms", "er"] });
  });

  it("skips documents that are not past papers", () => {
    expect(paperCards([{ id: "t", title: "Topical", pageCount: 3, year: null, session: null, component: null, variant: null, fileType: null }])).toEqual([]);
  });
});
