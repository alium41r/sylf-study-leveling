// Sylvie's worksheet tools. getWorksheetTopics gives her the subject's chapter, subtopic and concept names; findQuestions shows her
// a few bank questions at a time by reference; buildWorksheet asks the same engine the builder uses (lib/resources/server/worksheets.ts),
// with every builder choice plus a focus and a time budget (lib/resources/worksheets/focus.ts), and returns a link. Both are open only to students with Resources
// access, checked on every call.
import type { NormalizedTool } from "../providers/types";

export const getWorksheetTopicsTool: NormalizedTool = {
  name: "getWorksheetTopics",
  description:
    "List the papers, chapters and concepts the worksheet generator offers for a Cambridge A Level subject. Call before buildWorksheet when unsure of the chapter names.",
  parameters: {
    type: "object",
    properties: {
      subject: { type: "string", description: "Subject name or Cambridge code, e.g. 'Further Mathematics' or '9231'." },
    },
    required: ["subject"],
  },
};

const SELECTION = {
  subject: { type: "string", description: "Subject name or Cambridge code, e.g. '9231'." },
  paper: { type: "string", description: "Optional paper number, e.g. '3'." },
  chapters: { type: "array", items: { type: "string" }, description: "Chapter names as the syllabus words them." },
  subtopics: { type: "array", items: { type: "string" }, description: "Optional subtopic names (every concept under them)." },
  concepts: { type: "array", items: { type: "string" }, description: "Optional narrower concepts, in words." },
  fromYear: { type: "number", description: "Optional first exam year, e.g. 2021." },
  toYear: { type: "number", description: "Optional last exam year." },
  sessions: { type: "array", items: { type: "string" }, description: "Optional sittings: 'Feb/March', 'May/June', 'Oct/Nov'." },
  difficulty: { type: "string", description: "mixed, easy, medium, hard or challenging. Default mixed." },
} as const;

export const findQuestionsTool: NormalizedTool = {
  name: "findQuestions",
  description:
    "Look up real past-paper questions in Sylf's bank: each comes back with its Cambridge reference (e.g. '9231/31/M/J/23 Q2(b)'), marks, chapter, concepts, difficulty, the start of its text and an id. Best questions first. Use to tell the student which question is which, to find a question they describe, or to hand-pick questions for buildWorksheet (pass their ids as questionIds).",
  parameters: {
    type: "object",
    properties: {
      ...SELECTION,
      text: { type: "string", description: "Optional words the question must contain, e.g. 'projectile' or 'linked list'." },
      limit: { type: "number", description: "How many, 1 to 15. Default 8." },
    },
    required: ["subject"],
  },
};

export const buildWorksheetTool: NormalizedTool = {
  name: "buildWorksheet",
  description:
    "Make a practice worksheet of real past-paper questions with mark schemes, chosen by Sylf's worksheet engine, and return a link to it. Takes every choice the builder offers. Use focus for intent: 'cover-all' (every concept of the chosen topics at least once; good before an exam), 'important' (only the most examined concepts; good when short of time), 'best' (the strongest exam-style questions), or 'balanced' (default). Use minutes when the student says how long they have.",
  parameters: {
    type: "object",
    properties: {
      ...SELECTION,
      randomChapters: { type: "number", description: "Instead of chapters: how many chapters to pick, weakest first." },
      focus: { type: "string", description: "balanced (default), cover-all, important or best." },
      minutes: { type: "number", description: "Time the student has; sets the question count when questions is not given." },
      questions: { type: "number", description: "How many questions, 3 to 40. Default 12." },
      questionIds: { type: "array", items: { type: "string" }, description: "Optional ids from findQuestions the student wants included (up to 10)." },
      practice: { type: "number", description: "0 = every concept once with the widest variety; 10 = then drill the most examined kinds. Default 5." },
      template: { type: "string", description: "questions (no answers), questions-then-answers, or question-answer (mark scheme after each question, default)." },
      answersAt: { type: "string", description: "For questions-then-answers: 'chapter' or 'end' (default)." },
      title: { type: "string", description: "Optional worksheet title." },
    },
    required: ["subject"],
  },
};

export const WORKSHEET_TOOLS: NormalizedTool[] = [getWorksheetTopicsTool, findQuestionsTool, buildWorksheetTool];
export const WORKSHEET_TOOL_NAMES = new Set(WORKSHEET_TOOLS.map((t) => t.name));

export async function executeWorksheetTool(toolName: string, args: Record<string, unknown>, userId: number): Promise<Record<string, unknown>> {
  const { resourcesAccessFor } = await import("@/lib/resources/server/access");
  if ((await resourcesAccessFor(userId)) !== "approved") {
    return { error: "RESOURCES_NOT_AVAILABLE", message: "Worksheets are part of Resources, which this student does not have access to yet." };
  }
  const { findSubject, resolveWorksheetRequest, worksheetTopics } = await import("@/lib/resources/worksheets/sylvie");
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : typeof v === "string" && v.trim() ? [v] : []);
  if (toolName === "getWorksheetTopics") {
    const syllabus = findSubject(args.subject);
    if (!syllabus) return { error: "No worksheet bank for that subject yet." };
    return { subject: syllabus.code, papers: worksheetTopics(syllabus) };
  }
  if (toolName === "findQuestions") {
    // The same name matching as buildWorksheet; with no topic named, the whole subject is searched.
    const named = ["chapters", "subtopics", "concepts"].some((k) => strings(args[k]).length);
    const resolved = resolveWorksheetRequest(named ? args : { ...args, randomChapters: 1 });
    if (!resolved.ok) return { error: resolved.error, options: resolved.options };
    const { request } = resolved;
    const { subjectSyllabus } = await import("@/lib/resources/syllabus");
    const { searchQuestions } = await import("@/lib/resources/server/question-search");
    const { DIFFICULTY_BAND } = await import("@/lib/resources/worksheets/contracts");
    const band = request.difficulty && request.difficulty !== "mixed" ? DIFFICULTY_BAND[request.difficulty] : undefined;
    const found = await searchQuestions(subjectSyllabus(request.subject)!, {
      papers: request.papers ?? [],
      chapters: named ? request.chapters ?? [] : [],
      concepts: request.concepts ?? [],
      years: request.years,
      sessions: request.sessions ?? [],
      band,
      text: typeof args.text === "string" ? args.text : undefined,
      limit: typeof args.limit === "number" ? args.limit : 8,
    });
    return { matched: resolved.matched, total: found.total, questions: found.questions };
  }
  const resolved = resolveWorksheetRequest(args);
  if (!resolved.ok) return { error: resolved.error, options: resolved.options };
  let request = resolved.request;
  const notes: string[] = [];
  if (resolved.focus || resolved.minutes) {
    const { loadBank } = await import("@/lib/resources/server/worksheets");
    const { subjectSyllabus } = await import("@/lib/resources/syllabus");
    const { applyFocus } = await import("@/lib/resources/worksheets/focus");
    const focused = applyFocus(request, { focus: resolved.focus, minutes: resolved.minutes, questionsAsked: resolved.questionsAsked }, await loadBank(request.subject), subjectSyllabus(request.subject)!);
    request = focused.request;
    notes.push(...focused.notes);
  }
  const { createWorksheet } = await import("@/lib/resources/server/worksheets");
  const result = await createWorksheet(userId, { ...request, seed: Math.floor(Date.now() % 2147483647) }, "sylvie");
  if (!result.ok) return { error: result.error };
  return {
    ok: true,
    link: `/resources/worksheets/${result.id}`,
    chapters: resolved.matched,
    questions: result.plan.items.length,
    marks: result.plan.marks,
    minutes: result.plan.minutes,
    notes: [...notes, ...result.plan.notes],
    left: result.plan.left.length ? `${result.plan.left.length} concept(s) did not fit the question count.` : undefined,
    instruction: "Give the student the link as a markdown link. Mention the question count and time; do not list the questions.",
  };
}
