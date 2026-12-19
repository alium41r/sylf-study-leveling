/** Pure "I have N minutes" helper: which fixed mode fits the time best. It only ranks; it never activates or edits anything. */
export interface FitRound {
  focus: number;
  rest: number;
}

export interface FitPlan {
  id: string;
  rounds: readonly FitRound[];
}

export interface Fit {
  id: string;
  /** Complete focus+break rounds that fit. */
  rounds: number;
  /** Minutes left once those rounds are done. */
  leftover: number;
}

/** Complete focus+break rounds, in order, that fit inside `available` minutes. */
export function fitPlan(available: number, plan: FitPlan): Fit {
  let used = 0;
  let rounds = 0;
  for (const round of plan.rounds) {
    const cycle = round.focus + round.rest;
    if (!(cycle > 0) || used + cycle > available) break;
    used += cycle;
    rounds += 1;
  }
  return { id: plan.id, rounds, leftover: Math.max(0, available - used) };
}

/**
 * Best-fitting plan: least time left over, then more rounds, then the earlier plan in `plans`.
 * Plans where not even one full round fits are skipped; null when nothing fits.
 */
export function suggestMode(available: number, plans: readonly FitPlan[]): Fit | null {
  let best: Fit | null = null;
  for (const plan of plans) {
    const fit = fitPlan(available, plan);
    if (fit.rounds === 0) continue;
    if (!best || fit.leftover < best.leftover || (fit.leftover === best.leftover && fit.rounds > best.rounds)) best = fit;
  }
  return best;
}
