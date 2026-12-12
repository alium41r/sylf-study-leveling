// Sylvie's way into the worksheet generator: she names a subject and chapters (or concepts) in words, and this turns them into the
// same validated request the builder sends. She never sees the question bank, only the syllabus tree's names, so whatever she
// asks for, the engine still chooses the questions. Pure and subject-agnostic.
import { RESOURCE_SUBJECTS } from "../catalog";
import { chapterConcepts, subjectSyllabus } from "../syllabus";
import type { SubjectSyllabus } from "../syllabus/types";
import { DIFFICULTIES, TEMPLATES, type WorksheetRequestInput } from "./contracts";
import { FOCUSES, type WorksheetFocus } from "./focus";

const norm = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function findSubject(value: unknown): SubjectSyllabus | null {
  if (typeof value !== "string") return null;
  const v = norm(value);
  const subject = RESOURCE_SUBJECTS.find((s) => s.code === value.trim() || norm(s.name) === v || s.slug === value.trim()) ?? RESOURCE_SUBJECTS.find((s) => v.includes(s.code) || v.includes(norm(s.name)));
  return subject ? subjectSyllabus(subject.code) : null;
}

/** How well a name the model wrote matches a syllabus name: 1 exact, then containment, then shared words. */
function closeness(asked: string, name: string): number {
  const a = norm(asked);
  const n = norm(name);
  if (!a) return 0;
  if (a === n) return 1;
  if (n.includes(a) || a.includes(n)) return 0.85;
  const aw = new Set(a.split(" ").filter((w) => w.length > 2));
  const nw = new Set(n.split(" ").filter((w) => w.length > 2));
  if (!aw.size || !nw.size) return 0;
  let common = 0;
  // Abbreviations count: "coords" and "coordinates" share the stem "coor".
  const stem = (x: string, y: string) => x.length >= 4 && y.length >= 4 && x.slice(0, 4) === y.slice(0, 4);
  for (const w of aw) if (nw.has(w) || [...nw].some((x) => x.startsWith(w) || w.startsWith(x) || stem(w, x))) common += 1;
  return (0.7 * common) / Math.max(aw.size, nw.size);
}

/** The topics Sylvie may offer for a subject: papers, chapters and their concepts, by name only. */
export function worksheetTopics(syllabus: SubjectSyllabus) {
  return syllabus.papers.map((paper) => ({
    paper: paper.component,
    name: paper.name,
    chapters: paper.chapters.map((chapter) => ({
      name: chapter.name,
      subtopics: chapter.subtopics.map((sub) => ({ name: sub.name, concepts: sub.concepts.filter((c) => !c.retired).map((c) => c.name) })),
    })),
  }));
}

export interface SylvieWorksheetArgs {
  subject?: unknown;
  paper?: unknown;
  chapters?: unknown;
  subtopics?: unknown;
  concepts?: unknown;
  randomChapters?: unknown;
  fromYear?: unknown;
  toYear?: unknown;
  sessions?: unknown;
  answersAt?: unknown;
  questionIds?: unknown;
  focus?: unknown;
  minutes?: unknown;
  questions?: unknown;
  practice?: unknown;
  difficulty?: unknown;
  template?: unknown;
  title?: unknown;
}

export type ResolvedRequest =
  | { ok: true; request: WorksheetRequestInput; matched: string[]; focus?: WorksheetFocus; minutes?: number; questionsAsked: boolean }
  | { ok: false; error: string; options?: string[] };

/** Session names as students say them: "May/June", "summer", "Oct/Nov", "m/j", or Cambridge's own letters. */
function sessionOf(value: string): "m" | "s" | "w" | null {
  const v = value.toLowerCase();
  if (/^m$|feb|march|f\/m/.test(v)) return "m";
  if (/^s$|may|june|summer|m\/j/.test(v)) return "s";
  if (/^w$|oct|nov|winter|o\/n/.test(v)) return "w";
  return null;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 20) : typeof v === "string" && v.trim() ? [v] : []);
const clampInt = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined);

export function resolveWorksheetRequest(args: SylvieWorksheetArgs, seed?: number): ResolvedRequest {
  const syllabus = findSubject(args.subject);
  if (!syllabus) return { ok: false, error: "No worksheet bank for that subject yet.", options: RESOURCE_SUBJECTS.filter((s) => subjectSyllabus(s.code)).map((s) => `${s.name} (${s.code})`) };
  const paperArg = typeof args.paper === "string" || typeof args.paper === "number" ? String(args.paper).replace(/\D/g, "") : "";
  const papers = syllabus.papers.filter((p) => !paperArg || p.component === paperArg);
  if (!papers.length) return { ok: false, error: "That paper is not in the syllabus.", options: syllabus.papers.map((p) => `Paper ${p.component}: ${p.name}`) };
  const chapters = papers.flatMap((p) => p.chapters);

  const chosen = new Set<string>();
  const matched: string[] = [];
  for (const asked of strings(args.chapters)) {
    const scored = chapters.map((c) => ({ c, score: c.id === asked ? 1 : closeness(asked, c.name) })).filter((x) => x.score >= 0.5);
    const top = Math.max(0, ...scored.map((x) => x.score));
    for (const { c, score } of scored) if (score === top) {
      chosen.add(c.id);
      matched.push(c.name);
    }
  }
  // Subtopics: every live concept under them, matched within the chosen chapters or anywhere (choosing their chapters too).
  const concepts = new Set<string>();
  for (const asked of strings(args.subtopics)) {
    const pool = chapters.filter((c) => !chosen.size || chosen.has(c.id)).flatMap((c) => c.subtopics.map((sub) => ({ sub, chapter: c })));
    const scored = pool.map((x) => ({ ...x, score: x.sub.id === asked ? 1 : closeness(asked, x.sub.name) })).filter((x) => x.score >= 0.5);
    const top = Math.max(0, ...scored.map((x) => x.score));
    for (const x of scored) if (x.score === top) {
      for (const k of x.sub.concepts) if (!k.retired) concepts.add(k.id);
      chosen.add(x.chapter.id);
      matched.push(x.sub.name);
    }
  }
  // Concepts: matched within the chosen chapters, or anywhere (which then chooses their chapters too).
  for (const asked of strings(args.concepts)) {
    const pool = chapters.filter((c) => !chosen.size || chosen.has(c.id)).flatMap((c) => chapterConcepts(c).map((k) => ({ k, chapter: c })));
    const scored = pool.map((x) => ({ ...x, score: x.k.id === asked ? 1 : closeness(asked, x.k.name) })).filter((x) => x.score >= 0.4);
    const top = Math.max(0, ...scored.map((x) => x.score));
    for (const x of scored) if (x.score === top) {
      concepts.add(x.k.id);
      chosen.add(x.chapter.id);
      matched.push(x.k.name);
    }
  }
  const random = clampInt(args.randomChapters, 1, 20);
  if (!chosen.size && !random) {
    return { ok: false, error: "Name at least one chapter (or ask for random chapters).", options: chapters.map((c) => c.name) };
  }
  const difficulty = typeof args.difficulty === "string" && (DIFFICULTIES as readonly string[]).includes(args.difficulty.toLowerCase()) ? (args.difficulty.toLowerCase() as WorksheetRequestInput["difficulty"]) : undefined;
  const template = typeof args.template === "string" && (TEMPLATES as readonly string[]).includes(args.template) ? (args.template as WorksheetRequestInput["template"]) : undefined;
  const from = clampInt(args.fromYear, 2000, 2100);
  const to = clampInt(args.toYear, 2000, 2100);
  const years: [number, number] | undefined = from || to ? [Math.min(from ?? 2000, to ?? 2100), Math.max(from ?? 2000, to ?? 2100)] : undefined;
  const sessions = [...new Set(strings(args.sessions).map(sessionOf).filter((x): x is "m" | "s" | "w" => !!x))];
  const answersAt = args.answersAt === "chapter" || args.answersAt === "end" ? args.answersAt : undefined;
  const prefer = strings(args.questionIds).filter((id) => UUID.test(id)).slice(0, 10);
  const focus = typeof args.focus === "string" && (FOCUSES as readonly string[]).includes(args.focus) ? (args.focus as WorksheetFocus) : undefined;
  const questions = clampInt(args.questions, 3, 40);
  return {
    ok: true,
    matched: [...new Set(matched)],
    focus,
    minutes: clampInt(args.minutes, 5, 600),
    questionsAsked: questions !== undefined,
    request: {
      subject: syllabus.code,
      papers: paperArg ? [paperArg] : [],
      chapters: [...chosen],
      randomChapters: chosen.size ? undefined : random,
      concepts: [...concepts],
      questions,
      years,
      sessions,
      answersAt,
      prefer,
      // Years before the syllabus's first are only reached when asked for by year.
      includeOlder: years ? years[0] < syllabus.firstYear : undefined,
      practice: clampInt(args.practice, 0, 10),
      difficulty,
      template,
      seed,
      title: typeof args.title === "string" && args.title.trim() ? args.title.trim().slice(0, 120) : undefined,
    },
  };
}
