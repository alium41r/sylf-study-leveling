// How wide each column of a table is, as shares of the table's width. A table is laid out by columns, not row by row: before Stage 6 each row
// sized its own cells, so columns did not line up, and a long cell ran on in one line past the edge of her card, where it was cut off (found
// in the Stage 6 live run). A column's share follows its longest cell, within bounds, so a short label column stays narrow and a long one
// wraps inside the card. Pure, so it is tested without a screen.

/** The narrowest a column is drawn. A table with more columns than fit at this width scrolls sideways instead of crushing them. */
export const TABLE_MIN_COLUMN = 88;
const SHORTEST = 6;
const LONGEST = 34;

/** `rows` are the cells' plain words, header first. Returns one share per column, adding up to 1. */
export function tableShares(rows: readonly (readonly string[])[]): number[] {
  const count = Math.max(0, ...rows.map((row) => row.length));
  if (!count) return [];
  const weights = Array.from({ length: count }, (_, column) => {
    // The longest word matters as much as the longest cell: a column is never narrower than a word it has to hold.
    const longest = Math.max(0, ...rows.map((row) => (row[column] ?? "").trim().length));
    return Math.min(LONGEST, Math.max(SHORTEST, longest));
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => weight / total);
}

/** The table's width inside a space `available` wide: all of it, or wider (and scrolled) when its columns would be narrower than the minimum. */
export function tableWidth(available: number, shares: readonly number[]): number {
  if (!shares.length || available <= 0) return 0;
  const smallest = Math.min(...shares);
  return Math.max(Math.floor(available), Math.ceil(TABLE_MIN_COLUMN / smallest));
}
