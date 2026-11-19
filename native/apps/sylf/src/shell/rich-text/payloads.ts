// Structured blocks Sylvie can write inside a fence: ```chart, ```flashcards, ```quiz, ```steps and ```plot hold JSON, and ```svg holds a drawing. Each is model output, so
// each is checked here against a strict shape with hard size limits before anything draws it. A payload that fails any check is not repaired or partly
// shown: the reader falls back to showing its source as code. These are plain checks rather than a schema library, so the screens stay free of the
// backend's validation code (it loads only behind `import()`).
import { parseFormula, type Formula } from "./formula";
import { sanitizeSvg, type SvgNode } from "./svg-sanitize";

export const PAYLOAD_KINDS = ["svg", "chart", "flashcards", "quiz", "steps", "plot"] as const;
export type PayloadKind = (typeof PAYLOAD_KINDS)[number];
export const isPayloadKind = (language: string): language is PayloadKind => (PAYLOAD_KINDS as readonly string[]).includes(language);

export const PAYLOAD_LIMITS = {
  json: 24_000,
  chart: { labels: 24, series: 4, label: 40, title: 80, magnitude: 1e12 },
  flashcards: { cards: 40, front: 300, back: 600 },
  quiz: { questions: 20, choices: 6, question: 400, choice: 200, answer: 400, explain: 600 },
  steps: { steps: 12, title: 80, step: 120, body: 800, answer: 400 },
  plot: { functions: 4, params: 3, points: 24, title: 80, label: 60, axis: 24, point: 24, expression: 160, magnitude: 1e6 },
} as const;

export interface ChartPayload { type: "bar" | "line"; title: string | null; unit: string | null; labels: string[]; series: { name: string; values: number[] }[] }
export interface Flashcard { front: string; back: string }
/** `answer` is the index of the right choice when there are choices, or the written answer when there are none. */
export type QuizQuestion =
  | { question: string; choices: string[]; answer: number; explain: string | null }
  | { question: string; choices: null; answer: string; explain: string | null };
/** A worked example revealed one step at a time (Stage 6). */
export interface WorkedSteps { title: string | null; steps: { title: string | null; body: string }[]; answer: string | null }
/** A slider on a plot: a one-letter name its formulas may use (never x, y or e). */
export interface PlotParam { name: string; min: number; max: number; value: number; step: number }
/** Graphs of y = f(x) to explore (Stage 6). Each formula is already read (`parseFormula`); nothing the model wrote is ever run. */
export interface PlotPayload {
  title: string | null;
  x: [number, number];
  y: [number, number] | null;
  xLabel: string | null;
  yLabel: string | null;
  functions: { expr: string; label: string | null; formula: Formula }[];
  params: PlotParam[];
  points: { x: number; y: number; label: string | null }[];
}
export type Payload =
  | { kind: "svg"; svg: SvgNode }
  | { kind: "chart"; chart: ChartPayload }
  | { kind: "flashcards"; cards: Flashcard[] }
  | { kind: "quiz"; questions: QuizQuestion[] }
  | { kind: "steps"; steps: WorkedSteps }
  | { kind: "plot"; plot: PlotPayload };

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
/**
 * Her JSON with LaTeX in it, made readable. A model often writes LaTeX in a JSON string with one backslash ("$\frac{a}{b}$"), which JSON
 * either refuses (`\m`, `\s`, `\{` are not escapes, so the whole deck showed as code) or silently changes (`\f`rac, `\t`heta, `\n`abla,
 * `\b`eta and `\r`ho read as control characters). Inside strings, a backslash that is not a JSON escape, or that starts a lowercase word,
 * is kept as a backslash. Anything else is left exactly as written.
 */
export function latexSafeJson(source: string): string {
  let out = "";
  let inString = false;
  for (let at = 0; at < source.length; at++) {
    const char = source[at]!;
    if (!inString) { if (char === '"') inString = true; out += char; continue; }
    if (char === '"') { inString = false; out += char; continue; }
    if (char !== "\\") { out += char; continue; }
    const next = source[at + 1] ?? "";
    const after = source[at + 2] ?? "";
    if (next === "\\" || next === '"' || next === "/") { out += char + next; at++; continue; }
    if (next === "u" && /^[0-9a-fA-F]{4}$/.test(source.slice(at + 2, at + 6))) { out += char; continue; }
    if ("bfnrt".includes(next) && next && !/[a-z]/.test(after)) { out += char; continue; }
    out += "\\\\";
  }
  return out;
}

function json(source: string): unknown {
  if (source.length > PAYLOAD_LIMITS.json) return undefined;
  try { return JSON.parse(latexSafeJson(source)); } catch { return undefined; }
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

/** A worked example: `{"title","steps":[{"title","body"}],"answer"}`, or just the list. A step may be only its words. */
export function parseSteps(source: string): WorkedSteps | null {
  const limits = PAYLOAD_LIMITS.steps;
  const value = json(source);
  const items = list(value, "steps", limits.steps);
  if (!items) return null;
  const steps: WorkedSteps["steps"] = [];
  for (const item of items) {
    if (typeof item === "string") { const body = words(item, limits.body); if (!body) return null; steps.push({ title: null, body }); continue; }
    if (!isRecord(item)) return null;
    const title = optionalWords(item.title, limits.step);
    const body = optionalWords(item.body ?? item.text ?? item.detail, limits.body);
    if (title === undefined || body === undefined || (!title && !body)) return null;
    steps.push(body ? { title, body } : { title: null, body: title! });
  }
  const outer = isRecord(value) ? value : {};
  const title = optionalWords(outer.title, limits.title);
  const answer = optionalWords(outer.answer ?? outer.result, limits.answer);
  if (title === undefined || answer === undefined) return null;
  return { title, steps, answer };
}

const finiteIn = (value: unknown, magnitude: number): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= magnitude;
/** `[low, high]` with low below high, both within bounds. */
function range(value: unknown, magnitude: number): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2 || !finiteIn(value[0], magnitude) || !finiteIn(value[1], magnitude)) return null;
  return value[1] - value[0] >= 1e-6 ? [value[0], value[1]] : null;
}
/** A slider's step: about a hundredth of its range, rounded to 1, 2 or 5 times a power of ten. */
export function sliderStep(span: number): number {
  const rough = span / 100;
  const power = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 5, 10].find((multiple) => multiple * power >= rough) ?? 10) * power;
}
/** One-letter slider names: never x (the axis), y or e (the constant). */
const PARAM_NAME = /^[a-df-wz]$/;

/** Graphs to explore: `{"title","x":[a,b],"y":[c,d]?,"functions":[{"expr","label"}],"params":[{"name","min","max","value"}],"points":[{"x","y","label"}]}`. */
export function parsePlot(source: string): PlotPayload | null {
  const limits = PAYLOAD_LIMITS.plot;
  const value = json(source);
  if (!isRecord(value)) return null;
  const x = value.x === undefined ? [-10, 10] as [number, number] : range(value.x, limits.magnitude);
  const y = value.y === undefined || value.y === null ? null : range(value.y, limits.magnitude);
  if (!x || (value.y !== undefined && value.y !== null && !y)) return null;
  const params: PlotParam[] = [];
  if (value.params !== undefined && value.params !== null) {
    if (!Array.isArray(value.params) || value.params.length > limits.params) return null;
    for (const item of value.params) {
      if (!isRecord(item) || typeof item.name !== "string" || !PARAM_NAME.test(item.name) || params.some((param) => param.name === item.name)) return null;
      if (!finiteIn(item.min, limits.magnitude) || !finiteIn(item.max, limits.magnitude) || item.max - item.min < 1e-6) return null;
      const start = item.value === undefined ? (item.min + item.max) / 2 : item.value;
      if (!finiteIn(start, limits.magnitude)) return null;
      const span = item.max - item.min;
      const step = finiteIn(item.step, limits.magnitude) && item.step > 0 && item.step <= span ? item.step : sliderStep(span);
      params.push({ name: item.name, min: item.min, max: item.max, value: Math.min(item.max, Math.max(item.min, start)), step });
    }
  }
  const names = ["x", ...params.map((param) => param.name)];
  const functions: PlotPayload["functions"] = [];
  if (value.functions !== undefined && value.functions !== null) {
    if (!Array.isArray(value.functions) || value.functions.length > limits.functions) return null;
    for (const item of value.functions) {
      const expr = words(typeof item === "string" ? item : isRecord(item) ? item.expr ?? item.y : null, limits.expression);
      const label = isRecord(item) ? optionalWords(item.label, limits.label) : null;
      const formula = expr ? parseFormula(expr, names) : null;
      if (!expr || !formula || label === undefined) return null;
      functions.push({ expr, label, formula });
    }
  }
  const points: PlotPayload["points"] = [];
  if (value.points !== undefined && value.points !== null) {
    if (!Array.isArray(value.points) || value.points.length > limits.points) return null;
    for (const item of value.points) {
      if (!isRecord(item) || !finiteIn(item.x, limits.magnitude) || !finiteIn(item.y, limits.magnitude)) return null;
      const label = optionalWords(item.label, limits.point);
      if (label === undefined) return null;
      points.push({ x: item.x, y: item.y, label });
    }
  }
  if (!functions.length && !points.length) return null;
  const title = optionalWords(value.title, limits.title);
  const xLabel = optionalWords(value.xLabel, limits.axis);
  const yLabel = optionalWords(value.yLabel, limits.axis);
  if (title === undefined || xLabel === undefined || yLabel === undefined) return null;
  return { title, x, y, xLabel, yLabel, functions, params, points };
}

/** Reads one fenced payload, or returns null so the caller shows the source as code. Never throws. */
export function parsePayload(kind: PayloadKind, source: string): Payload | null {
  switch (kind) {
    case "svg": { const svg = sanitizeSvg(source); return svg ? { kind, svg } : null; }
    case "chart": { const chart = parseChart(source); return chart ? { kind, chart } : null; }
    case "flashcards": { const cards = parseFlashcards(source); return cards ? { kind, cards } : null; }
    case "quiz": { const questions = parseQuiz(source); return questions ? { kind, questions } : null; }
    case "steps": { const steps = parseSteps(source); return steps ? { kind, steps } : null; }
    case "plot": { const plot = parsePlot(source); return plot ? { kind, plot } : null; }
  }
}
