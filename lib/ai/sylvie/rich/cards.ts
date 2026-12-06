// Sylvie's cards, read out of her reply. She writes ordinary Markdown, and wraps a piece of work she means to stand on its own in a card directive:
//
//   :::card id=<slug> title="<a few words>" branch=<name> near=answer
//   ...Markdown...
//   :::
//
// The reader is tolerant and safe to run on every streamed delta: it never throws, a card that has not closed yet is returned `open` (still being
// written), a directive inside a code fence is code, and text outside every card is the answer. Ids are made unique, titles and bodies are bounded, and
// past `CARD_LIMITS.cards` a card's content is kept as answer text rather than lost. The model never says where a card goes on screen: `near` is only a
// hint, and the client decides. `branch` (Stage 6) names the group a card belongs to, chosen by her: the canvas gives each group its own line, in
// the order she wrote it. It is a label and nothing else, bounded and stripped of markup. This is the whole of the format, so a reply written for
// the canvas reads the same in a window.

export const CARD_LIMITS = { cards: 20, title: 80, id: 40, body: 12_000, branch: 32 } as const;

export type CardNear = { kind: "answer" } | { kind: "card"; id: string } | { kind: "step"; id: string } | { kind: "window"; id: string };
export interface CardSegment {
  kind: "card";
  id: string;
  title: string;
  near: CardNear | null;
  /** The group she put it in (`branch=`), as words, or null. */
  branch: string | null;
  body: string;
  /** Still being written: the closing `:::` has not arrived. */
  open: boolean;
  /** The body was longer than `CARD_LIMITS.body` and was cut there. */
  truncated: boolean;
}
export interface TextSegment { kind: "text"; body: string }
export type Segment = CardSegment | TextSegment;
export interface SplitCards {
  /** Everything in the order it was written. */
  segments: Segment[];
  cards: CardSegment[];
  /** The text outside every card, which is the answer. */
  answer: string;
}

const OPEN = /^\s{0,3}:::\s*card\b(.*)$/i;
const CLOSE = /^\s{0,3}:::\s*$/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const closesFence = (line: string, marker: string): boolean => {
  const trimmed = line.trim();
  const char = marker[0]!;
  return trimmed.length >= marker.length && trimmed.startsWith(char.repeat(marker.length)) && [...trimmed].every((c) => c === char);
};
// A quoted value with no closing quote runs to the end of the line (a directive cut short: `title="Launch, peak and landing`), rather than
// stopping at its first space and showing `"Launch,` as the title (Stage 6 live run).
// An unquoted value runs to the next attribute or the end of the line, so `branch=Dots and angles` is three words, not "Dots" (Stage 6 live run).
const ATTRIBUTE = /([A-Za-z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|["']([^"']*)$|([^\s"'](?:[^"']*?[^\s"'])??)(?=\s+[A-Za-z][\w-]*\s*=|\s*$))/g;
const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, CARD_LIMITS.id);

function readNear(value: string | undefined): CardNear | null {
  if (!value) return null;
  if (value === "answer") return { kind: "answer" };
  const match = /^(card|step|window):([\w-]{1,64})$/.exec(value);
  return match ? { kind: match[1] as "card" | "step" | "window", id: match[2]! } : null;
}

/** A branch's name as plain words: markup and maths signs dropped, hyphens and underscores read as spaces, bounded. */
function readBranch(value: string | undefined): string | null {
  const words = (value ?? "").replace(/[*`$\\#<>[\]{}|~^]/g, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!words || !/[\p{L}\p{N}]/u.test(words)) return null;
  return words.length > CARD_LIMITS.branch ? words.slice(0, CARD_LIMITS.branch).trimEnd() : words;
}

function readDirective(rest: string): { id: string; title: string; near: CardNear | null; branch: string | null } {
  const attrs: Record<string, string> = {};
  for (const match of rest.matchAll(ATTRIBUTE)) { const name = match[1]!.toLowerCase(); if (!(name in attrs)) attrs[name] = (match[2] ?? match[3] ?? match[4] ?? match[5] ?? "").trim(); }
  const title = (attrs.title ?? "").replace(/\s+/g, " ").trim();
  return { id: slug(attrs.id ?? ""), title: title.length > CARD_LIMITS.title ? `${title.slice(0, CARD_LIMITS.title - 1).trimEnd()}…` : title, near: readNear(attrs.near), branch: readBranch(attrs.branch) };
}

/** True when a last, unfinished line could still become a directive (`:`, `::`, `:::car`…), so a live reply doesn't flash it as text. */
const partialDirective = (line: string) => /^\s{0,3}:{1,3}\s*(?:c(?:a(?:r(?:d)?)?)?)?$/i.test(line);

const trimBlank = (lines: string[]) => {
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start]!.trim()) start++;
  while (end > start && !lines[end - 1]!.trim()) end--;
  return lines.slice(start, end).join("\n");
};

/**
 * Splits a reply into answer text and cards. `live` means the reply is still arriving: an unfinished last line that is, or could become, a
 * card's first line is held back until it is complete.
 */
export function splitCards(source: string, { live = false }: { live?: boolean } = {}): SplitCards {
  const lines = (typeof source === "string" ? source : "").replace(/\r\n/g, "\n").split("\n");
  // A card's first line is held back until it is finished too: a card read from `:::card id=q1 n` had its place given before `near=window:…`
  // arrived, and kept it, so a card she wrote for a PDF stood in her row instead of beside the PDF (Stage 6 live run).
  if (live && lines.length && (partialDirective(lines[lines.length - 1]!) || OPEN.test(lines[lines.length - 1]!))) lines.pop();
  const segments: Segment[] = [];
  const cards: CardSegment[] = [];
  const used = new Set<string>();
  let text: string[] = [];
  let card: { id: string; title: string; near: CardNear | null; branch: string | null; lines: string[]; overflow: boolean } | null = null;
  let fenceMarker: string | null = null;

  const flushText = () => { const body = trimBlank(text); if (body) segments.push({ kind: "text", body }); text = []; };
  const finishCard = (open: boolean) => {
    if (!card) return;
    let body = trimBlank(card.lines);
    if (card.overflow) {
      // Past the card limit the content stays, as answer text under its title.
      text.push(...(card.title ? [`**${card.title}**`, ""] : []), body);
      card = null;
      return;
    }
    const truncated = body.length > CARD_LIMITS.body;
    if (truncated) body = body.slice(0, CARD_LIMITS.body);
    const segment: CardSegment = { kind: "card", id: card.id, title: card.title, near: card.near, branch: card.branch, body, open, truncated };
    segments.push(segment);
    cards.push(segment);
    card = null;
  };

  for (const line of lines) {
    if (fenceMarker) {
      if (closesFence(line, fenceMarker)) fenceMarker = null;
      (card ? card.lines : text).push(line);
      continue;
    }
    const openedFence = FENCE.exec(line);
    if (openedFence) { fenceMarker = openedFence[1]!; (card ? card.lines : text).push(line); continue; }
    const open = OPEN.exec(line);
    if (open) {
      // A new card before the last one closed closes it: the model forgot the `:::`.
      finishCard(false);
      const overflow = cards.length >= CARD_LIMITS.cards;
      if (!overflow) flushText();
      const directive = readDirective(open[1] ?? "");
      let id = directive.id || `card-${cards.length + 1}`;
      for (let n = 2; used.has(id); n++) id = `${directive.id || "card"}-${n}`;
      if (!overflow) used.add(id);
      card = { ...directive, id, lines: [], overflow };
      continue;
    }
    if (card && CLOSE.test(line)) { finishCard(false); continue; }
    (card ? card.lines : text).push(line);
  }
  finishCard(true);
  flushText();
  return { segments, cards, answer: segments.filter((segment): segment is TextSegment => segment.kind === "text").map((segment) => segment.body).join("\n\n") };
}
