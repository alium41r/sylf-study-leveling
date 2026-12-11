// Mastery per concept, from a student's self-marked attempts. An Elo-style rating: each concept has an ability θ, each part a
// difficulty b on the same scale, and every attempt moves θ by K × (score − expected). K shrinks as evidence grows, so the first
// results move it quickly and later ones steady it; evidence fades with time, so a concept practised long ago becomes unknown
// again and comes back for review. Unknown is never weak (lib/planner/preparedness.ts sets the same rule for the planner).
import type { ConceptMastery } from "./engine";

export interface Attempt {
  conceptIds: string[];
  /** The part's difficulty, 0 to 1. */
  difficulty: number | null;
  marks: number;
  maxMarks: number;
  at: Date;
}

export interface ConceptRating extends ConceptMastery {
  theta: number;
  evidence: number;
  lastSeen: Date;
}

/** Evidence halves over about two months without practice. */
const EVIDENCE_HALF_LIFE_DAYS = 60;
/** Recent evidence needed before a concept counts as known. */
const KNOWN_AT = 1.5;

export function conceptRatings(attempts: readonly Attempt[], now = new Date()): Map<string, ConceptRating> {
  const state = new Map<string, { theta: number; n: number; last: Date }>();
  for (const a of [...attempts].sort((x, y) => x.at.getTime() - y.at.getTime())) {
    if (!a.maxMarks || !a.conceptIds.length) continue;
    const b = ((a.difficulty ?? 0.45) - 0.45) * 4; // 0..1 onto roughly −1.8..2.2
    const score = Math.min(1, Math.max(0, a.marks / a.maxMarks));
    a.conceptIds.forEach((concept, i) => {
      // The main concept carries most of the update; the others share the rest.
      const share = a.conceptIds.length === 1 ? 1 : i === 0 ? 0.6 : 0.4 / (a.conceptIds.length - 1);
      const s = state.get(concept) ?? { theta: 0, n: 0, last: a.at };
      const expected = 1 / (1 + Math.exp(b - s.theta));
      const k = 1.6 / (1 + 0.25 * s.n);
      s.theta += k * share * (score - expected);
      s.n += share;
      s.last = a.at;
      state.set(concept, s);
    });
  }
  const ratings = new Map<string, ConceptRating>();
  for (const [concept, s] of state) {
    const days = Math.max(0, (now.getTime() - s.last.getTime()) / 86_400_000);
    const evidence = s.n * Math.pow(0.5, days / EVIDENCE_HALF_LIFE_DAYS);
    ratings.set(concept, { theta: s.theta, evidence, lastSeen: s.last, mastery: 1 / (1 + Math.exp(-s.theta)), known: evidence >= KNOWN_AT });
  }
  return ratings;
}
