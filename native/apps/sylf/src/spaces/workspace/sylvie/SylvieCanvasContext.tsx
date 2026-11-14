// Sylvie on the canvas, as one session the three pieces of her canvas presence share: the cards in the world layer (`SylvieLayer`), the
// status pill over the canvas and the ask bar in the Command Center's shelf. It holds her conversation (the same hook her window uses),
// lays the cards out with the canvas owner's engine (`layoutThread`), keeps new places, hands a saved reply the places its live cards
// had, and moves the camera after the card she is writing while Follow is on. It is always mounted, so Workspace's tree never changes
// shape when she moves between her window and the canvas; with no window on the canvas it holds nothing and runs nothing.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NEW_THREAD, layoutThread, threadKey, type Rect, type WorkspaceWindow } from "@sylf/spaces";
import { useLiveBackend } from "../../../shell/backend";
import { useSylvieCanvasModel, useSylvieCanvasState, useWorkspaceModel } from "../../../shell/context";
import { useSylvieConversation, type SylvieConversation } from "../tools/sylvie-conversation";
import { putSylvieInWindow } from "./presence";
import { buildTurns, livePlaces, type CanvasCard } from "./turns";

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
  send(text: string): Promise<boolean>;
  stop(): void;
  backToWindow(): void;
}

const Context = createContext<SylvieCanvasSession | null>(null);
/** The session while Sylvie is on the canvas, or null. */
export const useSylvieCanvas = () => useContext(Context);

export function SylvieCanvasProvider({ window, obstacles, children }: { window: WorkspaceWindow | null; obstacles: readonly Rect[]; children: ReactNode }) {
  const backend = useLiveBackend();
  const workspace = useWorkspaceModel();
  const canvas = useSylvieCanvasModel();
  const canvasState = useSylvieCanvasState();
  const windowId = window?.id ?? null;
  const patch = useCallback((state: Parameters<typeof workspace.patchTool>[1]) => { if (windowId) workspace.patchTool(windowId, state); }, [workspace, windowId]);
  const conversation = useSylvieConversation(backend, window, patch);
  const { turn, shown, live: showingLive } = conversation;
  const key = threadKey(conversation.threadId);
  const [prefix, setPrefix] = useState(() => `l${Date.now().toString(36)}`);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState("");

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

  const live = showingLive && turn.asked !== null ? { asked: turn.asked, text: turn.text, working: turn.working, status: turn.status } : null;
  const built = useMemo(() => buildTurns({ messages: shown, live, prefix, proposal: turn.proposal }), [shown, live?.asked, live?.text, live?.working, live?.status, prefix, turn.proposal]);
  const thread = canvasState.threads[key];
  const placed = useMemo(() => thread?.cards ?? {}, [thread]);
  const fallback = useMemo(() => livePlaces(built, prefix, placed), [built, prefix, placed]);
  const growing = useMemo(() => built.turns.flat().filter((card) => card.open).map((card) => card.key), [built]);
  const layout = useMemo(() => (thread ? layoutThread({ thread, turns: built.turns.map((row) => row.map((card) => ({ key: card.key, size: card.size }))), heights, obstacles, fallback, growing }) : null), [thread, built, heights, obstacles, fallback, growing]);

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
  // Branches: across each row from left to right, and down from each row's first card to the next row's.
  const connections = useMemo(() => {
    const list: Connection[] = [];
    const sorted = rows.map((row) => row.filter((card) => !card.provisional).sort((a, b) => a.rect.x - b.rect.x || a.rect.y - b.rect.y));
    sorted.forEach((row, index) => {
      const active = turn.working && index === sorted.length - 1;
      for (let at = 1; at < row.length; at++) list.push({ from: row[at - 1]!.rect, to: row[at]!.rect, key: `${row[at - 1]!.key}>${row[at]!.key}`, active });
      // The trunk joins a turn to the one above it in the same column; a turn that starts a new column starts a new branch.
      const above = sorted[index - 1]?.[0];
      if (above && row[0] && row[0].rect.y > above.rect.y && Math.abs(row[0].rect.x - above.rect.x) <= TRUNK_REACH) list.push({ from: above.rect, to: row[0].rect, key: `${above.key}>${row[0].key}`, active });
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
  const send = useCallback(async (text: string) => {
    setPrefix(`l${Date.now().toString(36)}`);
    canvas.setFollow(true);
    return conversation.send(text);
  }, [canvas, conversation]);

  const session = useMemo<SylvieCanvasSession | null>(() => (window ? {
    window, conversation, thread: key, rows, connections, writing, follow,
    setFollow: canvas.setFollow,
    reportHeight,
    move: (cardKey, x, y) => canvas.move(key, owner(cardKey), x, y),
    hide: (cardKey) => canvas.hide(key, owner(cardKey)),
    draft, setDraft, send,
    stop: () => turn.stop(),
    backToWindow: () => putSylvieInWindow(workspace, window.id),
  } : null), [window, conversation, key, rows, connections, writing, follow, canvas, reportHeight, owner, draft, send, turn, workspace]);
  return <Context.Provider value={session}>{children}</Context.Provider>;
}
