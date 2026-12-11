// Families and difficulty bands, computed over a tagged bank after tagging (scripts/resources/question-bank.mjs). Pure.
//
// A family is the same kind of question set in different years or variants: same paper, same main concept, and closely matching
// wording. The engine uses families to spread low-practice worksheets across kinds of question and to repeat one kind on purpose
// at high practice. Bands split each paper's parts into quarters by difficulty score: Easy, Medium, Hard, Challenging.

export interface FamilyInput {
  id: string;
  component: string;
  conceptIds: string[];
  skills: string[];
  text: string;
}

const STOP = new Set("the and for that with this from are its has have which find show given value values where each into such than then when what will your their them they there these those also use using hence state write term terms find".split(" "));

export function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/\[\d+\]/g, " ")
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP.has(w)),
  );
}

const jaccard = <T>(a: Set<T>, b: Set<T>) => {
  if (!a.size && !b.size) return 1;
  let common = 0;
  for (const x of a) if (b.has(x)) common += 1;
  return common / (a.size + b.size - common);
};

/** Similarity of two parts with the same main concept: wording most, then the full concept set and the kind of work. */
export function similarity(a: FamilyInput, b: FamilyInput, wordsA = words(a.text), wordsB = words(b.text)): number {
  return 0.65 * jaccard(wordsA, wordsB) + 0.2 * jaccard(new Set(a.conceptIds), new Set(b.conceptIds)) + 0.15 * jaccard(new Set(a.skills), new Set(b.skills));
}

export const FAMILY_THRESHOLD = 0.5;

/**
 * Part id → family id. Leader clustering within each paper and main concept: parts are taken oldest first, and each joins the
 * family whose first member it most resembles, or starts its own. Comparing with the first member, never a chain of neighbours,
 * keeps a family to one kind of question. The family id is its first member's id, so it is stable as new years are added.
 */
export function assignFamilies(parts: readonly (FamilyInput & { year?: number })[]): Map<string, string> {
  const groups = new Map<string, (FamilyInput & { year?: number })[]>();
  for (const p of parts) {
    if (!p.conceptIds[0]) continue;
    const key = `${p.component}|${p.conceptIds[0]}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const families = new Map<string, string>();
  for (const group of groups.values()) {
    group.sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || a.id.localeCompare(b.id));
    const leaders: { part: FamilyInput; tokens: Set<string> }[] = [];
    for (const p of group) {
      const tokens = words(p.text);
      let best: { id: string; score: number } | null = null;
      for (const l of leaders) {
        const score = similarity(p, l.part, tokens, l.tokens);
        if (score >= FAMILY_THRESHOLD && (!best || score > best.score)) best = { id: l.part.id, score };
      }
      if (best) families.set(p.id, best.id);
      else {
        leaders.push({ part: p, tokens });
        families.set(p.id, p.id);
      }
    }
  }
  return families;
}

/** Question text reduced to what makes it the same question: Cambridge often sets one paper as two variants. */
export const questionFingerprint = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The questions to keep when the same question appears in more than one variant: the first of each identical set in the given
 * order. Short texts (a bare "Sketch C.") are never treated as duplicates of each other.
 */
export function distinctQuestions<T extends { id: string; text: string }>(questions: readonly T[]): T[] {
  const seen = new Set<string>();
  return questions.filter((q) => {
    const key = questionFingerprint(q.text);
    if (key.length < 40) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Part id → band 1–4 by quartile of difficulty within each paper. */
export function assignBands(parts: readonly { id: string; component: string; difficulty: number | null }[]): Map<string, 1 | 2 | 3 | 4> {
  const byPaper = new Map<string, { id: string; difficulty: number }[]>();
  for (const p of parts) if (p.difficulty !== null) byPaper.set(p.component, [...(byPaper.get(p.component) ?? []), { id: p.id, difficulty: p.difficulty }]);
  const bands = new Map<string, 1 | 2 | 3 | 4>();
  for (const list of byPaper.values()) {
    list.sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
    list.forEach((p, i) => bands.set(p.id, (1 + Math.min(3, Math.floor((i / list.length) * 4))) as 1 | 2 | 3 | 4));
  }
  return bands;
}
