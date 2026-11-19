// One of Sylvie's cards as the blocks of a typed note, for "Keep as note" and "Add to my note" (Stage 4). Her Markdown is read by the same
// safe parser her cards use (`parseRichText`), and each block becomes a BlockNote block in JSON: paragraphs, headings, lists, checklists,
// quotes, code and tables with their bold, italic, code and links. BlockNote itself writes them into the note when its editor opens (only
// BlockNote writes BlockNote), exactly as a typed template's blocks are. Nothing here writes a document.
//
// What a note has no block for is kept as words: maths read into plain text the way the tablet reads it (`readMath`: 2i, θ; what it
// cannot read stays as written), a callout as a quote that starts with its kind, a
// chart as a table of its numbers, flashcards, a quiz and worked steps as lists, a graph as its formulas, and a drawing as a line naming it
// with any labels it had. The result is
// bounded, so a long card cannot make an oversized note record.
import { readMath } from "../rich-text/math";
import { parseInline, parseRichText, type Block, type Span } from "../rich-text/parse";
import type { Payload } from "../rich-text/payloads";
import type { SvgChild } from "../rich-text/svg-sanitize";

type Styles = { bold?: true; italic?: true; code?: true };
export type NoteText = { type: "text"; text: string; styles: Styles };
export type NoteInline = NoteText | { type: "link"; href: string; content: NoteText[] };
export type NoteBlock =
  | { type: "paragraph" | "quote"; content: NoteInline[] }
  | { type: "heading"; props: { level: 1 | 2 | 3 }; content: NoteInline[] }
  | { type: "bulletListItem" | "numberedListItem"; content: NoteInline[] }
  | { type: "checkListItem"; props: { checked: boolean }; content: NoteInline[] }
  | { type: "codeBlock"; props: { language: string }; content: NoteInline[] }
  | { type: "table"; content: { type: "tableContent"; rows: { cells: NoteInline[][] }[] } };

export const NOTE_BLOCK_LIMITS = { blocks: 240, bytes: 32_000, cell: 400 } as const;

const text = (words: string, styles: Styles = {}): NoteText => ({ type: "text", text: words, styles });
function inline(spans: readonly Span[]): NoteInline[] {
  return spans.flatMap((span): NoteInline[] => {
    if (!span.text) return [];
    if (span.kind === "bold") return [text(span.text, { bold: true })];
    if (span.kind === "italic") return [text(span.text, { italic: true })];
    if (span.kind === "code") return [text(span.text, { code: true })];
    if (span.kind === "math") return [text(readMath(span.text))];
    if (span.kind === "link") return [{ type: "link", href: span.href, content: [text(span.text)] }];
    return [text(span.text)];
  });
}
const words = (source: string) => inline(parseInline(source));
const paragraph = (content: NoteInline[]): NoteBlock => ({ type: "paragraph", content });

function svgWords(children: readonly SvgChild[]): string[] {
  return children.flatMap((child) => ("text" in child ? [child.text.trim()].filter(Boolean) : svgWords(child.children)));
}

function payloadBlocks(payload: Payload): NoteBlock[] {
  if (payload.kind === "chart") {
    const { chart } = payload;
    const header = [[text("")], ...chart.series.map((series) => [text(series.name, { bold: true })])];
    const rows = chart.labels.map((label, index) => ({ cells: [[text(label)], ...chart.series.map((series) => [text(String(series.values[index] ?? ""))])] }));
    return [...(chart.title ? [paragraph([text(chart.title, { bold: true })])] : []), { type: "table", content: { type: "tableContent", rows: [{ cells: header }, ...rows] } }];
  }
  if (payload.kind === "flashcards") return payload.cards.map((card) => ({ type: "bulletListItem", content: [text(card.front, { bold: true }), text(` — ${card.back}`)] }));
  if (payload.kind === "quiz") {
    return payload.questions.map((question) => {
      const answer = question.choices ? question.choices[question.answer] ?? "" : question.answer;
      const choices = question.choices ? ` (${question.choices.join("; ")})` : "";
      return { type: "numberedListItem", content: [...words(question.question), text(choices), text(` Answer: ${answer}`, { italic: true }), ...(question.explain ? [text(` ${question.explain}`)] : [])] };
    });
  }
  if (payload.kind === "steps") {
    const { steps } = payload;
    return [
      ...(steps.title ? [paragraph([text(steps.title, { bold: true })])] : []),
      ...steps.steps.map((step): NoteBlock => ({ type: "numberedListItem", content: [...(step.title ? [text(`${step.title}: `, { bold: true })] : []), ...words(step.body)] })),
      ...(steps.answer ? [paragraph([text("Answer: ", { bold: true }), ...words(steps.answer)])] : []),
    ];
  }
  if (payload.kind === "plot") {
    // A graph is not copied either: its formulas and points are, as words.
    const { plot } = payload;
    const graphs = plot.functions.map((graph) => `${graph.label ? `${graph.label}: ` : ""}y = ${graph.expr}`);
    const points = plot.points.map((point) => `${point.label ? `${point.label} ` : ""}(${point.x}, ${point.y})`);
    return [paragraph([text(plot.title ?? "Graph from Sylvie", { italic: true }), text(`: ${[...graphs, ...points].join("; ")}`)])];
  }
  // A drawing is not copied into the note: its labels are, so the note still says what it showed.
  const labels = svgWords(payload.svg.children);
  return [paragraph([text("Drawing from Sylvie", { italic: true }), ...(labels.length ? [text(`: ${labels.join(", ")}`)] : [])])];
}

function convert(block: Block): NoteBlock[] {
  switch (block.kind) {
    case "paragraph": return [paragraph(inline(block.spans))];
    case "heading": return [{ type: "heading", props: { level: block.level }, content: inline(block.spans) }];
    case "list": return block.items.map((spans) => ({ type: block.ordered ? "numberedListItem" : "bulletListItem", content: inline(spans) }));
    case "checklist": return block.items.map((item) => ({ type: "checkListItem", props: { checked: item.checked }, content: inline(item.spans) }));
    case "code": return [{ type: "codeBlock", props: { language: block.language || "text" }, content: [text(block.text)] }];
    case "math": return [paragraph([text(readMath(block.text))])];
    case "quote": return [{ type: "quote", content: inline(block.spans) }];
    case "table": return [{ type: "table", content: { type: "tableContent", rows: [{ cells: block.header.map((cell) => inline(cell).map((part) => (part.type === "text" ? { ...part, styles: { ...part.styles, bold: true as const } } : part))) }, ...block.rows.map((row) => ({ cells: row.map(inline) }))] } }];
    case "callout": {
      const kind = block.tone === "tip" ? "Tip" : block.tone === "warning" ? "Warning" : "Note";
      const title = inline(block.title);
      return [{ type: "quote", content: [text(`${kind}${title.length ? ": " : ""}`, { bold: true }), ...title] }, ...block.blocks.flatMap(convert)];
    }
    case "payload": return payloadBlocks(block.payload);
    default: return [];
  }
}

const plainLine = (text: string) => text.replace(/^\s*(?:[-+]|\d+\.)\s+/gm, "").replace(/[*_`#>$\\]+/g, "").replace(/[[\]()|]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
/**
 * Whether a note's text (its library text, the start of the note) already holds a card's words: its first line of at least a few words. Used
 * so a card added before a restart is not offered again. A card too short to tell is never taken as added.
 */
export function alreadyInNote(markdown: string, noteText: string): boolean {
  const first = markdown.split("\n").map(plainLine).find((line) => line.length >= 12);
  return !!first && plainLine(noteText).includes(first);
}

/** A card's Markdown as note blocks, with its title first as a heading when it has one. Never empty: a card with no words gets its title. */
export function cardToNoteBlocks(markdown: string, title?: string | null): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  if (title?.trim()) blocks.push({ type: "heading", props: { level: 2 }, content: words(title.trim()) });
  for (const block of parseRichText(markdown)) blocks.push(...convert(block));
  const kept: NoteBlock[] = [];
  let bytes = 2;
  for (const block of blocks) {
    const size = JSON.stringify(block).length + 1;
    if (kept.length >= NOTE_BLOCK_LIMITS.blocks || bytes + size > NOTE_BLOCK_LIMITS.bytes) { kept.push(paragraph([text("The rest of this card was too long to keep here.", { italic: true })])); break; }
    kept.push(block);
    bytes += size;
  }
  return kept.length ? kept : [paragraph([text(title?.trim() || "From Sylvie")])];
}
