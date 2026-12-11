// Cambridge International (CAIE) past-paper file names: 9231_s21_qp_12.pdf is Further Mathematics (9231), May/June
// 2021, question paper, Paper 1, variant 2. The library import script reads them; the download script writes them.
//
// Pure and import-free, so the Node scripts in scripts/resources/ can load this file directly.

export type PaperSession = "m" | "s" | "w";

export interface PastPaperName {
  subjectCode: string;
  session: PaperSession;
  year: number;
  /** qp, ms, er, gt, in, ... */
  fileType: string;
  /** The paper ("1" in _12); null for session-wide files such as examiner reports. */
  component: string | null;
  /** The variant ("2" in _12); null when the code has a single digit or there is none. */
  variant: string | null;
}

export const SESSION_LABELS: Record<PaperSession, string> = { m: "February/March", s: "May/June", w: "October/November" };

/** Cambridge's file types. Anything else is left for a person to look at. */
export const FILE_TYPE_LABELS: Record<string, string> = {
  qp: "Question paper",
  ms: "Mark scheme",
  er: "Examiner report",
  gt: "Grade thresholds",
  in: "Insert",
  ci: "Confidential instructions",
  ir: "Instructions",
  sf: "Source files",
  pm: "Pre-release material",
};

/** File types that belong to the whole session rather than to one paper. */
const SESSION_WIDE = new Set(["er", "gt"]);

const NAME = /^(\d{4})_([msw])(\d{2})_([a-z]{2})(?:_(\d)(\d)?)?\.pdf$/;

/** Reads a Cambridge file name; null for anything that is not one exactly (renamed copies, specimens, "(1)" duplicates). */
export function parsePastPaperName(fileName: string): PastPaperName | null {
  const match = NAME.exec(fileName.trim().toLowerCase());
  if (!match) return null;
  const [, subjectCode, session, yy, fileType, component, variant] = match;
  if (!(fileType in FILE_TYPE_LABELS)) return null;
  // A per-paper file needs its paper number, and a session-wide one never has one.
  if (SESSION_WIDE.has(fileType) ? component !== undefined : component === undefined) return null;
  return {
    subjectCode,
    session: session as PaperSession,
    year: 2000 + Number(yy),
    fileType,
    component: component ?? null,
    variant: variant ?? null,
  };
}

/** The canonical file name for a paper: the inverse of parsePastPaperName. */
export function pastPaperFileName(paper: PastPaperName): string {
  const yy = String(paper.year % 100).padStart(2, "0");
  const code = paper.component === null ? "" : `_${paper.component}${paper.variant ?? ""}`;
  return `${paper.subjectCode}_${paper.session}${yy}_${paper.fileType}${code}.pdf`;
}

/** A reader-facing title: "Further Mathematics 9231 · Paper 1 · May/June 2021 · Variant 2 · Mark scheme". */
export function pastPaperTitle(paper: PastPaperName, subjectName?: string): string {
  const parts = [subjectName ? `${subjectName} ${paper.subjectCode}` : paper.subjectCode];
  if (paper.component !== null) parts.push(`Paper ${paper.component}`);
  parts.push(`${SESSION_LABELS[paper.session]} ${paper.year}`);
  if (paper.variant !== null) parts.push(`Variant ${paper.variant}`);
  parts.push(FILE_TYPE_LABELS[paper.fileType] ?? paper.fileType);
  return parts.join(" · ");
}

export interface PaperSeries {
  subjectCode: string;
  fromYear: number;
  toYear: number;
  sessions: readonly PaperSession[];
  components: readonly string[];
  variants: readonly string[];
  /** Per-paper file types, e.g. qp and ms. */
  fileTypes: readonly string[];
  /** Session-wide file types, e.g. er and gt. */
  sessionFileTypes?: readonly string[];
}

/** Every file name a series could have, newest year first. Not all exist: a session may not be sat, or not yet released. */
export function pastPaperCandidates(series: PaperSeries): PastPaperName[] {
  const names: PastPaperName[] = [];
  for (let year = series.toYear; year >= series.fromYear; year -= 1) {
    for (const session of series.sessions) {
      for (const component of series.components) {
        for (const variant of series.variants) {
          for (const fileType of series.fileTypes) names.push({ subjectCode: series.subjectCode, session, year, fileType, component, variant });
        }
      }
      for (const fileType of series.sessionFileTypes ?? []) {
        names.push({ subjectCode: series.subjectCode, session, year, fileType, component: null, variant: null });
      }
    }
  }
  return names;
}

export type LibraryKind = "PAST_PAPER" | "TOPICAL" | "NOTE";

/** Where a file sits in the local library: past-papers/, topicals/<subject>/ or notes/<subject>/. */
const LIBRARY_FOLDERS: Record<string, LibraryKind> = { "past-papers": "PAST_PAPER", topicals: "TOPICAL", notes: "NOTE" };

export interface PlacedFile {
  kind: LibraryKind;
  subjectCode: string;
  session: PaperSession | null;
  year: number | null;
  component: string | null;
  variant: string | null;
  fileType: string | null;
  title: string;
}

/**
 * What a file in the local library is, from its path inside the library folder; a string says why it cannot be placed.
 * `subjectName` looks a subject up by code or slug and returns its name, or null if the catalog has no such subject.
 */
export function placeLibraryFile(parts: readonly string[], subjectName: (codeOrSlug: string) => { code: string; name: string } | null): PlacedFile | string {
  const name = parts[parts.length - 1] ?? "";
  const kind = LIBRARY_FOLDERS[parts[0] ?? ""];
  if (!kind || parts.length < 2) return "Put it under past-papers/, topicals/ or notes/.";
  if (kind === "PAST_PAPER") {
    const paper = parsePastPaperName(name);
    if (!paper) return "Not a Cambridge file name (like 9231_s21_qp_12.pdf).";
    const subject = subjectName(paper.subjectCode);
    if (!subject) return `Subject ${paper.subjectCode} is not in the Resources catalog.`;
    return { kind, ...paper, title: pastPaperTitle(paper, subject.name) };
  }
  if (parts.length < 3) return `Put it in a subject folder, e.g. ${parts[0]}/9231/${name}.`;
  const folder = parts[1];
  const subject = subjectName(folder) ?? subjectName(/^(\d{4})(?:\b|-)/.exec(folder)?.[1] ?? "");
  if (!subject) return `Subject folder "${folder}" is not a catalog subject.`;
  const title = name.replace(/\.pdf$/i, "").replace(/[_\s]+/g, " ").trim().slice(0, 200);
  if (!title) return "The file needs a name to use as its title.";
  return { kind, subjectCode: subject.code, session: null, year: null, component: null, variant: null, fileType: null, title };
}
