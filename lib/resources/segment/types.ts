// Shapes for finding questions in exam papers. Positions are in the page's viewport at scale 1, as a reader sees it:
// origin at the top left, y growing downwards, rotation already applied. A composer maps them back to PDF space.

/** One run of text as pdf.js reports it; `y` is the baseline. */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageText {
  width: number;
  height: number;
  items: TextItem[];
}

/** A rectangle on one page (1-based page number). */
export interface Region {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Text items that share a baseline, left to right. */
export interface Line {
  page: number;
  /** Baseline. */
  y: number;
  top: number;
  bottom: number;
  x: number;
  right: number;
  text: string;
  items: TextItem[];
}

export interface QuestionUnit {
  /** As Cambridge writes it: "3", "3(a)", "3(b)(ii)". */
  label: string;
  marks: number;
  regions: Region[];
  /** Extracted text, for tagging and search; mathematics comes out approximate. */
  text: string;
}

export interface SegmentedPart extends QuestionUnit {
  /** Stems this part reads after: the question's opening, and its part's opening for a sub-part. */
  context: Region[];
}

export interface SegmentedQuestion extends QuestionUnit {
  number: number;
  /** The parts that carry marks, in order; empty when the question has no parts. */
  parts: SegmentedPart[];
}

export interface SegmentIssue {
  code: "missing-marks" | "total-mismatch" | "numbering" | "no-questions" | "mark-scheme-missing" | "mark-scheme-total";
  message: string;
}

export interface QuestionPaperResult {
  questions: SegmentedQuestion[];
  totalMarks: number;
  issues: SegmentIssue[];
}

export interface MarkSchemeEntry {
  label: string;
  regions: Region[];
  /** The total in the scheme's own Marks column, when it gives one. */
  total: number | null;
  text: string;
}

export interface MarkSchemeResult {
  entries: MarkSchemeEntry[];
  issues: SegmentIssue[];
}
