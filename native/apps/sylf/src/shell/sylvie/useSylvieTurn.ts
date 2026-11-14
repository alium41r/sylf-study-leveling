// One Sylvie turn at a time, on the one runtime (`system-messages/chat`): streamed text, honest status words, a proposal she signed, and its single-use
// confirmation. Quotas, tools and model choice stay on the server. Quick-ask and Workspace's Sylvie window both run on this, so there is one copy of the
// turn logic.
//
// The conversation is the hook's own (quick-ask), or the caller's when it passes `chatId` (a Workspace window keeps its thread in its tool state): the hook
// then reports a new conversation through `onSession` and never holds a second copy of the id. `persisted` is a proposal read back from the thread's last
// message, so one made before the window reopened can still be applied or set aside.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Backend, PickedFile } from "@sylf/backend";
import { describeFailureText } from "../account/failure";

export interface Proposal { chatId: number; token: string; summary: string }
export interface SylvieTurnOptions {
  /** The conversation, when the caller owns it. Leave it out for the hook to keep its own. */
  chatId?: number | null;
  /** Called when the server opens a conversation for this turn. */
  onSession?: (chatId: number) => void;
  /** A proposal read back from the conversation, offered when the turn itself made none. */
  persisted?: Proposal | null;
}

export function useSylvieTurn(backend: Backend | null, { chatId: controlled, onSession, persisted = null }: SylvieTurnOptions = {}) {
  const [asked, setAsked] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [ownChatId, setOwnChatId] = useState<number | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [planRequest, setPlanRequest] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const flight = useRef<AbortController | null>(null);
  useEffect(() => () => flight.current?.abort(), []);
  const owned = controlled !== undefined;
  const chatId = owned ? controlled : ownChatId;
  const session = useRef(onSession);
  session.current = onSession;
  const setChatId = useCallback((id: number | null) => {
    if (owned) { if (id !== null && id !== controlled) session.current?.(id); }
    else setOwnChatId(id);
  }, [owned, controlled]);

  /** Sends one message, with up to the server's limit of images. Resolves true when Sylvie answered, false when nothing was sent, it failed or was stopped. */
  const send = useCallback(async (message: string, images: PickedFile[] = []) => {
    const text = message.trim();
    if (!backend || working || (!text && !images.length)) return false;
    const controller = new AbortController();
    flight.current = controller;
    setAsked(text); setReply(""); setAnswer(null); setStatus(null); setFailure(null); setProposal(null); setPlanRequest(null); setWorking(true);
    let ok = false;
    try {
      const done = await backend.reads.sendToSylvie(text, chatId, { onDelta: setReply, onReset: () => setReply(""), onSession: setChatId, onStatus: setStatus }, controller.signal, images);
      setChatId(done.chatId); setAnswer(done.reply);
      if (done.pendingAction && done.chatId !== null) setProposal({ chatId: done.chatId, token: done.pendingAction.token, summary: done.pendingAction.summary });
      setPlanRequest(done.planRequest);
      backend.resources.invalidate("sylvie");
      ok = true;
    } catch (error) {
      if ((error as { kind?: string }).kind !== "cancelled") setFailure(describeFailureText(error));
    }
    if (flight.current === controller) { flight.current = null; setWorking(false); setStatus(null); }
    return ok;
  }, [backend, chatId, setChatId, working]);

  const found = proposal ?? persisted;
  const offered = found && found.token !== dismissed ? found : null;

  /** Applies exactly what the server signed, once. A newer message, an expired token or a changed calendar makes the server refuse in its own words. */
  const confirm = useCallback(async () => {
    if (!backend || !offered || working) return;
    setWorking(true); setConfirming(true); setFailure(null);
    try {
      await backend.reads.confirmSylvieAction(offered.chatId, offered.token);
      for (const tag of ["sylvie", "plan", "today", "progress"]) backend.resources.invalidate(tag);
    } catch (error) { setFailure(describeFailureText(error)); }
    setProposal(null); setDismissed(offered.token); setWorking(false); setConfirming(false);
  }, [backend, offered, working]);

  /** Stops a turn in flight and keeps what she had written so far on screen. The server may still finish and save the reply. */
  const stop = useCallback(() => {
    const controller = flight.current;
    if (!controller) return;
    flight.current = null;
    controller.abort();
    setWorking(false); setStatus(null);
  }, []);
  /** Stops a turn in flight and forgets its words. */
  const reset = useCallback(() => { flight.current?.abort(); flight.current = null; setAsked(null); setReply(""); setAnswer(null); setProposal(null); setPlanRequest(null); setFailure(null); setStatus(null); setWorking(false); }, []);
  /** Continue an earlier conversation (or start a fresh one with null). The words of the last turn are cleared, and the thread's own history is read by the caller. */
  const adopt = useCallback((id: number | null) => { reset(); if (!owned) setOwnChatId(id); }, [owned, reset]);
  const dismiss = useCallback(() => { if (offered) setDismissed(offered.token); setProposal(null); }, [offered]);
  return { asked, text: working ? reply : answer ?? reply, status, proposal: offered, planRequest, failure, working, confirming, chatId, send, confirm, adopt, dismiss, reset, stop };
}
