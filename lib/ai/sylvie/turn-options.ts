// Two choices the student can make for a turn with Sylvie (owner, 19 November 2026): how hard she thinks (`thinking`) and what she should
// make in this reply (`skills`: flashcards, a quiz, a diagram and so on). Both are opt-in request fields, sent by Sylf Native and, since
// 6 December 2026, by the website's Sylvie conversation. Since 20 December 2026 a turn that names no level is Instant (owner), on every surface
// and from every client; only the website's Auto leaves the level to the router. Medium and High are meant for the Pro plans later, with no lock yet.
//
// Both are untrusted. They are read here against strict allowlists, and anything else (an unknown level, an unknown skill, too many, the
// wrong type) is ignored as if the field were absent: never an error, never partly used. Nothing a request says reaches her instructions:
// the skills line is built only from fixed words for allowlisted names.
import { z } from "zod";
import { CANVAS_LIMITS, type SylvieSurface } from "./canvas-tools";

export const SYLVIE_THINKING = ["instant", "low", "medium", "high"] as const;
export type SylvieThinking = (typeof SYLVIE_THINKING)[number];
/** What a turn runs on when it names no level, or one that is not allowed. */
export const DEFAULT_SYLVIE_THINKING: SylvieThinking = "instant";
export const SYLVIE_SKILLS = ["flashcards", "quiz", "diagram", "table", "chart", "checklist", "steps", "plot"] as const;
export type SylvieSkill = (typeof SYLVIE_SKILLS)[number];
/** The most a student can pick for one reply (the app enforces the same). */
export const SKILL_LIMIT = 6;

const thinkingSchema = z.enum(SYLVIE_THINKING);
const skillsSchema = z.array(z.enum(SYLVIE_SKILLS)).min(1).max(SKILL_LIMIT);

/** The level a turn runs on: the student's, or Instant for anything missing or unknown. Null only for "auto", the router's own choice. */
export function parseSylvieThinking(raw: unknown): SylvieThinking | null {
  if (raw === "auto") return null;
  const parsed = thinkingSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_SYLVIE_THINKING;
}

/** The skills the student chose, or null. A multipart request carries them as one comma-separated field; JSON carries a list. */
export function parseSylvieSkills(raw: unknown): SylvieSkill[] | null {
  const list = typeof raw === "string" ? (raw.length <= 200 ? raw.split(",").map((item) => item.trim()) : null) : raw;
  const parsed = skillsSchema.safeParse(list);
  return parsed.success ? [...new Set(parsed.data)] : null;
}

/**
 * The provider options for a level. Instant turns DeepSeek's thinking off, so no reasoning tokens are generated or billed; Low, Medium and
 * High think with that effort. DeepSeek has no medium of its own and serves it as high (its documented mapping), so Medium gets the same room
 * as High; Groq's fallback does tell them apart. Gemini reads only `thinking` (`providers/gemini.ts`, `groq.ts`).
 *
 * Cost: thinking spends reasoning tokens, which DeepSeek bills as output, so each level costs more and takes longer than Instant. The daily
 * allowance still counts the turn as one unit (`SYLVIE_TURN_WEIGHT`), because a heavier turn is the owner's open question (plan Q7).
 * Reasoning tokens share `max_tokens` with her answer, so the output budget grows with the level. Instant keeps the route's budget for the
 * fallback providers and asks DeepSeek for `longOutput`: an unused ceiling costs nothing, and a long answer is not cut off.
 * Her reasoning is never streamed or stored: the route passes no reasoning callback, and the stream readers keep it in memory only.
 */
export function thinkingOptions(level: SylvieThinking, maxTokens: number): { maxTokens: number; thinking: "enabled" | "disabled"; reasoningEffort?: "low" | "medium" | "high"; longOutput?: boolean } {
  if (level === "instant") return { maxTokens, thinking: "disabled", longOutput: true };
  return { maxTokens: Math.max(maxTokens, level === "low" ? 16_384 : 32_768), thinking: "enabled", reasoningEffort: level };
}

/**
 * One model round on the canvas. Thinking first takes longer, so those levels get a little more time per round. Instant has no limit of its
 * own below the attempt's, so an answer that is still being written is not stopped (a silent stream still ends after 30 s in the adapter).
 * Every round sits inside the canvas attempt (`CANVAS_LIMITS.attemptMs`, 180 s) and the route's shared 240 s deadline.
 */
export const canvasRoundMs = (level: SylvieThinking | null): number => (level === null ? CANVAS_LIMITS.roundMs : level === "instant" ? CANVAS_LIMITS.attemptMs : 120_000);

/** Added to an Instant turn's instructions: spend tokens on the answer only, and show working, since she has not thought first. */
export const INSTANT_INSTRUCTION = "INSTANT REPLY: start with the answer itself. No preamble, no restating the question, no closing offer. Call a tool only when the answer needs it, and gather what you need together. Never shorten what the question needs, and always finish. For a calculation or proof, write the working before the result and check it.";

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

/**
 * One labelled line for this turn's instructions, from allowlisted names only. A window turn also gets how each is written; the canvas and
 * the website's chat have the fence list in their own instructions.
 */
export function skillsInstruction(skills: readonly SylvieSkill[], surface: SylvieSurface): string {
  const line = `THE STUDENT'S CHOICE FOR THIS REPLY: they asked for ${listed(skills.map((skill) => SKILL_WORDS[skill]))} about what they asked. Include ${skills.length === 1 ? "it" : "each of them"}, made well`;
  return surface !== "window" ? `${line}, each valid as shown in the fence list.` : `${line}, written as ${skills.map((skill) => SKILL_FORMAT[skill]).join("; ")}.`;
}
