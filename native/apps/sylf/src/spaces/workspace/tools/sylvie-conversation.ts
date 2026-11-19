// One Sylvie window's conversation, for either way it is shown: as a window (`SylvieTool`) or on the canvas (`SylvieCanvasProvider`).
// The thread lives in the window's tool state, the messages are read from the server, and the turn runs on `useSylvieTurn`, so the
// two presentations are one conversation with one engine, never two chats.
import { useCallback, useMemo, useState } from "react";
import type { Backend, PickedFile, SylvieAction, SylvieWorkspace } from "@sylf/backend";
import type { ToolState, WorkspaceWindow } from "@sylf/spaces";
import { useOptionalResource } from "../../../shell/backend";
import { toLiveResult } from "../../../shell/live-result";
import { sylvieSkills, sylvieThinking } from "../../../shell/sylvie/choices";
import { useSylvieTurn } from "../../../shell/sylvie/useSylvieTurn";

export function useSylvieConversation(backend: Backend | null, window: WorkspaceWindow | null, patch: (state: ToolState) => void, surface: "window" | "canvas" = "window", onAction?: (action: SylvieAction) => void) {
  const open = window !== null;
  const threadsResource = useMemo(() => (backend && open ? backend.resources.resource({ key: "sylvie-threads", tags: ["sylvie"], ttlMs: 60_000, load: (signal) => backend.reads.chats(signal) }) : null), [backend, open]);
  const threadsRead = useOptionalResource(threadsResource);
  const threads = threadsResource ? toLiveResult(threadsRead, threadsResource) : null;
  // A window that never chose a thread continues the latest one. "New" stores null, which is a fresh conversation until the server opens one.
  const chosen = window?.state.thread;
  const threadId = !window ? null : typeof chosen === "number" ? chosen : chosen === null ? null : threads?.data?.sessions[0]?.id ?? null;
  const messagesResource = useMemo(() => (!backend || threadId === null ? null : backend.resources.resource({ key: `sylvie-thread-${threadId}`, tags: ["sylvie"], ttlMs: 60_000, load: async (signal) => (await backend.reads.chatMessages(threadId, signal)).messages.filter((message) => message.type === "USER" || message.type === "INFO").reverse() })), [backend, threadId]);
  const messages = useOptionalResource(messagesResource)?.data ?? [];
  // A proposal she made before this window opened is read back from the thread's last message, so it can still be applied or set aside.
  const last = messages[messages.length - 1];
  const persisted = last && last.type !== "USER" && last.pendingAction && threadId !== null ? { chatId: threadId, token: last.pendingAction.token, summary: last.pendingAction.summary } : null;
  const onSession = useCallback((id: number) => patch({ thread: id }), [patch]);
  const turn = useSylvieTurn(backend, { chatId: threadId, onSession, persisted, surface, onAction });
  // How many messages the thread had when the last turn was sent. The live copy of a turn steps aside once the thread's own record of it has loaded.
  const [baseline, setBaseline] = useState<{ thread: number | null; count: number } | null>(null);
  const base = baseline === null ? messages.length : baseline.thread === threadId ? baseline.count : 0;
  const recorded = baseline !== null && messages.length >= base + 2;
  const live = turn.working || (turn.asked !== null && !turn.failure && !recorded);
  // While the live copy shows, the thread's own copy of the same turn (the server saves the question first, and a new thread loads mid-turn) waits.
  const shown = live ? messages.slice(0, base) : messages;

  /**
   * Sends one message (an answer to her question when `answering` names it). Resolves true when Sylvie answered; the caller puts the words back
   * when it did not. The student's choices go with it: how hard she thinks (this device's preference) and what to make (this window's).
   */
  const windowId = window?.id ?? null;
  const send = useCallback(async (text: string, images: PickedFile[] = [], extra: { answering?: string | null; workspace?: SylvieWorkspace | null } = {}) => {
    if ((!text.trim() && !images.length) || turn.working) return false;
    setBaseline({ thread: threadId, count: messages.length });
    return turn.send(text, images, { ...extra, thinking: sylvieThinking.level(), skills: sylvieSkills.get(windowId) });
  }, [turn, threadId, messages.length, windowId]);
  // What to make belongs to the conversation: another conversation starts with nothing chosen.
  const switchTo = useCallback((thread: number | null) => { turn.reset(); setBaseline(null); if (windowId) sylvieSkills.clear(windowId); patch({ thread }); }, [turn, patch, windowId]);

  return { loading: !!window && !threads, threads: threads?.data?.sessions ?? [], threadId, messages, shown, live, turn, send, switchTo };
}

export type SylvieConversation = ReturnType<typeof useSylvieConversation>;
