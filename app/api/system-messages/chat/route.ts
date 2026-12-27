import { boundSylvieToolResult } from "@/lib/ai/sylvie/tool-context";
import { SYLVIE_SERVER_TIMEOUT_MS, SYLVIE_REASONING_TIMEOUT_MS } from "@/lib/ai/client-budget";
import { withAiRequest, setAiUser, aiRequestSignal } from "@/lib/ai/telemetry";
import { streamChat, type ChatStreamSink } from "@/lib/ai/sylvie/chat-stream-server";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { ChatImageError, prepareChatImages, inlineImageParts, readImageForm, formImages, parseImageReferences } from "@/lib/ai/sylvie/images-server";
import { encodeStoredImages, storedImages, saveChatImages, readChatImage, signedChatImage, removeChatImages, exposeChatImages } from "@/lib/ai/sylvie/image-storage";
import { executeChatTool } from "@/lib/ai/chat-tool-executor";
import { LLMFactory } from "@/lib/ai/providers/factory";
import { LLMProviderError, NormalizedMessage, LLMUsage } from "@/lib/ai/providers/types";
import { reserveQuota, releaseQuota } from "@/lib/ai/usage-limiter";
import { AI_LIMITS, DEEPSEEK_MODELS, GEMINI_MODELS, GROQ_MODELS } from "@/lib/ai/config";
import { resolveCheapAnswer } from "@/lib/ai/cheap-answers";
import { logAiUsage } from "@/lib/ai/usage-logger";
import { TimezoneService } from "@/lib/timezone-service";
import { getUserTimezone } from "@/lib/timezone-server";
import { buildSystemInstruction, buildVerbosityDirective, canvasInstructions, chatInstructions } from "@/lib/ai/prompts";
import { formatSylvieWorkspace, parseSylvieWorkspace, workspaceDocuments } from "@/lib/ai/sylvie/workspace-context";
import { INSTANT_INSTRUCTION, canvasRoundMs, parseSylvieSkills, parseSylvieThinking, skillsInstruction, thinkingOptions } from "@/lib/ai/sylvie/turn-options";
import { CANVAS_LIMITS, CANVAS_TOOLS, CANVAS_TOOL_NAMES, CHAT_TOOLS, SYLVIE_TURN_WEIGHT, usesCanvasRuntime, attachCanvasTrailers, canvasHistoryContent, createCanvasTurn, neutralizeMarkdownImages, parseAnswering, parseSylvieSurface, readCanvasQuestion, readCanvasSources, recordCanvasAnswer, rescueLeakedQuestion, stripCanvasTrailers, type CanvasTurn, repeatsEarlier, roundWords, stoppedReply } from "@/lib/ai/sylvie/canvas-tools";
import { RESEARCH_TOOLS, RESEARCH_TOOL_NAMES, createCanvasResearch, linksIn, type ResearchBudget } from "@/lib/ai/sylvie/canvas-research";
import { focusRecap, formatSylvieFocusContext, resolveFocusContext } from "@/lib/ai/sylvie/focus-context";
import { normalizeSylviePage, formatSylviePage, boundSylvieHistory, selectSylvieTools, isSylvieCalendarRequest } from "@/lib/ai/sylvie/turn-context";
import { CALENDAR_MUTATION_TOOLS } from "@/lib/ai/sylvie/calendar-contracts";
import { prepareCalendarOperation, validateCalendarProposal, reviewCalendarBatch, withCalendarReadScope, calendarToolFailure } from "@/lib/ai/sylvie/calendar-tools";
import { retrieveSylvieKnowledge, formatSylvieKnowledge } from "@/lib/ai/sylvie/knowledge";
import { isPlanningRequest, preparePlannerHandoff, prepareStructuredPlannerHandoff } from "@/lib/ai/sylvie/planner-bridge";
import { MUTATION_TOOLS, stageSylvieAction, readSylvieAction, attachSylvieAction, parseSylvieAction, type SylvieOperation, earlierProposalNote } from "@/lib/ai/sylvie/action-server";
import { stripSylvieAction } from "@/lib/ai/sylvie/action";
import { shortSylfIntroduction } from "@/lib/ai/sylvie/quick-replies";
import { attachPlannerHandoff } from "@/lib/ai/sylvie/planner-message";
import { signConfirmationToken } from "@/lib/ai/tool-confirmation";
import { markOutputLimit } from "@/lib/ai/sylvie/completion";

// Covers the shared deadline plus final persistence/telemetry on Vercel.
export const maxDuration = 300;

import type { ChatSession } from "@prisma/client";
import type { IntentParams } from "@/lib/ai/intents/registry";


const MAX_TOOL_ITERATIONS = AI_LIMITS.maxToolIterations;

/** A canvas read that runs past its time is reported to her as a failure, so it can become a failed step. The read itself is not cancelled. */
const READ_TIMED_OUT = Symbol("read timed out");
function readWithin<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(READ_TIMED_OUT), ms); })]).finally(() => clearTimeout(timer));
}

// ── Per-session memory of the last cheap answer, so conversational
//    follow-ups ("what about yesterday?", "and my xp?") can resolve
//    deterministically too. In-memory with TTL — a miss just means the
//    follow-up falls through to the LLM. ──
const cheapContextMemory = new Map<
  string,
  { intentId: string; params: IntentParams; at: number }
>();
const CHEAP_CONTEXT_TTL_MS = 10 * 60 * 1000;
const CHEAP_CONTEXT_MAX = 500;

function cheapContextKey(userId: number, sessionIdStr: string | null): string {
  return `${userId}:${sessionIdStr ?? "new"}`;
}

function rememberCheapContext(
  userId: number,
  sessionIdStr: string | null,
  intentId: string,
  params: IntentParams
) {
  const entry = { intentId, params, at: Date.now() };
  cheapContextMemory.set(cheapContextKey(userId, sessionIdStr), entry);
  if (cheapContextMemory.size > CHEAP_CONTEXT_MAX) {
    const oldest = [...cheapContextMemory.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) cheapContextMemory.delete(oldest[0]);
  }
}

function recallCheapContext(userId: number, sessionIdStr: string | null) {
  if (!sessionIdStr) return null; // A new conversation has no prior context.
  const key = cheapContextKey(userId, sessionIdStr);
  const entry = cheapContextMemory.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > CHEAP_CONTEXT_TTL_MS) {
    cheapContextMemory.delete(key);
    return null;
  }
  return entry;
}

/** Strip any legacy `<!-- model: X -->` marker so it never reaches the model. */
function stripModelMarkers(text: string): string {
  return stripSylvieAction(text || "").replace(/\s*<!--\s*model:[^>]*-->\s*/gi, "").trim();
}

class RouteError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Resolve (or create) the chat session for a request, with the same
 * IDOR guard used everywhere: the session must belong to this user.
 */
async function resolveChatSession(
  sessionIdStr: string | null,
  userId: number,
  fallbackTitle: string
): Promise<{ sessionId: number; newSession: ChatSession | null }> {
  if (sessionIdStr) {
    const sessionId = Number(sessionIdStr);
    if (!Number.isSafeInteger(sessionId) || sessionId <= 0) throw new RouteError("Invalid session id", 400);

    const sessionRecord = await prisma.chatSession.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    });
    if (!sessionRecord || sessionRecord.userId !== userId) {
      throw new RouteError("Unauthorized session access", 403);
    }
    return { sessionId, newSession: null };
  }

  const newSession = await prisma.chatSession.create({
    data: { userId, title: fallbackTitle },
  });
  return { sessionId: newSession.id, newSession };
}

export async function POST(req: NextRequest) {
  if (req.headers.get("accept")?.includes("text/event-stream")) return streamChat(req, sink => respond(req, sink));
  return respond(req);
}

async function respond(req: NextRequest, stream?: ChatStreamSink) {
  return withCalendarReadScope(() => withAiRequest({ feature: "chat", workload: "sylvie", signal: AbortSignal.any([stream?.signal ?? req.signal, AbortSignal.timeout(SYLVIE_SERVER_TIMEOUT_MS)]) }, async () => {
  let sessionUserId: number | null = null;
  let quotaReserved = false;
  try {
    const session = await getSession(req);
    if (session) setAiUser(session.userId);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.userId;
    sessionUserId = userId;
    if (req.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ error: "Cross-site request rejected." }, { status: 403 });

    // ── Parse the request body (before quota so deterministic replies
    //    can be served without touching the LLM quota pool) ──
    let messageText = "";
    let imageFiles: File[] = [];
    let imageReferences: ReturnType<typeof parseImageReferences> = [];
    let sessionIdStr: string | null = null;
    let modelPreference = "auto";
    let contextOverride: Record<string, unknown> | null = null;
    let pageInput: unknown;
    let confirmationToken: unknown;
    // Sylf Native's canvas and the website's chat (opt-in). Without these fields a request is exactly what it always was.
    let surfaceInput: unknown;
    let answeringInput: unknown;
    let workspaceInput: unknown;
    // The student's choices for a turn: how hard she thinks (absent, Instant), and what to make in this reply (absent, nothing is added).
    let thinkingInput: unknown;
    let skillsInput: unknown;
    let focusContextInput: unknown;

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data") || contentType.includes("application/x-www-form-urlencoded")) {
      const formData = await readImageForm(req);
      messageText = (formData.get("message") as string) || "";
      imageFiles = formImages(formData);
      imageReferences = parseImageReferences(formData.get("imageReferences"));
      sessionIdStr = formData.get("sessionId") as string | null;
      modelPreference = (formData.get("modelPreference") as string) || "auto";
      confirmationToken = formData.get("confirmationToken");
      surfaceInput = formData.get("surface");
      answeringInput = formData.get("answering");
      workspaceInput = formData.get("workspace");
      thinkingInput = formData.get("thinking");
      skillsInput = formData.get("skills");
      focusContextInput = formData.get("focusContext") ?? formData.get("focus");
      const pageStr = formData.get("pageContext");
      if (typeof pageStr === "string" && pageStr.length <= 500) {
        try { pageInput = JSON.parse(pageStr); } catch {}
      }
      const overrideStr = formData.get("contextOverride") as string | null;
      if (overrideStr) {
        try {
          const value: unknown = JSON.parse(overrideStr);
          if (value && typeof value === "object" && !Array.isArray(value)) contextOverride = value as Record<string, unknown>;
        } catch {}
      }
    } else {
      const body = await req.json().catch(() => ({}));
      messageText = body.message || "";
      sessionIdStr = body.sessionId ? String(body.sessionId) : null;
      modelPreference = body.modelPreference || "auto";
      contextOverride = body.contextOverride && typeof body.contextOverride === "object" && !Array.isArray(body.contextOverride) ? body.contextOverride : null;
      pageInput = body.pageContext;
      confirmationToken = body.confirmationToken;
      imageReferences = parseImageReferences(body.imageReferences);
      surfaceInput = body.surface;
      answeringInput = body.answering;
      workspaceInput = body.workspace;
      thinkingInput = body.thinking;
      skillsInput = body.skills;
      focusContextInput = body.focusContext ?? body.focus;
    }
    const surface = parseSylvieSurface(surfaceInput);
    const canvas = surface === "canvas";
    // The canvas and the website's chat share one runtime (display tools, research, every round's words, trailers). Only the canvas has a
    // Workspace (shared windows, `openWindow`, `canvas.md`); the chat has `chat.md` instead. A window turn has neither.
    const rich = usesCanvasRuntime(surface);
    // The id of the question this message answers. Checked against the conversation below; an answer never takes a shortcut.
    const answering = parseAnswering(answeringInput);
    // What the student's open windows show, sent only with their consent (its presence is the consent), on the canvas only. Checked and
    // bounded; it goes into this turn's prompt as untrusted reference data and is never stored. A window turn ignores the field.
    const workspace = canvas ? parseSylvieWorkspace(workspaceInput) : null;
    // Checked against strict allowlists (`turn-options.ts`). No level, or an unknown one, is Instant; null is the website's Auto.
    const thinkingLevel = parseSylvieThinking(thinkingInput);
    const skills = parseSylvieSkills(skillsInput);
    const hasFocusContext = focusContextInput !== undefined && focusContextInput !== null && focusContextInput !== "";

    if (typeof messageText !== "string" || typeof modelPreference !== "string") {
      return NextResponse.json({ error: "Invalid message." }, { status: 400 });
    }
    const imageFollowup = !imageFiles.length && !/\b(?:upload|attach|remove|delete)\b|\b(?:image|photo|picture)\s+(?:feature|support|limit|storage|privacy|attachment)s?\b/i.test(messageText) && /\b(?:this|that|the|previous|last|first|second)\s+(?:image|screenshot|diagram|photo|picture)\b/i.test(messageText);
    const hasImageInput = imageFiles.length > 0 || imageReferences.length > 0 || imageFollowup;
    if (imageFiles.length + imageReferences.length > 4) throw new ChatImageError("Attach up to 4 images at a time.");
    if (hasImageInput && modelPreference === "groq") throw new ChatImageError("The selected Groq model does not support images. Choose Auto, DeepSeek or Gemini.");
    // Legacy focus clients may supply a subject, never a trusted instruction.
    const page = normalizeSylviePage(pageInput ?? (contextOverride?.mode === "focus"
      ? { path: "/focus", subject: contextOverride.subject } : undefined));

    if (confirmationToken) {
      if (!sessionIdStr) throw new RouteError("A chat session is required to confirm a change.", 400);
      const resolved = await resolveChatSession(sessionIdStr, userId, "");
      const action = readSylvieAction(confirmationToken, userId, resolved.sessionId);
      if (!action) throw new RouteError("This confirmation is invalid or expired. Please request the change again.", 409);
      const proposal = await prisma.systemMessage.findFirst({
        where: { id: action.messageId, userId, sessionId: resolved.sessionId, type: "INFO" },
      });
      const pending = proposal && parseSylvieAction(proposal.content, userId, resolved.sessionId, proposal.id);
      if (!pending || pending.token !== confirmationToken) throw new RouteError("This change was already confirmed or is no longer available.", 409);
      const calendarOperations = action.operations.filter(o => CALENDAR_MUTATION_TOOLS.has(o.name));
      if (calendarOperations.length) {
        const newerTurn = await prisma.systemMessage.findFirst({ where: { userId, sessionId: resolved.sessionId, type: "USER", id: { gt: proposal.id } }, select: { id: true } });
        if (newerTurn) throw new RouteError("This preview was superseded by a later message. Review the latest proposal.", 409);
        try { for (const operation of calendarOperations) await validateCalendarProposal(operation.args, userId); }
        catch { throw new RouteError("The calendar changed or could not be checked. Refresh the calendar and request a new proposal; nothing was changed.", 409); }
      }
      // Claim the stored proposal once BEFORE executing; concurrent/retried clicks cannot replay it.
      const claimed = await prisma.systemMessage.updateMany({
        where: { id: proposal.id, userId, sessionId: resolved.sessionId, content: proposal.content },
        data: { content: stripSylvieAction(proposal.content) },
      });
      if (claimed.count !== 1) throw new RouteError("This change was already confirmed.", 409);
      const outcomes: string[] = [];
      let calendarChanged = false;
      for (const operation of action.operations) {
        const args = { ...operation.args };
        // Preserve the existing executor's bulk-deletion handshake behind the signed exact preview.
        let legacyAction: string | undefined;
        if (operation.name === "deleteAllTasks") legacyAction = "DELETE_ALL_TASKS";
        if (operation.name === "deleteGoal" && (args.deleteAll === true || (Array.isArray(args.searchTitles) && args.searchTitles.length > 1)))
          legacyAction = args.deleteAll === true ? "DELETE_ALL_GOALS" : "DELETE_GOALS_BATCH";
        if (operation.name === "deleteQuest" && (args.deleteAll === true || (Array.isArray(args.searchTitles) && args.searchTitles.length > 1)))
          legacyAction = args.deleteAll === true ? "DELETE_ALL_QUESTS" : "DELETE_QUESTS_BATCH";
        if (legacyAction) args.confirmationToken = signConfirmationToken(legacyAction, userId);
        let result;
        try { result = await executeChatTool(operation.name, args, userId); }
        catch { result = { error: "The change could not be completed. Please check the current data before trying again." }; }
        if (result.calendarChanged) calendarChanged = true;
        outcomes.push(result.requiresPlannerReview ? "This task belongs to a saved study plan. Review the adjustment in [Planner](/system?tab=planner); its schedule was not changed."
          : result.error ? `Couldn’t apply ${operation.name}: ${String(result.error)}`
          : result.status === "REQUIRES_CONFIRMATION" ? String(result.message)
          : typeof result.message === "string" ? result.message
          : `Applied ${operation.name}.`);
        if (result.error || result.status === "REQUIRES_CONFIRMATION") {
          if (outcomes.length < action.operations.length) outcomes.push("The remaining changes were not attempted.");
          break;
        }
      }
      const userMessage = await prisma.systemMessage.create({ data: {
        userId, sessionId: resolved.sessionId, content: "Confirm change", type: "USER", read: true,
      } });
      const reply = outcomes.join("\n");
      const aiMessage = await prisma.systemMessage.create({ data: {
        userId, sessionId: resolved.sessionId, content: reply, type: "INFO", read: false, modelUsed: "Confirmed action (no LLM)",
      } });
      return NextResponse.json({ userMessage, aiMessage, reply, message: reply, calendarChanged, sessionId: resolved.sessionId, modelUsed: "DETERMINISTIC", modelDisplayName: "Confirmed action (no LLM)" });
    }

    // S4: bounded prompt input — prevents multi-MB messages being injected
    // into LLM prompts (cost amplification).
    if (typeof messageText === "string" && messageText.length > 4000) {
      return NextResponse.json(
        { error: "Message is too long (max 4000 characters)." },
        { status: 400 }
      );
    }

    if (!messageText && !hasImageInput) {
      return NextResponse.json({ error: "Empty message" }, { status: 400 });
    }

    const resolvedFocusContext = hasFocusContext ? await resolveFocusContext(userId, focusContextInput) : null;

    // ── Cheap-Answer Engine: easy low-reasoning questions from every genre
    //    are answered deterministically (math, units, dates, app stats…)
    //    before the LLM — no tokens, no quota, saved to the session. ──
    if (!hasImageInput && messageText && !contextOverride && modelPreference === "auto" && !answering && !workspace && !skills && !isSylvieCalendarRequest(messageText, [], page)) {
      const cheapContext = recallCheapContext(userId, sessionIdStr);
      const recap = focusRecap(messageText, resolvedFocusContext);
      const cheap = recap ? { content: recap } : await resolveCheapAnswer(userId, messageText, cheapContext);
      if (cheap) {
        try {
          const fallbackTitle =
            messageText.length > 30 ? messageText.slice(0, 30) + "..." : messageText;
          const { sessionId: detSessionId, newSession: detNewSession } =
            await resolveChatSession(sessionIdStr, userId, fallbackTitle);
          stream?.session({ sessionId: detSessionId, session: detNewSession });

          const detUserMessage = await prisma.systemMessage.create({
            data: {
              userId,
              sessionId: detSessionId,
              content: messageText,
              type: "USER",
              read: true,
            },
          });
          const detAiMessage = await prisma.systemMessage.create({
            data: {
              userId,
              sessionId: detSessionId,
              content: cheap.content,
              type: "INFO",
              read: false,
              modelUsed: "Deterministic (no LLM)",
            },
          });


          if ("intentId" in cheap) rememberCheapContext(userId, String(detSessionId), cheap.intentId, cheap.params);
          return NextResponse.json(
            {
              userMessage: detUserMessage,
              aiMessage: { ...detAiMessage, modelUsed: "Deterministic" },
              reply: cheap.content,
              message: cheap.content,
              sessionId: detSessionId,
              session: detNewSession,
              modelUsed: "DETERMINISTIC",
              modelDisplayName: "Deterministic (no LLM)",
              deterministic: true,
            },
            { status: 200 }
          );
        } catch (e: unknown) {
          if (e instanceof RouteError) {
            return NextResponse.json({ error: e.message }, { status: e.status });
          }
          console.error("[CheapAnswer] request failed");
        }
      }
    }

    let sessionId: number | null = null;
    let newSession = null;
    {
      const fallbackTitle = messageText
        ? (messageText.length > 30 ? messageText.slice(0, 30) + "..." : messageText)
        : "Attachment Analysis";
      const resolved = await resolveChatSession(sessionIdStr, userId, fallbackTitle);
      sessionId = resolved.sessionId;
      newSession = resolved.newSession;
      stream?.session({ sessionId, session: newSession });
    }

    // ── Context window: the 20 MOST RECENT messages (desc + reverse),
    //    scoped to this user AND session, before saving the current message.
    const rawHistory = await prisma.systemMessage.findMany({
      where: { sessionId, userId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, type: true, content: true, createdAt: true, attachmentUrl: imageReferences.length > 0 || imageFollowup },
    });
    const conversationHistory = rawHistory.reverse();

    // ── Build normalized history for adapter (legacy model markers stripped) ──
    const normalizedHistory: NormalizedMessage[] = conversationHistory
      .map((m) => ({
        role: m.type === "USER" ? "user" : "assistant",
        // A canvas reply's trailers become one plain line for the model; a reply without them is unchanged.
        content: (m.type !== "USER" ? canvasHistoryContent(stripModelMarkers(m.content)) : stripModelMarkers(m.content)) + (m.type !== "USER" ? (() => {
          const pending = parseSylvieAction(m.content, userId, sessionId, m.id);
          return pending ? earlierProposalNote(pending.summary) : "";
        })() : ""),
      }));

    // A tiny, stable answer for the explicit short-introduction regression.
    const introduction = !hasImageInput && !answering ? shortSylfIntroduction(messageText) : null;
    // The question this message answers: only the latest reply's own question, still unanswered, in this conversation.
    const lastReply = [...conversationHistory].reverse().find((turn) => turn.type !== "USER");
    const lastQuestion = lastReply && answering ? readCanvasQuestion(lastReply.content) : null;
    const answered = lastReply && lastQuestion && lastQuestion.id === answering && !lastQuestion.answer ? { messageId: lastReply.id, content: lastReply.content, question: lastQuestion } : null;
    if (introduction) {
      const reply = introduction;
      const userMessage = await prisma.systemMessage.create({ data: { userId, sessionId, content: messageText, type: "USER", read: true } });
      const aiMessage = await prisma.systemMessage.create({ data: { userId, sessionId, content: reply, type: "INFO", read: false, modelUsed: "Sylf overview (no LLM)" } });
      return NextResponse.json({ userMessage, aiMessage, reply, message: reply, sessionId, session: newSession, deterministic: true, modelUsed: "DETERMINISTIC", modelDisplayName: "Sylf overview (no LLM)" });
    }

    // Resolve planning before any general-chat model: the Planner owns its reasoning.
    const planning = !hasImageInput && isPlanningRequest(messageText, normalizedHistory);
    const calendarPlanning = planning && (page?.path === "/calendar" || /\b(appointments?|personal events?|time blocks?|conflicts?|dentist|meetings?)\b/i.test(messageText));
    const handoffReply = async () => {
      const userMessage = await prisma.systemMessage.create({ data: {
        userId, sessionId, content: messageText, type: "USER", read: true,
      } });
      const preferences = /\b(?:saved|remember(?:ed)?)\b.{0,35}\b(?:preferences?|availability|study habits)\b|\b(?:preferences?|availability|study habits)\b.{0,35}\b(?:saved|remember)\b/i.test(messageText)
        ? await prisma.aiMemory.findMany({ where: { userId, source: "user_stated" }, select: { key: true, value: true, source: true }, orderBy: { updatedAt: "desc" }, take: 10 }).catch(() => [])
        : [];
      const plannerHandoff = preparePlannerHandoff({ message: messageText, history: normalizedHistory, preferences });
      const reply = plannerHandoff.kind === "REPLAN"
        ? "I’ve prepared your replanning request. Review it in Planner to choose the plan and confirm changes."
        : "I’ve prepared your request for Planner. Review it there to prepare a draft; nothing has been applied.";
      const aiMessage = await prisma.systemMessage.create({ data: {
        userId, sessionId, content: attachPlannerHandoff(`${reply}\n\n[Open Planner](/system?tab=planner)`, plannerHandoff),
        type: "INFO", read: false, modelUsed: "Planner handoff (no LLM)",
      } });
      return NextResponse.json({ userMessage, aiMessage: { ...aiMessage, content: stripSylvieAction(aiMessage.content), plannerHandoff }, plannerHandoff, reply, message: reply, sessionId, session: newSession, modelUsed: "DETERMINISTIC", modelDisplayName: "Planner handoff (no LLM)" });
    }

    // On legacy/window surfaces, hand planning directly to Planner without calling an LLM.
    // On the website chat surface (`surface === "chat"`), let Sylvie interview the student
    // with short one-by-one `askStudent` questions and then call `launchPlanner` to auto-fill & generate.
    if (planning && !calendarPlanning && surface !== "chat") return handoffReply();

    // ── Quota enforcement (shared 10-prompt daily pool for General Chat + Focus Drawer) ──
    // S4: RESERVE the unit atomically BEFORE any LLM call; release on failure.
    // A configured owner account is entitled to unlimited chat: the reservation
    // is bypassed (charged === false) and `unlimited` carries the permission.
    // One unit for either surface (`SYLVIE_TURN_WEIGHT`): a heavier canvas turn is the owner's open decision, so it is a named hook, not a policy.
    if (SYLVIE_TURN_WEIGHT[surface] !== 1) throw new RouteError("This kind of turn is not available yet.", 503);
    const quota = await reserveQuota(userId, "chat");
    quotaReserved = quota.charged;
    if (!quota.charged && !quota.unlimited) {
      if (planning) return handoffReply();
      return NextResponse.json(
        {
          error: "DAILY_QUOTA_EXHAUSTED",
          limit: quota.limit,
          used: quota.used,
          message: `Daily AI limit reached (${quota.used}/${quota.limit} prompts). Resets at midnight UTC.`,
          resetsAt: quota.resetsAt,
        },
        { status: 429 }
      );
    }

    // Images are private objects. Follow-ups reuse only explicitly referenced images,
    // never the entire visual history or an arbitrary client-supplied URL.
    stream?.status(hasImageInput ? "uploading" : "thinking");
    const signal = aiRequestSignal() ?? req.signal;
    const prepared = await prepareChatImages(imageFiles, signal);
    const referenced: ReturnType<typeof storedImages> = [];
    if (!imageReferences.length && imageFollowup) {
      const previous = [...conversationHistory].reverse().find(turn => turn.type === "USER" && storedImages(turn.attachmentUrl).length);
      if (previous) imageReferences = storedImages(previous.attachmentUrl).map((_, index) => ({ messageId: previous.id, index }));
    }
    const missingIds = [...new Set(imageReferences.map(reference => reference.messageId))].filter(id => !conversationHistory.some(turn => turn.id === id && turn.type === "USER"));
    const sources = [...conversationHistory, ...missingIds.length ? await prisma.systemMessage.findMany({ where: { id: { in: missingIds }, userId, sessionId, type: "USER" }, take: 4, select: { id: true, type: true, content: true, createdAt: true, attachmentUrl: true } }) : []];
    for (const reference of imageReferences) {
      const source = sources.find(turn => turn.id === reference.messageId && turn.type === "USER");
      const image = storedImages(source?.attachmentUrl)[reference.index];
      if (!image) throw new ChatImageError("This image is unavailable in this conversation. Attach it again.", 404);
      if (!referenced.some(existing => existing.path === image.path)) referenced.push(image);
    }
    if (imageFollowup && !referenced.length && !prepared.length) throw new ChatImageError("Attach the image you want to discuss. Older uploads can be attached again.");
    const saved = await saveChatImages(userId, sessionId!, prepared, signal);
    const images = [...saved, ...referenced];
    const imageParts: NormalizedMessage["parts"] = [];
    let inlineImagesLoaded = false;
    try {
      const urls = await Promise.all(images.map(image => signedChatImage(image, userId, sessionId!)));
      urls.forEach(imageUrl => imageParts.push({ imageUrl }));
    } catch (error) { await removeChatImages(saved).catch(() => {}); throw error; }
    const attachmentUrl = images.length ? encodeStoredImages(images) : null;
    stream?.status("thinking");

    // ── Save user message to DB ─────────────────────────────
    const userMessageContent = messageText || "Sent an attachment.";
    const userMessage = await prisma.systemMessage.create({
      data: {
        userId,
        sessionId,
        content: userMessageContent,
        type: "USER",
        read: true,
        attachmentUrl,
      },
    }).catch(async error => { await removeChatImages(saved).catch(() => {}); throw error; });
    if (answered) {
      // The answer is kept under the question, so a canvas that reopens shows what was chosen. Only if the reply is unchanged.
      const withAnswer = recordCanvasAnswer(answered.content, answered.question.id, messageText);
      if (withAnswer) await prisma.systemMessage.updateMany({ where: { id: answered.messageId, userId, sessionId: sessionId!, content: answered.content }, data: { content: withAnswer } }).catch(() => undefined);
    }

    // No profile/progression/memory queries by default. Only the local date is shared.
    const timezone = await getUserTimezone(userId);
    const localDate = TimezoneService.getUserLocalDate(timezone);
    const { classifyWorkload } = await import("@/lib/ai/agent-router");
    const workloadResult = classifyWorkload(messageText || "", undefined, {
      hasMedia: imageParts.length > 0, isFocusMode: page?.path === "/focus" || Boolean(resolvedFocusContext),
    });
    const currentAgent = workloadResult.agent;
    const knowledge = retrieveSylvieKnowledge({ message: messageText, page, recentUserMessages: normalizedHistory.filter((turn) => turn.role === "user").map((turn) => turn.content ?? "") });
    const reference = [formatSylviePage(page), formatSylvieKnowledge(knowledge), formatSylvieWorkspace(workspace), formatSylvieFocusContext(resolvedFocusContext)].filter(Boolean).join("\n\n");
    // The canvas adds its display tools (steps, a question, bringing a window forward) and its web research (`searchWeb`, `readWebPage`);
    // none is a mutation tool and none reaches the executor. The window's `googleSearch` (a Gemini summary with no pages behind it) is left
    // out there: on the canvas every finding comes from a page she can show as a source.
    // The website's chat has every display tool except `openWindow` (it has no Workspace), and the same research.
    const toolsForTurn = rich
      ? [...selectSylvieTools(currentAgent, messageText, normalizedHistory, page).filter((tool) => tool.name !== "googleSearch"), ...(canvas ? CANVAS_TOOLS : CHAT_TOOLS), ...RESEARCH_TOOLS]
      : selectSylvieTools(currentAgent, messageText, normalizedHistory, page);
    // The pages she may read before she searches: links in the student's message and the sources of her earlier replies here. Any other
    // address (one a page or a note suggests) is refused. Searches and pages are counted across fallback attempts.
    // The student's own links count from their earlier messages in this conversation too, so "Try again" on a step that read one can read it
    // again (Stage 6 live run: the retry could not reach the link the student had given one message earlier).
    const knownPages = rich ? [...linksIn(messageText), ...conversationHistory.filter((turn) => turn.type === "USER").slice(-12).flatMap((turn) => linksIn(turn.content ?? "")), ...conversationHistory.filter((turn) => turn.type !== "USER").flatMap((turn) => readCanvasSources(turn.content).map((source) => source.url))] : [];
    const researchBudget: ResearchBudget = { searches: 0, pages: 0 };
    const verbosityDirective = buildVerbosityDirective(workloadResult.workload, messageText);
    const planningInterview = surface === "chat" && !calendarPlanning && (
      planning ||
      (Boolean(answered) && normalizedHistory.slice(-10).some((turn) => turn.role === "user" && isPlanningRequest(turn.content ?? "")))
    );
    const planningDirective = planningInterview
      ? "\n\nPLANNING INTERVIEW ACTIVE: Ask ONLY one very short question (under 12 words) by ALWAYS calling the `askStudent` tool with 2–5 tappable choices (allowFree: true) — NEVER write `[You asked the student: ...]` or list choices as plain text, and do not repeat the question text outside the tool call. Skip anything already stated. For multi-board exams (A-Level, GCSE, IGCSE, IB, etc.), ALWAYS ask which exam board (e.g. CAIE/Cambridge, Edexcel, AQA, OCR) if not yet named. As soon as you have subject/board/scope and deadline or pace (2–4 questions max), immediately call `launchPlanner`. IMPORTANT for `launchPlanner`: LEAVE `topics` EMPTY (\"\") if the student wants the whole syllabus/full course (never invent syllabus topics — Planner fetches and verifies the official syllabus); pass `minutesPerDay: 0` if the student said 'you pick' / 'let Sylvie pick' / 'auto'."
      : "";
    const systemInstruction = buildSystemInstruction(currentAgent, `Local timezone: ${timezone}`, localDate, reference, canvas ? canvasInstructions() : surface === "chat" ? chatInstructions() : "") + `\n\n${verbosityDirective}` + (thinkingLevel === "instant" ? `\n\n${INSTANT_INSTRUCTION}` : "")
      // What the student asked her to make in this reply: one fixed line, built only from allowlisted names.
      + (skills ? `\n\n${skillsInstruction(skills, surface)}` : "")
      + planningDirective;
    const pendingOperations: SylvieOperation[] = [];
    const calendarProposalCache = new Map<string, Awaited<ReturnType<typeof prepareCalendarOperation>>>();
    // ── Build the user's current message ──────────────
    const focusSharingNotice = resolvedFocusContext
      ? "[The student shared their current study context in the FOCUS SESSION REFERENCE for this turn.]\n"
      : "";
    // The model's copy of the student's message says when their windows came with it. What she can see changes from one message to the
    // next (they agree to share, hide a window, open another), and in the Stage 6 live run she said she had no page while that page was
    // in this turn's reference, because she had said so one message earlier. Only a count goes here: the windows' own words stay in
    // the labelled reference block, and the stored message is the student's words alone.
    const sharing = workspace
      ? `[With this message the student shares ${workspace.windows.length === 1 ? "one open window" : `${workspace.windows.length} open windows`} with you. They are in the WORKSPACE REFERENCE in your instructions, which is what you can see now, whatever was said earlier in this conversation.]\n`
      : "";
    const currentUserMsg: NormalizedMessage = {
      role: "user",
      content: sharing + focusSharingNotice + (answered
        ? `[The student is answering your question: "${answered.question.text}"]\n${messageText || "(They sent a picture.)"}`
        : messageText || "Please analyze this attachment."),
      parts: imageParts.length ? imageParts : undefined
    };
    normalizedHistory.push(currentUserMsg);

    // Keep recent conversational continuity within a fixed character budget.
    const historyForRun = boundSylvieHistory(normalizedHistory);

    // ── Function-calling loop via LLMFactory with Multi-Engine Fallback ──────────────
    let aiResponseText = "";
    let actualModelUsed = "DEEPSEEK";
    let actualModelDisplayName = "DeepSeek v4 Flash";
    let actualModelId: string = DEEPSEEK_MODELS.chat;
    let totalUsage: LLMUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    let responseTruncated = false;

    // Per-workload generation budget: hard output cap + optional DeepSeek
    // thinking toggle (disabled tiers skip reasoning-token spend).
    const baseOutputCap = rich ? Math.max(workloadResult.route.outputTokenCap, CANVAS_LIMITS.outputTokens) : workloadResult.route.outputTokenCap;
    const baseMaxTokens = /\b(?:in detail|detailed|thorough|in depth|comprehensive|full explanation)\b/i.test(messageText)
      ? Math.max(baseOutputCap, 16384) : baseOutputCap;
    const genOptions = {
      singleAttempt: true, // The route owns provider fallbacks and the shared deadline.
      maxTokens: baseMaxTokens,
      thinking: workloadResult.route.thinking,
      // How hard she thinks: Instant unless the student picked more. Only Auto keeps the route's own.
      ...(thinkingLevel ? thinkingOptions(thinkingLevel, baseMaxTokens) : {}),
    };

    const readCache = new Map<string, unknown>();
    let engineAttempt = -1;
    // The canvas turn of the attempt that ran last: its steps and question are kept with the reply when generation succeeds.
    let canvasTurnForReply: CanvasTurn | null = null;
    const clientCancelled = () => !!(stream?.signal.aborted || req.signal?.aborted);
    const executeAgentLoop = async (
      provider: "deepseek" | "gemini" | "groq",
      modelOverride?: string,
      signal?: AbortSignal
    ): Promise<{ text: string; usage: LLMUsage; truncated?: boolean }> => {
      const adapter = LLMFactory.getAdapter(provider, modelOverride);
      const tools = toolsForTurn;
      const activeSystemInstruction = systemInstruction;
      // Deep copy history for this execution attempt so retries start with fresh history
      const runHistory: NormalizedMessage[] = JSON.parse(JSON.stringify(historyForRun));

      const usage: LLMUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0, cacheHitTokens: 0 };
      const addUsage = (u?: LLMUsage) => {
        if (!u) return;
        usage.promptTokens += u.promptTokens || 0;
        usage.completionTokens += u.completionTokens || 0;
        usage.totalTokens += u.totalTokens || 0;
        usage.cacheHitTokens = (usage.cacheHitTokens || 0) + (u.cacheHitTokens || 0);
      };

      // ── Canvas surface: her words from every round are streamed and kept, she can show steps and ask one question, and a round that
      //    runs out of time or fails after she started ends the turn with what she finished rather than failing it. ──
      const canvasTurn = rich ? createCanvasTurn(stream ? { step: stream.step, question: stream.question, label: stream.label, action: stream.action, source: stream.source } : null, { documents: workspaceDocuments(workspace) }) : null;
      canvasTurnForReply = canvasTurn;
      const research = canvasTurn ? createCanvasResearch(canvasTurn, { known: knownPages, budget: researchBudget }) : null;
      let collected = "";
      let streamed = "";
      let roundStreamed = false;
      let roundBuffer = "";
      let recoveredInvalidTool = false;
      // A round after she has written something starts "deciding": its first words wait (a sentence's start) until `repeatsEarlier` can say
      // whether it restates what is already on the canvas (Stage 6 live run: her whole answer twice). A repeat is neither shown nor kept.
      let roundState: "deciding" | "new" | "repeat" = "new";
      let held = "";
      const canvasDelta = (text: string) => {
        if (!text || roundState === "repeat") return;
        if (roundState === "deciding") {
          held += text;
          const verdict = repeatsEarlier(streamed, held);
          if (verdict === null) return;
          if (verdict) { roundState = "repeat"; held = ""; return; }
          roundState = "new"; text = held; held = "";
        }
        // The characters of an escape ("\\n\\n") at the start of a round are not her words (see `roundWords`).
        if (!roundStreamed) { text = text.replace(/^(?:\s|\\[nrt])+/, ""); if (!text) return; }
        // A new round's words start a new paragraph after the last round's.
        if (!roundStreamed && streamed.trim() && !streamed.endsWith("\n\n")) {
          const gap = streamed.endsWith("\n") ? "\n" : "\n\n";
          stream?.delta(gap);
          streamed += gap;
        }
        roundStreamed = true;
        roundBuffer += text;
        streamed += text;
        stream?.delta(text);
      };
      const keepRound = (round: { text?: string }) => {
        const words = roundWords(stripCanvasTrailers(round.text ?? ""));
        // A round too short to tell before it ended is judged on all its words. A repeat is dropped; anything else is shown now.
        const repeat = roundState === "repeat" || (roundState === "deciding" && !!words && repeatsEarlier(streamed, words, true) === true);
        if (roundState === "deciding" && !repeat) { roundState = "new"; held = ""; }
        // An adapter that could not stream this round sends its words now, whole.
        if (!repeat && !roundStreamed && words) canvasDelta(words);
        roundStreamed = false;
        roundBuffer = "";
        if (words && !repeat) collected = collected ? `${collected}\n\n${words}` : words;
        held = "";
        roundState = streamed.trim() ? "deciding" : "new";
      };
      const firstStage = canvas ? "sylvie_canvas" : "sylvie_chat";
      const followupStage = canvas ? "sylvie_canvas_followup" : "sylvie_chat_followup";
      const roundOptions = (stage: "first" | "followup") => (rich ? {
        telemetryStage: stage === "first" ? firstStage : followupStage,
        onTextDelta: canvasDelta,
        streamTools: true,
        // A round with thinking on gets a little longer (`canvasRoundMs`), and an Instant one the whole attempt; on Auto it is `CANVAS_LIMITS.roundMs`.
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(canvasRoundMs(thinkingLevel))]) : AbortSignal.timeout(canvasRoundMs(thinkingLevel)),
      } : null);
      const maxIterations = rich ? CANVAS_LIMITS.iterations : MAX_TOOL_ITERATIONS;
      const proposalText = "Review the proposed change below. Nothing has been changed yet.";

      let iterations = 0;
      const run = async (): Promise<{ text: string; usage: LLMUsage; truncated?: boolean }> => {
      // Web pages need more room than the window's reads: the canvas reads up to `CANVAS_LIMITS.toolContext` characters a turn.
      let toolContextRemaining = rich ? CANVAS_LIMITS.toolContext : 24000;
      const providedReads = new Set<string>();
      const allowedToolNames = new Set(tools.map((tool) => tool.name));
      const generateRichRound = async (stage: "first" | "followup") => {
        try {
          return await adapter.generateResponse(runHistory, activeSystemInstruction, tools, {
            ...genOptions,
            retryIndex: engineAttempt,
            telemetryStage: stage === "first" ? "sylvie" : "sylvie_tool_followup",
            ...(stage === "first" ? { onTextDelta: tools.length === 0 ? stream?.delta : undefined } : {}),
            signal,
            ...roundOptions(stage),
          });
        } catch (error) {
          // If a tool-calling round emitted malformed JSON arguments on a rich turn, recover once without tools so Sylvie finishes writing her answer.
          if (!canvasTurn || recoveredInvalidTool || clientCancelled() || signal?.aborted || !(error instanceof LLMProviderError) || error.code !== "invalid_json") {
            throw error;
          }
          recoveredInvalidTool = true;
          const partialRound = roundWords(stripCanvasTrailers(roundBuffer));
          const hadPartial = roundStreamed && Boolean(partialRound);
          if (hadPartial) keepRound({ text: partialRound });
          else { roundStreamed = false; roundBuffer = ""; held = ""; }
          const recoveryHistory = hadPartial && stage === "first" && runHistory.at(-1)?.role === "user"
            ? [...runHistory, { role: "assistant" as const, content: partialRound }, { role: "user" as const, content: "Continue from where you stopped without repeating what you already wrote." }]
            : runHistory;
          const recoveryInstruction = `${activeSystemInstruction}\n\nTools are unavailable for this final step. Finish the reply directly in Markdown, writing any visual or interactive block as a fenced code block without repeating what you already wrote.`;
          return await adapter.generateResponse(recoveryHistory, recoveryInstruction, [], {
            ...genOptions,
            retryIndex: engineAttempt,
            telemetryStage: followupStage,
            signal: roundOptions("followup")!.signal,
            onTextDelta: canvasDelta,
          });
        }
      };

      let response = await generateRichRound("first");
      addUsage(response.usage);
      if (canvasTurn) keepRound(response);

      while (response.toolCalls && response.toolCalls.length > 0 && iterations < maxIterations) {
        // A capped tool response may contain only part of the requested actions.
        if (response.finishReason === "MAX_TOKENS") break;
        iterations++;

        runHistory.push({
          role: "assistant",
          ...(canvasTurn && response.text ? { content: response.text } : {}),
          toolCalls: response.toolCalls,
          rawParts: response.rawCandidateParts,
        });

        const toolResultsMsg: NormalizedMessage = {
          role: "tool",
          toolResults: []
        };

        // Her searches and page reads in this round start in order (after any steps she showed before them) and run side by side, each
        // with its own deadline; their results are bounded once the round's other tools have run.
        const researching: { entry: NonNullable<NormalizedMessage["toolResults"]>[number]; pending: Promise<Record<string, unknown>> | null }[] = [];
        for (const tc of response.toolCalls) {
          let result;
          if (!allowedToolNames.has(tc.name)) {
            result = { error: "This tool is not available for the current request." };
          } else if (canvasTurn && CANVAS_TOOL_NAMES.has(tc.name)) {
            // Display only: steps and a question. Never a mutation, never the executor.
            result = canvasTurn.call(tc.name, tc.args);
          } else if (research && RESEARCH_TOOL_NAMES.has(tc.name)) {
            // Web research: read only, bounded like every read, and labelled untrusted reference data. Never a mutation, never the executor.
            const entry = { toolCallId: tc.id, name: tc.name, result: null as unknown };
            toolResultsMsg.toolResults!.push(entry);
            researching.push({ entry, pending: toolContextRemaining >= 512 ? research.call(tc.name, tc.args, signal) : null });
            continue;
          } else if (MUTATION_TOOLS.has(tc.name)) {
            let args = { ...tc.args };
            delete args.confirmationToken; // A model can never authorize its own proposal.
            if (pendingOperations.length >= 8) result = { error: "Please request fewer changes at a time." };
            else {
              if (CALENDAR_MUTATION_TOOLS.has(tc.name)) {
                try {
                  const key = `${tc.name}:${JSON.stringify(args)}`;
                  let prepared = calendarProposalCache.get(key);
                  if (!prepared) { prepared = await prepareCalendarOperation(tc.name, args, userId); calendarProposalCache.set(key, prepared); }
                  args = prepared;
                } catch (error) {
                  toolResultsMsg.toolResults!.push({ toolCallId: tc.id, name: tc.name, result: calendarToolFailure(error) });
                  continue;
                }
              }
              const operation = { name: tc.name, args };
              if (!pendingOperations.some((item) => JSON.stringify(item) === JSON.stringify(operation))) pendingOperations.push(operation);
              result = { status: "REQUIRES_CONFIRMATION", message: "Proposed only. The user must confirm the exact preview before any change is applied." };
            }
          } else {
            const key = `${tc.name}:${JSON.stringify(tc.args)}`;
            if (providedReads.has(key)) result = { alreadyProvided: true, instruction: "Use the earlier result for this exact read." };
            else if (toolContextRemaining < 512) result = { contextTruncated: true, error: "Reference context limit reached. Ask for a narrower request." };
            else if (readCache.has(key)) result = boundSylvieToolResult(readCache.get(key), Math.min(8000, toolContextRemaining));
            else {
              try { result = boundSylvieToolResult(await (rich ? readWithin(executeChatTool(tc.name, tc.args, userId), CANVAS_LIMITS.toolMs) : executeChatTool(tc.name, tc.args, userId)), Math.min(8000, toolContextRemaining)); }
              catch (error) {
                result = error === READ_TIMED_OUT
                  ? { error: "This took too long and was stopped. If it was part of a step, mark that step failed and carry on.", timedOut: true }
                  : { error: "This information is temporarily unavailable." };
              }
              readCache.set(key, result);
            }
            providedReads.add(key);
            toolContextRemaining -= JSON.stringify(result).length;
          }
          toolResultsMsg.toolResults!.push({ toolCallId: tc.id, name: tc.name, result });
        }
        for (const { entry, pending } of researching) {
          entry.result = pending && toolContextRemaining >= 512
            ? boundSylvieToolResult(await pending, Math.min(8000, toolContextRemaining))
            : { contextTruncated: true, error: "Reference context limit reached. Write with what you have." };
          toolContextRemaining -= JSON.stringify(entry.result).length;
        }

        runHistory.push(toolResultsMsg);

        // A proposal ends this turn. It cannot be self-confirmed by another model call.
        if (pendingOperations.length > 0) {
          if (!canvasTurn) return { text: proposalText, usage };
          canvasTurn.settle("proposal");
          return { text: collected ? `${collected}\n\n${proposalText}` : proposalText, usage };
        }
        // A question ends the turn too: her answer is the student's next message. With nothing written, the question is the reply's words.
        const question = canvasTurn?.question();
        if (canvasTurn && question) {
          canvasTurn.settle("question");
          return { text: collected || question.text, usage };
        }
        // Launching the Planner ends the turn and hands the collected fields straight to Studio Planner.
        const launched = canvasTurn?.plannerLaunch();
        if (canvasTurn && launched) {
          canvasTurn.settle("complete");
          return { text: collected || `Got everything I need — opening Planner to build your plan for ${launched.title}.`, usage };
        }

        response = await generateRichRound("followup");
        addUsage(response.usage);
        if (canvasTurn) keepRound(response);
      }

      const capped = iterations >= maxIterations && !!response.toolCalls?.length;
      // Tool-loop exhausted or the model stopped without text (e.g. it kept
      // calling tools until the iteration cap): force ONE final text-only
      // generation with tools disabled so the user always gets a real reply
      // instead of "Failed to complete task."
      if (!response.text && iterations > 0 && response.finishReason !== "MAX_TOKENS") {
        try {
          const forced = await adapter.generateResponse(
            runHistory,
            activeSystemInstruction,
            [],
            { ...genOptions, retryIndex: engineAttempt, telemetryStage: rich ? followupStage : "sylvie_final", signal: rich ? roundOptions("followup")!.signal : signal, onTextDelta: rich ? canvasDelta : stream?.delta }
          );
          addUsage(forced.usage);
          response = forced;
          if (canvasTurn) keepRound(forced);
        } catch {
          console.warn("[AI] operation unavailable");
        }
      }

      const fallbackText = response.finishReason === "MAX_TOKENS"
        ? "I reached the response limit before finishing this answer."
        : iterations >= maxIterations
        ? "Failed to complete task."
        : iterations > 0
        ? "I couldn’t finish this request. No changes were applied."
        : "I couldn't process that request. Could you try again?";
      if (canvasTurn) {
        const cut = capped || response.finishReason === "MAX_TOKENS";
        canvasTurn.settle(cut ? "cut" : "complete");
        const text = collected || (capped ? "I couldn’t finish this request. No changes were applied." : fallbackText);
        return { text: capped && collected ? `${text}\n\n_I stopped before finishing every step._` : text, usage, truncated: response.finishReason === "MAX_TOKENS" };
      }
      return {
        text: response.text || fallbackText,
        usage,
        truncated: response.finishReason === "MAX_TOKENS",
      };
      };

      try {
        return await run();
      } catch (error) {
        // On the canvas, a round that runs out of time or fails once she has started keeps what she finished: her unfinished steps fail,
        // and the reply says so. Before she started, the route's usual fallbacks and errors apply.
        // When the student pressed Stop, what she had written is kept, as it is on their screen, with her unfinished steps failed.
        if (canvasTurn && clientCancelled() && stoppedReply(streamed)) {
          canvasTurn.settle("cut");
          return { text: stoppedReply(streamed), usage };
        }
        if (!canvasTurn || clientCancelled() || !(collected || canvasTurn.started())) throw error;
        const timedOut = !!signal?.aborted || (error instanceof Error && /abort|timeout/i.test(`${error.name} ${error.message}`))
          || (error instanceof LLMProviderError && error.originalError instanceof Error && /abort|timeout/i.test(error.originalError.name));
        canvasTurn.settle("cut");
        const note = timedOut ? "I ran out of time before finishing every step." : "Something went wrong before I finished every step.";
        roundStreamed = false;
        // Her note is always shown, never held back as the start of a round.
        roundState = "new"; held = "";
        canvasDelta(`_${note}_`);
        return { text: collected ? `${collected}\n\n_${note}_` : note, usage };
      }
    };

    const primarySpec = workloadResult.route.primary;
    const fallbackSpec = workloadResult.route.fallback;
    const secondarySpec = workloadResult.route.secondaryFallback;

    // Vision prompts must always run on a vision-capable model — even when
    // the user has an explicit provider preference, the per-provider VISION
    // tier is used instead of that provider's default text model.
    const isVisionWorkload = workloadResult.workload === "multimodal_vision";

    // ── Per-attempt abort chain: client disconnect aborts the in-flight
    //    upstream request immediately, and EACH cascade attempt (primary →
    //    fallback → secondary) gets its OWN fresh controller + timeout budget.
    //    Reusing one controller meant a timed-out primary aborted the fallback
    //    instantly, so the cascade could never actually run. ──
    let generationSucceeded = false;
    // Mutable ref object so TS doesn't narrow the nullable fields to `never`
    // across the closure boundaries below.
    const attemptRef: {
      controller: AbortController | null;
      timeout: ReturnType<typeof setTimeout> | null;
    } = { controller: null, timeout: null };
    const onClientAbort = () => attemptRef.controller?.abort();

    const attemptedModels = new Set<string>();
    const executeAttempt = async (
      provider: "deepseek" | "gemini" | "groq",
      model: string
    ) => {
      aiRequestSignal()?.throwIfAborted();
      const modelKey = `${provider}:${provider === "deepseek" ? process.env.DEEPSEEK_MODEL || model : model}`;
      if (attemptedModels.has(modelKey)) throw new Error("MODEL_ALREADY_ATTEMPTED");
      attemptedModels.add(modelKey);
      engineAttempt++;
      stream?.reset();
      // DeepSeek reads the short-lived private URLs directly. Download/base64
      // only when Gemini actually needs inline data, once across the cascade.
      if (provider === "gemini" && images.length && !inlineImagesLoaded) {
        const inline = inlineImageParts([...prepared, ...await Promise.all(referenced.map(image => readChatImage(image, userId, sessionId!)))]);
        imageParts.forEach((part, index) => { part.inlineData = inline[index].inlineData; });
        inlineImagesLoaded = true;
      }
      attemptRef.controller = new AbortController();
      // Long reasoning/image solutions need time to use their completion budget.
      // So does a long Instant answer, which must not stop partway. All attempts still share the request deadline.
      const attemptBudget = rich ? CANVAS_LIMITS.attemptMs : thinkingLevel === "instant" || genOptions.thinking !== "disabled" ? SYLVIE_REASONING_TIMEOUT_MS : AI_LIMITS.chatTimeoutMs;
      attemptRef.timeout = setTimeout(
        () => attemptRef.controller?.abort(),
        attemptBudget
      );
      try {
        return await executeAgentLoop(provider, model, attemptRef.controller.signal);
      } finally {
        if (attemptRef.timeout) clearTimeout(attemptRef.timeout);
        attemptRef.timeout = null;
      }
    };

    if (req.signal) {
      req.signal.addEventListener("abort", onClientAbort);
      if (req.signal.aborted) attemptRef.controller?.abort();
    }

    try {
      if (modelPreference === "groq") {
        const groqModel = isVisionWorkload ? GROQ_MODELS.vision : GROQ_MODELS.default;
        actualModelUsed = "GROQ";
        actualModelDisplayName = `Groq (${groqModel})`;
        actualModelId = groqModel;
        const loopResult = await executeAttempt("groq", groqModel);
        aiResponseText = loopResult.text;
        totalUsage = loopResult.usage;
        responseTruncated = loopResult.truncated ?? false;
      } else if (modelPreference === "gemini") {
        const geminiModel = isVisionWorkload ? GEMINI_MODELS.vision : GEMINI_MODELS.default;
        actualModelUsed = "GEMINI";
        actualModelDisplayName = `Gemini (${geminiModel})`;
        actualModelId = geminiModel;
        try {
          const loopResult = await executeAttempt("gemini", geminiModel);
          aiResponseText = loopResult.text;
          totalUsage = loopResult.usage;
          responseTruncated = loopResult.truncated ?? false;
        } catch (error) {
          if (!isVisionWorkload) throw error;
          // Preserve the working image fallback, with a persisted, visible disclosure.
          actualModelUsed = "DEEPSEEK";
          actualModelDisplayName = `DeepSeek (${DEEPSEEK_MODELS.vision}) · Gemini unavailable`;
          actualModelId = DEEPSEEK_MODELS.vision;
          const loopResult = await executeAttempt("deepseek", DEEPSEEK_MODELS.vision);
          aiResponseText = loopResult.text;
          totalUsage = loopResult.usage;
          responseTruncated = loopResult.truncated ?? false;
        }
      } else if (modelPreference === "deepseek") {
        const deepseekModel = isVisionWorkload ? DEEPSEEK_MODELS.vision : primarySpec.model;
        actualModelUsed = "DEEPSEEK";
        actualModelDisplayName = `DeepSeek (${deepseekModel})`;
        actualModelId = deepseekModel;
        const loopResult = await executeAttempt("deepseek", deepseekModel);
        aiResponseText = loopResult.text;
        totalUsage = loopResult.usage;
        responseTruncated = loopResult.truncated ?? false;
      } else {
        // Multi-Engine Auto Mode with Cascade Fallbacks
        actualModelUsed = primarySpec.provider.toUpperCase();
        actualModelDisplayName = `${primarySpec.provider.toUpperCase()} (${primarySpec.model})`;
        actualModelId = primarySpec.model;

        try {
          const loopResult = await executeAttempt(primarySpec.provider, primarySpec.model);
          aiResponseText = loopResult.text;
          totalUsage = loopResult.usage;
          responseTruncated = loopResult.truncated ?? false;
        } catch {
          console.warn("[AI] operation unavailable");
          actualModelUsed = fallbackSpec.provider.toUpperCase();
          actualModelDisplayName = `${fallbackSpec.provider.toUpperCase()} (${fallbackSpec.model})`;
          actualModelId = fallbackSpec.model;

          try {
            const loopResult = await executeAttempt(fallbackSpec.provider, fallbackSpec.model);
            aiResponseText = loopResult.text;
            totalUsage = loopResult.usage;
            responseTruncated = loopResult.truncated ?? false;
          } catch (fallbackErr: unknown) {
            if (secondarySpec) {
              console.warn("[AI] operation unavailable");
              actualModelUsed = secondarySpec.provider.toUpperCase();
              actualModelDisplayName = `${secondarySpec.provider.toUpperCase()} (${secondarySpec.model})`;
              actualModelId = secondarySpec.model;
              const loopResult = await executeAttempt(secondarySpec.provider, secondarySpec.model);
              aiResponseText = loopResult.text;
              totalUsage = loopResult.usage;
              responseTruncated = loopResult.truncated ?? false;
            } else {
              throw fallbackErr;
            }
          }
        }
      }

      generationSucceeded = true;
    } catch (apiError: unknown) {
      console.error("[Chat] provider request failed");
      let friendlyError = "The AI service is temporarily unavailable. Please try again later.";

      if (apiError instanceof LLMProviderError) {
        const pErr = apiError;
        if (pErr.code === "unsupported_media") friendlyError = pErr.message;
        else if (pErr.originalError?.status === 429 || pErr.originalError?.status === 503 || pErr.code === "rate_limit_exceeded") {
          friendlyError = "The AI is currently overloaded with requests. Please wait a moment and try again.";
        }
      } else if ((apiError instanceof Error && apiError.name === "AbortError") || attemptRef.controller?.signal.aborted) {
        friendlyError = req.signal?.aborted
          ? "The request was cancelled."
          : "The AI took too long to respond. Please try a simpler question or try again later.";
      }
      aiResponseText = friendlyError;
    } finally {
      if (attemptRef.timeout) clearTimeout(attemptRef.timeout);
      if (req.signal) req.signal.removeEventListener("abort", onClientAbort);
    }

    if (quotaReserved && !generationSucceeded) {
      await releaseQuota(userId, "chat");
      quotaReserved = false;
    }

    // ── Save AI response to DB ──────────────────────────────
    // On the canvas and the website's chat, a Markdown image in her words becomes a link (the website would load it unasked), and what she showed (steps, the
    // pages she found, the question she ended on) is kept after her words as fenced trailers.
    if (rich) aiResponseText = neutralizeMarkdownImages(aiResponseText);
    const finalCanvasTurn = canvasTurnForReply as CanvasTurn | null;
    // Safety net: if the model echoed `[You asked the student: "..." (choices: ...)]` as plain text instead of calling `askStudent`,
    // strip the leaked text and promote it into a real interactive question trailer + stream event.
    if (rich && generationSucceeded && finalCanvasTurn && !finalCanvasTurn.question()) {
      const rescued = rescueLeakedQuestion(aiResponseText);
      if (rescued.question) {
        aiResponseText = rescued.text || rescued.question.text;
        finalCanvasTurn.call("askStudent", {
          id: rescued.question.id,
          question: rescued.question.text,
          choices: rescued.question.choices,
          allowFree: rescued.question.allowFree,
        });
        finalCanvasTurn.settle("question");
      }
    }
    const replyContent = rich && generationSucceeded && finalCanvasTurn
      ? attachCanvasTrailers(aiResponseText, { steps: finalCanvasTurn.steps(), question: finalCanvasTurn.question(), sources: finalCanvasTurn.sources() })
      : aiResponseText;
    const aiMessage = await prisma.systemMessage.create({
      data: {
        userId,
        sessionId,
        content: responseTruncated ? markOutputLimit(replyContent) : replyContent,
        type: "INFO",
        read: false,
        modelUsed: actualModelDisplayName,
      },
    });

    let pendingAction;
    if (pendingOperations.length > 0) {
      try {
        if (pendingOperations.some(o => CALENDAR_MUTATION_TOOLS.has(o.name))) await reviewCalendarBatch(pendingOperations, userId);
        pendingAction = stageSylvieAction(userId, sessionId!, aiMessage.id, pendingOperations);
        await prisma.systemMessage.update({ where: { id: aiMessage.id }, data: { content: attachSylvieAction(aiMessage.content, pendingAction) } });
      } catch {
        aiResponseText = "I couldn’t prepare a secure confirmation. Nothing was changed. Please try the action from its app page.";
        pendingAction = undefined;
        await prisma.systemMessage.update({ where: { id: aiMessage.id }, data: { content: aiResponseText } });
      }
    }
    const rawLaunchedFields = generationSucceeded ? finalCanvasTurn?.plannerLaunch() ?? null : null;
    // Defense-in-depth: never let model-hallucinated multi-line topics hijack Planner's verified syllabus lookup
    // when the student asked for "whole syllabus" / "full course" without pasting their own topics, and respect "you pick" for Auto pace.
    const recentUserText = normalizedHistory
      .filter((turn) => turn.role === "user")
      .slice(-8)
      .map((turn) => turn.content ?? "");
    const userPastedTopicList = recentUserText.some((txt) => txt.split(/\r?\n/).filter((l) => l.trim().length >= 3).length >= 2);
    const userAskedWholeCourse = recentUserText.some((txt) => /\b(?:whole|entire|full|all)\s+(?:syllabus|course|curriculum|subject|paper)\b/i.test(txt));
    const userAskedAutoPace = recentUserText.some((txt) => /\b(?:you pick|let sylvie pick|sylvie pick|auto(?: pace)?|up to you|whatever you recommend|you decide)\b/i.test(txt));
    const launchedFields = rawLaunchedFields
      ? {
          ...rawLaunchedFields,
          topics:
            rawLaunchedFields.topics &&
            !userPastedTopicList &&
            userAskedWholeCourse &&
            rawLaunchedFields.topics.split(/\r?\n/).filter((l) => l.trim()).length >= 2
              ? null
              : rawLaunchedFields.topics,
          minutesPerDay: userAskedAutoPace ? null : rawLaunchedFields.minutesPerDay,
        }
      : null;
    const plannerHandoff = launchedFields
      ? prepareStructuredPlannerHandoff(launchedFields)
      : calendarPlanning && !pendingAction && generationSucceeded
        ? preparePlannerHandoff({ message: messageText, history: normalizedHistory })
        : undefined;
    if (plannerHandoff) await prisma.systemMessage.update({ where: { id: aiMessage.id }, data: { content: attachPlannerHandoff(aiMessage.content, plannerHandoff) } });

    // ── S4 reservation lifecycle: reserved BEFORE generation, refunded on
    //    failure/timeout/abort. Successful generations keep the charge. ──
    if (generationSucceeded) {
      // Request-level cost telemetry (best-effort — never blocks the reply).
      await logAiUsage({
        userId,
        feature: "chat",
        workload: workloadResult.workload,
        provider: actualModelUsed,
        model: actualModelId,
        promptTokens: totalUsage.promptTokens,
        completionTokens: totalUsage.completionTokens,
        cacheHitTokens: totalUsage.cacheHitTokens || 0,
      });
    }

    return NextResponse.json({
      userMessage: exposeChatImages(userMessage),
      aiMessage: { ...aiMessage, content: aiResponseText, modelUsed: actualModelDisplayName, pendingAction, plannerHandoff, truncated: responseTruncated },
      pendingAction,
      plannerHandoff,
      reply: aiResponseText,
      message: aiResponseText,
      sessionId,
      session: newSession,
      modelUsed: actualModelUsed,
      modelDisplayName: actualModelDisplayName,
    }, { status: 200 });
  } catch (error: unknown) {
    console.error("[Chat] request failed");
    // S4: refund any outstanding reservation when the request fails outside
    // the generation pipeline (the guarded decrement is safe to call once).
    try {
      if (sessionUserId !== null && quotaReserved) await releaseQuota(sessionUserId, "chat");
    } catch {}
    return NextResponse.json(
      { error: error instanceof RouteError || error instanceof ChatImageError ? error.message : "Internal server error" },
      { status: error instanceof RouteError || error instanceof ChatImageError ? error.status : 500 }
    );
  }

  }));
}
