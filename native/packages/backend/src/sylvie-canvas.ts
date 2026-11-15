// Sylvie's canvas trailers, read out of a stored reply. The server keeps what she showed on the canvas after her words, as fenced JSON:
//
//   ```sylf-trail
//   {"steps":[{"id":"topics","title":"Find the topics","status":"done"}]}
//   ```
//   ```sylf-sources
//   {"sources":[{"step":"topics","url":"https://…","site":"cambridgeinternational.org","title":"9231 syllabus","read":true}]}
//   ```
//   ```sylf-question
//   {"id":"board","text":"Which exam board?","choices":["AQA","OCR"],"allowFree":true,"answer":"AQA"}
//   ```
//
// Reading a thread takes them off the words (a screen never sees the JSON) and returns them checked: steps past the limit, steps with
// unknown statuses, sources that are not http(s) links and a malformed question are dropped, never repaired. A reply with no trailer
// comes back exactly as it was.
import { SYLVIE_SOURCE_LIMITS, SYLVIE_STEP_LIMIT, sylvieQuestionSchema, sylvieSourceSchema, sylvieStepSchema, type SylvieQuestion, type SylvieSource, type SylvieStep } from "./contracts";

const TRAILER = /\n*^\s{0,3}```\s*(sylf-[\w-]*)[^\n]*\n([\s\S]*?)^\s{0,3}```\s*$/gm;

export interface SylvieTrailers { content: string; steps: SylvieStep[]; question: SylvieQuestion | null; sources: SylvieSource[] }

/** A page found then read is one source, marked read; at most `reply` in all, as the server keeps them. */
export function mergeSource(sources: readonly SylvieSource[], source: SylvieSource): SylvieSource[] {
  const at = sources.findIndex((item) => item.url === source.url && item.step === source.step);
  if (at !== -1) return source.read && !sources[at]!.read ? sources.map((item, index) => (index === at ? { ...item, read: true } : item)) : [...sources];
  if (sources.length >= SYLVIE_SOURCE_LIMITS.reply) return [...sources];
  return [...sources, source];
}

export function readSylvieTrailers(content: string): SylvieTrailers {
  if (!content.includes("sylf-")) return { content, steps: [], question: null, sources: [] };
  let steps: SylvieStep[] = [];
  let question: SylvieQuestion | null = null;
  let sources: SylvieSource[] = [];
  let sourcesRead = false;
  const words = content.replace(TRAILER, (_match, name: string, body: string) => {
    let value: unknown;
    try { value = JSON.parse(body.trim()); } catch { return ""; }
    if (name === "sylf-trail" && !steps.length) {
      const list = value && typeof value === "object" && Array.isArray((value as { steps?: unknown }).steps) ? (value as { steps: unknown[] }).steps : [];
      const seen = new Set<string>();
      steps = list.slice(0, SYLVIE_STEP_LIMIT).flatMap((raw) => {
        const step = sylvieStepSchema.safeParse(raw);
        if (!step.success || seen.has(step.data.id)) return [];
        seen.add(step.data.id);
        return [step.data];
      });
    } else if (name === "sylf-sources" && !sourcesRead) {
      sourcesRead = true;
      const list = value && typeof value === "object" && Array.isArray((value as { sources?: unknown }).sources) ? (value as { sources: unknown[] }).sources : [];
      for (const raw of list.slice(0, SYLVIE_SOURCE_LIMITS.reply)) {
        const source = sylvieSourceSchema.safeParse(raw);
        if (source.success) sources = mergeSource(sources, source.data);
      }
    } else if (name === "sylf-question" && !question) {
      const parsed = sylvieQuestionSchema.safeParse(value);
      question = parsed.success ? parsed.data : null;
    }
    return "";
  });
  return { content: words.replace(/\n{3,}/g, "\n\n").trim(), steps, question, sources };
}
