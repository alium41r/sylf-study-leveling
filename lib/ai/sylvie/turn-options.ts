// Two choices the student can make in Sylf Native for a turn with Sylvie (owner, 19 November 2026): how hard she thinks (`thinking`) and what
// she should make in this reply (`skills`: flashcards, a quiz, a diagram and so on). Both are opt-in request fields that only Sylf Native
// sends. Without them a request is exactly what it always was, on every surface and on the website.
//
// Both are untrusted. They are read here against strict allowlists, and anything else (an unknown level, an unknown skill, too many, the
// wrong type) is ignored as if the field were absent: never an error, never partly used. Nothing a request says reaches her instructions:
// the skills line is built only from fixed words for allowlisted names.
import { z } from "zod";
import { CANVAS_LIMITS } from "./canvas-tools";

export const SYLVIE_THINKING = ["low", "medium", "high"] as const;
export type SylvieThinking = (typeof SYLVIE_THINKING)[number];
export const SYLVIE_SKILLS = ["flashcards", "quiz", "diagram", "table", "chart", "checklist", "steps", "plot"] as const;
export type SylvieSkill = (typeof SYLVIE_SKILLS)[number];
/** The most a student can pick for one reply (the app enforces the same). */
export const SKILL_LIMIT = 6;

const thinkingSchema = z.enum(SYLVIE_THINKING);
const skillsSchema = z.array(z.enum(SYLVIE_SKILLS)).min(1).max(SKILL_LIMIT);

/** The level the student chose, or null for the server's own choice (today's behaviour). */
export function parseSylvieThinking(raw: unknown): SylvieThinking | null {
  const parsed = thinkingSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** The skills the student chose, or null. A multipart request carries them as one comma-separated field; JSON carries a list. */
export function parseSylvieSkills(raw: unknown): SylvieSkill[] | null {
  const list = typeof raw === "string" ? (raw.length <= 200 ? raw.split(",").map((item) => item.trim()) : null) : raw;
  const parsed = skillsSchema.safeParse(list);
  return parsed.success ? [...new Set(parsed.data)] : null;
}

/**
 * The provider options for a chosen level. Low turns DeepSeek's thinking off (as Sylvie's ordinary chat routes already do); medium thinks
 * with low effort; high thinks with high effort. Gemini and Groq read the same options in their own way (`providers/gemini.ts`, `groq.ts`).
 *
 * Cost: thinking spends reasoning tokens, which DeepSeek bills as output, so medium and high cost more and take longer than low. The daily
 * allowance still counts the turn as one unit (`SYLVIE_TURN_WEIGHT`), because a heavier turn is the owner's open question (plan Q7).
 * Reasoning tokens share `max_tokens` with her answer, so the output budget grows with the level and her answer is not cut short.
 * Her reasoning is never streamed or stored: the route passes no reasoning callback, and the stream readers keep it in memory only.
 */
export function thinkingOptions(level: SylvieThinking, maxTokens: number): { maxTokens: number; thinking: "enabled" | "disabled"; reasoningEffort?: "low" | "high" } {
  if (level === "low") return { maxTokens, thinking: "disabled" };
  if (level === "medium") return { maxTokens: Math.max(maxTokens, 16_384), thinking: "enabled", reasoningEffort: "low" };
  return { maxTokens: Math.max(maxTokens, 32_768), thinking: "enabled", reasoningEffort: "high" };
}

/**
 * What Auto means on the canvas (Stage 6): a turn the router would answer without thinking, on a workload where she teaches (general or focus
 * chat, coaching, analysis), thinks a little first, as Medium. Found by the live inspection: without thinking, a deck of flashcards and a quiz
 * came back with an answer key that contradicted its own working and with her corrections written into the cards; with Medium the same
 * request was right throughout (86 s instead of 24 s, about 16k output tokens instead of 4k). Quick facts and actions (`simple`, the planner,
 * the calendar) keep the router's choice, and so does every workload that already thinks. Never used off the canvas, and never over the
 * student's own choice.
 */
const CANVAS_TEACHING = new Set(["general_chat", "focus_chat", "coach", "analyst"]);
export function canvasAutoThinking(workload: string, routeThinking: "enabled" | "disabled" | undefined): SylvieThinking | null {
  return routeThinking === "disabled" && CANVAS_TEACHING.has(workload) ? "medium" : null;
}

/**
 * One model round on the canvas. Thinking first takes longer, so medium and high get a little more time per round; every round still sits
 * inside the canvas attempt (`CANVAS_LIMITS.attemptMs`, 180 s) and the route's shared 240 s deadline.
 */
export const canvasRoundMs = (level: SylvieThinking | null): number => (level === "medium" || level === "high" ? 120_000 : CANVAS_LIMITS.roundMs);

const SKILL_WORDS: Record<SylvieSkill, string> = {
  flashcards: "flashcards",
  quiz: "a quiz",
  diagram: "a diagram",
  table: "a table",
  chart: "a chart",
  checklist: "a checklist",
  steps: "a step-by-step worked example",
  plot: "a graph to explore",
};
/** How each is written, for a window turn: the window's instructions have no fence list, but Sylf Native's window draws every one. */
const SKILL_FORMAT: Record<SylvieSkill, string> = {
  flashcards: '```flashcards holding [{"front":"…","back":"…"}]',
  quiz: '```quiz holding [{"question":"…","choices":["…","…"],"answer":0,"explain":"…"}] (answer is the index of the right choice)',
  diagram: "```svg holding one <svg> with a viewBox, using only svg, g, path, rect, circle, ellipse, line, polyline, polygon, text and markers",
  table: "a Markdown table",
  chart: '```chart holding {"type":"bar"|"line","title":"…","labels":["…"],"series":[{"name":"…","values":[1,2]}]}',
  checklist: "a `- [ ]` checklist",
  steps: '```steps holding {"title":"…","steps":[{"title":"…","body":"…"}],"answer":"…"}',
  plot: '```plot holding {"title":"…","x":[-5,5],"functions":[{"expr":"x^2-2","label":"…"}]} (expr uses x, numbers, + - * / ^, brackets, pi, e, sin, cos, tan, sqrt, abs, log, ln, exp)',
};

const listed = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** One labelled line for this turn's instructions, from allowlisted names only. A window turn also gets how each is written. */
export function skillsInstruction(skills: readonly SylvieSkill[], surface: "window" | "canvas"): string {
  const line = `THE STUDENT'S CHOICE FOR THIS REPLY: they asked for ${listed(skills.map((skill) => SKILL_WORDS[skill]))} about what they asked. Include ${skills.length === 1 ? "it" : "each of them"}, made well`;
  return surface === "canvas" ? `${line}, each valid as shown in the fence list.` : `${line}, written as ${skills.map((skill) => SKILL_FORMAT[skill]).join("; ")}.`;
}
