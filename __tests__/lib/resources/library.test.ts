import { describe, expect, it } from "vitest";
import { cleanName, DEFAULT_LIBRARY_FILTERS, documentDetail, libraryCounts, validateEdit, visibleEntries, whenWorked, type MyLibraryEntry } from "@/lib/resources/library";

const entry = (over: Partial<MyLibraryEntry>): MyLibraryEntry => ({
  key: `pdf:${"a".repeat(64)}`, kind: "past-paper", title: "Paper", originalTitle: "Paper", renamed: false, subjectCode: "9231", detail: "", href: "/resources/read/x",
  pageCount: 12, inkedPages: 2, pinned: false, folderId: null, updatedAt: "2026-12-01T10:00:00.000Z", ...over,
});
const names = (list: MyLibraryEntry[]) => list.map((e) => e.title);

describe("cleanName", () => {
  it("trims, collapses spaces and enforces the length", () => {
    expect(cleanName("  Mock   exam \n 1 ", 40)).toBe("Mock exam 1");
    expect(cleanName("   ", 40)).toBeNull();
    expect(cleanName("x".repeat(41), 40)).toBeNull();
    expect(cleanName(42, 40)).toBeNull();
  });
});

describe("validateEdit", () => {
  it("accepts a rename, a folder and a pin, and null to undo a name or leave a folder", () => {
    const folder = "0".repeat(8) + "-0000-4000-8000-" + "0".repeat(12);
    expect(validateEdit({ title: "  My notes ", folderId: folder, pinned: true })).toEqual({ ok: true, edit: { title: "My notes", folderId: folder, pinned: true } });
    expect(validateEdit({ title: null, folderId: null })).toEqual({ ok: true, edit: { title: null, folderId: null } });
  });
  it("refuses anything else", () => {
    for (const bad of [null, [], {}, { title: "" }, { title: 5 }, { folderId: "nope" }, { folderId: 3 }, { pinned: "yes" }]) expect(validateEdit(bad).ok).toBe(false);
  });
});

describe("visibleEntries", () => {
  const list = [
    entry({ title: "Mechanics worksheet", kind: "worksheet", updatedAt: "2026-12-03T00:00:00.000Z", folderId: "f1", subjectCode: "9709" }),
    entry({ title: "May/June 2021 paper 11", updatedAt: "2026-12-05T00:00:00.000Z" }),
    entry({ title: "Complex numbers topical", kind: "topical", updatedAt: "2026-12-04T00:00:00.000Z", pinned: true }),
  ];
  const subject = (code: string | null) => (code === "9709" ? "Mathematics" : code === "9231" ? "Further Mathematics" : "");

  it("puts pins first, then the newest", () => expect(names(visibleEntries(list, DEFAULT_LIBRARY_FILTERS))).toEqual(["Complex numbers topical", "May/June 2021 paper 11", "Mechanics worksheet"]));
  it("filters by kind and by folder", () => {
    expect(names(visibleEntries(list, { ...DEFAULT_LIBRARY_FILTERS, kind: "worksheet" }))).toEqual(["Mechanics worksheet"]);
    expect(names(visibleEntries(list, { ...DEFAULT_LIBRARY_FILTERS, folder: "f1" }))).toEqual(["Mechanics worksheet"]);
    expect(names(visibleEntries(list, { ...DEFAULT_LIBRARY_FILTERS, folder: "unfiled" }))).toHaveLength(2);
  });
  it("matches every word against the name, kind and subject", () => {
    expect(names(visibleEntries(list, { ...DEFAULT_LIBRARY_FILTERS, query: "mathematics worksheet" }, subject))).toEqual(["Mechanics worksheet"]);
    expect(visibleEntries(list, { ...DEFAULT_LIBRARY_FILTERS, query: "worksheet topical" })).toEqual([]);
  });
  it("sorts by name, naturally", () => {
    const sorted = visibleEntries([entry({ title: "Paper 10" }), entry({ title: "Paper 2" })], { ...DEFAULT_LIBRARY_FILTERS, sort: "name" });
    expect(names(sorted)).toEqual(["Paper 2", "Paper 10"]);
  });
  it("matches a document's own name after a rename", () => {
    expect(visibleEntries([entry({ title: "Weak spots", originalTitle: "9231 s21 qp 11", renamed: true })], { ...DEFAULT_LIBRARY_FILTERS, query: "s21" })).toHaveLength(1);
  });
});

describe("libraryCounts", () => {
  it("counts by kind, by folder and unfiled", () => {
    expect(libraryCounts([entry({ folderId: "f1" }), entry({ kind: "note" }), entry({ kind: "note", folderId: "f1" })])).toEqual({ all: 3, kinds: { "past-paper": 1, note: 2 }, folders: { f1: 2 }, unfiled: 1 });
  });
});

describe("documentDetail", () => {
  it("names the sitting, paper and file", () => {
    expect(documentDetail({ year: 2021, session: "s", component: "1", variant: "2", fileType: "ms" })).toBe("May/Jun 2021 · Paper 12 · Mark scheme");
    expect(documentDetail({ year: null, session: null, component: null, variant: null, fileType: null })).toBe("");
  });
});

describe("whenWorked", () => {
  const now = Date.parse("2026-12-13T12:00:00.000Z");
  it("says how long ago, then the date", () => {
    expect(whenWorked("2026-12-13T11:59:50.000Z", now)).toBe("Just now");
    expect(whenWorked("2026-12-13T11:30:00.000Z", now)).toBe("30 min ago");
    expect(whenWorked("2026-12-13T09:00:00.000Z", now)).toBe("3 h ago");
    expect(whenWorked("2026-12-12T09:00:00.000Z", now)).toBe("Yesterday");
    expect(whenWorked("2026-12-10T12:00:00.000Z", now)).toBe("3 days ago");
    expect(whenWorked("garbage", now)).toBe("");
  });
});
