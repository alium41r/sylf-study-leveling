// Finds each question's rows in a Cambridge mark scheme: a table headed Question | Answer | Marks | Guidance, with the
// question label ("3(b)(ii)") in the first column and a row that gives the part's total in the Marks column. A row block runs
// from its label to the next label, across page breaks (where the header repeats). Layout-only, like the question finder.
import { documentLines } from "./lines";
import type { Line, MarkSchemeEntry, MarkSchemeResult, PageText, Region, SegmentIssue, SegmentedQuestion } from "./types";

const LABEL = /^(\d{1,2})((?:\([a-p]\))?(?:\([ivx]{1,4}\))?)$/;
const PAD = 4;
/** How far above a label a line can start and still belong to the label's row (a raised superscript or numerator). */
const CARRY = 6;

interface Columns {
  labelRight: number;
  /** Centre of the Marks column, found from the mark codes written in it. */
  marksCenter: number;
  left: number;
  right: number;
}

/** Mark codes as Cambridge writes them in the Marks column: B1, M1, A1, DM1, "M1 A1", "B2, 1, 0". */
const CODE = /^\(?(?:D?[BMA][1-9]|SC[1-9]?)(?:[\s,]+(?:D?[BMA][1-9]|\d))*\)?$/;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export function segmentMarkScheme(pages: PageText[]): MarkSchemeResult {
  const { lines, bands } = documentLines(pages);
  const isHeader = (l: Line) => /^Question\b/.test(l.text) && /\bAnswers?\b/.test(l.text);
  const columnsByPage = new Map<number, Columns>();
  for (const line of lines) {
    if (!isHeader(line) || columnsByPage.has(line.page)) continue;
    const find = (word: RegExp) => line.items.find((i) => word.test(i.str.trim()));
    const question = find(/^Question$/) ?? line.items[0];
    const marks = find(/^Marks?$/);
    const pageWidth = pages[line.page - 1].width;
    const labelRight = question.x + question.width + 6;
    // Headings are centred over their columns, so the codes themselves locate the Marks column more reliably.
    const codes = lines.filter((l) => l.page === line.page).flatMap((l) => l.items).filter((i) => i.x > labelRight && CODE.test(i.str.trim()));
    const marksCenter = codes.length >= 2 ? median(codes.map((i) => i.x + i.width / 2)) : marks ? marks.x + marks.width / 2 : 0.65 * pageWidth;
    columnsByPage.set(line.page, { labelRight, marksCenter, left: Math.max(0, question.x - 8), right: pageWidth - Math.max(0, question.x - 8) });
  }

  const entries: MarkSchemeEntry[] = [];
  const issues: SegmentIssue[] = [];
  let current: { entry: MarkSchemeEntry; from: Line; lines: Line[] } | null = null;
  let lastColumns: Columns | null = null;
  // Each line's columns, so a block's total can be read once its lines are final.
  const columnsOf = new Map<Line, Columns>();
  const close = (stop: Line | null) => {
    if (!current) return;
    // A total row has a lone number centred in the Marks column and nothing in the Answer column (guidance may share the
    // row). The last such row in a block is its total.
    for (const line of current.lines) {
      const columns = columnsOf.get(line);
      if (!columns || line === current.from || isHeader(line)) continue;
      const total = line.items.find((i) => /^\d{1,2}$/.test(i.str.trim()) && Math.abs(i.x + i.width / 2 - columns.marksCenter) <= 12);
      const answer = line.items.filter((i) => i.x >= columns.labelRight && i.x + i.width < columns.marksCenter - 25).map((i) => i.str).join(" ").trim();
      const totalRow = !answer || /^(?:Available marks|Total(?: marks)?)$/i.test(answer);
      if (total && totalRow && Number(total.str.trim()) > 0) current.entry.total = Number(total.str.trim());
    }
    current.entry.regions = blockRegions(current.lines, stop, bands, lastColumns!);
    current.entry.text = current.lines.map((l) => l.text).join("\n");
    entries.push(current.entry);
    current = null;
  };

  for (const line of lines) {
    const columns: Columns | null = columnsByPage.get(line.page) ?? lastColumns;
    if (!columns) continue;
    lastColumns = columns;
    columnsOf.set(line, columns);
    if (isHeader(line)) {
      if (current) current.lines.push(line);
      continue;
    }
    // A missing bracket in the scheme's own label ("3(b(iii)") is read as the label it means.
    const labelText = line.items.filter((i) => i.x < columns.labelRight).map((i) => i.str).join("").replace(/\s+/g, "").replace(/^(\d{1,2}\([a-p])\(/, "$1)(");
    const label = LABEL.exec(labelText);
    if (label) {
      // A row's superscripts and fraction numerators sit a little above its label, so the page's text can give them first:
      // they open the new row, not end the last one (or the last block runs on into the next table's heading).
      const carried: Line[] = [];
      while (current && current.lines.length > 1) {
        const last = current.lines[current.lines.length - 1];
        if (last.page !== line.page || isHeader(last) || last.top < line.top - CARRY) break;
        carried.unshift(current.lines.pop()!);
      }
      close(carried.reduce((first, l) => (l.top < first.top ? l : first), line));
      current = { entry: { label: labelText, regions: [], total: null, text: "" }, from: line, lines: [...carried, line] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  close(null);
  if (!entries.length) issues.push({ code: "no-questions", message: "No mark scheme rows found." });
  return { entries, issues };
}

/** One rectangle per page the block touches, from its label to the next label, leaving out repeated headers' own rows. */
function blockRegions(blockLines: Line[], stop: Line | null, bands: { top: number; bottom: number }[], columns: Columns): Region[] {
  const byPage = new Map<number, Line[]>();
  for (const line of blockLines) byPage.set(line.page, [...(byPage.get(line.page) ?? []), line]);
  const regions: Region[] = [];
  for (const [page, own] of byPage) {
    const band = bands[page - 1];
    // Some schemes set their heading over several lines ("Partial" above "Question Answer Guidance", "Marks" below): the
    // loose words are part of the heading, not rows of the answer.
    const isHeader = (l: Line) => (/^Question\b/.test(l.text) && /\bAnswer\b/.test(l.text)) || /^(?:Partial(?:\s+Marks)?|Marks)$/i.test(l.text.trim());
    const content = own.filter((l) => !isHeader(l));
    if (!content.length) continue;
    const contentTop = Math.min(...content.map((l) => l.top));
    const contentBottom = Math.max(...content.map((l) => l.bottom));
    // A heading above the block's rows is the table's repeated heading (start below it). A heading below them opens a new
    // table further down the same page: the block ends with its own rows, never at that heading.
    const headingAbove = own.filter((l) => isHeader(l) && l.bottom <= contentTop + 1);
    const headingsBelow = own.filter((l) => isHeader(l) && l.bottom > contentTop + 1);
    const y0 = Math.max(band.top, (headingAbove.length ? Math.max(...headingAbove.map((l) => l.bottom)) + 2 : contentTop) - PAD);
    const sameStop = stop && stop.page === page && !headingsBelow.length;
    let y1 = sameStop ? stop.top - PAD - 2 : Math.min(band.bottom, contentBottom + 10);
    // Never past a new table's heading: any row found after it belongs to that table.
    if (headingsBelow.length) y1 = Math.min(y1, Math.min(...headingsBelow.map((l) => l.top)) - PAD);
    if (y1 - y0 > 6) regions.push({ page, x: columns.left, y: Math.round(y0 * 10) / 10, width: Math.round((columns.right - columns.left) * 10) / 10, height: Math.round((y1 - y0) * 10) / 10 });
  }
  return regions.sort((a, b) => a.page - b.page);
}

/**
 * Attaches mark-scheme regions to each part (or to a question without parts) by label. A scheme that marks a question as one
 * block covers every part. Disagreements between the two documents become issues, never silent guesses.
 */
export function pairMarkScheme(questions: SegmentedQuestion[], scheme: MarkSchemeEntry[]): { schemes: Map<string, MarkSchemeEntry[]>; issues: SegmentIssue[] } {
  const byLabel = new Map(scheme.map((e) => [e.label, e]));
  const schemes = new Map<string, MarkSchemeEntry[]>();
  const issues: SegmentIssue[] = [];
  for (const q of questions) {
    const units = q.parts.length ? q.parts : [q];
    for (const unit of units) {
      const own = byLabel.get(unit.label);
      const deeper = scheme.filter((e) => e.label.startsWith(unit.label) && e.label !== unit.label);
      const whole = byLabel.get(q.label);
      const found = own ? [own] : deeper.length ? deeper : whole ? [whole] : [];
      if (!found.length) {
        issues.push({ code: "mark-scheme-missing", message: `No mark scheme rows for ${unit.label}.` });
        continue;
      }
      schemes.set(unit.label, found);
      // Totals are only comparable when the scheme marks this unit on its own rows.
      const ownRows = own ? [own] : deeper;
      if (ownRows.length && ownRows.every((e) => e.total !== null)) {
        const sum = ownRows.reduce((a, e) => a + (e.total ?? 0), 0);
        // Some schemes give one total for the whole question, under its last part.
        const wholeQuestionTotal = unit === units[units.length - 1] && units.length > 1 && sum === q.marks;
        if (sum !== unit.marks && !wholeQuestionTotal) issues.push({ code: "mark-scheme-total", message: `${unit.label}: the paper gives ${unit.marks} marks, the scheme ${sum}.` });
      }
    }
  }
  // The scheme numbers every question independently, so a question it marks that the paper lacks means the paper lost count.
  const numbers = new Set(questions.map((q) => q.number));
  const missing = [...new Set(scheme.map((e) => Number(LABEL.exec(e.label)?.[1])))].filter((n) => n && !numbers.has(n));
  if (missing.length) issues.push({ code: "numbering", message: `The mark scheme marks question${missing.length > 1 ? "s" : ""} ${missing.join(", ")}, which the paper finder did not find.` });
  return { schemes, issues };
}
