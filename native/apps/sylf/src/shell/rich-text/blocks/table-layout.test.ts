import { describe, expect, it } from "vitest";
import { TABLE_MIN_COLUMN, tableShares, tableWidth } from "./table-layout";

describe("table layout", () => {
  it("gives every row the same columns, wider for longer cells, adding up to the whole table", () => {
    // The Stage 6 live table: a short label column and a long content column.
    const shares = tableShares([["Section", "Content"], ["Projectiles", "Motion of a projectile, trajectory equation, range and max height"], ["Circular motion", "Horizontal and vertical circles, conical pendulum, banking"]]);
    expect(shares).toHaveLength(2);
    expect(shares[0]! + shares[1]!).toBeCloseTo(1);
    expect(shares[1]!).toBeGreaterThan(shares[0]!);
    // The long column is bounded, so the label column keeps room for its words.
    expect(shares[0]!).toBeGreaterThan(0.25);
  });
  it("counts the widest row, treats missing cells as empty, and never makes a column vanish", () => {
    const shares = tableShares([["A", "B", "C"], ["only one"], ["x", "y", "z", "extra"]]);
    expect(shares).toHaveLength(4);
    for (const share of shares) expect(share).toBeGreaterThan(0.1);
    expect(tableShares([])).toEqual([]);
    expect(tableShares([[]])).toEqual([]);
  });
  it("fills the card, and grows past it (to scroll) only when a column would be narrower than the minimum", () => {
    const two = tableShares([["Section", "Content"], ["Projectiles", "Motion of a projectile, trajectory equation"]]);
    expect(tableWidth(394, two)).toBe(394);
    const eight = tableShares([Array.from({ length: 8 }, (_, index) => `Column ${index}`)]);
    const wide = tableWidth(394, eight);
    expect(wide).toBeGreaterThan(394);
    for (const share of eight) expect(wide * share).toBeGreaterThanOrEqual(TABLE_MIN_COLUMN - 1);
    expect(tableWidth(0, two)).toBe(0);
  });
});
