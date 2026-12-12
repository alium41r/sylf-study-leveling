// Tagging a question's parts with their place in the syllabus, from a closed list. The model only chooses concept ids from the
// paper's own tree; chapter and subtopic are derived from the primary concept, never taken from the model, so a tag can never
// name something outside the syllabus. Pure: the script in scripts/resources/question-bank.mjs does the calls and storage.
import { chapterConcepts, conceptPlace, type SyllabusPaper } from "../syllabus";

// Append-only: skills are stored against tagged parts. The last five serve Computer Science.
export const SKILLS = ["show-that", "proof", "sketch", "solve", "calculate", "interpret", "hypothesis-test", "explain", "derive", "define", "describe", "trace", "write-code", "draw"] as const;
export type Skill = (typeof SKILLS)[number];

export interface TagPartInput {
  label: string;
  marks: number;
}

export interface TagQuestionInput {
  subjectName: string;
  paper: SyllabusPaper;
  /** The whole question's text as extracted (mathematics approximate). */
  text: string;
  parts: TagPartInput[];
}

export interface PartTags {
  label: string;
  conceptIds: string[];
  chapterId: string;
  subtopicId: string;
  skills: Skill[];
  /** The model's estimate, 1 (routine) to 5 (hardest on the paper). */
  difficulty: 1 | 2 | 3 | 4 | 5;
  standalone: boolean;
  confidence: number;
}

/** The paper's concepts as the model sees them: one line each, with the id it must answer with. Stable, so it caches. */
export function conceptList(paper: SyllabusPaper): string {
  return paper.chapters
    .flatMap((chapter) => chapter.subtopics.flatMap((sub) => sub.concepts.filter((c) => !c.retired).map((c) => `${c.id} | ${chapter.name} › ${sub.name} › ${c.name}`)))
    .join("\n");
}

export function taggingSystemPrompt(subjectName: string, paper: SyllabusPaper): string {
  return [
    `You tag Cambridge International A Level ${subjectName} exam questions (Paper ${paper.component}: ${paper.name}) with what they test.`,
    "Choose concepts ONLY from this list, by id. Never invent an id.",
    conceptList(paper),
    "",
    `Skills, choose 1 to 3: ${SKILLS.join(", ")}.`,
    "Difficulty for a well-prepared A Level student on this paper: 1 routine recall or a single standard step; 2 standard method, a few steps; 3 several steps or a less familiar setting; 4 demanding, needs insight or careful, lengthy working; 5 among the hardest marks on the paper.",
    "standalone is true when the part can be answered without results from earlier parts (given values in the part itself count as standalone).",
    "confidence is how sure you are of the concepts, 0 to 1.",
    'Reply with JSON only: {"parts":[{"label":"3(a)","concepts":["<id>", ...],"skills":["..."],"difficulty":1-5,"standalone":true|false,"confidence":0-1}]}. Give the primary concept first, 1 to 4 concepts per part, one entry for every label asked.',
  ].join("\n");
}

export function taggingUserPrompt(input: TagQuestionInput): string {
  const labels = input.parts.map((p) => `${p.label} [${p.marks} mark${p.marks === 1 ? "" : "s"}]`).join(", ");
  return `Question text (extracted from a PDF; mathematics, code layout and diagrams may be garbled):\n"""\n${input.text.slice(0, 6000)}\n"""\nTag these parts: ${labels}.`;
}

export interface ReadTagsResult {
  tags: PartTags[];
  problems: string[];
}

/** Checks a model reply against the paper's tree and the labels asked for; anything invalid is dropped and reported. */
export function readTags(raw: string | undefined, input: TagQuestionInput): ReadTagsResult {
  const problems: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse((raw ?? "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return { tags: [], problems: ["The reply was not JSON."] };
  }
  const list = (parsed as { parts?: unknown })?.parts;
  if (!Array.isArray(list)) return { tags: [], problems: ["The reply had no parts list."] };
  const allowed = new Set(input.paper.chapters.flatMap((c) => chapterConcepts(c).map((k) => k.id)));
  const wanted = new Set(input.parts.map((p) => p.label));
  const tags: PartTags[] = [];
  for (const entry of list as Record<string, unknown>[]) {
    const label = typeof entry.label === "string" ? entry.label.replace(/\s+/g, "") : "";
    if (!wanted.has(label)) {
      problems.push(`Unknown label ${String(entry.label)}.`);
      continue;
    }
    const concepts = (Array.isArray(entry.concepts) ? entry.concepts : []).filter((c): c is string => typeof c === "string" && allowed.has(c));
    const unique = [...new Set(concepts)].slice(0, 4);
    if (!unique.length) {
      problems.push(`${label}: no valid concept.`);
      wanted.delete(label);
      continue;
    }
    const place = conceptPlace(unique[0])!;
    const skills = [...new Set((Array.isArray(entry.skills) ? entry.skills : []).filter((s): s is Skill => SKILLS.includes(s as Skill)))].slice(0, 3);
    const difficulty = Math.min(5, Math.max(1, Math.round(Number(entry.difficulty) || 3))) as PartTags["difficulty"];
    const confidence = Math.min(1, Math.max(0, Number(entry.confidence)));
    tags.push({
      label,
      conceptIds: unique,
      chapterId: place.chapter.id,
      subtopicId: place.subtopic.id,
      skills: skills.length ? skills : ["solve"],
      difficulty,
      standalone: entry.standalone === true,
      confidence: Number.isFinite(confidence) ? confidence : 0.5,
    });
    wanted.delete(label);
  }
  for (const label of wanted) problems.push(`${label}: not tagged.`);
  return { tags, problems };
}

/** Whether a question needs its picture to be tagged well: little text, or it points at a diagram or table. */
export function needsImage(text: string, parts: number): boolean {
  return text.replace(/\s+/g, "").length < 90 * Math.max(1, parts) || /\b(?:diagram|figure|shown|graph below|table below|the table)\b/i.test(text);
}
