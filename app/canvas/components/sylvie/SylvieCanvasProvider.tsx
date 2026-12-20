"use client";
// Sylvie on the canvas, as one session the pieces of her canvas presence share: the cards in the world layer (SylvieLayer), the status pill
// over the canvas and the ask bar in the dock. It holds her conversation (the same useSylvieChat her window uses, so the same transport and
// the same /api routes), lays the cards out with the canvas owner's engine (layoutThread), keeps new places, hands a saved reply the places
// its live cards had, and moves the camera after the card she is writing while Follow is on. With no window on the canvas it holds nothing.
// Port of native's SylvieCanvasContext. Mount it only once the workspace engine is ready (CanvasScreen gates on useWorkspaceReady).
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSylvieChat } from "@/app/components/system/chat/useSylvieChat";
import type { SylvieQuestion, SylvieStep } from "@/lib/ai/sylvie/rich/trailers";
import type { Rect } from "@/lib/workspace/canvas";
import { useSylvieCanvasModel, useWorkspaceModel, useWorkspaceState } from "@/app/canvas/components/engine";
import { NEW_THREAD, layoutThread, threadKey } from "@/lib/workspace/sylvie-canvas";
import type { WorkspaceWindow } from "@/lib/workspace/windows";
import { sylvieConsent, useSylvieConsent } from "./consent";
import type { PlacedCard, ShareItem, SylvieCanvasSession, WorkspaceShare } from "./context";
import { treeBranches } from "./connectors";
import { toThread } from "./thread";
import { buildTurns, livePlaces } from "./turns";
import { buildSylvieWorkspace, shareLabel, shareableWindows } from "./workspace-context";

export { toThread } from "./thread";
export { useSylvieCanvas, type SylvieCanvasSession, type PlacedCard, type WorkspaceShare, type Connection } from "./context";

const FOLLOW_EVERY_MS = 320;
const TRUNK_REACH = 28 * 8;
const PLACE_WITHIN_MS = 900;

const savedSession = (window: WorkspaceWindow | null) => (window && typeof window.state.sessionId === "number" ? window.state.sessionId : null);

/**
 * Holds Sylvie's canvas session while she is on the canvas and publishes it upward (to the thin SylvieCanvasProvider in ./lazy). It renders
 * nothing, so the canvas under it is never remounted when this chunk arrives. It is only mounted when a Sylvie window is on the canvas.
 */
export default function SylvieSessionHost({ window, obstacles, publish }: { window: WorkspaceWindow | null; obstacles: readonly Rect[]; publish: (session: SylvieCanvasSession | null) => void }) {
  const workspace = useWorkspaceModel();
  const workspaceState = useWorkspaceState();
  const canvas = useSylvieCanvasModel();
  const canvasState = useSyncExternalStore(canvas.subscribe, canvas.state, canvas.state);
  const consent = useSylvieConsent();
  const windowId = window?.id ?? null;
  const windowRef = useRef(windowId);
  useEffect(() => { windowRef.current = windowId; });
  const onSession = useCallback((value: { sessionId?: number | null }) => { if (windowRef.current) workspace.patchTool(windowRef.current, { sessionId: value.sessionId ?? null }); }, [workspace]);
  const chat = useSylvieChat({ sessionId: savedSession(window), pageContext: { path: "/canvas" }, rich: true, surface: "canvas", enabled: !!window, onSession });
  const working = chat.busy;
  const key = threadKey(chat.sessionId);
  const [prefix, setPrefix] = useState(() => `l${Date.now().toString(36)}`);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [answering, setAnswering] = useState<SylvieQuestion | null>(null);
  const [askFocus, setAskFocus] = useState(0);

  const settledKey = window && !chat.loading ? key : null;
  useEffect(() => { if (window && settledKey) canvas.ensureThread(settledKey, { x: window.x, y: window.y }); }, [canvas, settledKey, windowId]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastKey = useRef(settledKey);
  useEffect(() => {
    if (settledKey === null) return;
    if (lastKey.current === NEW_THREAD && settledKey !== NEW_THREAD) canvas.renameThread(NEW_THREAD, settledKey);
    lastKey.current = settledKey;
  }, [canvas, settledKey]);
  // Leaving the canvas stops a turn here; her window starts its own.
  const { stop } = chat;
  const busyRef = useRef(working);
  useEffect(() => { busyRef.current = working; });
  useEffect(() => { if (!windowId && busyRef.current) stop(); }, [windowId, stop]);

  const thread = useMemo(() => toThread(chat.messages), [chat.messages]);
  const live = thread.live;
  const built = useMemo(() => buildTurns({ messages: thread.saved, live, prefix, proposal: null }), [thread.saved, live, prefix]);
  const canvasThread = canvasState.threads[key];
  const placed = useMemo(() => canvasThread?.cards ?? {}, [canvasThread]);
  const fallback = useMemo(() => livePlaces(built, prefix, placed), [built, prefix, placed]);
  const growing = useMemo(() => built.turns.flat().filter((card) => card.open).map((card) => card.key), [built]);
  const besideRects = useMemo(() => Object.fromEntries(workspaceState.windows.filter((item) => !item.minimized && item.id !== windowId).map((item) => [item.id, { x: item.x, y: item.y, width: item.width, height: item.height }])), [workspaceState.windows, windowId]);
  const layout = useMemo(() => (canvasThread ? layoutThread({ thread: canvasThread, turns: built.turns.map((row) => row.map((card) => ({ key: card.key, size: card.size, ...(card.below ? { below: card.below } : {}), ...(card.after ? { after: card.after } : {}), ...(card.transient ? { transient: true } : {}), ...(card.nearWindow && besideRects[card.nearWindow] ? { beside: besideRects[card.nearWindow] } : {}), ...(card.branch ? { lane: card.branch.key } : {}) }))), heights, obstacles, fallback, growing }) : null), [canvasThread, built, heights, obstacles, fallback, growing, besideRects]);

  // A place is kept only once every card has been measured, because each row starts below the real height of the rows above it.
  const allMeasured = !!layout && Object.keys(layout.rects).every((cardKey) => heights[cardKey] !== undefined);
  const pending = !!layout && !allMeasured && Object.keys(layout.added).length > 0;
  const [waited, setWaited] = useState(false);
  if (!pending && waited) setWaited(false);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setWaited(true), PLACE_WITHIN_MS);
    return () => clearTimeout(timer);
  }, [pending]);
  const measured = allMeasured || waited;
  useEffect(() => {
    if (!window || !layout || !measured) return;
    if (Object.keys(layout.added).length) canvas.place(key, layout.added);
    if (Object.keys(layout.widened).length) canvas.widen(key, layout.widened);
  }, [canvas, key, layout, window, measured]);
  // Once the live row has gone, its cards' places go to the saved reply or are forgotten.
  useEffect(() => {
    if (live) return;
    const leftovers = Object.keys(placed).filter((cardKey) => cardKey.startsWith(`${prefix}:`));
    if (!leftovers.length) return;
    const saved = Object.fromEntries(Object.entries(fallback).map(([to, from]) => [from, to]));
    canvas.renameCards(key, Object.fromEntries(leftovers.map((cardKey) => [cardKey, saved[cardKey] ?? null])));
  }, [canvas, key, fallback, placed, prefix, live]);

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
  const connections = useMemo(() => treeBranches(rows, working, TRUNK_REACH, besideRects), [rows, working, besideRects]);
  const writing = useMemo(() => {
    if (!working) return null;
    const row = rows[rows.length - 1] ?? [];
    return row.find((card) => card.open && card.kind !== "question") ?? row.at(-1) ?? null;
  }, [rows, working]);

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
  }, [follow, target]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(followTimer.current), []);
  const wasWorking = useRef(false);
  useEffect(() => {
    const finished = wasWorking.current && !working;
    wasWorking.current = working;
    if (!finished || !follow) return;
    const newest = [...(rows[rows.length - 1] ?? [])].sort((a, b) => b.rect.x - a.rect.x)[0];
    if (newest) { clearTimeout(followTimer.current); followTimer.current = setTimeout(() => workspace.revealArea(newest.rect), FOLLOW_EVERY_MS); }
  }, [working]); // eslint-disable-line react-hooks/exhaustive-deps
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

  // Card heights arrive from one shared observer, often many at once (a reply growing, a zoom); they are applied in one render per frame.
  const pendingHeights = useRef<Record<string, number>>({});
  const flushFrame = useRef(0);
  const reportHeight = useCallback((cardKey: string, height: number) => {
    pendingHeights.current[cardKey] = Math.ceil(height);
    if (flushFrame.current) return;
    flushFrame.current = requestAnimationFrame(() => {
      flushFrame.current = 0;
      const batch = pendingHeights.current;
      pendingHeights.current = {};
      setHeights((old) => {
        let next: Record<string, number> | null = null;
        for (const [cardKey, value] of Object.entries(batch)) if (old[cardKey] !== value) (next ??= { ...old })[cardKey] = value;
        return next ?? old;
      });
    });
  }, []);
  useEffect(() => () => { if (flushFrame.current) cancelAnimationFrame(flushFrame.current); }, []);
  const owner = useCallback((cardKey: string) => (placed[cardKey] ? cardKey : fallback[cardKey] ?? cardKey), [placed, fallback]);

  const { send: chatSend, setDraft: setChatDraft } = chat;
  const sendTurn = useCallback(async (text: string, asks: SylvieQuestion | null) => {
    if (busyRef.current) return false;
    setPrefix(`l${Date.now().toString(36)}`);
    canvas.setFollow(true);
    setAnswering(null);
    // What her open windows show is read now, at the moment of sending, and only with the student's consent.
    let workspaceNow: object | null = null;
    try { workspaceNow = buildSylvieWorkspace(sylvieConsent.get(), { state: workspace.state(), sylvieId: windowRef.current, entries: [] }); } catch { workspaceNow = null; }
    return chatSend(text, null, undefined, { ...(asks ? { asAnswer: true } : {}), workspace: workspaceNow });
  }, [canvas, chatSend, workspace]);
  const send = useCallback((text: string) => sendTurn(text, answering), [sendTurn, answering]);
  const answer = useCallback((question: SylvieQuestion, words: string) => sendTurn(words, question), [sendTurn]);
  const retry = useCallback((step: SylvieStep) => sendTurn(`Retry the step "${step.title}"`, null), [sendTurn]);
  const answerInOwnWords = useCallback((question: SylvieQuestion | null) => { setAnswering(question); if (question) setAskFocus((count) => count + 1); }, []);
  const askAbout = useCallback((title: string) => { setChatDraft(`About “${title}”: `); setTimeout(() => setAskFocus((count) => count + 1), 80); }, [setChatDraft]);

  const items = useMemo<ShareItem[]>(() => shareableWindows(workspaceState, windowId).map((item) => ({ window: item, label: shareLabel(item, []), shared: consent === "yes" && item.state.hiddenFromSylvie !== true })), [workspaceState, windowId, consent]);
  const share = useMemo<WorkspaceShare>(() => ({
    consent, items,
    answer: (next) => sylvieConsent.set(next),
    setShared: (id, shared) => workspace.patchTool(id, { hiddenFromSylvie: !shared }),
    collect: () => buildSylvieWorkspace(sylvieConsent.get(), { state: workspace.state(), sylvieId: windowRef.current, entries: [] }),
  }), [consent, items, workspace]);

  const status = useMemo(() => {
    const steps = live?.steps ?? [];
    const onStep = steps.find((step) => step.status === "searching" || step.status === "reading" || step.status === "thinking");
    if (onStep && live?.status) return live.status;
    return live?.text ? "Writing" : live?.status ?? "Thinking";
  }, [live]);

  const session = useMemo<SylvieCanvasSession | null>(() => (window ? {
    window, thread: key, rows, connections, writing, working, status, failure: chat.historyError || (chat.quotaReached ? "Daily AI message limit reached." : ""), follow,
    setFollow: canvas.setFollow,
    reportHeight,
    move: (cardKey, x, y) => canvas.move(key, owner(cardKey), x, y),
    hide: (cardKey) => canvas.hide(key, owner(cardKey)),
    draft: chat.draft, setDraft: setChatDraft, choices: chat.choices, askAbout, askFocus, send, answer, retry, answering, answerInOwnWords,
    stop: () => chat.stop(),
    backToWindow: () => workspace.patchTool(window.id, { presence: "window" }),
    share,
  } : null), [window, key, rows, connections, writing, working, status, chat.historyError, chat.quotaReached, chat.draft, chat.choices, chat.stop, follow, canvas, reportHeight, owner, setChatDraft, askAbout, askFocus, send, answer, retry, answering, answerInOwnWords, workspace, share]);
  useEffect(() => { publish(session); }, [publish, session]);
  useEffect(() => () => publish(null), [publish]);
  return null;
}
