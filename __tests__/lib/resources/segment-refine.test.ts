import { describe, expect, it } from "vitest";
import { clearEdges, horizontalRules, refineSchemeRegions, snapToTable, type InkMap } from "@/lib/resources/segment";

// A 100 × 100 page at one pixel per unit. 2 is dark ink, 1 faint (a soft edge or watermark), 0 paper.
function page(paint: (set: (x0: number, x1: number, y0: number, y1: number, value?: number) => void) => void): InkMap {
  const map: InkMap = { width: 100, height: 100, scale: 1, ink: new Uint8Array(100 * 100) };
  paint((x0, x1, y0, y1, value = 2) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) map.ink[y * 100 + x] = value;
  });
  return map;
}

// A table: ruled lines at 10 and 40 from x 5 to 95, text in its row, and a short underline that is no ruled line.
const table = page((set) => {
  set(5, 95, 10, 10);
  set(5, 95, 40, 41);
  set(20, 40, 20, 24);
  set(50, 60, 30, 30);
});

describe("crop tidying", () => {
  it("finds a table's ruled lines and ignores text and short strokes", () => {
    expect(horizontalRules(table).map((r) => [r.y, r.thickness, r.x0, r.x1])).toEqual([[10.5, 1, 5, 96], [41, 2, 5, 96]]);
  });

  it("snaps a scheme crop to the lines around it and widens it to the table's borders", () => {
    const snapped = snapToTable({ page: 1, x: 8, y: 13, width: 80, height: 24 }, horizontalRules(table))!;
    expect(snapped.y).toBeCloseTo(9.7, 1);
    expect(snapped.y + snapped.height).toBeCloseTo(42.3, 1);
    expect([snapped.x, snapped.x + snapped.width]).toEqual([3.5, 97.5]);
  });

  it("drops a scheme crop with nothing of the table between its lines", () => {
    expect(snapToTable({ page: 1, x: 8, y: 6, width: 80, height: 4 }, horizontalRules(table))).toBeNull();
    expect(refineSchemeRegions([{ page: 1, x: 8, y: 6, width: 80, height: 4 }, { page: 1, x: 8, y: 13, width: 80, height: 24 }], () => table)).toHaveLength(1);
  });

  it("keeps a crop as it is when its page has no picture or no table lines", () => {
    const region = { page: 2, x: 8, y: 13, width: 80, height: 24 };
    expect(refineSchemeRegions([region], () => null)).toEqual([region]);
    expect(snapToTable(region, [])).toBe(region);
  });

  it("moves an edge that cuts through ink, faint fringe included, to clear paper", () => {
    // A barcode down to row 20, its soft fringe on row 21, then a line of text from row 30.
    const top = page((set) => {
      set(0, 99, 0, 20);
      set(0, 99, 21, 21, 1);
      set(10, 80, 30, 36);
    });
    const tidied = clearEdges({ page: 1, x: 5, y: 18, width: 90, height: 60 }, top);
    expect(tidied.y).toBe(22);
    expect(tidied.y + tidied.height).toBe(78);
  });

  it("leaves an edge on clear paper, and one inside ink that runs on further, where it is", () => {
    const tall = page((set) => set(10, 80, 0, 40));
    const clear = { page: 1, x: 5, y: 50, width: 90, height: 40 };
    expect(clearEdges(clear, tall)).toEqual(clear);
    const inside = { page: 1, x: 5, y: 20, width: 90, height: 60 };
    expect(clearEdges(inside, tall).y).toBe(20);
  });
});
