import { describe, expect, it } from "vitest";
import { groupPastPapers, paperComponents, type LibraryDocument } from "@/lib/resources/papers";
import { parsePastPaperName } from "@/lib/resources/filenames";

const doc = (name: string): LibraryDocument => {
  const p = parsePastPaperName(name)!;
  return { id: name, title: name, pageCount: 10, year: p.year, session: p.session, component: p.component, variant: p.variant, fileType: p.fileType };
};
const docs = ["9231_s21_qp_12.pdf", "9231_s21_ms_12.pdf", "9231_s21_qp_11.pdf", "9231_s21_ms_11.pdf", "9231_w21_qp_21.pdf", "9231_s22_qp_41.pdf", "9231_s22_ms_41.pdf", "9231_w21_er.pdf"].map(doc);

describe("grouping past papers", () => {
  it("puts the newest year first, Oct/Nov before May/June, and pairs each paper's question paper and mark scheme", () => {
    const years = groupPastPapers(docs);
    expect(years.map((y) => y.year)).toEqual([2022, 2021]);
    expect(years[1].sittings.map((s) => s.label)).toEqual(["October/November 2021", "May/June 2021"]);
    const june = years[1].sittings[1];
    expect(june.papers.map((p) => `${p.component}${p.variant}`)).toEqual(["11", "12"]);
    expect(Object.keys(june.papers[1].files).sort()).toEqual(["ms", "qp"]);
    expect(june.papers[1].files.ms.id).toBe("9231_s21_ms_12.pdf");
    expect(years[1].sittings[0].extras.map((d) => d.fileType)).toEqual(["er"]);
  });

  it("filters to one paper and drops years without it", () => {
    const years = groupPastPapers(docs, "4");
    expect(years.map((y) => y.year)).toEqual([2022]);
    expect(years[0].sittings[0].papers).toHaveLength(1);
  });

  it("lists the papers a subject has", () => {
    expect(paperComponents(docs)).toEqual(["1", "2", "4"]);
  });

  it("skips documents that are not past papers", () => {
    expect(groupPastPapers([{ id: "t", title: "Topical", pageCount: 3, year: null, session: null, component: null, variant: null, fileType: null }])).toEqual([]);
  });
});
