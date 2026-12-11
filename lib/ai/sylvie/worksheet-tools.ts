// Sylvie's worksheet tools. getWorksheetTopics gives her the subject's chapter and concept names; buildWorksheet asks the same
// engine the builder uses (lib/resources/server/worksheets.ts) and returns a link. Both are open only to students with Resources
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

export const buildWorksheetTool: NormalizedTool = {
  name: "buildWorksheet",
  description:
    "Make a practice worksheet of real past-paper questions with mark schemes, chosen by Sylf's worksheet engine, and return a link to it. Use when the student asks for a worksheet, practice questions or past-paper practice on a topic.",
  parameters: {
    type: "object",
    properties: {
      subject: { type: "string", description: "Subject name or Cambridge code, e.g. '9231'." },
      paper: { type: "string", description: "Optional paper number, e.g. '1'." },
      chapters: { type: "array", items: { type: "string" }, description: "Chapter names as the syllabus words them, e.g. ['Matrices', 'Polar coordinates']." },
      concepts: { type: "array", items: { type: "string" }, description: "Optional: narrower concepts within those chapters, in words." },
      randomChapters: { type: "number", description: "Instead of chapters: how many chapters to pick, weakest first." },
      questions: { type: "number", description: "How many questions, 3 to 40. Default 12." },
      practice: { type: "number", description: "0 = cover every concept once with variety; 10 = cover every concept, then drill the most examined kinds heavily. Default 5." },
      difficulty: { type: "string", description: "mixed, easy, medium, hard or challenging. Default mixed." },
      template: { type: "string", description: "questions (no answers), questions-then-answers (mark schemes at the end), or question-answer (mark scheme after each question, default)." },
    },
    required: ["subject"],
  },
};

export const WORKSHEET_TOOLS: NormalizedTool[] = [getWorksheetTopicsTool, buildWorksheetTool];
export const WORKSHEET_TOOL_NAMES = new Set(WORKSHEET_TOOLS.map((t) => t.name));

export async function executeWorksheetTool(toolName: string, args: Record<string, unknown>, userId: number): Promise<Record<string, unknown>> {
  const { resourcesAccessFor } = await import("@/lib/resources/server/access");
  if ((await resourcesAccessFor(userId)) !== "approved") {
    return { error: "RESOURCES_NOT_AVAILABLE", message: "Worksheets are part of Resources, which this student does not have access to yet." };
  }
  const { findSubject, resolveWorksheetRequest, worksheetTopics } = await import("@/lib/resources/worksheets/sylvie");
  if (toolName === "getWorksheetTopics") {
    const syllabus = findSubject(args.subject);
    if (!syllabus) return { error: "No worksheet bank for that subject yet." };
    return { subject: syllabus.code, papers: worksheetTopics(syllabus) };
  }
  const resolved = resolveWorksheetRequest(args);
  if (!resolved.ok) return { error: resolved.error, options: resolved.options };
  const { createWorksheet } = await import("@/lib/resources/server/worksheets");
  const result = await createWorksheet(userId, { ...resolved.request, seed: Math.floor(Date.now() % 2147483647) }, "sylvie");
  if (!result.ok) return { error: result.error };
  return {
    ok: true,
    link: `/resources/worksheets/${result.id}`,
    chapters: resolved.matched,
    questions: result.plan.items.length,
    marks: result.plan.marks,
    minutes: result.plan.minutes,
    notes: result.plan.notes,
    instruction: "Give the student the link as a markdown link. Mention the question count and time; do not list the questions.",
  };
}
