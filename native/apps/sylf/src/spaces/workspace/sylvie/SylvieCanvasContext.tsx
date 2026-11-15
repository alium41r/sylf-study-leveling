// Sylvie on the canvas, as one session the three pieces of her canvas presence share: the cards in the world layer (`SylvieLayer`), the
// status pill over the canvas and the ask bar in the Command Center's shelf. It holds her conversation (the same hook her window uses),
// lays the cards out with the canvas owner's engine (`layoutThread`), keeps new places, hands a saved reply the places its live cards
// had, and moves the camera after the card she is writing while Follow is on. It is always mounted, so Workspace's tree never changes
// shape when she moves between her window and the canvas; with no window on the canvas it holds nothing and runs nothing.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNotice } from "@sylf/design-system";
import { GRID, NEW_THREAD, TOOLS, layoutThread, threadKey, type Rect, type WorkspaceWindow } from "@sylf/spaces";
import type { PickedFile, SylvieAction, SylvieQuestion, SylvieStep } from "@sylf/backend";
import { useLiveBackend } from "../../../shell/backend";
import { useSylvieCanvasModel, useSylvieCanvasState, useWorkspaceModel, useWorkspaceState } from "../../../shell/context";
import { useNotesLibrary } from "../../../shell/notes/library";
import { alreadyInNote, cardToNoteBlocks } from "../../../shell/sylvie/note-blocks";
import { noteInbox } from "../notes/note-inbox";
import { openDocumentWindow } from "../notes/open-window";
import { sharedDocuments } from "../sylvie-context";
import { useSylvieConversation, type SylvieConversation } from "../tools/sylvie-conversation";
import { putSylvieInWindow } from "./presence";
import { buildTurns, livePlaces, type CanvasCard } from "./turns";
import { useWorkspaceShare, type WorkspaceShare } from "./workspace-share";

const FOLLOW_EVERY_MS = 320;
/** How far apart two turns' first cards may be and still be one column, joined by a trunk. */
const TRUNK_REACH = 28 * 8;
/** How long a new card may wait to be measured before it is placed by its size instead. */
const PLACE_WITHIN_MS = 900;
export interface PlacedCard extends CanvasCard {
  rect: Rect;
  moved: boolean;
  /** Not given its place yet: it is laid out out of sight until every card it depends on has been measured. */
  provisional: boolean;
}
export interface Connection { from: Rect; to: Rect; key: string; /** She is writing in this row: its dots slide. */ active: boolean }
/** A picture the student chose to show her ("Show Sylvie"), sent with their next message. */
export interface Attachment { key: string; label: string; file: PickedFile }
/** A card she wrote beside an open note: the note it can be added to, and whether the student added it or said not now. */
export interface NoteOffer { windowId: string; documentId: string; title: string; state: "offered" | "added" | "declined" }
/** The server's image limit (`SYLVIE_IMAGE_LIMIT`). */
const ATTACH_LIMIT = 4;

export interface SylvieCanvasSession {
  window: WorkspaceWindow;
  conversation: SylvieConversation;
  thread: string;
  rows: PlacedCard[][];
  connections: Connection[];
  /** The card she is writing, while she writes. */
  writing: PlacedCard | null;
  follow: boolean;
  setFollow(follow: boolean): void;
  reportHeight(key: string, height: number): void;
  move(key: string, x: number, y: number): void;
  hide(key: string): void;
  draft: string;
  setDraft(text: string): void;
  /** "Ask about this" on a card: starts the ask bar's words with the card's name and gives it the keyboard. */
  askAbout(title: string): void;
  /** Sends the ask bar's words: an answer to her question while `answering` is set. */
  send(text: string): Promise<boolean>;
  /** Answers her question with one of its choices (or the student's own words), sent as an answer to it. */
  answer(question: SylvieQuestion, words: string): Promise<boolean>;
  /** The question the ask bar is answering, after "Or say it in your words". */
  answering: SylvieQuestion | null;
  answerInOwnWords(question: SylvieQuestion | null): void;
  /** Asks her to try a step that did not work again, in the same conversation. */
  retry(step: SylvieStep): Promise<boolean>;
  /** Bumped when the ask bar should take the keyboard. */
  askFocus: number;
  stop(): void;
  backToWindow(): void;
  /** What she can see: consent, the windows and who is hidden ("Sylvie can see" strip). */
  share: WorkspaceShare;
  attachments: Attachment[];
  /** "Show Sylvie": a picture of a window's page, sent with the next message. */
  show(window: WorkspaceWindow): Promise<void>;
  unattach(key: string): void;
  /** "Keep as note": a new typed note with the card's words, opened beside it. Local: nothing is sent. */
  keepAsNote(card: CanvasCard & { rect: Rect }): Promise<void>;
  /** A card she wrote beside an open note can be added to it, only when the student presses Apply. */
  noteOffer(card: CanvasCard): NoteOffer | null;
  addToNote(card: CanvasCard): void;
  declineNote(card: CanvasCard): void;
}

const Context = createContext<SylvieCanvasSession | null>(null);
/** The session while Sylvie is on the canvas, or null. */
export const useSylvieCanvas = () => useContext(Context);

export function SylvieCanvasProvider({ window, obstacles, children }: { window: WorkspaceWindow | null; obstacles: readonly Rect[]; children: ReactNode }) {
  const backend = useLiveBackend();
  const workspace = useWorkspaceModel();
  const workspaceState = useWorkspaceState();
  const canvas = useSylvieCanvasModel();
  const canvasState = useSylvieCanvasState();
  const library = useNotesLibrary();
  const notice = useNotice();
  const windowId = window?.id ?? null;
  const share = useWorkspaceShare(windowId);
  const patch = useCallback((state: Parameters<typeof workspace.patchTool>[1]) => { if (windowId) workspace.patchTool(windowId, state); }, [workspace, windowId]);
  // The documents the turn in flight shared: the only ones her `openWindow` may bring forward.
  const sharedNow = useRef<ReadonlySet<string>>(new Set());
  /** Her `openWindow`, checked again here: an allowlisted tool by name, or a note or PDF this turn shared. It only brings a window forward. */
  const onAction = useCallback((action: SylvieAction) => {
    let label: string = TOOLS[action.tool].label;
    if (action.tool === "notes" || action.tool === "pdfs") {
      const entry = sharedNow.current.has(action.documentId) ? library.getSnapshot().entries.find((item) => item.id === action.documentId && !item.trashed) : undefined;
      if (!entry || !openDocumentWindow(workspace, entry, null)) return;
      label = entry.title;
    } else {
      const existing = workspace.state().windows.find((item) => item.tool === action.tool);
      if (existing) { if (existing.minimized) workspace.restore(existing.id); workspace.focus(existing.id); workspace.reveal(existing.id); }
      else if (!workspace.open(action.tool)) { notice("Sylvie wanted to open a window, but the Workspace is full."); return; }
    }
    notice(`Sylvie opened ${label}${action.reason ? `: ${action.reason}` : ""}`);
  }, [library, workspace, notice]);
  const conversation = useSylvieConversation(backend, window, patch, "canvas", onAction);
  const { turn, shown, live: showingLive } = conversation;
  const key = threadKey(conversation.threadId);
  const [prefix, setPrefix] = useState(() => `l${Date.now().toString(36)}`);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState("");
  const [answering, setAnswering] = useState<SylvieQuestion | null>(null);
  const [askFocus, setAskFocus] = useState(0);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [offers, setOffers] = useState<Record<string, "added" | "declined">>({});

  // Her place on the canvas starts where her window was. While her conversations are still loading there is no conversation to
  // keep places for yet, so nothing is made.
  const settledKey = window && !conversation.loading ? key : null;
  useEffect(() => { if (window && settledKey) canvas.ensureThread(settledKey, { x: window.x, y: window.y }); }, [canvas, settledKey, windowId]);
  // A new conversation got its id: its cards keep their places under it. (A conversation that already had places keeps those.)
  const lastKey = useRef(settledKey);
  useEffect(() => {
    if (settledKey === null) return;
    if (lastKey.current === NEW_THREAD && settledKey !== NEW_THREAD) canvas.renameThread(NEW_THREAD, settledKey);
    lastKey.current = settledKey;
  }, [canvas, settledKey]);
  // Leaving the canvas stops a turn here; her window starts its own.
  const { reset } = turn;
  useEffect(() => { if (!windowId) reset(); }, [windowId, reset]);

  const live = showingLive && turn.asked !== null ? { asked: turn.asked, text: turn.text, working: turn.working, status: turn.status, steps: turn.steps, question: turn.question, sources: turn.sources, answering: turn.answering } : null;
  const built = useMemo(() => buildTurns({ messages: shown, live, prefix, proposal: turn.proposal }), [shown, live?.asked, live?.text, live?.working, live?.status, live?.steps, live?.question, live?.sources, live?.answering, prefix, turn.proposal]);
  const thread = canvasState.threads[key];
  const placed = useMemo(() => thread?.cards ?? {}, [thread]);
  const fallback = useMemo(() => livePlaces(built, prefix, placed), [built, prefix, placed]);
  const growing = useMemo(() => built.turns.flat().filter((card) => card.open).map((card) => card.key), [built]);
  // A card she wrote for a window (`near=window:<id>`) is placed beside it, while that window is open on the canvas.
  const besideRects = useMemo(() => Object.fromEntries(workspaceState.windows.filter((item) => !item.minimized && item.id !== windowId).map((item) => [item.id, { x: item.x, y: item.y, width: item.width, height: item.height }])), [workspaceState.windows, windowId]);
  const layout = useMemo(() => (thread ? layoutThread({ thread, turns: built.turns.map((row) => row.map((card) => ({ key: card.key, size: card.size, ...(card.below ? { below: card.below } : {}), ...(card.after ? { after: card.after } : {}), ...(card.transient ? { transient: true } : {}), ...(card.nearWindow && besideRects[card.nearWindow] ? { beside: besideRects[card.nearWindow] } : {}) }))), heights, obstacles, fallback, growing }) : null), [thread, built, heights, obstacles, fallback, growing, besideRects]);

  // New cards keep their first place; a saved reply takes over its live cards' places. A card pushed down by one above it that grew
  // is pushed again on every layout from the heights of the moment, never saved, so places cannot drift down over many visits.
  // A place is kept only once every card on the canvas has been measured, because each row starts below the real height of the
  // rows above it. Until then a new card is laid out out of sight (one frame, usually), so nothing is placed by a guessed height.
  const allMeasured = !!layout && Object.keys(layout.rects).every((cardKey) => heights[cardKey] !== undefined);
  // A card is never left unseen: one that cannot be measured soon (the window is hidden, or the view is far out) is placed by its size.
  const pending = !!layout && !allMeasured && Object.keys(layout.added).length > 0;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!pending) { setWaited(false); return; }
    const timer = setTimeout(() => setWaited(true), PLACE_WITHIN_MS);
    return () => clearTimeout(timer);
  }, [pending]);
  const measured = allMeasured || waited;
  useEffect(() => {
    if (!window || !layout || !measured) return;
    if (Object.keys(layout.added).length) canvas.place(key, layout.added);
  }, [canvas, key, layout, window, placed, fallback, measured]);
  // Once the live row has gone (saved, failed or stopped and replaced), its cards' places go to the saved reply or are forgotten.
  useEffect(() => {
    if (showingLive) return;
    const leftovers = Object.keys(placed).filter((cardKey) => cardKey.startsWith(`${prefix}:`));
    if (!leftovers.length) return;
    const saved = Object.fromEntries(Object.entries(fallback).map(([to, from]) => [from, to]));
    canvas.renameCards(key, Object.fromEntries(leftovers.map((cardKey) => [cardKey, saved[cardKey] ?? null])));
  }, [canvas, key, fallback, placed, prefix, showingLive]);

  const rows = useMemo<PlacedCard[][]>(() => (layout ? built.turns.map((row) => row.flatMap((card) => {
    const rect = layout.rects[card.key];
    if (!rect) return [];
    const place = placed[card.key] ?? (fallback[card.key] ? placed[fallback[card.key]!] : undefined);
    return [{ ...card, rect, moved: place?.moved ?? false, provisional: !place }];
  })) : []), [layout, built, placed, fallback]);
  // Fit shows her cards too, and leaves out her window, which is not drawn while she is on the canvas.
  useEffect(() => {
    workspace.setCanvasContent(windowId ? { rects: rows.flat().filter((card) => !card.provisional).map((card) => card.rect), instead: windowId } : null);
    return () => workspace.setCanvasContent(null);
  }, [workspace, windowId, rows]);
  // Branches: across each row from left to right, down her column of steps from the question, from each step across to its sources, and
  // down from the foot of each row's column (its last step, or its first card) to the next row's first card.
  const connections = useMemo(() => {
    const list: Connection[] = [];
    const link = (from: PlacedCard, to: PlacedCard, active: boolean) => list.push({ from: from.rect, to: to.rect, key: `${from.key}>${to.key}`, active });
    const feet: (PlacedCard | undefined)[] = [];
    const firsts: (PlacedCard | undefined)[] = [];
    rows.forEach((row, index) => {
      const active = turn.working && index === rows.length - 1;
      const settled = row.filter((card) => !card.provisional);
      const flow = settled.filter((card) => card.kind !== "step" && !card.after).sort((a, b) => a.rect.x - b.rect.x || a.rect.y - b.rect.y);
      const column = settled.filter((card) => card.kind === "step").sort((a, b) => a.rect.y - b.rect.y);
      for (let at = 1; at < flow.length; at++) link(flow[at - 1]!, flow[at]!, active);
      for (const card of settled) { const owner = card.after ? settled.find((other) => other.key === card.after) : undefined; if (owner) link(owner, card, active); }
      let foot = flow[0];
      for (const step of column) { if (foot && step.rect.y > foot.rect.y) link(foot, step, active); foot = step; }
      firsts.push(flow[0] ?? column[0]);
      feet.push(foot);
    });
    // The trunk joins a turn to the one above it in the same column; a turn that starts a new column starts a new branch.
    firsts.forEach((first, index) => {
      const above = feet[index - 1];
      const head = firsts[index - 1];
      if (first && above && head && first.rect.y > above.rect.y && Math.abs(first.rect.x - head.rect.x) <= TRUNK_REACH) link(above, first, turn.working && index === rows.length - 1);
    });
    return list;
  }, [rows, turn.working]);
  const writing = useMemo(() => {
    if (!turn.working) return null;
    const row = rows[rows.length - 1] ?? [];
    return row.find((card) => card.open && card.kind !== "question") ?? row.at(-1) ?? null;
  }, [rows, turn.working]);

  // Follow: the camera keeps the card she is writing in view as it grows, a few times a second at most.
  const follow = canvasState.follow;
  const lastFollow = useRef(0);
  const followTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const target = writing ? `${writing.rect.x},${writing.rect.y},${writing.rect.width},${writing.rect.height}` : null;
  useEffect(() => {
    if (!follow || !writing) return;
    const reveal = () => { lastFollow.current = Date.now(); workspace.revealArea(writing.rect); };
    const wait = FOLLOW_EVERY_MS - (Date.now() - lastFollow.current);
    clearTimeout(followTimer.current);
    if (wait <= 0) reveal(); else followTimer.current = setTimeout(reveal, wait);
  }, [follow, target]);
  useEffect(() => () => clearTimeout(followTimer.current), []);
  // When she finishes, Follow shows the last card she wrote once more, at its final size.
  const wasWorking = useRef(false);
  useEffect(() => {
    const finished = wasWorking.current && !turn.working;
    wasWorking.current = turn.working;
    if (!finished || !follow) return;
    const row = rows[rows.length - 1] ?? [];
    const newest = [...row].sort((a, b) => b.rect.x - a.rect.x)[0];
    if (newest) { clearTimeout(followTimer.current); followTimer.current = setTimeout(() => workspace.revealArea(newest.rect), FOLLOW_EVERY_MS); }
  }, [turn.working]); // runs on the edge only: the rows it reads are the ones at that moment
  // Arriving on the canvas shows her newest card once.
  const arrived = useRef<string | null>(null);
  useEffect(() => {
    if (!windowId || arrived.current === windowId) return;
    const newest = rows[rows.length - 1]?.at(-1);
    if (!newest) return;
    arrived.current = windowId;
    workspace.revealArea(newest.rect);
  }, [windowId, rows, workspace]);
  useEffect(() => { if (!windowId) arrived.current = null; }, [windowId]);

  const reportHeight = useCallback((cardKey: string, height: number) => {
    const rounded = Math.ceil(height);
    setHeights((old) => (old[cardKey] === rounded ? old : { ...old, [cardKey]: rounded }));
  }, []);
  const owner = useCallback((cardKey: string) => (placed[cardKey] ? cardKey : fallback[cardKey] ?? cardKey), [placed, fallback]);
  // Reading the windows can take a moment (a PDF page's words), so a second tap meanwhile is not a second message.
  const sending = useRef(false);
  const sendTurn = useCallback(async (text: string, answers: SylvieQuestion | null) => {
    if (conversation.turn.working || sending.current) return false;
    sending.current = true;
    // What her open windows show is read now, at the moment of sending, and only with the student's consent. If it cannot be read,
    // the message goes without it: nothing about the windows is ever guessed.
    let workspaceNow: Awaited<ReturnType<typeof share.collect>> = null;
    try { workspaceNow = await share.collect(); } catch { workspaceNow = null; } finally { sending.current = false; }
    sharedNow.current = sharedDocuments(workspaceNow);
    const taken = attachments;
    setPrefix(`l${Date.now().toString(36)}`);
    canvas.setFollow(true);
    setAnswering(null);
    setAttachments([]);
    const ok = await conversation.send(text, taken.map((item) => item.file), { answering: answers?.id ?? null, workspace: workspaceNow });
    // A picture that did not reach her waits for the next try.
    if (!ok && taken.length) setAttachments((now) => (now.length ? now : taken));
    return ok;
  }, [canvas, conversation, share, attachments]);
  const send = useCallback((text: string) => sendTurn(text, answering), [sendTurn, answering]);
  const answer = useCallback((question: SylvieQuestion, words: string) => sendTurn(words, question), [sendTurn]);
  const retry = useCallback((step: SylvieStep) => sendTurn(`Retry the step ${step.title}`, null), [sendTurn]);
  const answerInOwnWords = useCallback((question: SylvieQuestion | null) => { setAnswering(question); if (question) setAskFocus((count) => count + 1); }, []);
  // The card's menu hands the keyboard back to its own button as it closes, so the ask bar takes it a moment later: before Stage 6 the
  // words were put in the bar but the student had to click into it to go on typing.
  const askAbout = useCallback((title: string) => { setDraft(`About “${title}”: `); setTimeout(() => setAskFocus((count) => count + 1), 80); }, []);

  const show = useCallback(async (target: WorkspaceWindow) => {
    if (attachments.length >= ATTACH_LIMIT) { notice(`Sylvie can be shown up to ${ATTACH_LIMIT} pictures at a time.`); return; }
    try {
      const made = await share.picture(target);
      if (!made) { notice("That page can't be shown to Sylvie here."); return; }
      setAttachments((now) => (now.length >= ATTACH_LIMIT || now.some((item) => item.label === made.label) ? now : [...now, { key: `${target.id}:${Date.now().toString(36)}`, label: made.label, file: made.file }]));
      setAskFocus((count) => count + 1);
    } catch { notice("That page couldn't be made into a picture."); }
  }, [attachments.length, share, notice]);
  const unattach = useCallback((key: string) => setAttachments((now) => now.filter((item) => item.key !== key)), []);

  const keepAsNote = useCallback(async (card: CanvasCard & { rect: Rect }) => {
    try {
      const title = card.kind === "card" && card.title ? card.title : undefined;
      const id = await library.create({ kind: "note", ...(title ? { title } : {}), starter: cardToNoteBlocks(card.body, title) });
      // Opened beside the card, typing, so the note's editor writes her words into it straight away.
      const opened = workspace.open("notes", { document: id, ...(title ? { title } : {}), mode: "type" });
      if (opened) { workspace.move(opened, card.rect.x + card.rect.width + GRID * 2, card.rect.y); workspace.reveal(opened); }
      notice(opened ? "Kept as a note" : "Kept as a note in your library. The Workspace is full.");
    } catch (error) { notice(error instanceof Error ? error.message : "That card couldn't be kept as a note."); }
  }, [library, workspace, notice]);

  const noteOffer = useCallback((card: CanvasCard): NoteOffer | null => {
    if (!card.nearWindow || card.open || (card.kind !== "card" && card.kind !== "answer")) return null;
    const target = workspaceState.windows.find((item) => item.id === card.nearWindow);
    const documentId = target && target.tool === "notes" && typeof target.state.document === "string" ? target.state.document : null;
    const entry = documentId ? library.getSnapshot().entries.find((item) => item.id === documentId && !item.trashed) : undefined;
    if (!target || !entry || (entry.kind !== "note" && entry.kind !== "handwriting")) return null;
    // A card added before a restart is not offered again: the note already holds its words.
    return { windowId: target.id, documentId: entry.id, title: entry.title, state: offers[card.key] ?? (alreadyInNote(card.body, entry.text) ? "added" : "offered") };
  }, [workspaceState.windows, library, offers]);
  /** The student pressed Apply: the note's own editor adds the card at its end. Nothing was written before this. */
  const addToNote = useCallback((card: CanvasCard) => {
    const offer = noteOffer(card);
    if (!offer || offer.state !== "offered") return;
    noteInbox.put(offer.documentId, cardToNoteBlocks(card.body, card.kind === "card" ? card.title : null));
    const target = workspace.state().windows.find((item) => item.id === offer.windowId);
    if (target?.minimized) workspace.restore(offer.windowId);
    workspace.focus(offer.windowId);
    workspace.reveal(offer.windowId);
    setOffers((now) => ({ ...now, [card.key]: "added" }));
    notice(`Added to ${offer.title}`);
  }, [noteOffer, workspace, notice]);
  const declineNote = useCallback((card: CanvasCard) => setOffers((now) => ({ ...now, [card.key]: "declined" })), []);

  const session = useMemo<SylvieCanvasSession | null>(() => (window ? {
    window, conversation, thread: key, rows, connections, writing, follow,
    setFollow: canvas.setFollow,
    reportHeight,
    move: (cardKey, x, y) => canvas.move(key, owner(cardKey), x, y),
    hide: (cardKey) => canvas.hide(key, owner(cardKey)),
    draft, setDraft, askAbout, send, answer, answering, answerInOwnWords, retry, askFocus,
    stop: () => turn.stop(),
    backToWindow: () => putSylvieInWindow(workspace, window.id),
    share, attachments, show, unattach, keepAsNote, noteOffer, addToNote, declineNote,
  } : null), [window, conversation, key, rows, connections, writing, follow, canvas, reportHeight, owner, draft, askAbout, send, answer, answering, answerInOwnWords, retry, askFocus, turn, workspace, share, attachments, show, unattach, keepAsNote, noteOffer, addToNote, declineNote]);
  return <Context.Provider value={session}>{children}</Context.Provider>;
}
