// What Sylvie can ask of a worksheet beyond the builder's controls: a focus (cover every concept, only the most examined ones,
// or the best questions) and a time budget. Each becomes ordinary request fields (practice, concepts, questions, prefer), so the
// engine and every check stay the same. Pure and subject-agnostic: everything comes from the bank and the syllabus tree.
import { chapterConcepts, type SubjectSyllabus } from "../syllabus";
import type { WorksheetRequestInput } from "./contracts";
import { bankItems, conceptFrequency, type BankQuestion, type Item } from "./engine";

export const FOCUSES = ["balanced", "cover-all", "important", "best"] as const;
export type WorksheetFocus = (typeof FOCUSES)[number];

/** Share of a selection's past appearances that its "important" concepts account for. */
const IMPORTANT_SHARE = 0.7;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

/** The items a request can draw on, before difficulty and the count: its papers, chapters, years and sessions. */
export function scopeItems(request: WorksheetRequestInput, questions: readonly BankQuestion[], syllabus: SubjectSyllabus): Item[] {
  const papers = request.papers ?? [];
  const chapters = new Set(request.chapters ?? []);
  return bankItems(questions).filter(
    (i) =>
      (!papers.length || papers.includes(i.component)) &&
      (!chapters.size || chapters.has(i.chapterId)) &&
      (request.includeOlder || i.year >= syllabus.firstYear) &&
      (!request.years || (i.year >= request.years[0] && i.year <= request.years[1])) &&
      (!request.sessions?.length || request.sessions.includes(i.session)),
  );
}

/** How good a question is to practise on, 0 to 1: it joins several ideas, it is the kind that keeps being set, its length is
 *  exam-typical, and it is recent. Difficulty is left to the request's own setting. */
export function questionQuality(item: Item, familySize: number, years: [number, number]): number {
  const ideas = Math.min(new Set(item.concepts).size, 4) / 4;
  const recurs = familySize >= 3 ? 1 : familySize === 2 ? 0.6 : 0;
  const length = item.marks >= 5 && item.marks <= 12 ? 1 : item.marks >= 3 && item.marks <= 16 ? 0.5 : 0;
  const recent = years[1] > years[0] ? (item.year - years[0]) / (years[1] - years[0]) : 1;
  const whole = item.kind === "question" ? 0.1 : 0;
  return 0.35 * ideas + 0.25 * recurs + 0.2 * length + 0.2 * recent + whole;
}

export interface FocusInput {
  focus?: WorksheetFocus;
  /** Minutes the student has; sets the question count when none was asked for. */
  minutes?: number;
  /** Whether the student named a question count; it then wins over the time budget. */
  questionsAsked: boolean;
}

export interface FocusResult {
  request: WorksheetRequestInput;
  /** Short facts for Sylvie to pass on, e.g. which concepts were judged important. */
  notes: string[];
}

export function applyFocus(request: WorksheetRequestInput, input: FocusInput, questions: readonly BankQuestion[], syllabus: SubjectSyllabus): FocusResult {
  const next: WorksheetRequestInput = { ...request };
  const notes: string[] = [];
  const scope = scopeItems(request, questions, syllabus);
  // Chapters named (random chapters are picked later by the engine, so a focus there can only set the practice level).
  const chapters = syllabus.papers.flatMap((p) => p.chapters).filter((c) => (request.chapters ?? []).includes(c.id));
  const restricted = new Set(request.concepts ?? []);
  const universe = chapters.flatMap((c) => chapterConcepts(c).map((k) => k.id)).filter((id) => !restricted.size || restricted.has(id));
  const coverable = universe.filter((id) => scope.some((i) => i.concepts.includes(id)));

  if (input.focus === "cover-all") {
    next.practice = 0;
    // The engine's first pass covers every concept it can; a set cover needs fewer questions than concepts.
    if (!input.questionsAsked && coverable.length) next.questions = clamp(Math.ceil(coverable.length * 0.7), 3, 40);
    if (coverable.length < universe.length) notes.push(`${universe.length - coverable.length} concept(s) have no past-paper question in this range.`);
  } else if (input.focus === "important" && coverable.length) {
    const frequency = conceptFrequency(questions);
    const ranked = [...coverable].sort((a, b) => (frequency.get(b) ?? 0) - (frequency.get(a) ?? 0));
    const total = ranked.reduce((s, id) => s + (frequency.get(id) ?? 0), 0);
    const keep: string[] = [];
    let running = 0;
    for (const id of ranked) {
      if (keep.length >= Math.min(3, ranked.length) && running >= IMPORTANT_SHARE * total) break;
      keep.push(id);
      running += frequency.get(id) ?? 0;
    }
    next.concepts = keep;
    next.practice = Math.max(request.practice ?? 6, 6);
    notes.push(`Kept the ${keep.length} most examined of ${coverable.length} concepts.`);
  } else if (input.focus === "best" && scope.length) {
    const families = new Map<string, number>();
    for (const i of scope) if (i.familyId) families.set(i.familyId, (families.get(i.familyId) ?? 0) + 1);
    const years: [number, number] = [Math.min(...scope.map((i) => i.year)), Math.max(...scope.map((i) => i.year))];
    const best = [...scope]
      .sort((a, b) => questionQuality(b, families.get(b.familyId ?? "") ?? 1, years) - questionQuality(a, families.get(a.familyId ?? "") ?? 1, years))
      .slice(0, 10)
      .map((i) => i.parts[0].id);
    next.prefer = [...new Set([...(request.prefer ?? []), ...best])].slice(0, 10);
  }

  if (input.minutes && !input.questionsAsked) {
    const focused = new Set(next.concepts ?? []);
    const pool = scope.filter((i) => !focused.size || i.concepts.some((c) => focused.has(c)));
    const perMark = new Map(syllabus.papers.map((p) => [p.component, p.minutes / p.marks]));
    const average = pool.length ? pool.reduce((s, i) => s + i.marks * (perMark.get(i.component) ?? 1.5), 0) / pool.length : 12;
    const timed = clamp(input.minutes / Math.max(1, average), 3, 40);
    // Covering everything still has to fit the time: the engine then covers as many concepts as the count allows.
    if (input.focus === "cover-all" && next.questions !== undefined && timed < next.questions) {
      notes.push(`${input.minutes} minutes fits about ${timed} questions; covering every concept needs about ${next.questions}.`);
    }
    next.questions = input.focus === "cover-all" && next.questions !== undefined ? Math.min(next.questions, timed) : timed;
  }
  return { request: next, notes };
}
