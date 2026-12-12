// Sylvie's view of the question bank: a few questions at a time, each with its Cambridge reference, marks, chapter, concepts,
// difficulty and a short opening of its text, so she can tell the student which question is which and hand-pick some for a
// worksheet (their ids go into the request's `prefer`). Kept small on purpose: never more than 15 results, snippets of 160
// characters. Server-only.
import { prisma } from "@/lib/prisma";
import { conceptPlace, chapterById, type SubjectSyllabus } from "../syllabus";
import { BAND_NAMES } from "../worksheets/contracts";
import { type Item } from "../worksheets/engine";
import { questionQuality, scopeItems } from "../worksheets/focus";
import { loadBank } from "./worksheets";

const SESSION_CODES = { m: "F/M", s: "M/J", w: "O/N" } as const;

export interface QuestionSearch {
  papers: string[];
  chapters: string[];
  concepts: string[];
  years?: [number, number];
  sessions: ("m" | "s" | "w")[];
  /** 1 Easy to 4 Challenging. */
  band?: 1 | 2 | 3 | 4;
  /** Words that must appear in the question's text, e.g. "projectile" or "linked list". */
  text?: string;
  limit: number;
}

export interface FoundQuestion {
  /** Pass to buildWorksheet's questionIds to ask for this question. */
  id: string;
  ref: string;
  marks: number;
  chapter: string;
  concepts: string[];
  difficulty: string;
  text: string;
}

export const itemReference = (subject: string, i: Item) =>
  `${subject}/${i.component}${i.variant ?? ""}/${SESSION_CODES[i.session]}/${String(i.year).slice(2)} ${i.label}`;

export async function searchQuestions(syllabus: SubjectSyllabus, search: QuestionSearch): Promise<{ total: number; questions: FoundQuestion[] }> {
  const questions = await loadBank(syllabus.code);
  let items = scopeItems({ subject: syllabus.code, papers: search.papers, chapters: search.chapters, years: search.years, sessions: search.sessions, includeOlder: !!search.years }, questions, syllabus);
  if (search.concepts.length) items = items.filter((i) => i.concepts.some((c) => search.concepts.includes(c)));
  if (search.band) items = items.filter((i) => i.band === search.band);
  if (search.text?.trim()) {
    const rows = await prisma.resourceQuestion.findMany({
      where: { subjectCode: syllabus.code, text: { contains: search.text.trim().slice(0, 60), mode: "insensitive" } },
      select: { id: true },
      take: 2000,
    });
    const hits = new Set(rows.map((r) => r.id));
    items = items.filter((i) => hits.has(i.questionId));
  }
  // A whole question and its own standalone parts would both appear: show the whole question once.
  const wholes = new Set(items.filter((i) => i.kind === "question").map((i) => i.questionId));
  items = items.filter((i) => i.kind === "question" || !wholes.has(i.questionId) || search.concepts.length > 0);
  if (!items.length) return { total: 0, questions: [] };

  const families = new Map<string, number>();
  for (const i of items) if (i.familyId) families.set(i.familyId, (families.get(i.familyId) ?? 0) + 1);
  const years: [number, number] = [Math.min(...items.map((i) => i.year)), Math.max(...items.map((i) => i.year))];
  const ranked = [...items].sort((a, b) => questionQuality(b, families.get(b.familyId ?? "") ?? 1, years) - questionQuality(a, families.get(a.familyId ?? "") ?? 1, years) || b.year - a.year);
  const top = ranked.slice(0, Math.min(15, Math.max(1, search.limit)));

  const partIds = top.flatMap((i) => i.parts.map((p) => p.id));
  const texts = new Map((await prisma.resourceQuestionPart.findMany({ where: { id: { in: partIds } }, select: { id: true, text: true } })).map((p) => [p.id, p.text]));
  const snippet = (i: Item) => i.parts.map((p) => texts.get(p.id) ?? "").join(" ").replace(/\.{4,}|…{2,}/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
  return {
    total: items.length,
    questions: top.map((i) => ({
      id: i.parts[0].id,
      ref: itemReference(syllabus.code, i),
      marks: i.marks,
      chapter: chapterById(i.chapterId)?.name ?? "",
      concepts: [...new Set(i.primaries)].slice(0, 3).map((c) => conceptPlace(c)?.concept.name ?? "").filter(Boolean),
      difficulty: BAND_NAMES[i.band - 1],
      text: snippet(i),
    })),
  };
}
