// Structured blocks Sylvie can write inside a fence: ```chart, ```flashcards and ```quiz hold JSON, and ```svg holds a drawing. Each is model output, so
// each is checked here against a strict shape with hard size limits before anything draws it. A payload that fails any check is not repaired or partly
// shown: the reader falls back to showing its source as code. These are plain checks rather than a schema library, so the screens stay free of the
// backend's validation code (it loads only behind `import()`).
import { sanitizeSvg, type SvgNode } from "./svg-sanitize";

export const PAYLOAD_KINDS = ["svg", "chart", "flashcards", "quiz"] as const;
export type PayloadKind = (typeof PAYLOAD_KINDS)[number];
export const isPayloadKind = (language: string): language is PayloadKind => (PAYLOAD_KINDS as readonly string[]).includes(language);

export const PAYLOAD_LIMITS = {
  json: 24_000,
  chart: { labels: 24, series: 4, label: 40, title: 80, magnitude: 1e12 },
  flashcards: { cards: 40, front: 300, back: 600 },
  quiz: { questions: 20, choices: 6, question: 400, choice: 200, answer: 400, explain: 600 },
} as const;

export interface ChartPayload { type: "bar" | "line"; title: string | null; unit: string | null; labels: string[]; series: { name: string; values: number[] }[] }
export interface Flashcard { front: string; back: string }
/** `answer` is the index of the right choice when there are choices, or the written answer when there are none. */
export type QuizQuestion =
  | { question: string; choices: string[]; answer: number; explain: string | null }
  | { question: string; choices: null; answer: string; explain: string | null };
export type Payload =
  | { kind: "svg"; svg: SvgNode }
  | { kind: "chart"; chart: ChartPayload }
  | { kind: "flashcards"; cards: Flashcard[] }
  | { kind: "quiz"; questions: QuizQuestion[] };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
/** A short, non-empty single string within `max` characters, or null. Numbers are accepted as text, because models write `"answer": 4`. */
function words(value: unknown, max: number): string | null {
  const text = typeof value === "number" && Number.isFinite(value) ? String(value) : typeof value === "string" ? value.trim() : null;
  return text && text.length <= max ? text : null;
}
function optionalWords(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return words(value, max) ?? undefined;
}
function json(source: string): unknown {
  if (source.length > PAYLOAD_LIMITS.json) return undefined;
  try { return JSON.parse(source); } catch { return undefined; }
}
/** A list of `max` items or fewer, or the same list wrapped as `{ [key]: [...] }`. */
function list(value: unknown, key: string, max: number): unknown[] | null {
  const items = Array.isArray(value) ? value : isRecord(value) && Array.isArray(value[key]) ? value[key] : null;
  return items && items.length > 0 && items.length <= max ? items : null;
}

export function parseChart(source: string): ChartPayload | null {
  const value = json(source);
  const limits = PAYLOAD_LIMITS.chart;
  if (!isRecord(value) || (value.type !== "bar" && value.type !== "line")) return null;
  if (!Array.isArray(value.labels) || value.labels.length === 0 || value.labels.length > limits.labels) return null;
  const labels = value.labels.map((label) => words(label, limits.label));
  if (labels.some((label) => label === null)) return null;
  if (!Array.isArray(value.series) || value.series.length === 0 || value.series.length > limits.series) return null;
  const series: ChartPayload["series"] = [];
  for (const item of value.series) {
    if (!isRecord(item) || !Array.isArray(item.values) || item.values.length !== labels.length) return null;
    const name = optionalWords(item.name, limits.label);
    if (name === undefined) return null;
    if (!item.values.every((number) => typeof number === "number" && Number.isFinite(number) && Math.abs(number) <= limits.magnitude)) return null;
    series.push({ name: name ?? `Series ${series.length + 1}`, values: item.values as number[] });
  }
  const title = optionalWords(value.title, limits.title);
  const unit = optionalWords(value.unit, 12);
  if (title === undefined || unit === undefined) return null;
  return { type: value.type, title, unit, labels: labels as string[], series };
}

export function parseFlashcards(source: string): Flashcard[] | null {
  const limits = PAYLOAD_LIMITS.flashcards;
  const items = list(json(source), "cards", limits.cards);
  if (!items) return null;
  const cards: Flashcard[] = [];
  for (const item of items) {
    if (!isRecord(item)) return null;
    const front = words(item.front, limits.front);
    const back = words(item.back, limits.back);
    if (!front || !back) return null;
    cards.push({ front, back });
  }
  return cards;
}

/** Which choice an answer names: the choice's own words, a 0-based index, or a letter ("B", "b)", "(c)"). Null when it names none of them. */
function choiceIndex(answer: unknown, choices: string[]): number | null {
  if (typeof answer === "number") return Number.isInteger(answer) && answer >= 0 && answer < choices.length ? answer : null;
  if (typeof answer !== "string") return null;
  const said = answer.trim();
  const exact = choices.findIndex((choice) => choice.toLowerCase() === said.toLowerCase());
  if (exact !== -1) return exact;
  const letter = /^\(?([A-Fa-f])\)?[.):]?$/.exec(said);
  if (letter) { const index = letter[1]!.toLowerCase().charCodeAt(0) - 97; return index < choices.length ? index : null; }
  const prefixed = /^\(?([A-Fa-f])[.)]\s+(.+)$/.exec(said);
  if (prefixed) { const index = choices.findIndex((choice) => choice.toLowerCase() === prefixed[2]!.toLowerCase()); if (index !== -1) return index; }
  return null;
}

export function parseQuiz(source: string): QuizQuestion[] | null {
  const limits = PAYLOAD_LIMITS.quiz;
  const items = list(json(source), "questions", limits.questions);
  if (!items) return null;
  const questions: QuizQuestion[] = [];
  for (const item of items) {
    if (!isRecord(item)) return null;
    const question = words(item.question, limits.question);
    const explain = optionalWords(item.explain ?? item.explanation, limits.explain);
    if (!question || explain === undefined) return null;
    if (item.choices !== undefined && item.choices !== null) {
      if (!Array.isArray(item.choices) || item.choices.length < 2 || item.choices.length > limits.choices) return null;
      const choices = item.choices.map((choice) => words(choice, limits.choice));
      if (choices.some((choice) => choice === null)) return null;
      const index = choiceIndex(item.answer, choices as string[]);
      // An answer that names none of the choices is still an answer: the question is asked without choices rather than marking a wrong one right.
      if (index !== null) { questions.push({ question, choices: choices as string[], answer: index, explain }); continue; }
    }
    const answer = words(item.answer, limits.answer);
    if (!answer) return null;
    questions.push({ question, choices: null, answer, explain });
  }
  return questions;
}

/** Reads one fenced payload, or returns null so the caller shows the source as code. Never throws. */
export function parsePayload(kind: PayloadKind, source: string): Payload | null {
  switch (kind) {
    case "svg": { const svg = sanitizeSvg(source); return svg ? { kind, svg } : null; }
    case "chart": { const chart = parseChart(source); return chart ? { kind, chart } : null; }
    case "flashcards": { const cards = parseFlashcards(source); return cards ? { kind, cards } : null; }
    case "quiz": { const questions = parseQuiz(source); return questions ? { kind, questions } : null; }
  }
}
