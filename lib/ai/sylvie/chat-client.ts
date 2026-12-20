import { consumeResponseWithTimeout } from "@/lib/api-transport";
import { SYLVIE_CLIENT_TIMEOUT_MS } from "@/lib/ai/client-budget";
import { readEventStream } from "./event-stream";
import type { PendingSylvieAction } from "./action";
import type { SylviePlannerHandoff } from "./planner-bridge";
import type { ChatImage, ComposerImage } from "./image-contract";
import type { CalendarPageHint } from "./calendar-page-context";
import type { QuestionEvent, SourceEvent, StepEvent } from "./canvas-tools";
import type { SylvieSkill, SylvieThinking } from "./turn-options";

export interface StoredChatMessage {
  id: number; content: string; type: string; createdAt: string; attachmentUrl?: string;
  modelUsed?: string; pendingAction?: PendingSylvieAction; plannerHandoff?: SylviePlannerHandoff;
  attachments?: ChatImage[];
  truncated?: boolean;
}
export interface ChatSessionSummary { id: number; title: string; createdAt?: string; updatedAt?: string }
export interface ChatReply {
  sessionId?: number; session?: ChatSessionSummary | null; userMessage?: StoredChatMessage; aiMessage?: StoredChatMessage;
  reply?: string; message?: string; modelUsed?: string; pendingAction?: PendingSylvieAction; plannerHandoff?: SylviePlannerHandoff;
  calendarChanged?: boolean;
}
export class ChatRequestError extends Error {
  constructor(message: string, public status = 503) { super(message); }
}
export interface ChatRequest {
  message: string; file?: File | null; sessionId?: number | null; modelPreference?: string;
  images?: ComposerImage[]; onStatus?: (phase: "uploading" | "thinking") => void;
  pageContext?: { path: string; subject?: string; calendar?: CalendarPageHint }; confirmationToken?: string; multipart?: boolean;
  signal: AbortSignal; onDelta: (text: string) => void; onReset: () => void;
  onSession: (value: ChatReply) => void;
  /** The website's Sylvie conversation runs on the canvas runtime (`surface: "chat"`). Every other caller leaves it out and is unchanged. */
  surface?: "chat" | "canvas";
  /** The student's shared open windows (canvas surface only; the server ignores it elsewhere). Sent only with their consent; checked and bounded server-side. */
  workspace?: object | null;
  /** How hard she thinks. "auto" leaves it to the server's router; left out, the server answers on Instant. */
  thinking?: SylvieThinking | "auto" | null;
  /** What the student asked her to include in this reply. */
  skills?: readonly SylvieSkill[] | null;
  /** The id of her question this message answers. The server honours it only for the newest reply's own unanswered question. */
  answering?: string | null;
  /** Chat surface events: a step she showed or updated, the question her turn ended on, a page she found or read, and what she is working on. */
  onStep?: (event: StepEvent) => void;
  onQuestion?: (event: QuestionEvent) => void;
  onSource?: (event: SourceEvent) => void;
  onLabel?: (label: string) => void;
}

/** All chat surfaces use one cancellable transport. Older JSON responses remain supported. */
export function requestSylvieChat(input: ChatRequest): Promise<ChatReply> {
  const payload = { message: input.message, sessionId: input.sessionId ?? undefined,
    ...(input.modelPreference ? { modelPreference: input.modelPreference } : {}),
    pageContext: input.pageContext, confirmationToken: input.confirmationToken,
    ...(input.images?.some(image => image.reference) ? { imageReferences: input.images.flatMap(image => image.reference ? [image.reference] : []) } : {}),
    ...(input.surface ? { surface: input.surface } : {}),
    ...(input.workspace ? { workspace: input.workspace } : {}),
    ...(input.thinking ? { thinking: input.thinking } : {}),
    // A form carries the list as one comma-separated field; JSON carries the list.
    ...(input.skills?.length ? { skills: [...input.skills] } : {}),
    ...(input.answering ? { answering: input.answering } : {}) };
  let body: FormData | string;
  const headers: Record<string, string> = { Accept: "text/event-stream" };
  if (input.multipart || input.file || input.images?.some(image => image.file)) {
    body = new FormData();
    for (const [key, value] of Object.entries(payload)) if (value !== undefined) body.append(key, key === "skills" && Array.isArray(value) ? value.join(",") : typeof value === "object" ? JSON.stringify(value) : String(value));
    if (input.file) body.append("file", input.file);
    for (const image of input.images || []) if (image.file) body.append("images", image.file);
  } else { body = JSON.stringify(payload); headers["Content-Type"] = "application/json"; }
  return consumeResponseWithTimeout(fetch, "/api/system-messages/chat", { method: "POST", headers, body, signal: input.signal }, SYLVIE_CLIENT_TIMEOUT_MS, async (response, signal) => {
    const fail = (data: { error?: string; message?: string; status?: number }) => new ChatRequestError(data.message || data.error || "Sylvie is temporarily unavailable. Please try again.", data.status ?? response.status);
    if (!response.ok) throw fail(await response.json().catch(() => ({})));
    if (!response.headers?.get("Content-Type")?.includes("text/event-stream")) return response.json();
    let result: ChatReply | undefined;
    await readEventStream(response, (event, raw) => {
      const data = JSON.parse(raw);
      if (event === "delta" && typeof data.text === "string") input.onDelta(data.text);
      if (event === "reset") input.onReset();
      if (event === "session") input.onSession(data);
      if (event === "status" && (data.phase === "uploading" || data.phase === "thinking")) input.onStatus?.(data.phase);
      if (event === "status" && typeof data.label === "string") input.onLabel?.(data.label);
      // Chat surface events are model output, bounded by the server; the screen checks them again before drawing (`mergeStep`, `boundQuestionEvent`).
      if (event === "step" && data && typeof data === "object") input.onStep?.(data as StepEvent);
      if (event === "question" && data && typeof data === "object") input.onQuestion?.(data as QuestionEvent);
      if (event === "source" && data && typeof data === "object") input.onSource?.(data as SourceEvent);
      if (event === "error") throw fail(data);
      if (event === "result") result = data;
    }, signal);
    if (!result) throw new ChatRequestError("Connection interrupted. Your reply may not have been saved. Refresh this conversation before trying again.");
    return result;
  });
}
