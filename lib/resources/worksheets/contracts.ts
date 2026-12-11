// The worksheet request: one shape for the builder, the API and Sylvie's build_worksheet tool, so every way of asking goes through
// the same validation and the same engine. Nothing here names a subject; limits come from the subject's own syllabus tree.
import { z } from "zod";

export const TEMPLATES = ["questions", "questions-then-answers", "question-answer"] as const;
export type WorksheetTemplate = (typeof TEMPLATES)[number];

export const DIFFICULTIES = ["mixed", "easy", "medium", "hard", "challenging"] as const;
export type WorksheetDifficulty = (typeof DIFFICULTIES)[number];
/** Difficulty bands as stored on parts: 1 Easy, 2 Medium, 3 Hard, 4 Challenging. */
export const DIFFICULTY_BAND: Record<Exclude<WorksheetDifficulty, "mixed">, 1 | 2 | 3 | 4> = { easy: 1, medium: 2, hard: 3, challenging: 4 };
export const BAND_NAMES = ["Easy", "Medium", "Hard", "Challenging"] as const;

export const MIN_QUESTIONS = 3;
export const MAX_QUESTIONS = 40;
export const GENERATOR_VERSION = 1;

export const worksheetRequestSchema = z
  .object({
    subject: z.string().regex(/^\d{4}$/),
    /** Papers (components) to draw from; empty means every paper of the subject. */
    papers: z.array(z.string().regex(/^\d$/)).max(9).default([]),
    /** Chapter ids from the syllabus tree. Empty, together with randomChapters, lets the generator choose. */
    chapters: z.array(z.string().regex(/^\d{4}\.\d\.\d{1,2}$/)).max(40).default([]),
    /** Pick this many chapters (weakest first once Sylf knows the student's results), instead of naming them. */
    randomChapters: z.number().int().min(1).max(20).optional(),
    /** Advanced: only these concepts (ids inside the chosen chapters). */
    concepts: z.array(z.string().regex(/^\d{4}\.\d\.\d{1,2}\.\d{1,2}\.\d{1,2}$/)).max(200).default([]),
    questions: z.number().int().min(MIN_QUESTIONS).max(MAX_QUESTIONS).default(12),
    /** 0: every concept once, widest variety. 10: every concept still once, then heavy repetition of the most examined. */
    practice: z.number().int().min(0).max(10).default(5),
    difficulty: z.enum(DIFFICULTIES).default("mixed"),
    template: z.enum(TEMPLATES).default("question-answer"),
    /** For questions-then-answers: mark schemes after each chapter's questions, or all at the end. */
    answersAt: z.enum(["chapter", "end"]).default("end"),
    years: z.tuple([z.number().int().min(2000).max(2100), z.number().int().min(2000).max(2100)]).optional(),
    sessions: z.array(z.enum(["m", "s", "w"])).max(3).default([]),
    /** Sittings before the subject's current syllabus are left out unless asked for. */
    includeOlder: z.boolean().default(false),
    seed: z.number().int().min(0).max(2 ** 31 - 1).optional(),
    /** Hints from Sylvie: part ids the student asked for by description. The engine weighs them; it never has to use them. */
    prefer: z.array(z.string().uuid()).max(10).default([]),
    title: z.string().trim().min(1).max(120).optional(),
  })
  .refine((r) => r.chapters.length > 0 || r.randomChapters !== undefined, { message: "Choose chapters, or how many to pick." })
  .refine((r) => !r.years || r.years[0] <= r.years[1], { message: "The first year must not be after the last." });

export type WorksheetRequest = z.infer<typeof worksheetRequestSchema>;
export type WorksheetRequestInput = z.input<typeof worksheetRequestSchema>;

/** Why a question is on a worksheet, shown as a small icon in the preview. */
export type ItemReason = "cover" | "practice" | "weak" | "asked";

export interface WorksheetItemRef {
  /** Part ids in order: a whole question's parts, or a single standalone part. */
  partIds: string[];
  reason: ItemReason;
}
