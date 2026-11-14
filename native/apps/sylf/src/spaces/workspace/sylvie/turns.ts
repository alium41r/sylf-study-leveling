// A conversation as rows of canvas cards. Each turn is one row read left to right: the student's question, then her answer (the
// text outside every card, which usually starts her reply), then the cards she wrote (`:::card` directives, read by `splitCards`). A reply still arriving is a
// row too, under a prefix of its own (`l…`), so its cards can be placed while she writes and keep those places once it is saved.
// Only the most recent turns go on the canvas; the window has the whole conversation.
import type { ChatImage } from "@sylf/backend";
import { CARD_SIZE, type Size } from "@sylf/spaces";
import { splitCards } from "../../../shell/sylvie/cards";

export const CANVAS_TURNS = 6;
const QUESTION_TITLE = 48;

export type CanvasCardKind = "question" | "card" | "answer" | "status" | "proposal";
export interface CanvasCard {
  key: string;
  kind: CanvasCardKind;
  title: string;
  /** Markdown for cards and the answer, the student's words for a question, status words for a status card. */
  body: string;
  /** Still being written. */
  open: boolean;
  truncated: boolean;
  images?: ChatImage[];
  size: Size;
}
export interface ThreadMessage { id: number; type: string; content: string; attachments?: ChatImage[] }
export interface LiveTurn { asked: string; text: string; working: boolean; status: string | null }
export interface CanvasTurns {
  turns: CanvasCard[][];
  /** The ids of the newest saved turn, so the cards of the reply that was live can hand their places to it. */
  last: { question: string | null; reply: string | null };
}

const shorten = (text: string) => { const line = text.replace(/\s+/g, " ").trim(); return line.length > QUESTION_TITLE ? `${line.slice(0, QUESTION_TITLE - 1).trimEnd()}…` : line; };

function replyCards(id: string, content: string, live: boolean): CanvasCard[] {
  const split = splitCards(content, { live });
  const writingCard = live && split.cards.some((card) => card.open);
  const cards: CanvasCard[] = split.cards.map((card) => ({ key: `${id}:${card.id}`, kind: "card", title: card.title || "Card", body: card.body, open: live && card.open, truncated: card.truncated, size: CARD_SIZE.card }));
  if (split.answer.trim()) cards.unshift({ key: `${id}:answer`, kind: "answer", title: "Answer", body: split.answer, open: live && !writingCard, truncated: false, size: CARD_SIZE.answer });
  return cards;
}

const question = (id: string, content: string, images?: ChatImage[]): CanvasCard => ({ key: `${id}:q`, kind: "question", title: shorten(content) || "Picture", body: content, open: false, truncated: false, images, size: CARD_SIZE.question });

export function buildTurns({ messages, live, prefix, proposal }: { messages: readonly ThreadMessage[]; live: LiveTurn | null; prefix: string; proposal: { summary: string } | null }): CanvasTurns {
  const saved: { question: string | null; reply: string | null; cards: CanvasCard[] }[] = [];
  for (const message of messages) {
    const id = String(message.id);
    if (message.type === "USER") saved.push({ question: id, reply: null, cards: [question(id, message.content, message.attachments)] });
    else {
      const turn = saved[saved.length - 1];
      if (turn && turn.reply === null) { turn.reply = id; turn.cards.push(...replyCards(id, message.content, false)); }
      else saved.push({ question: null, reply: id, cards: replyCards(id, message.content, false) });
    }
  }
  const kept = saved.slice(-(live ? CANVAS_TURNS - 1 : CANVAS_TURNS));
  const turns = kept.map((turn) => turn.cards);
  const newest = kept[kept.length - 1];
  let proposalOwner = newest?.reply ?? newest?.question ?? null;
  if (live) {
    const row = [question(prefix, live.asked)];
    if (live.text) row.push(...replyCards(prefix, live.text, live.working));
    else row.push({ key: `${prefix}:status`, kind: "status", title: "Sylvie", body: live.status ?? "Thinking", open: live.working, truncated: false, size: CARD_SIZE.question });
    turns.push(row);
    proposalOwner = prefix;
  }
  if (proposal && proposalOwner && !live?.working && turns.length) turns[turns.length - 1]!.push({ key: `${proposalOwner}:proposal`, kind: "proposal", title: "Sylvie suggests", body: proposal.summary, open: false, truncated: false, size: CARD_SIZE.card });
  return { turns, last: { question: newest?.question ?? null, reply: newest?.reply ?? null } };
}

/**
 * The places a saved turn may borrow: once the reply that was live is saved, its cards have saved keys, and each borrows the place
 * its live card had (`<prefix>:<card>` → `<message>:<card>`) until the record is renamed.
 */
export function livePlaces(built: CanvasTurns, prefix: string, placed: Readonly<Record<string, unknown>>): Record<string, string> {
  const { question: questionId, reply } = built.last;
  if (!Object.keys(placed).some((key) => key.startsWith(`${prefix}:`))) return {};
  const names: Record<string, string> = {};
  const newest = built.turns[built.turns.length - 1] ?? [];
  for (const card of newest) {
    const [owner, name] = [card.key.slice(0, card.key.indexOf(":")), card.key.slice(card.key.indexOf(":") + 1)];
    if (owner === prefix) return {}; // The live row is still showing: nothing to hand over yet.
    if ((owner === questionId && name === "q") || owner === reply) {
      const from = `${prefix}:${name === "proposal" ? "proposal" : name}`;
      if (placed[from] && !placed[card.key]) names[card.key] = from;
    }
  }
  return names;
}
