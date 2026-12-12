// Finds the questions in a structured exam paper: numbered questions in the left margin, lettered parts, roman sub-parts and
// a [n] mark bracket at the right edge, which is how Cambridge sets every structured paper. It reads reading order and
// position only, never fonts (they change from file to file) and never subject content, so any subject with this style
// uses it unchanged.
import { documentLines, type ContentBand } from "./lines";
import type { Line, PageText, QuestionPaperResult, Region, SegmentIssue, SegmentedPart, SegmentedQuestion } from "./types";

const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
const LETTERS = "abcdefghijklmnop";
// Never glued to a name: "Mix[4]" ending a trace table's heading is an array element.
const MARK = /(?<![A-Za-z0-9_])\[(\d{1,2})\]\s*$/;
/** A row of array indexes heading a table ("[1] [2] [3] [4]"), which ends like a mark bracket but is not one. */
const INDEX_ROW = /\[\d{1,2}\]\s+\[\d{1,2}\]\s*$/;
/** Lines that close the paper's question content: blank pages, the lined page at the back, the copyright notice. */
const END = /^BLANK PAGE$|Additional Page|If you use the following lined page|Permission to reproduce items|is part of Cambridge University Press|Cambridge Assessment International Education is part of/i;
/** The cover's instructions, before any question. */
const COVER = /READ THESE INSTRUCTIONS FIRST|You must answer on the question paper|This document (?:has|consists of) \d+/i;
/** The cover's heading is in capitals; a table row ending in the word "instructions" is not a cover. */
const COVER_HEADING = /^INSTRUCTIONS$/;
/** Padding above a label, so the crop holds the whole line. */
const PAD = 6;

interface Start {
  level: 0 | 1 | 2;
  label: string;
  line: number;
}

export interface QuestionPaperOptions {
  /** The paper's total marks, to check against. */
  expectedTotal?: number;
}

export function segmentQuestionPaper(pages: PageText[], options: QuestionPaperOptions = {}): QuestionPaperResult {
  const { lines, bands } = documentLines(pages);
  const issues: SegmentIssue[] = [];
  const coverPages = new Set(lines.filter((l) => COVER.test(l.text) || COVER_HEADING.test(l.text)).map((l) => l.page));
  const blank = new Set<number>();
  pages.forEach((_, i) => {
    const own = lines.filter((l) => l.page === i + 1);
    // "Question 8(d) starts on page 18." under BLANK PAGE is a pointer, not content.
    if (!own.length || own.every((l) => /BLANK PAGE|^Question \S+ (?:starts|continues) on (?:page \d+|the next page)\.?$/i.test(l.text))) blank.add(i + 1);
  });
  const body = lines.filter((l) => !coverPages.has(l.page) && !blank.has(l.page));

  // The question column is the leftmost place "1" starts a line (a matrix row or a table can also start with 1, but always
  // further in); everything else in the paper is indented from it.
  const ones = body.filter((l) => /^1(?=\s|\(|$)/.test(l.text));
  if (!ones.length) return { questions: [], totalMarks: 0, issues: [{ code: "no-questions", message: "No question 1 found." }] };
  const questionX = Math.min(...ones.map((l) => l.x));
  const first = ones.find((l) => l.x - questionX <= 4)!;
  const width = pages[first.page - 1].width;

  const starts: Start[] = [];
  const marksAt = new Map<number, number>();
  const ends: number[] = [];
  let question = 0;
  let part = "";
  let sub = -1;
  body.forEach((line, index) => {
    if (END.test(line.text)) ends.push(index);
    let text = line.text;
    const numberMatch = /^(\d{1,2})(?=\s|\(|$)/.exec(text);
    if (numberMatch && Math.abs(line.x - questionX) <= 4 && Number(numberMatch[1]) === question + 1) {
      question += 1;
      part = "";
      sub = -1;
      starts.push({ level: 0, label: String(question), line: index });
      text = text.slice(numberMatch[0].length).trim();
    }
    if (question > 0 && line.x < questionX + 0.25 * width) {
      const partMatch = /^\(([a-p])\)/.exec(text);
      const expectedPart = LETTERS[part ? LETTERS.indexOf(part) + 1 : 0];
      // "(i)" is a sub-part unless the question has reached part (h) with no sub-parts open.
      const isPart = partMatch && partMatch[1] === expectedPart && !(partMatch[1] === "i" && (sub >= 0 || part === ""));
      if (isPart && partMatch) {
        part = partMatch[1];
        sub = -1;
        starts.push({ level: 1, label: `${question}(${part})`, line: index });
        text = text.slice(partMatch[0].length).trim();
      }
      const subMatch = /^\(([ivx]{1,4})\)/.exec(text);
      if (subMatch && subMatch[1] === ROMAN[sub + 1]) {
        sub += 1;
        starts.push({ level: 2, label: `${question}${part ? `(${part})` : ""}(${subMatch[1]})`, line: index });
      }
    }
    const mark = INDEX_ROW.test(line.text) ? null : MARK.exec(line.text);
    const last = line.items[line.items.length - 1];
    if (mark && question > 0 && last.x + last.width > 0.75 * width) marksAt.set(index, Number(mark[1]));
  });

  // Text after one part's answer lines and before the next part's label ("The random variable Y is given by…") leads into
  // the next part, so the next part starts there. Only done where answer lines are printed as dots, which marks the edge.
  const dotted = (l: Line) => /^[.…\s]{8,}$/.test(l.text);
  starts.forEach((start, i) => {
    if (start.level === 0 || i === 0) return;
    const floor = starts[i - 1].line;
    let k = start.line - 1;
    while (k > floor && !dotted(body[k]) && !marksAt.has(k)) k -= 1;
    if (k > floor && dotted(body[k]) && k + 1 < start.line) start.line = k + 1;
  });

  // A paper with a numbered line in the question column after the last question found has lost track somewhere.
  const stray = body.find((l, i) => i > (starts.at(-1)?.line ?? 0) && Math.abs(l.x - questionX) <= 4 && /^\d{1,2}(?=\s|\(|$)/.test(l.text) && !ends.some((e) => e < i) && Number(/^\d+/.exec(l.text)![0]) > question);
  if (stray) issues.push({ code: "numbering", message: `Stopped after question ${question}; found "${stray.text.slice(0, 40)}" on page ${stray.page}.` });

  const left = Math.max(0, questionX - 8);
  const region = (from: number, to: number): Region[] => span(body, bands, pages, blank, from, to, left);
  const endOf = (startIndex: number, level: number): number => {
    const start = starts[startIndex];
    const next = starts.slice(startIndex + 1).find((s) => s.level <= level);
    const stop = ends.find((e) => e > start.line);
    const candidates = [next?.line, stop].filter((v): v is number => v !== undefined);
    return candidates.length ? Math.min(...candidates) : body.length;
  };
  const marksIn = (from: number, to: number) => [...marksAt].filter(([i]) => i >= from && i < to).reduce((sum, [, m]) => sum + m, 0);
  // Answer lines are rows of dots; they are working space, not text.
  const textIn = (from: number, to: number) => body.slice(from, to).map((l) => l.text.replace(/[.…]{6,}/g, "").trim()).filter(Boolean).join("\n");

  const questions: SegmentedQuestion[] = [];
  starts.forEach((start, i) => {
    if (start.level !== 0) return;
    const end = endOf(i, 0);
    const children = starts.map((s, k) => ({ s, k })).filter(({ s, k }) => k > i && s.level > 0 && s.line < end && starts.slice(i + 1, k).every((x) => x.level > 0));
    const firstChild = children[0]?.s.line ?? end;
    const stem = region(start.line, firstChild);
    const parts: SegmentedPart[] = [];
    children.forEach(({ s, k }) => {
      const next = starts[k + 1];
      const isLeaf = !next || next.level <= s.level || next.line >= end;
      if (!isLeaf) return;
      const leafEnd = Math.min(next && next.line < end ? next.line : end, end);
      const context = [...stem];
      if (s.level === 2) {
        const parent = [...children].reverse().find(({ s: p, k: pk }) => pk < k && p.level === 1);
        if (parent) {
          const firstSub = children.find(({ s: c, k: ck }) => ck > parent.k && c.level === 2);
          if (firstSub) context.push(...region(parent.s.line, firstSub.s.line));
        }
      }
      parts.push({ label: s.label, marks: marksIn(s.line, leafEnd), regions: region(s.line, leafEnd), context, text: textIn(s.line, leafEnd) });
    });
    const marks = marksIn(start.line, end);
    questions.push({ number: Number(start.label), label: start.label, marks, regions: region(start.line, end), text: textIn(start.line, end), parts });
  });

  for (const q of questions) {
    if (!q.marks) issues.push({ code: "missing-marks", message: `Question ${q.label} has no mark brackets.` });
    for (const p of q.parts) if (!p.marks) issues.push({ code: "missing-marks", message: `Part ${p.label} has no mark bracket.` });
  }
  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);
  if (!questions.length) issues.push({ code: "no-questions", message: "No questions found." });
  if (options.expectedTotal !== undefined && totalMarks !== options.expectedTotal) issues.push({ code: "total-mismatch", message: `Marks add up to ${totalMarks}, not ${options.expectedTotal}.` });
  return { questions, totalMarks, issues };
}

/** The rectangles from one line's top to another's, across pages, skipping blank pages and staying inside each content band. */
function span(lines: Line[], bands: ContentBand[], pages: PageText[], blank: Set<number>, from: number, to: number, left: number): Region[] {
  if (from >= to) return [];
  const start = lines[from];
  const stop = lines[to];
  const startTop = start.top - PAD;
  const lastPage = stop ? stop.page : lines[lines.length - 1].page;
  const regions: Region[] = [];
  for (let page = start.page; page <= lastPage; page++) {
    if (blank.has(page)) continue;
    const band = bands[page - 1];
    const width = pages[page - 1].width;
    const y0 = page === start.page ? Math.max(band.top, startTop) : band.top;
    const y1 = stop && page === stop.page ? Math.min(band.bottom, stop.top - PAD) : band.bottom;
    // A page the unit only brushes (no line of it between y0 and y1) adds nothing.
    const holds = lines.slice(from, to < 0 ? undefined : to).some((l) => l.page === page && l.top >= y0 - 1 && l.bottom <= y1 + PAD);
    if (y1 - y0 > (page === start.page ? 8 : 20) && holds) regions.push({ page, x: left, y: round(y0), width: round(width - 2 * left), height: round(y1 - y0) });
  }
  return regions;
}

const round = (n: number) => Math.round(n * 10) / 10;
