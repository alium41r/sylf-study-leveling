// One Sylvie turn at a time, on the one runtime (`system-messages/chat`): streamed text, honest status words, a proposal she signed, and its single-use
// confirmation. Quotas, tools and model choice stay on the server. Quick-ask and Workspace's Sylvie window both run on this, so there is one copy of the
// turn logic.
//
// The conversation is the hook's own (quick-ask), or the caller's when it passes `chatId` (a Workspace window keeps its thread in its tool state): the hook
// then reports a new conversation through `onSession` and never holds a second copy of the id. `persisted` is a proposal read back from the thread's last
// message, so one made before the window reopened can still be applied or set aside.
//
// On the canvas (`surface: "canvas"`) she can also show the steps she is taking and end a turn on a question. `steps` and `question` are the
// live turn's, as the server streams them; a reply read back from the thread carries its own (`readSylvieTrailers`). So are `sources`, the pages
// she found and read on the web for her steps (Stage 5).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Backend, PickedFile, SylvieAction, SylvieQuestion, SylvieSkill, SylvieSource, SylvieStep, SylvieStepEvent, SylvieThinking, SylvieWorkspace, SylvieSendOptions } from "@sylf/backend";
import { describeFailureText } from "../account/failure";

export interface Proposal { chatId: number; token: string; summary: string }
export interface SylvieTurnOptions {
  /** The conversation, when the caller owns it. Leave it out for the hook to keep its own. */
  chatId?: number | null;
  /** Called when the server opens a conversation for this turn. */
  onSession?: (chatId: number) => void;
  /** A proposal read back from the conversation, offered when the turn itself made none. */
  persisted?: Proposal | null;
  /** Where she is drawn: the canvas lets her show steps and ask a question. A window turn is sent exactly as before. */
  surface?: "window" | "canvas";
  /** Canvas turns only: a window she asked to bring forward. The caller checks it against what it shared before opening anything. */
  onAction?: (action: SylvieAction) => void;
}

/** The server allows 8 steps a turn; so does the screen. */
const STEP_LIMIT = 8;
/** A step she showed or updated, merged into the turn's list: a new step needs its title, an update keeps the rest of what was shown. */
/**
 * Whether a stopped turn leaves anything on screen. One stopped before she showed anything (no words, steps, pages or question) is gone: the
 * student's words go back into the ask bar to send again. Before Stage 6 it stayed, with her "Thinking" card, for good (Stage 6 live run).
 */
export const keepsAfterStop = (shown: { reply: string; steps: number; sources: number; question: boolean }) => !!shown.reply.trim() || shown.steps > 0 || shown.sources > 0 || shown.question;

export function mergeStep(steps: readonly SylvieStep[], event: SylvieStepEvent): SylvieStep[] {
  const at = steps.findIndex((step) => step.id === event.id);
  if (at === -1) return event.title && steps.length < STEP_LIMIT ? [...steps, { ...event, title: event.title }] : [...steps];
  const known = steps[at]!;
  const next: SylvieStep = { id: known.id, title: event.title ?? known.title, ...(event.detail ?? known.detail ? { detail: event.detail ?? known.detail } : {}), status: event.status, ...(event.note ? { note: event.note } : {}) };
  return steps.map((step, index) => (index === at ? next : step));
}

export function useSylvieTurn(backend: Backend | null, { chatId: controlled, onSession, persisted = null, surface = "window", onAction }: SylvieTurnOptions = {}) {
  const [asked, setAsked] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [ownChatId, setOwnChatId] = useState<number | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [planRequest, setPlanRequest] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [steps, setSteps] = useState<SylvieStep[]>([]);
  const [question, setQuestion] = useState<SylvieQuestion | null>(null);
  const [sources, setSources] = useState<SylvieSource[]>([]);
  /** The question this turn answers, while it is being sent. */
  const [answering, setAnswering] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  /** What the turn in flight has shown so far, read when it is stopped. */
  const shown = useRef({ reply: "", steps: 0, sources: 0, question: false });
  const [confirming, setConfirming] = useState(false);
  const flight = useRef<AbortController | null>(null);
  useEffect(() => () => flight.current?.abort(), []);
  const owned = controlled !== undefined;
  const chatId = owned ? controlled : ownChatId;
  const session = useRef(onSession);
  session.current = onSession;
  const actions = useRef(onAction);
  actions.current = onAction;
  const setChatId = useCallback((id: number | null) => {
    if (owned) { if (id !== null && id !== controlled) session.current?.(id); }
    else setOwnChatId(id);
  }, [owned, controlled]);

  /**
   * Sends one message, with up to the server's limit of images. `answering` is the id of her question it answers; `workspace` is what the
   * student's open windows show, on the canvas and only with their consent. `thinking` and `skills` are the student's choices (Stage 6); `focusContext` and `focus` are what
   * the Focus Space shares. Resolves true when Sylvie answered, false when nothing was sent, it failed or was stopped.
   */
  const send = useCallback(async (message: string, images: PickedFile[] = [], { answering: answers = null, workspace = null, thinking = null, skills = null, focusContext = null, focus = null }: { answering?: string | null; workspace?: SylvieWorkspace | null; thinking?: SylvieThinking | null; skills?: readonly SylvieSkill[] | null; focusContext?: SylvieSendOptions["focusContext"]; focus?: SylvieSendOptions["focus"] } = {}) => {
    const text = message.trim();
    if (!backend || working || (!text && !images.length)) return false;
    const controller = new AbortController();
    flight.current = controller;
    setAsked(text); setReply(""); setAnswer(null); setStatus(null); setFailure(null); setProposal(null); setPlanRequest(null); setSteps([]); setQuestion(null); setSources([]); setAnswering(answers); setWorking(true);
    shown.current = { reply: "", steps: 0, sources: 0, question: false };
    let ok = false;
    try {
      const turn = {
        onDelta: (words: string) => { shown.current.reply = words; setReply(words); }, onSession: setChatId, onStatus: setStatus,
        // A fallback attempt starts her reply again, and with it her steps, sources and question.
        onReset: () => { shown.current = { reply: "", steps: 0, sources: 0, question: false }; setReply(""); setSteps([]); setQuestion(null); setSources([]); },
        onStep: (event: SylvieStepEvent) => { shown.current.steps++; setSteps((old) => mergeStep(old, event)); },
        // The stream reader keeps the turn's pages, merged and bounded as the server keeps them.
        onSource: (_source: SylvieSource, all: SylvieSource[]) => { shown.current.sources = all.length; setSources(all); },
        onQuestion: (asking: SylvieQuestion) => { shown.current.question = true; setQuestion(asking); },
        onAction: (action: SylvieAction) => { if (flight.current === controller) actions.current?.(action); },
      };
      const done = await backend.reads.sendToSylvie(text, chatId, turn, controller.signal, { surface, answering: answers, images, ...(surface === "canvas" && workspace ? { workspace } : {}), ...(thinking ? { thinking } : {}), ...(skills?.length ? { skills } : {}), ...(focusContext ? { focusContext } : {}), ...(focus ? { focus } : {}) });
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
  }, [backend, chatId, setChatId, working, surface]);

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
    if (!keepsAfterStop(shown.current)) setAsked(null);
  }, []);
  /** Stops a turn in flight and forgets its words. */
  const reset = useCallback(() => { flight.current?.abort(); flight.current = null; setAsked(null); setReply(""); setAnswer(null); setProposal(null); setPlanRequest(null); setFailure(null); setStatus(null); setSteps([]); setQuestion(null); setSources([]); setAnswering(null); setWorking(false); }, []);
  /** Continue an earlier conversation (or start a fresh one with null). The words of the last turn are cleared, and the thread's own history is read by the caller. */
  const adopt = useCallback((id: number | null) => { reset(); if (!owned) setOwnChatId(id); }, [owned, reset]);
  const dismiss = useCallback(() => { if (offered) setDismissed(offered.token); setProposal(null); }, [offered]);
  return { asked, text: working ? reply : answer ?? reply, status, steps, question, sources, answering, proposal: offered, planRequest, failure, working, confirming, chatId, send, confirm, adopt, dismiss, reset, stop };
}
