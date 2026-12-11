// @vitest-environment jsdom
// The Notes workspace's pure parts: virtualisation bounds (only pages near the view render, and each draws only its visible slice),
// rotated PDF slices, memoised page comparisons, static text, and the per-surface pen cases.
import * as Y from "yjs";
import { beforeEach, describe, expect, it } from "vitest";
import { fitScale, hasText, nearView, pageSlice, readBlocks, SLICE_MARGIN, SLICE_SNAP, stackPages } from "@/lib/notes/reader";
import { samePageProps } from "@/app/notes/components/workspace/same-page";
import { planeSlice } from "@/app/notes/components/workspace/PdfPageView";
import { createInkToolStore, NOTE_START, READER_START } from "@/app/components/pdf-reader/ink-tool-store";

const A4 = { width: 794, height: 1123 };
const VIEW = { width: 1000, height: 800 };

describe("virtualisation bounds", () => {
  const stack = stackPages(Array.from({ length: 400 }, () => A4), 1, VIEW.width, 16);
  it("renders a bounded handful of pages wherever the view is in a long notebook", () => {
    for (const scrollY of [0, 50_000, stack.height - VIEW.height]) {
      const near = stack.rows.filter((row) => nearView(row, scrollY, VIEW.height));
      expect(near.length).toBeGreaterThan(0);
      expect(near.length).toBeLessThanOrEqual(4);
    }
  });
  it("reaches further only while a pinch could bring more pages in", () => {
    const at = stack.rows[200].top;
    const still = stack.rows.filter((row) => nearView(row, at, VIEW.height)).length;
    const pinching = stack.rows.filter((row) => nearView(row, at, VIEW.height, 2)).length;
    expect(pinching).toBeGreaterThan(still);
  });
  it("draws only the snapped visible part of a deeply zoomed page", () => {
    const deep = stackPages([A4], 3, VIEW.width, 16).rows[0];
    const cut = pageSlice(deep, { x: 900, y: 1500 }, VIEW);
    expect(cut.width).toBeLessThanOrEqual(VIEW.width + SLICE_MARGIN * 2 + SLICE_SNAP * 2);
    expect(cut.height).toBeLessThanOrEqual(VIEW.height + SLICE_MARGIN * 2 + SLICE_SNAP * 2);
    expect(cut.x % SLICE_SNAP).toBe(0);
    expect(cut.y % SLICE_SNAP).toBe(0);
    // A small scroll keeps the same surface, so nothing is redrawn for it.
    expect(pageSlice(deep, { x: 910, y: 1510 }, VIEW)).toEqual(cut);
  });
  it("gives an off-screen page an empty slice", () => {
    const [first, , third] = stackPages([A4, A4, A4], 1, VIEW.width, 16).rows;
    expect(pageSlice(third, { x: 0, y: 0 }, VIEW)).toMatchObject({ height: 0 });
    expect(pageSlice(first, { x: 0, y: 0 }, VIEW).height).toBeGreaterThan(0);
  });
  it("fits the widest page to the view, capped for reading on a wide screen", () => {
    expect(fitScale([A4], 1000, 16)).toBeCloseTo((1000 - 32) / 794);
    expect(fitScale([A4], 3000, 16, 880)).toBeCloseTo(880 / 794);
    expect(fitScale([A4], 0, 16)).toBe(0.5);
  });
});

describe("rotated PDF slices", () => {
  it("passes an unrotated slice through and maps a rotated one into the page's own plane", () => {
    const cut = { x: 0, y: 0, width: 200, height: 100 };
    expect(planeSlice(cut, { width: 600, height: 800 }, 0, 1)).toBe(cut);
    const turned = planeSlice(cut, { width: 600, height: 800 }, 90, 1);
    // A quarter turn swaps the slice's sides.
    expect(turned.width).toBe(100);
    expect(turned.height).toBe(200);
  });
});

describe("memoised pages", () => {
  const props = () => ({ row: { top: 0, left: 0, width: 10, height: 10 }, cut: { x: 0, y: 0, width: 10, height: 10 }, scale: 1, onPan: () => undefined });
  it("treats fresh but equal row and cut objects as unchanged", () => {
    const a = props();
    expect(samePageProps(a, { ...a, row: { ...a.row }, cut: { ...a.cut } })).toBe(true);
  });
  it("re-renders for a moved row, a new slice or any other changed prop", () => {
    const a = props();
    expect(samePageProps(a, { ...a, row: { ...a.row, top: 5 } })).toBe(false);
    expect(samePageProps(a, { ...a, cut: { ...a.cut, width: 20 } })).toBe(false);
    expect(samePageProps(a, { ...a, onPan: () => undefined })).toBe(false);
  });
});

describe("static text", () => {
  function doc(lines: string[]) {
    const d = new Y.Doc();
    const group = new Y.XmlElement("blockGroup");
    d.getXmlFragment("body").insert(0, [group]);
    lines.forEach((line, i) => {
      const container = new Y.XmlElement("blockContainer");
      container.setAttribute("id", `b${i}`);
      const paragraph = new Y.XmlElement("paragraph");
      const text = new Y.XmlText();
      text.insert(0, line);
      paragraph.insert(0, [text]);
      container.insert(0, [paragraph]);
      group.insert(i, [container]);
    });
    return d;
  }
  it("reads a page's blocks and says whether it holds any text", () => {
    const d = doc(["Momentum", "p = mv"]);
    expect(readBlocks(d.getXmlFragment("body")).map((b) => b.runs.map((r) => r.text).join(""))).toEqual(["Momentum", "p = mv"]);
    expect(hasText(d)).toBe(true);
    expect(hasText(doc(["  "]))).toBe(false);
    expect(hasText(d, "box-missing")).toBe(false);
  });
});

describe("pen cases", () => {
  beforeEach(() => localStorage.clear());
  it("keeps one case per surface, so a notebook's pen never changes a PDF's highlighter", () => {
    const pages = createInkToolStore("test.pages", NOTE_START);
    const pdfs = createInkToolStore("test.pdfs", READER_START);
    pages.set({ ...pages.get(), width: 4.6 });
    expect(pdfs.get().tool).toBe("highlighter");
    expect(createInkToolStore("test.pages", NOTE_START).get().width).toBe(4.6);
  });
  it("makes fingers move the page once a pen is seen", () => {
    const store = createInkToolStore("test.pen", NOTE_START);
    expect(store.get().penOnly).toBe(false);
    store.penSeen();
    expect(store.get().penOnly).toBe(true);
  });
});
