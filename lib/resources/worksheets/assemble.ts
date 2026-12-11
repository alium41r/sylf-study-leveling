// From a saved worksheet's items to what the page layout needs: which crops each item shows, its mark-scheme crops, and the
// small source line. Pure; the server feeds it rows, and the result is laid out by layout.ts.
import type { ItemReason, WorksheetTemplate } from "./contracts";
import type { Crop, LayoutInput, LayoutItem } from "./layout";

export interface StoredItem {
  partIds: string[];
  reason: ItemReason;
  anchor: string;
}

export interface RegionRow {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AssemblyPart {
  id: string;
  questionId: string;
  label: string;
  position: number;
  marks: number;
  regions: RegionRow[];
  context: RegionRow[];
  schemeRegions: RegionRow[];
  chapterId: string | null;
}

export interface AssemblyQuestion {
  id: string;
  documentId: string;
  markSchemeId: string | null;
  component: string;
  year: number;
  session: "m" | "s" | "w";
  variant: string | null;
  number: number;
  regions: RegionRow[];
  /** How many parts the question has, so a full set of parts is shown as the whole question. */
  partCount: number;
}

const crops = (doc: string, regions: readonly RegionRow[]): Crop[] =>
  regions.map((r) => ({ doc, page: r.page, x: r.x, y: r.y, width: r.width, height: r.height }));

/**
 * Question-paper crops that start at the top of the content band carry the finder's 6pt padding, which on Cambridge papers
 * reaches the foot of the printed barcode above it. Trimming 4pt there keeps the crop clean and still clears the first line.
 */
const TOP_BAND = 64;
const trimTop = (crop: Crop): Crop => (crop.y < TOP_BAND && crop.height > 20 ? { ...crop, y: crop.y + 4, height: crop.height - 4 } : crop);

/** Regions of one document in reading order, without repeats (parts can share a mark-scheme row). */
function distinct(regions: readonly RegionRow[]): RegionRow[] {
  const seen = new Set<string>();
  return regions.filter((r) => {
    const key = `${r.page}:${Math.round(r.y)}:${Math.round(r.height)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Cambridge's own way of citing a sitting: F/M, M/J and O/N. */
const SESSION_CODES = { m: "F/M", s: "M/J", w: "O/N" } as const;

/** "9231/11/M/J/21 Q4(b) · 7 marks": the question's Cambridge reference, as every worksheet question keeps it. */
export function sourceLine(subject: string, q: AssemblyQuestion, label: string, marks: number): string {
  return `${subject}/${q.component}${q.variant ?? ""}/${SESSION_CODES[q.session]}/${String(q.year).slice(2)} Q${label} · ${marks} mark${marks === 1 ? "" : "s"}`;
}

export interface AssembleInput {
  subject: string;
  title: string;
  template: WorksheetTemplate;
  answersAt: "chapter" | "end";
  items: readonly StoredItem[];
  parts: ReadonlyMap<string, AssemblyPart>;
  questions: ReadonlyMap<string, AssemblyQuestion>;
  chapterName: (chapterId: string) => string;
  /** Minutes per mark for each paper. */
  minutesPerMark: (component: string) => number;
}

export function assembleLayout(input: AssembleInput): { layout: LayoutInput; missing: number } {
  let missing = 0;
  const items: LayoutItem[] = [];
  let minutes = 0;
  for (const stored of input.items) {
    const parts = stored.partIds.map((id) => input.parts.get(id)).filter((p): p is AssemblyPart => !!p).sort((a, b) => a.position - b.position);
    const question = parts[0] && input.questions.get(parts[0].questionId);
    if (!parts.length || !question) {
      missing += 1; // a part withdrawn from the bank since the worksheet was made
      continue;
    }
    const whole = parts.length === question.partCount;
    const marks = parts.reduce((s, p) => s + p.marks, 0);
    minutes += marks * input.minutesPerMark(question.component);
    const label = whole ? String(question.number) : parts.length === 1 ? parts[0].label : `${parts[0].label}–${parts[parts.length - 1].label}`;
    const questionCrops = whole
      ? crops(question.documentId, question.regions).map(trimTop)
      : crops(question.documentId, distinct([...parts[0].context, ...parts.flatMap((p) => p.regions)])).map(trimTop);
    const scheme = question.markSchemeId ? crops(question.markSchemeId, distinct(parts.flatMap((p) => p.schemeRegions))) : [];
    items.push({
      number: String(items.length + 1),
      source: sourceLine(input.subject, question, label, marks),
      marks,
      chapter: input.chapterName(parts.find((p) => p.chapterId)?.chapterId ?? ""),
      question: questionCrops,
      scheme,
    });
  }
  const marks = items.reduce((s, i) => s + i.marks, 0);
  const time = minutes >= 90 ? `about ${Math.round(minutes / 30) / 2} h` : `about ${Math.max(5, Math.round(minutes / 5) * 5)} min`;
  return {
    layout: {
      title: input.title,
      summary: `${items.length} question${items.length === 1 ? "" : "s"} · ${marks} marks · ${time}`,
      template: input.template,
      answersAt: input.answersAt,
      items,
    },
    missing,
  };
}
