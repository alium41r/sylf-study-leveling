import { describe, expect, it } from "vitest";
import { parsePastPaperName, pastPaperCandidates, pastPaperFileName, pastPaperTitle, placeLibraryFile } from "@/lib/resources/filenames";
import { resourceSubject } from "@/lib/resources/catalog";

describe("Cambridge past-paper file names", () => {
  it("reads a question paper, a mark scheme and session-wide files", () => {
    expect(parsePastPaperName("9231_s21_qp_12.pdf")).toEqual({ subjectCode: "9231", session: "s", year: 2021, fileType: "qp", component: "1", variant: "2" });
    expect(parsePastPaperName("9709_m22_ms_32.pdf")).toMatchObject({ session: "m", year: 2022, fileType: "ms", component: "3", variant: "2" });
    expect(parsePastPaperName("9231_w20_er.pdf")).toEqual({ subjectCode: "9231", session: "w", year: 2020, fileType: "er", component: null, variant: null });
    expect(parsePastPaperName("9231_s21_gt.pdf")?.fileType).toBe("gt");
  });

  it("reads Computer Science 9618 inserts and titles its papers", () => {
    const insert = parsePastPaperName("9618_w22_in_22.pdf");
    expect(insert).toMatchObject({ subjectCode: "9618", session: "w", year: 2022, fileType: "in", component: "2", variant: "2" });
    expect(pastPaperTitle(insert!, "Computer Science")).toBe("Computer Science 9618 · Paper 2 · October/November 2022 · Variant 2 · Insert");
    expect(resourceSubject("9618")?.papers.map((paper) => paper.name)).toEqual([
      "Theory Fundamentals", "Fundamental Problem-solving and Programming Skills", "Advanced Theory", "Practical",
    ]);
  });

  it("accepts a single-digit paper code and any letter case", () => {
    expect(parsePastPaperName("9231_s09_qp_1.pdf")).toMatchObject({ component: "1", variant: null, year: 2009 });
    expect(parsePastPaperName("9231_S21_QP_12.PDF")?.fileType).toBe("qp");
  });

  it("refuses names it cannot be sure of", () => {
    for (const name of [
      "9231_s21_qp_12 (1).pdf", // a duplicate copy
      "9231_y20_sp_1.pdf", // a specimen
      "9231_s21_qp.pdf", // a paper with no number
      "9231_s21_er_1.pdf", // a session-wide file with a number
      "9231_s21_zz_12.pdf", // an unknown type
      "Further Maths June 2021 P1.pdf",
      "9231_s21_qp_12.pdf.exe",
      "../9231_s21_qp_12.pdf",
    ]) {
      expect(parsePastPaperName(name), name).toBeNull();
    }
  });

  it("rebuilds the same name it read", () => {
    for (const name of ["9231_s21_qp_12.pdf", "9231_w20_er.pdf", "9231_s09_qp_1.pdf", "9702_m26_in_42.pdf"]) {
      expect(pastPaperFileName(parsePastPaperName(name)!)).toBe(name);
    }
  });

  it("titles a paper for readers", () => {
    expect(pastPaperTitle(parsePastPaperName("9231_s21_ms_12.pdf")!, "Further Mathematics")).toBe("Further Mathematics 9231 · Paper 1 · May/June 2021 · Variant 2 · Mark scheme");
    expect(pastPaperTitle(parsePastPaperName("9231_w20_er.pdf")!)).toBe("9231 · October/November 2020 · Examiner report");
  });

  it("lists every candidate in a series, newest year first", () => {
    const names = pastPaperCandidates({ subjectCode: "9231", fromYear: 2020, toYear: 2021, sessions: ["s", "w"], components: ["1", "2"], variants: ["1", "2", "3"], fileTypes: ["qp", "ms"], sessionFileTypes: ["er"] }).map(pastPaperFileName);
    expect(names).toHaveLength(2 * 2 * (2 * 3 * 2 + 1));
    expect(names[0]).toBe("9231_s21_qp_11.pdf");
    expect(names).toContain("9231_w20_ms_23.pdf");
    expect(names).toContain("9231_w20_er.pdf");
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("placing files from the local library", () => {
  const lookup = (codeOrSlug: string) => resourceSubject(codeOrSlug);
  const place = (path: string) => placeLibraryFile(path.split("/"), lookup);

  it("places a past paper from its Cambridge name, wherever it sits under past-papers/", () => {
    expect(place("past-papers/9231-further-mathematics/2021/9231_s21_ms_12.pdf")).toEqual({
      kind: "PAST_PAPER", subjectCode: "9231", session: "s", year: 2021, fileType: "ms", component: "1", variant: "2",
      title: "Further Mathematics 9231 · Paper 1 · May/June 2021 · Variant 2 · Mark scheme",
    });
    expect(place("past-papers/9231_w20_er.pdf")).toMatchObject({ kind: "PAST_PAPER", fileType: "er", component: null });
  });

  it("places topicals and notes by their subject folder, by code, slug or code-slug", () => {
    expect(place("topicals/9231/Complex_numbers  (FP1).pdf")).toEqual({ kind: "TOPICAL", subjectCode: "9231", session: null, year: null, component: null, variant: null, fileType: null, title: "Complex numbers (FP1)" });
    expect(place("notes/physics/Waves/Doppler effect.pdf")).toMatchObject({ kind: "NOTE", subjectCode: "9702", title: "Doppler effect" });
    expect(place("notes/9618-computer-science/Recursion.pdf")).toMatchObject({ subjectCode: "9618" });
  });

  it("says why it cannot place a file", () => {
    expect(place("9231_s21_qp_12.pdf")).toMatch(/past-papers\/, topicals\/ or notes\//);
    expect(place("random/9231_s21_qp_12.pdf")).toMatch(/past-papers\//);
    expect(place("past-papers/9231/June 2021 P1.pdf")).toMatch(/Cambridge file name/);
    expect(place("past-papers/9693_s21_qp_12.pdf")).toMatch(/9693 is not in the Resources catalog/);
    expect(place("topicals/Complex numbers.pdf")).toMatch(/subject folder/);
    expect(place("notes/marine-science/Reefs.pdf")).toMatch(/not a catalog subject/);
    expect(place("notes/9231furthermaths/x.pdf")).toMatch(/not a catalog subject/);
  });
});
