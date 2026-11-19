// Sylvie's Markdown, as data. Model output is untrusted, so this is a small parser that produces blocks and spans and nothing else: no HTML passes
// through, links keep only http(s) targets, and what the renderer draws is always text. Maths (`$...$`, `$$...$$`) is marked so a renderer that can
// typeset it may, and one that cannot shows the source as code. Unknown syntax stays as plain text.
// Checklists (`- [ ]`, `- [x]`) and callouts (`> [!tip]`, `> [!warning]`, `> [!note]`) are read too, and fenced ```svg, ```chart, ```flashcards and ```quiz
// payloads become structured blocks only after `parsePayload` has checked them; anything it refuses is shown as code.
import { isPayloadKind, parsePayload, type Payload, type PayloadKind } from "./payloads";

export type Span =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "italic"; text: string }
  | { kind: "code"; text: string }
  | { kind: "math"; text: string }
  | { kind: "link"; text: string; href: string };
export type Block =
  | { kind: "paragraph"; spans: Span[] }
  | { kind: "heading"; level: 1 | 2 | 3; spans: Span[] }
  | { kind: "list"; ordered: boolean; items: Span[][] }
  | { kind: "code"; text: string; language: string }
  | { kind: "math"; text: string }
  | { kind: "quote"; spans: Span[] }
  | { kind: "table"; header: Span[][]; rows: Span[][][] }
  | { kind: "checklist"; items: { checked: boolean; spans: Span[] }[] }
  | { kind: "callout"; tone: CalloutTone; title: Span[]; blocks: Block[] }
  | { kind: "payload"; payload: Payload }
  /** A divider (`---` on a line of its own), which she writes between items. */
  | { kind: "rule" }
  /** A payload fence still being written. Shown as a quiet placeholder rather than half a drawing or half the JSON. */
  | { kind: "pending"; payload: PayloadKind };
export type CalloutTone = "tip" | "warning" | "note";
export interface RichTextOptions {
  /** True while the text is still arriving. An unclosed payload fence then waits as `pending`; in finished text it is read as it stands. */
  live?: boolean;
}

export const safeHref = (href: string) => (/^https?:\/\/[^\s]+$/i.test(href.trim()) ? href.trim() : null);

// A web address written out bare (`https://…`, or in angle brackets) is a link too: she often writes one that way, and it was drawn as plain
// words that could not be pressed (Stage 5 and Stage 6 live runs). The sentence's own punctuation after it is not part of the address.
/** A bare address as written in a sentence, without the full stop, comma or closing bracket that follows it. */
function bareAddress(token: string): string {
  let url = token.startsWith("<") ? token.slice(1, -1) : token;
  for (;;) {
    const end = url.at(-1) ?? "";
    const unpaired = (open: string, close: string) => end === close && url.split(close).length > url.split(open).length;
    if (/[.,;:!?*_~'"]/.test(end) || unpaired("(", ")") || unpaired("[", "]") || unpaired("{", "}")) url = url.slice(0, -1);
    else return url;
  }
}

// Inline maths is `$…$` (Pandoc's rule: no space just inside either dollar, and no digit right after the closing one, so "$5 and $10" stays money),
// `\\(…\\)` or `$$…$$` written inside a line. `\\$` is a literal dollar.
const INLINE = /(\\\$)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*|(?<![\p{L}\p{N}_\\])_(?=\S)[^_\n]*?[^\s_\\]_(?![\p{L}\p{N}_]))|(`[^`\n]+`)|(\$\$[^$\n]+?\$\$)|(\\\([^\n]+?\\\))|(\$(?=[^\s$])[^$\n]*?[^\s$\\]\$(?!\d)|\$[^\s$\\]\$(?!\d))|(\[[^\]\n]+\]\([^)\s]+\))|(<https?:\/\/[^\s<>]+>|https?:\/\/[^\s<>"'`]+)/gu;
/** Bold or italic text keeps the maths, code and links inside them: `**Check at $x=0$.**` is bold words around a formula. Italic is `*words*`
 * or `_words_` (her notes are written that way: "_Stopped before I finished._" showed its underscores before Stage 6); an underscore inside a
 * word (`snake_case`, `x_1`) is never italic. */
function styled(kind: "bold" | "italic", inner: string): Span[] {
  if (!/[$`\\[]|https?:\/\//.test(inner)) return [{ kind, text: inner }];
  return parseInline(inner).map((span) => (span.kind === "text" ? { kind, text: span.text } : span));
}

export function parseInline(source: string): Span[] {
  const spans: Span[] = [];
  let last = 0;
  const text = (value: string) => { const previous = spans[spans.length - 1]; if (previous?.kind === "text") previous.text += value; else spans.push({ kind: "text", text: value }); };
  for (const match of source.matchAll(INLINE)) {
    const at = match.index ?? 0;
    if (at > last) text(source.slice(last, at));
    const token = match[0];
    if (match[1]) text("$");
    else if (match[2]) spans.push(...styled("bold", token.slice(2, -2)));
    else if (match[3]) spans.push(...styled("italic", token.slice(1, -1)));
    else if (match[4]) spans.push({ kind: "code", text: token.slice(1, -1) });
    else if (match[5]) spans.push({ kind: "math", text: token.slice(2, -2).trim() });
    else if (match[6]) spans.push({ kind: "math", text: token.slice(2, -2).trim() });
    else if (match[7]) spans.push({ kind: "math", text: token.slice(1, -1) });
    else if (match[9]) {
      const url = bareAddress(token);
      const href = safeHref(url);
      if (!href) { text(token); last = at + token.length; continue; }
      spans.push({ kind: "link", text: url, href });
      // What followed the address in the sentence (a full stop, a closing bracket) is read on as words.
      last = token.startsWith("<") ? at + token.length : at + url.length;
      continue;
    } else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      const href = link ? safeHref(link[2]!) : null;
      if (href && link) spans.push({ kind: "link", text: link[1]!, href });
      else text(link ? link[1]! : token);
    }
    last = at + token.length;
  }
  if (last < source.length) text(source.slice(last));
  return spans;
}

const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
const isRule = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

const ENVIRONMENTS = "equation|align|aligned|alignat|gather|gathered|multline|split|cases|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|array";
/**
 * Display maths starting at `lines[start]`: `$$` or `\\[` on their own lines, either one wrapping its formula on a single line, a formula that opens on the
 * first line and closes on a later one, or a bare `\\begin{aligned}`-style environment. Returns the formula and the last line it used, or null.
 */
function readDisplayMath(lines: string[], start: number): { text: string; end: number } | null {
  const line = lines[start]!.trim();
  const pairs: [string, string][] = [["$$", "$$"], ["\\[", "\\]"]];
  for (const [open, close] of pairs) {
    if (!line.startsWith(open)) continue;
    const first = line.slice(open.length);
    if (first.trimEnd().endsWith(close) && first.trim().length >= close.length && first.trim() !== "") return { text: first.trimEnd().slice(0, -close.length).trim(), end: start };
    const body = first.trim() ? [first] : [];
    let at = start + 1;
    for (; at < lines.length; at++) {
      const next = lines[at]!.trimEnd();
      if (next.trim() === close) break;
      if (next.endsWith(close)) { body.push(next.slice(0, -close.length)); break; }
      body.push(lines[at]!);
    }
    return { text: body.join("\n").trim(), end: Math.min(at, lines.length - 1) };
  }
  const environment = new RegExp(`^\\\\begin\\{(${ENVIRONMENTS})(\\*?)\\}`).exec(line);
  if (!environment) return null;
  const closing = `\\end{${environment[1]}${environment[2]}}`;
  const body: string[] = [];
  let at = start;
  for (; at < lines.length; at++) { body.push(lines[at]!); if (lines[at]!.includes(closing)) break; }
  return { text: body.join("\n").trim(), end: Math.min(at, lines.length - 1) };
}

const CALLOUT = /^>\s?\[!([A-Za-z]{1,16})\]\s*(.*)$/;
const CALLOUT_TONES: Record<string, CalloutTone> = { tip: "tip", hint: "tip", success: "tip", warning: "warning", caution: "warning", danger: "warning", important: "warning" };
/** Callouts inside callouts are read this deep; below it, `[!tip]` is just a quote. */
const CALLOUT_DEPTH = 2;
const CHECKBOX = /^\[( |x|X)\](?:\s+(.*))?$/;

export function parseRichText(source: string, options: RichTextOptions = {}, depth = 0): Block[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  // A paragraph that is only the characters of escapes ("\\n\\n", which a model sometimes writes for a line break) is not words, and is
  // left out (Stage 6 live run: a reply stored before the server trimmed them opened with it).
  const flush = () => { if (paragraph.length) { const words = paragraph.join(" "); if (!/^(?:\s|\\[nrt])*$/.test(words)) blocks.push({ kind: "paragraph", spans: parseInline(words) }); paragraph = []; } };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      flush();
      const body: string[] = [];
      for (index++; index < lines.length && !/^```\s*$/.test(lines[index]!); index++) body.push(lines[index]!);
      const closed = index < lines.length;
      const language = (fence[1] ?? "").toLowerCase();
      if (isPayloadKind(language)) {
        if (!closed && options.live) { blocks.push({ kind: "pending", payload: language }); continue; }
        const payload = parsePayload(language, body.join("\n"));
        if (payload) { blocks.push({ kind: "payload", payload }); continue; }
      }
      blocks.push({ kind: "code", text: body.join("\n"), language: fence[1] ?? "" });
      continue;
    }
    const display = readDisplayMath(lines, index);
    if (display) {
      flush();
      blocks.push({ kind: "math", text: display.text });
      index = display.end;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) { flush(); blocks.push({ kind: "heading", level: Math.min(3, heading[1]!.length) as 1 | 2 | 3, spans: parseInline(heading[2]!.trim()) }); continue; }
    if (line.includes("|") && index + 1 < lines.length && isRule(lines[index + 1]!) && cells(line).length > 1) {
      flush();
      const header = cells(line).map(parseInline);
      const rows: Span[][][] = [];
      for (index += 2; index < lines.length && lines[index]!.includes("|") && lines[index]!.trim() !== ""; index++) rows.push(cells(lines[index]!).map(parseInline));
      index--;
      blocks.push({ kind: "table", header, rows });
      continue;
    }
    // A divider: three or more dashes, stars or underscores alone on a line. Before Stage 6 it showed as "---" (live run).
    if (/^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(line)) { flush(); blocks.push({ kind: "rule" }); continue; }
    const bullet = /^\s*(?:[-*•])\s+(.+)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.+)$/.exec(line);
    if (bullet && CHECKBOX.test(bullet[1]!.trim())) {
      flush();
      const items: { checked: boolean; spans: Span[] }[] = [];
      for (; index < lines.length; index++) {
        const item = /^\s*(?:[-*•])\s+(.+)$/.exec(lines[index]!);
        if (!item) break;
        const box = CHECKBOX.exec(item[1]!.trim());
        items.push(box ? { checked: box[1] !== " ", spans: parseInline(box[2] ?? "") } : { checked: false, spans: parseInline(item[1]!) });
      }
      index--;
      blocks.push({ kind: "checklist", items });
      continue;
    }
    if (bullet || numbered) {
      flush();
      const ordered = !!numbered;
      const items: Span[][] = [];
      for (; index < lines.length; index++) {
        const match = (ordered ? /^\s*\d+[.)]\s+(.+)$/ : /^\s*(?:[-*•])\s+(.+)$/).exec(lines[index]!);
        if (!match) break;
        items.push(parseInline(match[1]!));
      }
      index--;
      blocks.push({ kind: "list", ordered, items });
      continue;
    }
    const callout = depth < CALLOUT_DEPTH ? CALLOUT.exec(line) : null;
    if (callout) {
      flush();
      const body: string[] = [];
      for (index++; index < lines.length && /^>/.test(lines[index]!); index++) body.push(lines[index]!.replace(/^>\s?/, ""));
      index--;
      blocks.push({ kind: "callout", tone: CALLOUT_TONES[callout[1]!.toLowerCase()] ?? "note", title: parseInline(callout[2]!.trim()), blocks: parseRichText(body.join("\n"), options, depth + 1) });
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) { flush(); blocks.push({ kind: "quote", spans: parseInline(quote[1]!) }); continue; }
    if (line.trim() === "") { flush(); continue; }
    paragraph.push(line.trim());
  }
  flush();
  return blocks;
}

const spansHaveMath = (spans: Span[]) => spans.some((span) => span.kind === "math");
/** True when a reply has maths, so a typesetter loads only then. */
export const hasMath = (blocks: Block[]): boolean => blocks.some((block) => block.kind === "math" || ("spans" in block && spansHaveMath(block.spans))
  || (block.kind === "list" && block.items.some(spansHaveMath)) || (block.kind === "checklist" && block.items.some((item) => spansHaveMath(item.spans)))
  || (block.kind === "callout" && (spansHaveMath(block.title) || hasMath(block.blocks))));
