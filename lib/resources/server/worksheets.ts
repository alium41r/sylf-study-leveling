import "server-only";
// Worksheets on the server: the subject's question bank (read once and kept briefly in memory), a student's mastery, and saving,
// reading and editing their worksheets. Selection itself is the pure engine (lib/resources/worksheets/engine.ts); every way of
// asking (the builder, Sylvie) comes through createWorksheet with the same validated request.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chapterById, subjectSyllabus } from "@/lib/resources/syllabus";
import { GENERATOR_VERSION, worksheetRequestSchema, type WorksheetRequest, type WorksheetRequestInput } from "@/lib/resources/worksheets/contracts";
import { assembleLayout, type AssemblyPart, type AssemblyQuestion, type RegionRow, type StoredItem } from "@/lib/resources/worksheets/assemble";
import { bankItems, planWorksheet, swapCandidate, type BankQuestion, type ConceptMastery, type EngineContext, type WorksheetPlan } from "@/lib/resources/worksheets/engine";
import { distinctQuestions } from "@/lib/resources/worksheets/families";
import { layoutWithIndex } from "@/lib/resources/worksheets/layout";
import { conceptRatings } from "@/lib/resources/worksheets/mastery";
import type { PreviewItem, WorksheetDetail, WorksheetOptions, WorksheetSummary } from "@/lib/resources/worksheets/views";

export type { PreviewItem, WorksheetDetail, WorksheetOptions, WorksheetSummary };

export const WORKSHEET_LIMITS = {
  /** Worksheets one student may keep; the oldest beyond this are removed when a new one is made. */
  kept: 100,
  /** New worksheets per student per day. */
  perDay: 40,
} as const;

const BANK_TTL_MS = 10 * 60 * 1000;
const banks = new Map<string, { at: number; questions: Promise<BankQuestion[]> }>();

/** The subject's bank for the engine: published papers only, each question once even when two variants share it. */
export function loadBank(subject: string): Promise<BankQuestion[]> {
  const cached = banks.get(subject);
  if (cached && Date.now() - cached.at < BANK_TTL_MS) return cached.questions;
  const questions = (async () => {
    const rows = await prisma.resourceQuestion.findMany({
      where: { subjectCode: subject, status: { not: "REJECTED" }, document: { status: "PUBLISHED" } },
      select: {
        id: true, component: true, year: true, session: true, variant: true, number: true, text: true,
        parts: {
          select: { id: true, questionId: true, label: true, position: true, marks: true, conceptIds: true, chapterId: true, skills: true, difficulty: true, band: true, familyId: true, standalone: true, status: true },
        },
      },
      // Newest first, lowest variant first: the copy kept of a shared question is the one students most likely sat.
      orderBy: [{ year: "desc" }, { session: "asc" }, { component: "asc" }, { variant: "asc" }, { number: "asc" }],
    });
    return distinctQuestions(rows).map((q) => ({
      id: q.id, component: q.component, year: q.year, variant: q.variant, number: q.number, parts: q.parts,
      subject, session: q.session as BankQuestion["session"],
    }));
  })();
  questions.catch(() => banks.delete(subject));
  banks.set(subject, { at: Date.now(), questions });
  return questions;
}

/** The student's mastery per concept and how long ago they last did each part, from their own marks. */
export async function studentEvidence(userId: number, subject: string, now = new Date()) {
  const attempts = await prisma.resourceQuestionAttempt.findMany({
    where: { userId, part: { subjectCode: subject } },
    select: { marks: true, maxMarks: true, createdAt: true, partId: true, part: { select: { conceptIds: true, difficulty: true } } },
    orderBy: { createdAt: "desc" },
    take: 3000,
  });
  const ratings = conceptRatings(
    attempts.map((a) => ({ conceptIds: a.part.conceptIds, difficulty: a.part.difficulty, marks: a.marks, maxMarks: a.maxMarks, at: a.createdAt })),
    now,
  );
  const mastery = new Map<string, ConceptMastery>([...ratings].map(([c, r]) => [c, { mastery: r.mastery, known: r.known }]));
  const seen = new Map<string, number>();
  for (const a of attempts) if (!seen.has(a.partId)) seen.set(a.partId, (now.getTime() - a.createdAt.getTime()) / 86_400_000);
  return { mastery, seen, ratings };
}

async function engineContext(userId: number, subject: string): Promise<EngineContext | null> {
  const syllabus = subjectSyllabus(subject);
  if (!syllabus) return null;
  const [questions, evidence] = await Promise.all([loadBank(subject), studentEvidence(userId, subject)]);
  return { questions, syllabus, mastery: evidence.mastery, seen: evidence.seen };
}

// ─── options for the builder ────────────────────────────────────────────────


export async function worksheetOptions(userId: number, subject: string): Promise<WorksheetOptions | null> {
  const syllabus = subjectSyllabus(subject);
  if (!syllabus) return null;
  const [questions, evidence] = await Promise.all([loadBank(subject), studentEvidence(userId, subject)]);
  const items = bankItems(questions).filter((i) => i.year >= syllabus.firstYear);
  const perChapter = new Map<string, number>();
  const perConcept = new Map<string, number>();
  const chapterYears = new Map<string, Record<number, number>>();
  const conceptYears = new Map<string, Record<number, number>>();
  const tally = (map: Map<string, Record<number, number>>, key: string, year: number) => {
    const counts = map.get(key) ?? {};
    counts[year] = (counts[year] ?? 0) + 1;
    map.set(key, counts);
  };
  for (const item of items) {
    if (item.kind === "question") {
      perChapter.set(item.chapterId, (perChapter.get(item.chapterId) ?? 0) + 1);
      tally(chapterYears, item.chapterId, item.year);
    }
    for (const c of item.primaries) {
      perConcept.set(c, (perConcept.get(c) ?? 0) + 1);
      tally(conceptYears, c, item.year);
    }
  }
  const years = items.map((i) => i.year);
  return {
    subject,
    years: years.length ? [Math.min(...years), Math.max(...years)] : null,
    papers: syllabus.papers.map((paper) => ({
      component: paper.component,
      name: paper.name,
      chapters: paper.chapters.map((chapter) => {
        const concepts = chapter.subtopics.flatMap((s) => s.concepts.filter((c) => !c.retired).map((c) => ({ id: c.id, name: c.name, subtopic: s.name, questions: perConcept.get(c.id) ?? 0, perYear: conceptYears.get(c.id) ?? {} })));
        const known = concepts.map((c) => evidence.ratings.get(c.id)).filter((r) => r?.known);
        return {
          id: chapter.id,
          name: chapter.name,
          questions: perChapter.get(chapter.id) ?? 0,
          perYear: chapterYears.get(chapter.id) ?? {},
          mastery: known.length ? known.reduce((s, r) => s + r!.mastery, 0) / known.length : null,
          concepts,
        };
      }),
    })),
  };
}

// ─── creating and editing ───────────────────────────────────────────────────

export type CreateResult =
  | { ok: true; id: string; plan: WorksheetPlan }
  | { ok: false; status: 400 | 404 | 422 | 429; error: string };

function defaultTitle(request: WorksheetRequest, plan: WorksheetPlan): string {
  const names = plan.chapters.map((id) => chapterById(id)?.name).filter(Boolean) as string[];
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.length} chapters · ${request.questions} questions`;
}

export async function createWorksheet(userId: number, input: WorksheetRequestInput, origin: "builder" | "sylvie" = "builder"): Promise<CreateResult> {
  const parsed = worksheetRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, status: 400, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  const request = parsed.data;
  const context = await engineContext(userId, request.subject);
  if (!context) return { ok: false, status: 404, error: "No question bank for this subject yet." };
  const today = await prisma.resourceWorksheet.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
  if (today >= WORKSHEET_LIMITS.perDay) return { ok: false, status: 429, error: "That is the most worksheets for one day. Try again tomorrow." };

  const plan = planWorksheet(request, context);
  if (!plan.items.length) return { ok: false, status: 422, error: "No questions match. Choose more chapters or widen the filters." };
  const items: StoredItem[] = plan.items.map((i) => ({ partIds: i.parts.map((p) => p.id), reason: i.reason, anchor: i.anchor }));
  const saved = await prisma.$transaction(async (tx) => {
    const row = await tx.resourceWorksheet.create({
      data: {
        userId,
        title: (request.title ?? defaultTitle(request, plan)).slice(0, 160),
        subjectCode: request.subject,
        request: JSON.parse(JSON.stringify({ ...request, seed: plan.seed })) as Prisma.InputJsonObject,
        origin,
        seed: plan.seed,
        items: items as unknown as Prisma.InputJsonArray,
        template: request.template,
        generatorVersion: GENERATOR_VERSION,
      },
      select: { id: true },
    });
    const old = await tx.resourceWorksheet.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, skip: WORKSHEET_LIMITS.kept, select: { id: true } });
    await removeWorksheets(tx, userId, old.map((o) => o.id));
    return row;
  });
  return { ok: true, id: saved.id, plan };
}

const asItems = (value: unknown): StoredItem[] =>
  Array.isArray(value)
    ? value.filter((v): v is StoredItem => !!v && typeof v === "object" && Array.isArray((v as StoredItem).partIds) && (v as StoredItem).partIds.every((id) => typeof id === "string"))
    : [];

/** Swap one item for the next best on the same concept, or remove it. Null when the worksheet is not the student's. */
export async function editWorksheet(userId: number, id: string, edit: { swap: number } | { remove: number }): Promise<"ok" | "none" | "last" | null> {
  const sheet = await prisma.resourceWorksheet.findFirst({ where: { id, userId }, select: { items: true, request: true, subjectCode: true } });
  if (!sheet) return null;
  const items = asItems(sheet.items);
  const index = "swap" in edit ? edit.swap : edit.remove;
  if (!Number.isInteger(index) || index < 0 || index >= items.length) return "none";
  if ("remove" in edit) {
    if (items.length === 1) return "last";
    items.splice(index, 1);
  } else {
    const request = worksheetRequestSchema.safeParse(sheet.request);
    const context = await engineContext(userId, sheet.subjectCode);
    if (!request.success || !context) return "none";
    // Rebuild the current items as the engine sees them, then ask for the best replacement on the same concept.
    const byKey = new Map(bankItems(context.questions).map((i) => [i.parts.map((p) => p.id).join(","), i]));
    const planned = items.map((s) => byKey.get(s.partIds.join(",")));
    if (planned.some((p) => !p)) return "none";
    const plan = { items: planned.map((p, i) => ({ ...p!, reason: items[i].reason, anchor: items[i].anchor })) } as WorksheetPlan;
    const next = swapCandidate(request.data, context, plan, index);
    if (!next) return "none";
    items[index] = { partIds: next.parts.map((p) => p.id), reason: items[index].reason, anchor: items[index].anchor };
  }
  await prisma.resourceWorksheet.update({ where: { id }, data: { items: items as unknown as Prisma.InputJsonArray } });
  return "ok";
}

/**
 * Whether a student may keep ink under this key: `worksheet:<id>` only for their own worksheets. Other keys are checked by
 * their own rules.
 */
export async function worksheetKeyAllowed(userId: number, key: string): Promise<boolean> {
  if (!key.startsWith("worksheet:")) return true;
  const match = /^worksheet:([0-9a-f-]{36})$/.exec(key);
  if (!match) return false;
  return (await prisma.resourceWorksheet.count({ where: { id: match[1], userId } })) > 0;
}

/** Removes worksheets and the ink the student kept on them. */
async function removeWorksheets(tx: Prisma.TransactionClient, userId: number, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  await tx.resourceAnnotation.deleteMany({ where: { userId, documentKey: { in: ids.map((id) => `worksheet:${id}`) } } });
  const { count } = await tx.resourceWorksheet.deleteMany({ where: { userId, id: { in: ids } } });
  return count;
}

export async function deleteWorksheet(userId: number, id: string): Promise<boolean> {
  return (await prisma.$transaction((tx) => removeWorksheets(tx, userId, [id]))) > 0;
}


export async function listWorksheets(userId: number): Promise<WorksheetSummary[]> {
  const rows = await prisma.resourceWorksheet.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: WORKSHEET_LIMITS.kept,
    select: { id: true, title: true, subjectCode: true, template: true, items: true, origin: true, createdAt: true },
  });
  return rows.map((r) => ({ id: r.id, title: r.title, subject: r.subjectCode, template: r.template, questions: asItems(r.items).length, origin: r.origin, createdAt: r.createdAt.toISOString() }));
}

// ─── reading one, ready to compose ──────────────────────────────────────────



const regionsOf = (value: unknown): RegionRow[] =>
  Array.isArray(value)
    ? value.filter((r): r is RegionRow => !!r && typeof r === "object" && ["page", "x", "y", "width", "height"].every((k) => typeof (r as Record<string, unknown>)[k] === "number"))
    : [];

export async function worksheetDetail(userId: number, id: string): Promise<WorksheetDetail | null> {
  const sheet = await prisma.resourceWorksheet.findFirst({ where: { id, userId } });
  if (!sheet) return null;
  const request = worksheetRequestSchema.safeParse(sheet.request);
  if (!request.success) return null;
  const items = asItems(sheet.items);
  const partRows = await prisma.resourceQuestionPart.findMany({
    where: { id: { in: items.flatMap((i) => i.partIds) }, status: { not: "REJECTED" } },
    select: { id: true, questionId: true, label: true, position: true, marks: true, regions: true, context: true, schemeRegions: true, chapterId: true },
  });
  const questionRows = await prisma.resourceQuestion.findMany({
    where: { id: { in: [...new Set(partRows.map((p) => p.questionId))] }, document: { status: "PUBLISHED" } },
    select: { id: true, documentId: true, markSchemeId: true, component: true, year: true, session: true, variant: true, number: true, regions: true, _count: { select: { parts: true } } },
  });
  const parts = new Map<string, AssemblyPart>(partRows.map((p) => [p.id, { ...p, regions: regionsOf(p.regions), context: regionsOf(p.context), schemeRegions: regionsOf(p.schemeRegions) }]));
  const questions = new Map<string, AssemblyQuestion>(
    questionRows.map((q) => [q.id, { ...q, session: q.session as AssemblyQuestion["session"], regions: regionsOf(q.regions), partCount: q._count.parts }]),
  );
  const syllabus = subjectSyllabus(sheet.subjectCode);
  const perMark = new Map(syllabus?.papers.map((p) => [p.component, p.minutes / p.marks]) ?? []);
  const template = request.data.template;
  const { layout } = assembleLayout({
    subject: sheet.subjectCode,
    title: sheet.title,
    template,
    answersAt: request.data.answersAt,
    items,
    parts,
    questions,
    chapterName: (chapterId) => chapterById(chapterId)?.name ?? "Questions",
    minutesPerMark: (component) => perMark.get(component) ?? 1.5,
  });
  const { pages, index } = layoutWithIndex(layout);
  const used = new Set(pages.flatMap((p) => p.blocks.flatMap((b) => (b.kind === "crop" ? [b.crop.doc] : []))));
  // Published markschemes only: a draft scheme's crops are dropped rather than served.
  const documents = await prisma.resourceDocument.findMany({ where: { id: { in: [...used] }, status: "PUBLISHED" }, select: { id: true, sha256: true } });
  const published = new Set(documents.map((d) => d.id));
  for (const page of pages) page.blocks = page.blocks.filter((b) => b.kind !== "crop" || published.has(b.crop.doc));

  // The preview list follows the stored items that are still in the bank, in the same order as the layout.
  let n = 0;
  const preview: PreviewItem[] = [];
  items.forEach((stored, index) => {
    const ok = stored.partIds.some((pid) => parts.has(pid) && questions.has(parts.get(pid)!.questionId));
    if (!ok) return;
    const item = layout.items[n++];
    preview.push({ index, partIds: stored.partIds, source: item.source, marks: item.marks, chapter: item.chapter, reason: stored.reason });
  });
  return {
    id: sheet.id,
    title: sheet.title,
    subject: sheet.subjectCode,
    template: sheet.template,
    request: request.data,
    summary: layout.summary,
    items: preview,
    pages,
    index,
    documents,
    generatorVersion: sheet.generatorVersion,
  };
}
