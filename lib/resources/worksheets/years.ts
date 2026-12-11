// The worksheet builder's year range: which years of sittings the questions come from. Pure, for the builder and its tests.

/** The kept year range, fitted inside the years the bank has; null when it covers them all (or the bank has none). */
export function fitYears(kept: [number, number] | null, span: [number, number] | null): [number, number] | null {
  if (!kept || !span) return null;
  const from = Math.min(Math.max(kept[0], span[0]), span[1]);
  const to = Math.max(Math.min(kept[1], span[1]), from);
  return from === span[0] && to === span[1] ? null : [from, to];
}

/** How many questions an entry has inside a year range (all of them without one). */
export function countIn(entry: { questions: number; perYear?: Record<number, number> }, range: [number, number] | null): number {
  if (!range || !entry.perYear) return entry.questions;
  let n = 0;
  for (const [year, count] of Object.entries(entry.perYear)) if (Number(year) >= range[0] && Number(year) <= range[1]) n += count;
  return n;
}
