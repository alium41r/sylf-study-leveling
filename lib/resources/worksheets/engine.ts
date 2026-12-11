// The worksheet engine: picks past-paper questions for a request. Pure and deterministic: the same request, bank and seed always
// give the same worksheet, so it can be rebuilt anywhere and "Shuffle" only changes the seed. Subject-agnostic: it reads question
// identities (concepts, chapter, marks, difficulty, family) and the subject's syllabus tree, nothing else.
//
// Two passes over the concepts of the chosen chapters:
//  1. Coverage: every concept gets a question before any concept gets a second, choosing questions that cover several concepts at
//     once (greedy weighted set cover), most-examined first when the budget is too small for all of them.
//  2. Practice: the rest of the budget is shared between concepts by weight frequency^(0.35 × level) × weakness. Level 0 spreads
//     it evenly with a different family of question each time; level 10 piles it onto the most-examined concepts, with up to four
//     variants of the same kind of question from different years, back to back.
// A question never appears twice in one worksheet.
import { chapterConcepts, type SubjectSyllabus, type SyllabusChapter } from "../syllabus";
import { DIFFICULTY_BAND, type ItemReason, type WorksheetRequest } from "./contracts";

export interface BankPart {
  id: string;
  questionId: string;
  label: string;
  position: number;
  marks: number;
  conceptIds: string[];
  chapterId: string | null;
  skills: string[];
  difficulty: number | null;
  band: number | null;
  familyId: string | null;
  standalone: boolean;
  status: string;
}

export interface BankQuestion {
  id: string;
  subject: string;
  component: string;
  year: number;
  session: "m" | "s" | "w";
  variant: string | null;
  number: number;
  parts: BankPart[];
}

export interface ConceptMastery {
  /** 0 to 1. */
  mastery: number;
  /** False until there is enough recent evidence; an unknown concept is never treated as weak. */
  known: boolean;
}

export interface EngineContext {
  /** The subject's bank: every question with its parts (any status; only confirmed ones are used). */
  questions: BankQuestion[];
  syllabus: SubjectSyllabus;
  mastery?: ReadonlyMap<string, ConceptMastery>;
  /** Part id → days since the student last attempted it. */
  seen?: ReadonlyMap<string, number>;
}

export interface Item {
  /** The question id for a whole question, the part id for a standalone part. */
  key: string;
  kind: "question" | "part";
  questionId: string;
  parts: BankPart[];
  /** Every concept the item tests; primaries are each part's first concept. */
  concepts: string[];
  primaries: string[];
  chapterId: string;
  component: string;
  marks: number;
  difficulty: number;
  band: 1 | 2 | 3 | 4;
  familyId: string | null;
  year: number;
  session: "m" | "s" | "w";
  variant: string | null;
  number: number;
  /** "Q4" for a question, "Q4(b)" for a part. */
  label: string;
}

export interface PlannedItem extends Item {
  reason: ItemReason;
  /** The concept this item was chosen for, which keeps a concept's questions together and lets Swap find a replacement. */
  anchor: string;
}

export interface WorksheetPlan {
  seed: number;
  items: PlannedItem[];
  chapters: string[];
  /** Concepts of the selection with how many chosen items test them. */
  concepts: { id: string; count: number }[];
  /** Concepts with no confirmed question in the bank yet. */
  missing: string[];
  /** Concepts left out because the question count was too small. */
  left: string[];
  marks: number;
  minutes: number;
  /** Questions that match the request's filters, before the count is applied. */
  available: number;
  notes: string[];
}

// ─── deterministic randomness ───────────────────────────────────────────────

export function seededRandom(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A stable seed for a request without one, so the same request gives the same worksheet. Only what changes the selection counts:
 * the same questions come back whichever template or title is chosen.
 */
export function requestSeed(request: Omit<WorksheetRequest, "seed">): number {
  const text = JSON.stringify({ ...request, seed: undefined, title: undefined, template: undefined, answersAt: undefined });
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) % 2147483647;
}

// ─── items ──────────────────────────────────────────────────────────────────

/** Difficulty score to band when a part has no band yet: quartile-like cut points. */
export const bandOf = (difficulty: number): 1 | 2 | 3 | 4 => (difficulty < 0.3 ? 1 : difficulty < 0.47 ? 2 : difficulty < 0.62 ? 3 : 4);

function makeItem(question: BankQuestion, parts: BankPart[], kind: Item["kind"]): Item | null {
  if (!parts.length) return null;
  const marks = parts.reduce((s, p) => s + p.marks, 0);
  if (!marks) return null;
  const byChapter = new Map<string, number>();
  for (const p of parts) if (p.chapterId) byChapter.set(p.chapterId, (byChapter.get(p.chapterId) ?? 0) + p.marks);
  const chapterId = [...byChapter].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!chapterId) return null;
  const difficulty = parts.reduce((s, p) => s + (p.difficulty ?? 0.45) * p.marks, 0) / marks;
  const bandScore = parts.reduce((s, p) => s + (p.band ?? bandOf(p.difficulty ?? 0.45)) * p.marks, 0) / marks;
  const main = [...parts].sort((a, b) => b.marks - a.marks)[0];
  const primaries = [...new Set(parts.map((p) => p.conceptIds[0]).filter(Boolean))];
  const concepts = [...new Set([...primaries, ...parts.flatMap((p) => p.conceptIds)])];
  return {
    key: kind === "question" ? question.id : parts[0].id,
    kind,
    questionId: question.id,
    parts,
    concepts,
    primaries,
    chapterId,
    component: question.component,
    marks,
    difficulty,
    band: Math.min(4, Math.max(1, Math.round(bandScore))) as Item["band"],
    familyId: main.familyId,
    year: question.year,
    session: question.session,
    variant: question.variant,
    number: question.number,
    label: kind === "question" ? `Q${question.number}` : `Q${parts[0].label}`,
  };
}

/**
 * Every usable item in the bank: whole questions whose parts are all confirmed, and confirmed standalone parts (which let practice
 * target one concept, labelled "from Q4"). A question and one of its own parts are never both used.
 */
export function bankItems(questions: readonly BankQuestion[]): Item[] {
  const items: Item[] = [];
  for (const q of questions) {
    const parts = [...q.parts].sort((a, b) => a.position - b.position);
    const confirmed = parts.filter((p) => p.status === "CONFIRMED" && p.chapterId && p.conceptIds.length);
    if (confirmed.length === parts.length) {
      const whole = makeItem(q, parts, "question");
      if (whole) items.push(whole);
    }
    if (parts.length > 1) for (const p of confirmed) if (p.standalone) {
      const single = makeItem(q, [p], "part");
      if (single) items.push(single);
    }
  }
  return items;
}

/** How many different sittings examine each concept as a part's main concept, across the whole bank. */
export function conceptFrequency(questions: readonly BankQuestion[]): Map<string, number> {
  const sittings = new Map<string, Set<string>>();
  for (const q of questions) {
    const sitting = `${q.component}${q.variant ?? ""}-${q.session}${q.year}`;
    for (const p of q.parts) {
      const c = p.conceptIds[0];
      if (!c || p.status !== "CONFIRMED") continue;
      if (!sittings.has(c)) sittings.set(c, new Set());
      sittings.get(c)!.add(sitting);
    }
  }
  return new Map([...sittings].map(([c, s]) => [c, s.size]));
}

// ─── selection ──────────────────────────────────────────────────────────────

const paperChapters = (syllabus: SubjectSyllabus, papers: readonly string[]): SyllabusChapter[] =>
  syllabus.papers.filter((p) => !papers.length || papers.includes(p.component)).flatMap((p) => p.chapters);

function chapterMastery(chapter: SyllabusChapter, mastery?: ReadonlyMap<string, ConceptMastery>): ConceptMastery {
  const known = chapterConcepts(chapter).map((c) => mastery?.get(c.id)).filter((m): m is ConceptMastery => !!m?.known);
  if (!known.length) return { mastery: 0.5, known: false };
  return { mastery: known.reduce((s, m) => s + m.mastery, 0) / known.length, known: true };
}

/** Picks chapters for "random N": the weakest known chapters first, then the rest by how much of the paper they usually take. */
export function pickChapters(count: number, candidates: SyllabusChapter[], random: () => number, mastery?: ReadonlyMap<string, ConceptMastery>): string[] {
  const pool = candidates.map((chapter) => {
    const m = chapterMastery(chapter, mastery);
    // A known chapter weighs 3 (mastered) to 15 (weak); an unknown one weighs what it usually takes of the paper (1 to 3).
    const weight = m.known ? 3 + 12 * Math.pow(1 - m.mastery, 2) : chapter.weight;
    return { id: chapter.id, key: Math.pow(random(), 1 / weight) };
  });
  return pool.sort((a, b) => b.key - a.key).slice(0, count).map((p) => p.id);
}

export function planWorksheet(request: WorksheetRequest, context: EngineContext): WorksheetPlan {
  const seed = request.seed ?? requestSeed(request);
  const random = seededRandom(seed);
  const { syllabus, mastery, seen } = context;
  const notes: string[] = [];
  const all = bankItems(context.questions);
  const frequency = conceptFrequency(context.questions);
  const maxFrequency = Math.max(1, ...frequency.values());
  const freq = (c: string) => (frequency.get(c) ?? 0) / maxFrequency;

  // Filters that do not depend on chapters.
  const usable = all.filter(
    (item) =>
      (!request.papers.length || request.papers.includes(item.component)) &&
      (request.includeOlder || item.year >= syllabus.firstYear) &&
      (!request.years || (item.year >= request.years[0] && item.year <= request.years[1])) &&
      (!request.sessions.length || request.sessions.includes(item.session)),
  );

  // Chapters: named, or picked from those that have questions.
  const candidates = paperChapters(syllabus, request.papers);
  let chapterIds = request.chapters.filter((id) => candidates.some((c) => c.id === id));
  if (!chapterIds.length && request.randomChapters) {
    const withQuestions = candidates.filter((c) => usable.some((i) => i.chapterId === c.id));
    chapterIds = pickChapters(request.randomChapters, withQuestions, random, mastery);
  }
  const chapterOrder = new Map(candidates.map((c, i) => [c.id, i]));
  chapterIds.sort((a, b) => (chapterOrder.get(a) ?? 0) - (chapterOrder.get(b) ?? 0));
  const chapters = chapterIds.map((id) => candidates.find((c) => c.id === id)!).filter(Boolean);

  // The concepts asked for, in syllabus order.
  const restricted = new Set(request.concepts);
  const universe = chapters.flatMap((c) => chapterConcepts(c).map((k) => k.id)).filter((id) => !restricted.size || restricted.has(id));
  const conceptOrder = new Map(universe.map((id, i) => [id, i]));
  const inUniverse = new Set(universe);

  // Items relevant to the selection: in a chosen chapter and, with concepts restricted, mostly about them.
  const target = request.difficulty === "mixed" ? null : DIFFICULTY_BAND[request.difficulty];
  const relevant = usable.filter((item) => {
    if (!chapterIds.includes(item.chapterId)) return false;
    if (target !== null && Math.abs(item.band - target) > 1) return false;
    if (!restricted.size) return item.kind === "question" || item.primaries.some((c) => inUniverse.has(c));
    const marksOn = item.parts.filter((p) => inUniverse.has(p.conceptIds[0])).reduce((s, p) => s + p.marks, 0);
    return marksOn * 2 >= item.marks;
  });
  const coverable = universe.filter((c) => relevant.some((i) => i.concepts.includes(c)));
  const missing = universe.filter((c) => !all.some((i) => i.concepts.includes(c) && chapterIds.includes(i.chapterId)));

  const preferred = new Set(request.prefer);
  const jitter = new Map(relevant.map((i) => [i.key, random()]));
  /** How good an item is apart from what it covers: difficulty fit, not done recently, newer, asked for. */
  const base = (item: Item) => {
    const fit = target === null ? 1 : 1 - Math.abs(item.band - target) / 2;
    const days = Math.min(...item.parts.map((p) => seen?.get(p.id) ?? Infinity));
    const novelty = days === Infinity ? 0 : days < 14 ? -1.2 : days < 45 ? -0.5 : -0.1;
    const recency = (item.year - 2000) / 100;
    const asked = item.parts.some((p) => preferred.has(p.id)) ? 3 : 0;
    return 2 * fit + novelty + recency + asked + 0.15 * (jitter.get(item.key) ?? 0);
  };

  const chosen: PlannedItem[] = [];
  const usedQuestions = new Set<string>();
  const familyCount = new Map<string, number>();
  const covered = new Map<string, number>();
  const take = (item: Item, reason: ItemReason, anchor: string) => {
    chosen.push({ ...item, reason, anchor });
    usedQuestions.add(item.questionId);
    if (item.familyId) familyCount.set(item.familyId, (familyCount.get(item.familyId) ?? 0) + 1);
    for (const c of item.concepts) if (inUniverse.has(c)) covered.set(c, (covered.get(c) ?? 0) + 1);
  };
  const free = (item: Item) => !usedQuestions.has(item.questionId);
  const budget = request.questions;
  const level = request.practice;
  // How many questions of one kind a worksheet may hold. When every concept has run out of new kinds and the count is not met,
  // the cap lifts: the student asked for that many questions, and repeating a kind beats a short worksheet.
  let familyCap = 1 + Math.floor(level / 3);

  // Pass 1, coverage. Gain counts concepts not yet covered, main concepts fully and secondary ones by half, weighted towards the
  // most examined; ties go to the better item.
  const pending = new Set(coverable);
  while (pending.size && chosen.length < budget) {
    let best: { item: Item; score: number; anchor: string } | null = null;
    for (const item of relevant) {
      if (!free(item)) continue;
      let gain = 0;
      let anchor = "";
      for (const c of item.concepts) {
        if (!pending.has(c)) continue;
        gain += (item.primaries.includes(c) ? 1 : 0.5) * (0.5 + freq(c));
        if (!anchor || (conceptOrder.get(c) ?? 0) < (conceptOrder.get(anchor) ?? 0)) anchor = c;
      }
      if (!gain) continue;
      // Prefer covering with fewer marks per concept, so a short budget reaches more of the chapter.
      const score = gain * 10 - item.marks * 0.15 + base(item);
      if (!best || score > best.score) best = { item, score, anchor };
    }
    if (!best) break;
    take(best.item, "cover", best.anchor);
    for (const c of best.item.concepts) pending.delete(c);
  }
  const left = [...pending];

  // Pass 2, practice.
  const weakness = (c: string) => {
    const m = mastery?.get(c);
    return m?.known ? 1.5 - m.mastery : 1;
  };
  const weight = new Map(coverable.map((c) => [c, Math.pow(freq(c) + 0.05, 0.35 * level) * weakness(c)]));
  const assigned = new Map<string, number>();
  const exhausted = new Set<string>();
  const familiesFor = new Map<string, Set<string>>();
  for (const item of chosen) if (item.familyId) familiesFor.set(item.anchor, new Set([item.familyId]));
  while (chosen.length < budget) {
    // The concept with the highest weight per question it already has (D'Hondt), so the share stays proportional.
    let concept: string | null = null;
    let top = -Infinity;
    for (const [c, w] of weight) {
      if (exhausted.has(c)) continue;
      const score = w / (1 + (assigned.get(c) ?? 0) + (covered.get(c) ?? 0) * 0.5);
      if (score > top) {
        top = score;
        concept = c;
      }
    }
    if (!concept) {
      if (familyCap === Infinity) break;
      familyCap = Infinity;
      exhausted.clear();
      continue;
    }
    const mine = familiesFor.get(concept) ?? new Set<string>();
    let best: { item: Item; score: number } | null = null;
    for (const item of relevant) {
      if (!free(item) || !item.primaries.includes(concept)) continue;
      const family = item.familyId;
      if (family && (familyCount.get(family) ?? 0) >= familyCap) continue;
      // High practice repeats the kind of question already chosen for this concept; low practice looks for a new kind.
      const sameKind = family !== null && mine.has(family);
      const kindScore = level >= 5 ? (sameKind ? 1.5 : 0) : family && familyCount.has(family) ? -1.5 : 0.5;
      const focus = item.primaries.length === 1 ? 0.6 : 0; // one-concept items are the purest practice
      const score = kindScore + focus + base(item) - item.marks * 0.05;
      if (!best || score > best.score) best = { item, score };
    }
    if (!best) {
      exhausted.add(concept);
      continue;
    }
    const m = mastery?.get(concept);
    take(best.item, m?.known && m.mastery < 0.45 ? "weak" : "practice", concept);
    assigned.set(concept, (assigned.get(concept) ?? 0) + 1);
    if (best.item.familyId) familiesFor.set(concept, new Set([...mine, best.item.familyId]));
  }

  // Order: chapter by chapter in syllabus order, each concept's questions together (same kind back to back), easier first.
  const familyEase = new Map<string, number>();
  for (const item of chosen) if (item.familyId) familyEase.set(item.familyId, Math.min(familyEase.get(item.familyId) ?? 1, item.difficulty));
  const groupEase = (item: PlannedItem) => (item.familyId ? familyEase.get(item.familyId)! : item.difficulty);
  const items = [...chosen].sort(
    (a, b) =>
      (chapterOrder.get(a.chapterId) ?? 0) - (chapterOrder.get(b.chapterId) ?? 0) ||
      (conceptOrder.get(a.anchor) ?? 0) - (conceptOrder.get(b.anchor) ?? 0) ||
      groupEase(a) - groupEase(b) ||
      (a.familyId ?? a.key).localeCompare(b.familyId ?? b.key) ||
      a.difficulty - b.difficulty,
  );

  const minutesPer = new Map(syllabus.papers.map((p) => [p.component, p.minutes / p.marks]));
  const marks = items.reduce((s, i) => s + i.marks, 0);
  const minutes = Math.round(items.reduce((s, i) => s + i.marks * (minutesPer.get(i.component) ?? 1.5), 0));
  if (relevant.length < budget) notes.push(`Only ${relevant.length} question${relevant.length === 1 ? "" : "s"} match; widen the chapters, years or difficulty for more.`);
  if (left.length) notes.push(`${left.length} concept${left.length === 1 ? " was" : "s were"} left out to keep to ${budget} questions.`);
  if (missing.length) notes.push(`${missing.length} concept${missing.length === 1 ? " has" : "s have"} no past-paper questions yet.`);

  return {
    seed,
    items,
    chapters: chapterIds,
    concepts: universe.map((id) => ({ id, count: covered.get(id) ?? 0 })),
    missing,
    left,
    marks,
    minutes,
    available: relevant.filter((i) => i.kind === "question").length,
    notes,
  };
}

/**
 * The next best replacement for one item: same concept, not already on the worksheet, honouring the same filters. Null when the
 * concept has nothing else.
 */
export function swapCandidate(request: WorksheetRequest, context: EngineContext, plan: WorksheetPlan, index: number): PlannedItem | null {
  const current = plan.items[index];
  if (!current) return null;
  const taken = new Set(plan.items.map((i) => i.questionId));
  const target = request.difficulty === "mixed" ? null : DIFFICULTY_BAND[request.difficulty];
  const options = bankItems(context.questions).filter(
    (item) =>
      !taken.has(item.questionId) &&
      item.concepts.includes(current.anchor) &&
      (!request.papers.length || request.papers.includes(item.component)) &&
      (request.includeOlder || item.year >= context.syllabus.firstYear) &&
      (!request.years || (item.year >= request.years[0] && item.year <= request.years[1])) &&
      (!request.sessions.length || request.sessions.includes(item.session)) &&
      (target === null || Math.abs(item.band - target) <= 1),
  );
  if (!options.length) return null;
  const score = (item: Item) => (item.primaries.includes(current.anchor) ? 2 : 0) - Math.abs(item.marks - current.marks) * 0.1 - Math.abs(item.difficulty - current.difficulty) * 2;
  const best = options.sort((a, b) => score(b) - score(a) || a.key.localeCompare(b.key))[0];
  return { ...best, reason: current.reason, anchor: current.anchor };
}
