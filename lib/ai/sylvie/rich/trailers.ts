// What a stored reply showed besides her words, read for the website. A turn on the canvas runtime (Sylf Native's canvas, or the website's
// chat since 6 December 2026) is stored as her words followed by fenced JSON trailers the server wrote (`attachCanvasTrailers`):
//
//   ```sylf-trail      {"steps":[{"id":"topics","title":"Find the topics","status":"done"}]}
//   ```sylf-sources    {"sources":[{"step":"topics","url":"https://…","site":"…","title":"…","read":true}]}
//   ```sylf-question   {"id":"board","text":"Which exam board?","choices":["AQA","OCR"],"allowFree":true,"answer":"AQA"}
//
// Reading one takes the trailers off the words (the screen never sees the JSON) and returns what they held, bounded again with the server's
// own checks: an unknown status, a non-http(s) source or a malformed question is dropped, never repaired. A reply with no trailer comes back
// exactly as it was. The same as Sylf Native's `readSylvieTrailers` (`native/packages/backend/src/sylvie-canvas.ts`).
import { CANVAS_LIMITS, boundQuestionEvent, boundSourceEvent, boundStepEvent, oneLine, rescueLeakedQuestion, type CanvasQuestion, type CanvasStep, type SourceEvent, type StepEvent } from "../canvas-tools";

export type SylvieStep = CanvasStep;
export type SylvieQuestion = CanvasQuestion;
export type SylvieSource = SourceEvent;
export interface SylvieTrailers { content: string; steps: SylvieStep[]; question: SylvieQuestion | null; sources: SylvieSource[] }

const TRAILER = /\n*^\s{0,3}```\s*(sylf-[\w-]*)[^\n]*\n([\s\S]*?)^\s{0,3}```\s*$/gm;

/** A page found then read is one source, marked read; at most `CANVAS_LIMITS.sources` in all, as the server keeps them. */
export function mergeSource(sources: readonly SylvieSource[], source: SylvieSource): SylvieSource[] {
  const at = sources.findIndex((item) => item.url === source.url && item.step === source.step);
  if (at !== -1) return source.read && !sources[at]!.read ? sources.map((item, index) => (index === at ? { ...item, read: true } : item)) : [...sources];
  if (sources.length >= CANVAS_LIMITS.sources) return [...sources];
  return [...sources, source];
}

/** A step event merged into a turn's list: a new step needs its title; an update keeps the rest of what was shown. At most 8 steps. */
export function mergeStep(steps: readonly SylvieStep[], raw: StepEvent): SylvieStep[] {
  const event = boundStepEvent(raw);
  if (!event) return [...steps];
  const at = steps.findIndex((step) => step.id === event.id);
  if (at === -1) return event.title && steps.length < CANVAS_LIMITS.steps ? [...steps, { ...event, title: event.title }] : [...steps];
  const known = steps[at]!;
  const detail = event.detail ?? known.detail;
  const next: SylvieStep = { id: known.id, title: event.title ?? known.title, ...(detail ? { detail } : {}), status: event.status, ...(event.note ? { note: event.note } : {}) };
  return steps.map((step, index) => (index === at ? next : step));
}

export function readSylvieTrailers(content: string): SylvieTrailers {
  if (typeof content !== "string") return { content: "", steps: [], question: null, sources: [] };
  if (!content.includes("sylf-")) {
    if (content.includes("[You asked the student:")) {
      const rescued = rescueLeakedQuestion(content);
      if (rescued.question) return { content: rescued.text, steps: [], question: rescued.question, sources: [] };
    }
    return { content, steps: [], question: null, sources: [] };
  }
  let steps: SylvieStep[] = [];
  let question: SylvieQuestion | null = null;
  let sources: SylvieSource[] = [];
  let stepsRead = false;
  let sourcesRead = false;
  const words = content.replace(TRAILER, (_match, name: string, body: string) => {
    let value: unknown;
    try { value = JSON.parse(body.trim()); } catch { return ""; }
    const record = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
    if (name === "sylf-trail" && !stepsRead) {
      stepsRead = true;
      const list = Array.isArray(record.steps) ? record.steps : [];
      for (const raw of list.slice(0, CANVAS_LIMITS.steps)) {
        const step = boundStepEvent(raw as Partial<StepEvent>);
        if (step?.title && !steps.some((known) => known.id === step.id)) steps = [...steps, { ...step, title: step.title }];
      }
    } else if (name === "sylf-sources" && !sourcesRead) {
      sourcesRead = true;
      const list = Array.isArray(record.sources) ? record.sources : [];
      for (const raw of list.slice(0, CANVAS_LIMITS.sources)) {
        const source = boundSourceEvent(raw as Partial<SourceEvent>);
        if (source) sources = mergeSource(sources, source);
      }
    } else if (name === "sylf-question" && !question) {
      const bounded = boundQuestionEvent(record as Partial<CanvasQuestion>);
      const answer = oneLine(record.answer, CANVAS_LIMITS.answer);
      question = bounded ? { ...bounded, ...(answer ? { answer } : {}) } : null;
    }
    return "";
  });
  let cleanWords = words.replace(/\n{3,}/g, "\n\n").trim();
  if (!question && cleanWords.includes("[You asked the student:")) {
    const rescued = rescueLeakedQuestion(cleanWords);
    if (rescued.question) {
      cleanWords = rescued.text;
      question = rescued.question;
    }
  }
  return { content: cleanWords, steps, question, sources };
}
