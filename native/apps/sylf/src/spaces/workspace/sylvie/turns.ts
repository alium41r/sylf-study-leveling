// A conversation as rows of canvas cards. Each turn is one row read left to right: the student's question, then her answer (the
// text outside every card, which usually starts her reply), then the cards she wrote (`:::card` directives, read by `splitCards`). A reply still arriving is a
// row too, under a prefix of its own (`l…`), so its cards can be placed while she writes and keep those places once it is saved.
// Only the most recent turns go on the canvas; the window has the whole conversation.
//
// A canvas reply can also have steps (one card each, hung in a column under the question: `below`) and end on a question of hers (an `ask`
// card at the end of the row, with its choices while it is the newest thing in the conversation). A reload draws both from the reply's
// trailers, which the backend read has already taken off its words.
//
// Since Stage 5 a step she researched has a source card to its right (`after`): the pages she found and read for it, the ones she read
// first. Sources she found for no step share one source card along the row, after her cards.
import type { ChatImage, SylvieQuestion, SylvieSource, SylvieStep } from "@sylf/backend";
import { CARD_SIZE, type Size } from "@sylf/spaces";
import { splitCards } from "../../../shell/sylvie/cards";

export const CANVAS_TURNS = 6;
const QUESTION_TITLE = 48;

export type CanvasCardKind = "question" | "card" | "answer" | "status" | "proposal" | "step" | "ask" | "source";
/** Her question as a card shows it: whether it can still be answered here, and what the student answered. */
export interface AskState { question: SylvieQuestion; answerable: boolean; answer: string | null }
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
  /** A step card's step. */
  step?: SylvieStep;
  /** An ask card's question. */
  ask?: AskState;
  /** A source card's pages (read ones first), and a step card's own, for its chip. */
  sources?: SylvieSource[];
  /** The card this one hangs under, in a column (steps). */
  below?: string;
  /** The card this one sits to the right of, level with it (a step's sources). */
  after?: string;
  /** The window she wrote it for (`near=window:<id>`): placed beside it while it is open. */
  nearWindow?: string;
  /** Gives way to her words when they arrive (her "Thinking" card). */
  transient?: boolean;
}
export interface ThreadMessage { id: number; type: string; content: string; attachments?: ChatImage[]; steps?: SylvieStep[]; question?: SylvieQuestion; sources?: SylvieSource[] }
export interface LiveTurn { asked: string; text: string; working: boolean; status: string | null; steps?: readonly SylvieStep[]; question?: SylvieQuestion | null; sources?: readonly SylvieSource[]; /** The id of her question this turn answers. */ answering?: string | null }
export interface CanvasTurns {
  turns: CanvasCard[][];
  /** The ids of the newest saved turn, so the cards of the reply that was live can hand their places to it. */
  last: { question: string | null; reply: string | null };
}

const shorten = (text: string) => { const line = text.replace(/\s+/g, " ").trim(); return line.length > QUESTION_TITLE ? `${line.slice(0, QUESTION_TITLE - 1).trimEnd()}…` : line; };

function replyCards(id: string, content: string, live: boolean, question?: SylvieQuestion | null): CanvasCard[] {
  const split = splitCards(content, { live });
  const writingCard = live && split.cards.some((card) => card.open);
  const cards: CanvasCard[] = split.cards.map((card) => ({ key: `${id}:${card.id}`, kind: "card", title: card.title || "Card", body: card.body, open: live && card.open, truncated: card.truncated, size: CARD_SIZE.card, ...(card.near?.kind === "window" ? { nearWindow: card.near.id } : {}) }));
  // A reply that is only her question (the server keeps the question as its words, so the website has something to show) needs no answer card.
  const repeatsQuestion = !!question && split.answer.trim() === question.text.trim();
  if (split.answer.trim() && !repeatsQuestion) cards.unshift({ key: `${id}:answer`, kind: "answer", title: "Answer", body: split.answer, open: live && !writingCard, truncated: false, size: CARD_SIZE.answer });
  return cards;
}

const STATUS_WORDS: Record<SylvieStep["status"], string> = { pending: "To do", searching: "Searching", reading: "Reading", thinking: "Thinking", done: "Done", failed: "Didn't work" };
export const stepWords = (step: SylvieStep) => STATUS_WORDS[step.status];
/** The pages she read first, then the ones she only found, each group in the order she met them. */
export const readFirst = (sources: readonly SylvieSource[]) => [...sources.filter((source) => source.read), ...sources.filter((source) => !source.read)];
/** "cambridgeinternational.org · +7 more": the first page's site and how many others. */
export const sourceLine = (sources: readonly SylvieSource[]) => { const [first] = readFirst(sources); return first ? `${first.site}${sources.length > 1 ? ` · +${sources.length - 1} more` : ""}` : ""; };
/** Each step, then (when she found pages for it) its source card to its right. Sources for no step she showed come back as `loose`. */
function stepCards(id: string, steps: readonly SylvieStep[] | undefined, sources: readonly SylvieSource[] | undefined): { cards: CanvasCard[]; loose: SylvieSource[] } {
  const cards: CanvasCard[] = [];
  const all = sources ?? [];
  for (const step of steps ?? []) {
    const own = all.filter((source) => source.step === step.id);
    const key = `${id}:step-${step.id}`;
    cards.push({ key, kind: "step", title: step.title, body: step.detail ?? "", open: false, truncated: false, size: CARD_SIZE.step, step, ...(own.length ? { sources: own } : {}) });
    if (own.length) cards.push(sourceCard(`${id}:src-${step.id}`, own, key));
  }
  const shown = new Set((steps ?? []).map((step) => step.id));
  return { cards, loose: all.filter((source) => !source.step || !shown.has(source.step)) };
}
const sourceCard = (key: string, sources: readonly SylvieSource[], after?: string): CanvasCard => ({ key, kind: "source", title: sourceLine(sources), body: "", open: false, truncated: false, size: CARD_SIZE.source, sources: readFirst(sources), ...(after ? { after } : {}) });
const askCard = (id: string, ask: AskState): CanvasCard => ({ key: `${id}:ask`, kind: "ask", title: "Sylvie asks", body: ask.question.text, open: false, truncated: false, size: CARD_SIZE.ask, ask });
/** Her steps hang in a column: the first under the row's first card (the question), each next one under the step before it. */
function hangSteps(row: CanvasCard[]): CanvasCard[] {
  let above = row[0]?.kind === "step" ? undefined : row[0]?.key;
  return row.map((card) => {
    if (card.kind !== "step") return card;
    const hung = above ? { ...card, below: above } : card;
    above = card.key;
    return hung;
  });
}

const question = (id: string, content: string, images?: ChatImage[]): CanvasCard => ({ key: `${id}:q`, kind: "question", title: shorten(content) || "Picture", body: content, open: false, truncated: false, images, size: CARD_SIZE.question });

export function buildTurns({ messages, live, prefix, proposal }: { messages: readonly ThreadMessage[]; live: LiveTurn | null; prefix: string; proposal: { summary: string } | null }): CanvasTurns {
  const saved: { question: string | null; reply: string | null; cards: CanvasCard[] }[] = [];
  const newest = messages[messages.length - 1];
  messages.forEach((message) => {
    const id = String(message.id);
    if (message.type === "USER") { saved.push({ question: id, reply: null, cards: [question(id, message.content, message.attachments)] }); return; }
    // Her question can be answered from its card only while nothing has come after it. The answer the student is sending shows under it at once.
    const asked = message.question;
    const answeredNow = !!asked && live?.answering === asked.id ? live.asked : null;
    const ask = asked ? askCard(id, { question: asked, answerable: message === newest && !asked.answer && !live, answer: asked.answer ?? answeredNow ?? null }) : null;
    const research = stepCards(id, message.steps, message.sources);
    const cards = [...research.cards, ...replyCards(id, message.content, false, asked), ...(research.loose.length ? [sourceCard(`${id}:sources`, research.loose)] : []), ...(ask ? [ask] : [])];
    const turn = saved[saved.length - 1];
    if (turn && turn.reply === null) { turn.reply = id; turn.cards.push(...cards); }
    else saved.push({ question: null, reply: id, cards });
  });
  for (const turn of saved) turn.cards = hangSteps(turn.cards);
  const kept = saved.slice(-(live ? CANVAS_TURNS - 1 : CANVAS_TURNS));
  const turns = kept.map((turn) => turn.cards);
  const latest = kept[kept.length - 1];
  let proposalOwner = latest?.reply ?? latest?.question ?? null;
  if (live) {
    const research = stepCards(prefix, live.steps, live.sources);
    const row = [question(prefix, live.asked), ...research.cards];
    const asked = live.question ?? null;
    if (live.text) row.push(...replyCards(prefix, live.text, live.working, asked));
    else if (!asked) row.push({ key: `${prefix}:status`, kind: "status", title: "Sylvie", body: live.status ?? "Thinking", open: live.working, truncated: false, size: CARD_SIZE.question, transient: true });
    if (research.loose.length) row.push(sourceCard(`${prefix}:sources`, research.loose));
    // A question that has just arrived is answerable once her turn is over; until the saved reply loads, the live card offers it.
    if (asked) row.push(askCard(prefix, { question: asked, answerable: !live.working, answer: null }));
    turns.push(hangSteps(row));
    proposalOwner = prefix;
  }
  if (proposal && proposalOwner && !live?.working && turns.length) turns[turns.length - 1]!.push({ key: `${proposalOwner}:proposal`, kind: "proposal", title: "Sylvie suggests", body: proposal.summary, open: false, truncated: false, size: CARD_SIZE.card });
  return { turns, last: { question: latest?.question ?? null, reply: latest?.reply ?? null } };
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
