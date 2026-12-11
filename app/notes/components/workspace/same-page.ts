// Pages in the stack are memoised: the paged view hands each page fresh `row` and `cut` objects on every layout, so a page compares
// them by their numbers and every other prop by identity. While the student draws, no page above the ink layer re-renders.
type Rect = object;
const sameRect = (a: Rect, b: Rect) => {
  if (a === b) return true;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>, keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((key) => x[key] === y[key]);
};

export function samePageProps<P extends { row: Rect; cut: Rect }>(before: Readonly<P>, after: Readonly<P>) {
  const keys = Object.keys(after) as (keyof P)[];
  if (keys.length !== Object.keys(before).length) return false;
  for (const key of keys) {
    if (key === "row" || key === "cut") { if (!sameRect(before[key] as Rect, after[key] as Rect)) return false; }
    else if (before[key] !== after[key]) return false;
  }
  return true;
}
