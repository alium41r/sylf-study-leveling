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

export const FAMILY_THRESHOLD = 0.42;

/** Part id → family id (the smallest part id in its family, so it is stable while the family is). */
export function assignFamilies(parts: readonly FamilyInput[]): Map<string, string> {
  const groups = new Map<string, FamilyInput[]>();
  for (const p of parts) {
    if (!p.conceptIds[0]) continue;
    const key = `${p.component}|${p.conceptIds[0]}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(x, root);
    return root;
  };
  const families = new Map<string, string>();
  for (const group of groups.values()) {
    for (const p of group) parent.set(p.id, p.id);
    const tokens = new Map(group.map((p) => [p.id, words(p.text)]));
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        if (similarity(group[i], group[j], tokens.get(group[i].id), tokens.get(group[j].id)) < FAMILY_THRESHOLD) continue;
        const [a, b] = [find(group[i].id), find(group[j].id)];
        if (a !== b) parent.set(a < b ? b : a, a < b ? a : b);
      }
    }
    for (const p of group) families.set(p.id, find(p.id));
  }
  return families;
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
