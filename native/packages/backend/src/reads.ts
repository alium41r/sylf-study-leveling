// Every read and write a Sylf Native screen makes, by name, so a screen never holds a path or a schema and @sylf/backend can stay behind import().
// Reads go through `client.get`, which retries, shares and parses. Writes go through `client.send`, which does neither on its own. Time never goes
// through here: it goes through the journal.
import { COSMETICS_CATALOG, getClassInfo } from "@sylf/shared/backend";
import type { BackendClient } from "./client";
import { BackendError, kindForStatus } from "./errors";
import { createPlanReads } from "./plan";
import { createFocusReads } from "./focus";
import { createProgressReads } from "./progress";
import { createAccountReads } from "./account";
import { createSocialReads } from "./social";
import { createPartyReads } from "./party";
import { createProfileReads } from "./profile";
import { appendFile, type PickedFile } from "./files";

/** The server's limits (lib/ai/sylvie/image-contract.ts). Saying so before the upload saves a slow request that is certain to fail. */
export const SYLVIE_IMAGE_LIMIT = 4;
export const SYLVIE_IMAGE_BYTES = 5 * 1024 * 1024;
import type { z } from "zod";
import { mergeSource, readSylvieTrailers } from "./sylvie-canvas";
import { SYLVIE_SKILLS, SYLVIE_SKILL_LIMIT, SYLVIE_THINKING_LEVELS, type SylvieSkill, type SylvieThinking, insightsSchema, pendingActionSchema, sylvieActionSchema, sylvieQuestionSchema, sylvieSourceSchema, sylvieStepEventSchema, type PendingAction, type SylvieAction, type SylvieWorkspace, type SylvieQuestion, type SylvieSource, type SylvieStep, type SylvieStepEvent, achievementsSchema, calendarRangeSchema, chatMessagesSchema, chatsSchema, cosmeticsSchema, earnedThisWeekSchema, focusPartySchema, friendRequestsSchema, friendsSchema, goalsSchema, homeBootstrapSchema, plannerCapabilitiesSchema, questDaySchema, recentSessionsSchema, soundsSchema, studyScheduleSchema, studySummarySchema, subjectsSchema, userStatsSchema, type Quest, type SylvieFocus, type SylvieFocusContext } from "./contracts";

export interface SylvieTurn {
  /** Text so far, as it arrives. */
  onDelta(text: string): void;
  /** A reply can start again when the model changes course. */
  onReset(): void;
  onSession(sessionId: number): void;
  /** What the server is doing before words arrive, in its own terms ("searching", "checking your calendar"). Shown as status, never as a typing effect. */
  onStatus?(status: string): void;
  /** Canvas turns only: a step she showed or updated, checked. A step she shows carries its title; an update only its id and status. */
  onStep?(step: SylvieStepEvent): void;
  /** Canvas turns only: the question her turn ended on, checked. Her turn is over when it arrives. */
  onQuestion?(question: SylvieQuestion): void;
  /** Canvas turns only: a window she asked to bring forward, checked. The caller checks it again against what it shared before it opens anything. */
  onAction?(action: SylvieAction): void;
  /**
   * Canvas turns only: a page she found or read on the web, checked, and every page of the turn so far (a page found then read is one,
   * marked read; bounded as the server bounds them). Shown as a link the student may open; nothing is fetched from it.
   */
  onSource?(source: SylvieSource, all: SylvieSource[]): void;
}

/** A message in a thread. A reply she wrote on the canvas has its steps and question here, not in its words. */
export type SylvieChatMessage = z.infer<typeof chatMessagesSchema>["messages"][number] & { steps?: SylvieStep[]; question?: SylvieQuestion; sources?: SylvieSource[] };

/** How a turn is sent. Leave it out for an ordinary turn, exactly as before. */
export interface SylvieSendOptions {
  /** `"canvas"` when she is on the Workspace canvas: she may show steps and ask a question. */
  surface?: "window" | "canvas";
  /** The id of her question this message answers. The server checks it against her last reply. */
  answering?: string | null;
  images?: PickedFile[];
  /** Canvas turns only, and only with the student's consent: what their open windows show. Never sent on a window turn. */
  workspace?: SylvieWorkspace | null;
  /** How hard she thinks, chosen by the student (Stage 6). Left out (or null) for the server's own choice, exactly as before. */
  thinking?: SylvieThinking | null;
  /** What the student asked her to make in this reply (Stage 6), on either surface. Left out when none is chosen. */
  skills?: readonly SylvieSkill[] | null;
  /** Focus Space opt-in context, validated and sanitized again by the server before prompt assembly. */
  focusContext?: SylvieFocusContext | null;
  /** Per-turn owned reference IDs when sending lightweight focus references. */
  focus?: SylvieFocus | null;
}
/**
 * The choices a turn sends, kept to the allowlists: a level only when one is chosen, and skills only when there are some, without repeats
 * and at most `SYLVIE_SKILL_LIMIT`. With neither, nothing is added and the request is what it always was.
 */
export function sylvieChoices(thinking: unknown, skills: readonly unknown[] | null | undefined): { thinking?: SylvieThinking; skills?: SylvieSkill[] } {
  const level = (SYLVIE_THINKING_LEVELS as readonly unknown[]).includes(thinking) ? thinking as SylvieThinking : null;
  const chosen = [...new Set((skills ?? []).filter((skill): skill is SylvieSkill => (SYLVIE_SKILLS as readonly unknown[]).includes(skill)))].slice(0, SYLVIE_SKILL_LIMIT);
  return { ...(level ? { thinking: level } : {}), ...(chosen.length ? { skills: chosen } : {}) };
}
/** The server's own deadline is 240 s; a canvas turn may use most of it, so the app waits a little longer than that before giving up. */
const CANVAS_TURN_TIMEOUT_MS = 245_000;

/** `day` and `endDay` are local to `timezone`, which the server checks. An all-day event has no instants. */
export interface NewCalendarEvent { id: string; title: string; day: string; endDay: string; startsAt: string | null; endsAt: string | null; timezone: string }

const dayAfter = (day: string) => { const next = new Date(`${day}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + 1); return next.toISOString().slice(0, 10); };

const SYLVIE_UNAVAILABLE = "Sylvie could not answer just now. Try again shortly.";
/**
 * What a refused turn says to the student. The server names some refusals by a code in `error` with the sentence beside it in `message`:
 * the code was shown as it stood ("DAILY_QUOTA_EXHAUSTED", found in the Stage 6 live run). The day's allowance is said from the reset time
 * the server sends, in the student's own time: it is counted by their local day, though the server's sentence says "midnight UTC".
 */
export function refusalWords(value: { error?: unknown; message?: unknown; used?: unknown; limit?: unknown; resetsAt?: unknown }): string | null {
  const code = typeof value.error === "string" && /^[A-Z][A-Z0-9_]+$/.test(value.error) ? value.error : null;
  if (code === "DAILY_QUOTA_EXHAUSTED") {
    const count = typeof value.limit === "number" && value.limit > 0 ? ` (${value.limit} a day)` : "";
    const reset = typeof value.resetsAt === "string" ? new Date(value.resetsAt) : null;
    const known = reset && !Number.isNaN(reset.getTime());
    const when = !known ? " More tomorrow." : reset.getHours() === 0 && reset.getMinutes() === 0 ? " More after midnight." : ` More at ${reset.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`;
    return `You've used today's messages to Sylvie${count}.${when}`;
  }
  if (typeof value.error === "string" && !code) return value.error;
  return typeof value.message === "string" && value.message.trim() ? value.message : null;
}

export function createReads(client: BackendClient) {
  return {
    plan: createPlanReads(client),
    focus: createFocusReads(client),
    progress: createProgressReads(client),
    profiles: createProfileReads(client),
    account: createAccountReads(client),
    social: createSocialReads(client),
    parties: createPartyReads(client),
    /** The catalog's name and rarity for something a person owns. Unknown keys read as themselves. */
    cosmetic(category: keyof typeof COSMETICS_CATALOG | string, key: string) {
      const item = (COSMETICS_CATALOG as Record<string, { id: string; name: string; rarity: string }[]>)[category]?.find((entry) => entry.id === key);
      return { name: item?.name ?? key, rarity: item?.rarity ?? "Common" };
    },
    className: (key: string | null | undefined) => getClassInfo(key).name,
    stats: (signal: AbortSignal) => client.get("/api/user/stats", userStatsSchema, { signal }),
    schedule: (signal: AbortSignal) => client.get("/api/user/study-schedule", studyScheduleSchema, { signal }),
    saveSchedule: (change: { dailyGoalMinutes?: number; restDays?: number[] }) => client.send("PATCH", "/api/user/study-schedule", { body: change }),
    /** Finishes the first-run questions. The server makes each subject's code, and answers with no change if this already happened. */
    completeOnboarding: (answers: { subjects: { name: string; examBoard?: string; level?: string }[]; timezone?: string }) => client.send("POST", "/api/user/onboarding", { body: { ...answers, classId: "class_scholar" } }),
    saveAccount: (change: { name?: string; username?: string; email?: string; timezone?: string; currentPassword?: string; code?: string }) => client.send("PATCH", "/api/user/account", { body: change }),
    heartbeat: () => client.send("POST", "/api/user/heartbeat"),
    subjects: (signal: AbortSignal, totals = false) => client.get(totals ? "/api/subjects?totals=1" : "/api/subjects", subjectsSchema, { signal }),
    recentSessions: (limit: number, signal: AbortSignal) => client.get(`/api/sessions?limit=${limit}`, recentSessionsSchema, { signal }),
    studySummary: (signal: AbortSignal) => client.get("/api/user/detailed-stats?summary=true", studySummarySchema, { signal }),
    achievements: (signal: AbortSignal) => client.get("/api/achievements", achievementsSchema, { signal }),
    /** The student's today, decided by the server in their timezone. */
    questsToday: (signal: AbortSignal) => client.get("/api/quests", questDaySchema, { signal }),
    goals: (signal: AbortSignal) => client.get("/api/goals", goalsSchema, { signal }),
    /** `end` is exclusive, and the server accepts up to 93 days. `eventsOnly` skips notes/shared-calendar sync work for Today. */
    calendar: (start: string, end: string, signal: AbortSignal, options?: { eventsOnly?: boolean }) =>
      client.get(`/api/calendar/personal?start=${start}&end=${end}${options?.eventsOnly ? "&eventsOnly=1" : ""}`, calendarRangeSchema, { signal }),
    planner: (signal: AbortSignal) => client.get("/api/planner/capabilities", plannerCapabilitiesSchema, { signal }),
    friends: (signal: AbortSignal) => client.get("/api/friends?compact=1", friendsSchema, { signal }),
    friendRequests: (signal: AbortSignal) => client.get("/api/friends/requests?compact=1", friendRequestsSchema, { signal }),
    /** Consolidated Home (Today) bootstrap read in a single authenticated round trip. */
    homeBootstrap: (signal: AbortSignal) => client.get("/api/native/home", homeBootstrapSchema, { signal }),
    party: (signal: AbortSignal) => client.get("/api/focus-party", focusPartySchema, { signal }),
    cosmetics: (signal: AbortSignal) => client.get("/api/cosmetics", cosmeticsSchema, { signal }),
    earnedThisWeek: (signal: AbortSignal) => client.get("/api/user/earned-this-week", earnedThisWeekSchema, { signal }),
    sounds: (signal: AbortSignal) => client.get("/api/acoustics", soundsSchema, { signal }),
    /** What Sylvie noticed lately. Read-only: the server has no way to dismiss one. */
    insights: (signal: AbortSignal) => client.get("/api/insights", insightsSchema, { signal }),
    /** Today's unread briefing, if the morning job wrote one. Never required: an empty answer is normal. */
    briefing: (signal: AbortSignal) => client.get("/api/system-messages?type=DAILY_BRIEFING&global=true&limit=1&unreadOnly=true", chatMessagesSchema, { signal }),
    chats: (signal: AbortSignal) => client.get("/api/chats?limit=20", chatsSchema, { signal }),
    /** A thread's messages. A reply she wrote on the canvas comes back without its trailers, with its steps and question beside it. */
    chatMessages: async (chatId: number, signal: AbortSignal) => {
      const page = await client.get(`/api/system-messages?sessionId=${chatId}&limit=50`, chatMessagesSchema, { signal });
      return { ...page, messages: page.messages.map((message): SylvieChatMessage => {
        if (message.type === "USER") return message;
        const { content, steps, question, sources } = readSylvieTrailers(message.content);
        return content === message.content ? message : { ...message, content, ...(steps.length ? { steps } : {}), ...(question ? { question } : {}), ...(sources.length ? { sources } : {}) };
      }) };
    },

    /**
     * Marks a quest done through the server's own rules: a planned quest goes through the versioned protocol, and rewards are the server's.
     * A conflict means something moved on, and the caller reloads.
     */
    completeQuest: (quest: Pick<Quest, "id" | "plannedMinutes" | "executionVersion">) => client.send("PATCH", `/api/quests/${quest.id}`, { body: quest.plannedMinutes != null ? { status: "COMPLETED", executionProtocol: 2, expectedExecutionVersion: quest.executionVersion } : { status: "COMPLETED" } }),
    claimAchievement: (achievementId: string) => client.send("POST", "/api/achievements", { body: { achievementId } }),
    acceptFriend: (requestId: number, accept: boolean) => client.send("PATCH", `/api/friends/requests/${requestId}`, { body: { action: accept ? "ACCEPT" : "REJECT" } }),
    /** One new event, on one day. Edits, repeats and shared calendars stay on the web for now. */
    createEvent: ({ id, title, day, endDay, startsAt, endsAt, timezone }: NewCalendarEvent) => client.send("POST", "/api/calendar/personal", { body: { kind: "event", id, revision: 1, data: { title, description: "", color: "BLUE", allDay: startsAt === null, startDate: day, endDate: startsAt === null ? dayAfter(day) : endDay, startsAt, endsAt, timezone } } }),

    /**
     * Confirms a change Sylvie proposed, by sending back the server's own token. The server runs exactly what it signed, once. A later message from
     * the person, an expired token or a calendar that moved on makes it refuse with its own words, and nothing is changed. Never automatic.
     */
    confirmSylvieAction: (chatId: number, token: string) => client.send("POST", "/api/system-messages/chat", { body: { sessionId: chatId, confirmationToken: token }, timeoutMs: 60_000 }),

    /** One turn with Sylvie, read as it arrives. Quotas, tools and every model choice stay on the server. Resolves with the full reply. */
    /** What the server accepts with a message, so a screen can say so before anyone picks a file. */
    sylvieImages: { limit: SYLVIE_IMAGE_LIMIT, bytes: SYLVIE_IMAGE_BYTES },
    async sendToSylvie(message: string, chatId: number | null, turn: SylvieTurn, signal: AbortSignal, { surface = "window", answering = null, images = [], workspace = null, thinking = null, skills = null, focusContext = null, focus = null }: SylvieSendOptions = {}): Promise<{ reply: string; chatId: number | null; pendingAction: PendingAction | null; planRequest: string | null }> {
      let buffer = "";
      let text = "";
      let reply: string | null = null;
      let session = chatId;
      let pendingAction: PendingAction | null = null;
      let planRequest: string | null = null;
      let failure: BackendError | null = null;
      let sources: SylvieSource[] = [];
      const frame = (raw: string) => {
        const lines = raw.split("\n");
        const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
        const data = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
        if (!event || !data) return;
        let value: { text?: unknown; sessionId?: unknown; reply?: unknown; error?: unknown; message?: unknown; status?: unknown; pendingAction?: unknown; plannerHandoff?: unknown; phase?: unknown; label?: unknown; used?: unknown; limit?: unknown; resetsAt?: unknown };
        try { value = JSON.parse(data); } catch { return; }
        // Canvas events are model output: checked, and dropped when they do not fit.
        if (event === "step") { const step = sylvieStepEventSchema.safeParse(value); if (step.success) turn.onStep?.(step.data); return; }
        if (event === "question") { const question = sylvieQuestionSchema.safeParse(value); if (question.success) turn.onQuestion?.(question.data); return; }
        if (event === "action") { const action = sylvieActionSchema.safeParse(value); if (action.success) turn.onAction?.(action.data); return; }
        if (event === "source") { const source = sylvieSourceSchema.safeParse(value); if (source.success) { sources = mergeSource(sources, source.data); turn.onSource?.(source.data, sources); } return; }
        if (event === "delta" && typeof value.text === "string") { text += value.text; turn.onDelta(text); }
        else if (event === "reset") { text = ""; sources = []; turn.onReset(); }
        else if (event === "session" && typeof value.sessionId === "number") { session = value.sessionId; turn.onSession(value.sessionId); }
        else if (event === "status" && typeof (value.label ?? value.phase ?? value.message) === "string") turn.onStatus?.(String(value.label ?? value.phase ?? value.message));
        else if (event === "result") { if (typeof value.sessionId === "number") session = value.sessionId; reply = typeof value.reply === "string" ? value.reply : text; const pending = pendingActionSchema.safeParse(value.pendingAction); pendingAction = pending.success ? pending.data : null; const handoff = value.plannerHandoff as { request?: unknown } | null | undefined; planRequest = typeof handoff?.request === "string" && handoff.request.trim() ? handoff.request.trim().slice(0, 2000) : null; }
        // A refusal the server wrote for the student (a 4xx) keeps its kind, so its words are shown: before Stage 6 every one but the daily
        // limit read "Sylf had a problem", even "Attach the image you want to discuss".
        else if (event === "error") { const status = Number(value.status); failure = new BackendError(status < 500 ? kindForStatus(status) : "server", status < 500 ? refusalWords(value) ?? SYLVIE_UNAVAILABLE : SYLVIE_UNAVAILABLE); }
      };
      if (images.length > SYLVIE_IMAGE_LIMIT) throw new BackendError("invalid", `Attach up to ${SYLVIE_IMAGE_LIMIT} images at a time.`);
      if (images.some((image) => image.size !== undefined && image.size > SYLVIE_IMAGE_BYTES)) throw new BackendError("invalid", "Each image must be 5 MB or less.");
      // Images go as multipart, with the field names the web uses. Without them the request is the same JSON as ever, so a text turn never changes.
      // A canvas turn adds `surface` (and `answering` for an answer, `workspace` when the student shares their windows); a window turn sends
      // what it always did.
      const canvas = surface === "canvas";
      const shared = canvas && workspace && workspace.windows.length ? workspace : null;
      const extra = { ...(canvas ? { surface } : {}), ...(answering ? { answering } : {}) };
      // The student's choices (Stage 6): a level and a list in JSON; in a form, the list is one comma-separated field.
      const choices = sylvieChoices(thinking, skills);
      let body: string | FormData;
      if (images.length) {
        const form = new FormData();
        form.set("message", message);
        if (chatId) form.set("sessionId", String(chatId));
        for (const [name, value] of Object.entries(extra)) form.set(name, value);
        if (shared) form.set("workspace", JSON.stringify(shared));
        if (choices.thinking) form.set("thinking", choices.thinking);
        if (choices.skills) form.set("skills", choices.skills.join(","));
        if (focusContext) form.set("focusContext", JSON.stringify(focusContext));
        if (focus) form.set("focus", JSON.stringify(focus));
        images.forEach((image) => appendFile(form, "images", image));
        body = form;
      } else body = JSON.stringify({ message, ...(chatId ? { sessionId: chatId } : {}), ...extra, ...(shared ? { workspace: shared } : {}), ...choices, ...(focusContext ? { focusContext } : {}), ...(focus ? { focus } : {}) });
      await client.stream("/api/system-messages/chat", { method: "POST", signal, ...(canvas ? { timeoutMs: CANVAS_TURN_TIMEOUT_MS } : {}), headers: { ...(images.length ? {} : { "Content-Type": "application/json" }), Accept: "text/event-stream" }, body }, (chunk) => {
        buffer += chunk.replace(/\r\n/g, "\n");
        for (let end = buffer.indexOf("\n\n"); end !== -1; end = buffer.indexOf("\n\n")) { frame(buffer.slice(0, end)); buffer = buffer.slice(end + 2); }
      });
      if (failure) throw failure;
      if (reply === null) throw new BackendError("server", "Sylvie's answer stopped before it finished.");
      return { reply, chatId: session, pendingAction, planRequest };
    },
  };
}
export type Reads = ReturnType<typeof createReads>;
