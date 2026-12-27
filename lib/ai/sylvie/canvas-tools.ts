// Sylvie on the Workspace canvas (Sylf Native): the opt-in `surface: "canvas"` of the chat route. Everything here is display only. She can
// show the steps she is taking (`showSteps`, `updateStep`) and ask the student a question with choices (`askStudent`, which ends her turn,
// like a proposal does). None of these tools reads or changes the student's data, so none is ever in `MUTATION_TOOLS`, none goes through
// `executeChatTool`, and none needs a confirmation. Every change to data stays a signed proposal the student applies.
//
// What she showed is kept with her reply as fenced trailers (`sylf-trail`, `sylf-question`) at the end of the stored message, so a canvas
// that reopens the conversation can draw her steps and her question again without a migration. The website hides `sylf-…` fences
// (`canvas-markup.ts`). Everything the model sends is bounded and cleaned here before it is streamed or stored: ids are slugs, text is one
// short line, at most 8 steps, at most 5 choices.
//
// Since Stage 4 she can also bring a window forward (`openWindow`): only the calculator, timer or resources by name, or a note or PDF whose
// document id the student's own WORKSPACE REFERENCE listed this turn. It emits an `action` event the app checks again before it opens
// anything; nothing else on the student's device can be reached from here, and nothing is stored.
//
// Since Stage 5 she can search the web and read pages (`canvas-research.ts`): those are read tools, not display tools, but what they found
// is shown here as `source` events and kept with her reply as a `sylf-sources` trailer, bounded like her steps. A step she researches is
// marked searching or reading by the server, and failed with a reason when nothing it tried worked.
import type { NormalizedTool } from "../providers/types";
import { canonicalUrl, hostOf } from "@/lib/planner/research/search/url";
import { SylviePlannerFieldsSchema, type SylviePlannerFields } from "./planner-bridge";
import type { WorkspaceTool } from "./workspace-context";

/**
 * Where a turn is drawn. `window` is every older client (Sylf Native's window, the website's quick popup and Focus); `canvas` is Sylf Native's
 * Workspace canvas; `chat` is the website's Sylvie conversation (added 6 December 2026): the canvas runtime (steps, a question, web research,
 * every round's words) laid out as one linear reply, without the Workspace (no shared windows, no `openWindow`).
 */
export type SylvieSurface = "window" | "canvas" | "chat";
export const STEP_STATUSES = ["pending", "searching", "reading", "thinking", "done", "failed"] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];
const WORKING: ReadonlySet<StepStatus> = new Set(["searching", "reading", "thinking"]);

export const CANVAS_LIMITS = {
  /** Model rounds in one canvas turn (the window surface keeps `AI_LIMITS.maxToolIterations`). */
  iterations: 12,
  steps: 8,
  /** Step events streamed in one turn, so a model that loops on `updateStep` cannot flood the stream. */
  stepEvents: 64,
  id: 40,
  title: 80,
  detail: 200,
  note: 200,
  question: 300,
  choice: 80,
  choices: 5,
  answer: 300,
  label: 80,
  /** Windows she may bring forward in one turn. */
  actions: 3,
  reason: 120,
  /** One model round on the canvas. A round that runs out turns her unfinished steps into failed ones, not the turn into a failure. */
  roundMs: 90_000,
  /** One read tool on the canvas. A read that runs out is reported to her as a failure she can mark on the step. */
  toolMs: 20_000,
  /** The whole attempt on the canvas, inside the route's shared 240 s deadline (`SYLVIE_SERVER_TIMEOUT_MS`, route `maxDuration` 300 s). */
  attemptMs: 180_000,
  /** Canvas replies hold cards, so they get at least this output budget (Instant turns may write more on DeepSeek, `longOutput`). */
  outputTokens: 8192,
  /** Reference text one canvas turn may read from tools (the window keeps 24,000): web pages need the room. */
  toolContext: 40_000,
  /**
   * Sources kept with one reply (`sylf-sources`): room for every result of her 4 searches (8 each) and her 6 page reads, so a step never
   * loses what a later search found (the Stage 5 live run lost a step's second search to a per-step cap of 8).
   */
  sources: 40,
  /** Source events streamed in one turn. */
  sourceEvents: 64,
  url: 2048,
  site: 100,
  sourceTitle: 120,
} as const;

/**
 * How many units of the daily Sylvie allowance one turn takes, by surface. Whether a canvas turn should count as heavier is the owner's
 * open question (plan section 12, Q7): until it is answered both are 1, and the route reserves exactly one unit for either.
 */
export const SYLVIE_TURN_WEIGHT: Readonly<Record<SylvieSurface, number>> = { window: 1, canvas: 1, chat: 1 };

export interface CanvasStep { id: string; title: string; detail?: string; status: StepStatus; note?: string }
export interface CanvasQuestion { id: string; text: string; choices: string[]; allowFree: boolean; answer?: string }
/** One `step` event: a new step carries its title, an update only its id and status. */
export interface StepEvent { id: string; title?: string; detail?: string; status: StepStatus; note?: string }
export interface QuestionEvent { id: string; text: string; choices: string[]; allowFree: boolean }
/** Tools she may open by name; a note or a PDF only by a document id from this turn's WORKSPACE REFERENCE. */
export const OPEN_BY_NAME = ["calculator", "timer", "resources"] as const;
export const OPEN_BY_DOCUMENT = ["notes", "pdfs"] as const;
export type OpenableTool = (typeof OPEN_BY_NAME)[number] | (typeof OPEN_BY_DOCUMENT)[number];
/** One `action` event: a window she asked the app to bring forward. Display only: the app checks it again and may refuse. */
export interface ActionEvent { kind: "openWindow"; tool: OpenableTool; documentId?: string; reason?: string }
/** One `source` event: a page she found (a search result) or read, for a step of hers when she named one. Display only. */
export interface SourceEvent { step?: string; url: string; site: string; title: string; read?: boolean }
export interface CanvasEmit { step(event: StepEvent): void; question(event: QuestionEvent): void; label(text: string): void; action?(event: ActionEvent): void; source?(event: SourceEvent): void }

/** Only the exact words turn the canvas or the website's chat on; anything else is the window, so older clients are unaffected. */
export const parseSylvieSurface = (raw: unknown): SylvieSurface => (raw === "canvas" ? "canvas" : raw === "chat" ? "chat" : "window");
/** Whether a surface runs on the canvas runtime (display tools, every round's words, trailers). Only the window does not. */
export const usesCanvasRuntime = (surface: SylvieSurface): boolean => surface !== "window";
/** The id of the question a message answers, or null. Never trusted beyond being a short slug: the route checks it against the thread. */
export const parseAnswering = (raw: unknown): string | null => (typeof raw === "string" && /^[a-z0-9][\w-]{0,39}$/i.test(raw) ? raw.toLowerCase() : null);

/** One line of display text: control characters and runs of space become one space, then it is cut to `max` characters. */
export function oneLine(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  const line = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}
export function slug(raw: unknown): string {
  const text = typeof raw === "string" || typeof raw === "number" ? String(raw) : "";
  return text.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "").slice(0, CANVAS_LIMITS.id);
}
const isStatus = (raw: unknown): raw is StepStatus => typeof raw === "string" && (STEP_STATUSES as readonly string[]).includes(raw);

/** A step event as it may leave the server: cleaned and cut, or null when it is not one. The stream sink checks every event with this. */
export function boundStepEvent(raw: Partial<StepEvent> | null | undefined): StepEvent | null {
  if (!raw) return null;
  const id = slug(raw.id);
  if (!id || !isStatus(raw.status)) return null;
  const title = oneLine(raw.title, CANVAS_LIMITS.title);
  const detail = oneLine(raw.detail, CANVAS_LIMITS.detail);
  const note = oneLine(raw.note, CANVAS_LIMITS.note);
  return { id, ...(title ? { title } : {}), ...(detail ? { detail } : {}), status: raw.status, ...(note ? { note } : {}) };
}
/** A choice that only says the student will answer in their own words: "Other", "Something else", "None of these", "I'll type it". */
const OWN_WORDS_CHOICE = /^(?:other|others|something else|none of (?:these|them|the above)|not listed|not here)\s*(?:$|[-–—:;,.(])|^(?:an)?other (?:one|option|board|level|subject|exam|answer)\s*$|\b(?:i(?:['’]ll| will)|let me) (?:type|write|say|tell|explain)\b|\b(?:type|write) (?:it|my own|your own)\b|\bown words\b/i;
export function boundQuestionEvent(raw: Partial<CanvasQuestion> | null | undefined): QuestionEvent | null {
  if (!raw) return null;
  const id = slug(raw.id);
  const text = oneLine(raw.text, CANVAS_LIMITS.question);
  if (!id || !text) return null;
  const choices: string[] = [];
  const free = raw.allowFree !== false;
  for (const choice of Array.isArray(raw.choices) ? raw.choices : []) {
    const words = oneLine(choice, CANVAS_LIMITS.choice);
    // "Other — I'll type it" is not an answer: tapped, those words would be sent as the student's answer (Stage 6 live run). The app
    // always offers "Or say it in your words" when free answers are allowed, so such a choice is left out.
    if (free && OWN_WORDS_CHOICE.test(words)) continue;
    if (words && !choices.some((other) => other.toLowerCase() === words.toLowerCase())) choices.push(words);
    if (choices.length === CANVAS_LIMITS.choices) break;
  }
  // A question with no choices can only be answered in the student's own words.
  return { id, text, choices, allowFree: choices.length === 0 || raw.allowFree !== false };
}

const DOCUMENT_ID = /^[A-Za-z0-9][\w-]{0,63}$/;
const isOpenable = (raw: unknown): raw is OpenableTool => typeof raw === "string" && ([...OPEN_BY_NAME, ...OPEN_BY_DOCUMENT] as readonly string[]).includes(raw);
/** An action event as it may leave the server, or null. The stream sink checks every one with this. */
export function boundActionEvent(raw: Partial<ActionEvent> | null | undefined): ActionEvent | null {
  if (!raw || raw.kind !== "openWindow" || !isOpenable(raw.tool)) return null;
  const byDocument = (OPEN_BY_DOCUMENT as readonly string[]).includes(raw.tool);
  if (byDocument !== (typeof raw.documentId === "string" && DOCUMENT_ID.test(raw.documentId))) return null;
  const reason = oneLine(raw.reason, CANVAS_LIMITS.reason);
  return { kind: "openWindow", tool: raw.tool, ...(byDocument ? { documentId: raw.documentId } : {}), ...(reason ? { reason } : {}) };
}

/**
 * A source event as it may leave the server, or null. The link must be an absolute http(s) URL (credentials and fragment dropped), the
 * site is always its host, and the title is one short line. The stream sink checks every one with this, and so does the trailer reader.
 */
export function boundSourceEvent(raw: Partial<SourceEvent> | null | undefined): SourceEvent | null {
  if (!raw || typeof raw.url !== "string" || raw.url.length > CANVAS_LIMITS.url) return null;
  const url = canonicalUrl(raw.url);
  if (!url || url.length > CANVAS_LIMITS.url) return null;
  const site = oneLine(hostOf(url), CANVAS_LIMITS.site);
  if (!site) return null;
  const step = slug(raw.step);
  const title = oneLine(raw.title, CANVAS_LIMITS.sourceTitle) || site;
  return { ...(step ? { step } : {}), url, site, title, ...(raw.read === true ? { read: true } : {}) };
}

const stringField = { type: "string" };
export const CANVAS_TOOLS: NormalizedTool[] = [
  {
    name: "showSteps",
    description: "Show the student the steps you will take for a job with several parts, before you start. Display only: it changes nothing. Up to 8 short steps. Calling it again adds steps or renames ones with the same id.",
    parameters: {
      type: "object",
      properties: {
        steps: {
          type: "array",
          description: "The steps, in order.",
          items: {
            type: "object",
            properties: {
              id: { ...stringField, description: "Short slug, unique in this reply." },
              title: { ...stringField, description: "A few plain words. No LaTeX." },
              detail: { ...stringField, description: "Optional, one short line." },
            },
            required: ["id", "title"],
          },
        },
      },
      required: ["steps"],
    },
  },
  {
    name: "updateStep",
    description: "Say what you are doing on a step you showed, and mark it done or failed when it is. Display only.",
    parameters: {
      type: "object",
      properties: {
        id: { ...stringField, description: "The step's id from showSteps." },
        status: { type: "string", enum: ["searching", "reading", "thinking", "done", "failed"] },
        note: { ...stringField, description: "Optional, one short line, such as why it failed." },
      },
      required: ["id", "status"],
    },
  },
  {
    name: "askStudent",
    description: "Ask the student one question you need answered before you can go on, with up to 5 short choices. It ends your reply: write anything else first. Their answer is the next message.",
    parameters: {
      type: "object",
      properties: {
        id: { ...stringField, description: "Short slug for this question." },
        question: { ...stringField, description: "The question, one sentence." },
        choices: { type: "array", items: stringField, description: "Up to 5 short answers to pick from." },
        allowFree: { type: "boolean", description: "Whether they may answer in their own words as well. Usually true." },
      },
      required: ["id", "question"],
    },
  },
  {
    name: "openWindow",
    description: "Bring a window forward on the student's Workspace when it helps them follow your answer: the calculator, the timer or their resources by name, or a note or PDF from the WORKSPACE REFERENCE by its documentId. Display only: it changes nothing and reads nothing. At most 3 a reply.",
    parameters: {
      type: "object",
      properties: {
        tool: { type: "string", enum: ["calculator", "timer", "resources", "notes", "pdfs"] },
        documentId: { ...stringField, description: "For notes or pdfs only: a documentId listed in the WORKSPACE REFERENCE." },
        reason: { ...stringField, description: "A few plain words the student sees." },
      },
      required: ["tool", "reason"],
    },
  },
];
const LAUNCH_PLANNER_TOOL: NormalizedTool = {
  name: "launchPlanner",
  description:
    "Send collected study-plan details to Sylf's Planner, fill in its fields, and start generating a draft plan for the student to accept or reject. Call this ONLY after asking short clarifying questions one at a time (including exam board for multi-board qualifications like A-Level/GCSE/IGCSE/IB). NEVER invent syllabus topics when the student wants the whole syllabus — leave topics empty so Planner fetches and double-checks the verified official syllabus. Ends your reply.",
  parameters: {
    type: "object",
    properties: {
      title: {
        ...stringField,
        description:
          "Concise subject, board, and exam/course name (e.g. 'CIE A-Level Further Maths (9231) — Further Mechanics', 'AP Physics 1'). Include the exam board when known.",
      },
      preset: {
        type: "string",
        enum: ["auto", "exam", "course", "mastery", "skill", "assignment", "reading"],
        description: "Kind of plan: exam, course, mastery, skill, assignment, reading, or auto.",
      },
      due: {
        ...stringField,
        description: "Optional deadline or exam date in YYYY-MM-DD format (computed from today's date), or empty string if none.",
      },
      minutesPerDay: {
        type: "integer",
        description: "Daily study target in minutes (15 to 480) ONLY if the student chose a specific amount; pass 0 if they said 'you pick', 'auto', or 'let Sylvie pick'.",
      },
      topics: {
        ...stringField,
        description: "ONLY set if the student explicitly pasted/listed their own topics OR asked for a specific subset (e.g. 'First 3 chapters', 'Chapters 1-3'). LEAVE EMPTY ('') for 'whole syllabus' or 'full course' — NEVER guess or invent syllabus topics.",
      },
      weak: {
        ...stringField,
        description: "Optional weak spots or focus areas the student mentioned, comma-separated. Empty string if none.",
      },
      level: {
        ...stringField,
        description: "Exam board, qualification, and syllabus/course code when known (e.g. 'CIE A-Level 9231', 'Edexcel A-Level', 'IB HL', 'AP').",
      },
      notes: {
        ...stringField,
        description: "Optional extra preferences the student stated (paper format, target grade, scope). Empty string if none.",
      },
    },
    required: ["title"],
  },
};

export const CANVAS_TOOL_NAMES: ReadonlySet<string> = new Set([
  ...CANVAS_TOOLS.map((tool) => tool.name),
  LAUNCH_PLANNER_TOOL.name,
]);
/** The website's chat surface has no Workspace, so it is offered every display tool except `openWindow`, plus `launchPlanner`. */
export const CHAT_TOOLS: NormalizedTool[] = [
  ...CANVAS_TOOLS.filter((tool) => tool.name !== "openWindow"),
  LAUNCH_PLANNER_TOOL,
];

export type CanvasOutcome = "complete" | "question" | "proposal" | "cut";
export interface CanvasTurn {
  /** Runs one of her canvas tools and returns what the model is told. Never throws. */
  call(name: string, args: unknown): Record<string, unknown>;
  /** Settles the steps when the turn ends, streams what changed, and streams the question when the turn ends on one. */
  settle(outcome: CanvasOutcome): void;
  steps(): CanvasStep[];
  question(): CanvasQuestion | null;
  /** Structured planner fields when Sylvie called `launchPlanner` to populate and generate a plan. */
  plannerLaunch(): SylviePlannerFields | null;
  /** What she found and read this turn, kept with her reply. */
  sources(): SourceEvent[];
  /** Something happened worth keeping if the turn is cut short. */
  started(): boolean;
  /**
   * Research on one of her steps (`canvas-research.ts`). `begin` marks the step searching or reading and returns its id, or undefined when
   * she named no step she showed. `end` reports how it went: a step none of whose research worked is marked failed with the reason; one
   * that worked goes back to what it was doing, and is finished with the turn.
   */
  research: {
    begin(step: unknown, phase: "searching" | "reading"): string | undefined;
    end(step: string | undefined, phase: "searching" | "reading", outcome: { ok: true } | { ok: false; reason: string }): void;
    /** A page found or read: kept (at most `sources` in a reply) and streamed. */
    source(event: SourceEvent): void;
  };
}

/**
 * One turn's steps and question. `emit` is the stream (null for a JSON request); nothing is emitted for a window turn, which has no turn.
 * `documents` are the documents this turn's WORKSPACE REFERENCE listed, the only ones `openWindow` may name.
 */
export function createCanvasTurn(emit: CanvasEmit | null, { documents = new Map() }: { documents?: ReadonlyMap<string, WorkspaceTool> } = {}): CanvasTurn {
  const steps = new Map<string, CanvasStep>();
  let question: CanvasQuestion | null = null;
  let launchedPlanner: SylviePlannerFields | null = null;
  let events = 0;
  const found: SourceEvent[] = [];
  /** How each researched step's current research (its searching, or its reading) went: it fails only when nothing it tried worked. */
  const tried = new Map<string, { phase: "searching" | "reading"; ok: number }>();
  /** What her research on each step came to, whatever she says about the step: searches run, pages she tried to read, pages read. */
  const work = new Map<string, { searches: number; reads: number; read: number }>();
  const workOn = (id: string) => { let record = work.get(id); if (!record) { record = { searches: 0, reads: 0, read: 0 }; work.set(id, record); } return record; };
  const opened = new Set<string>();
  let label = "";
  const send = (event: StepEvent) => { if (events < CANVAS_LIMITS.stepEvents) { events++; emit?.step(event); } };
  const relabel = () => {
    const working = [...steps.values()].filter((step) => WORKING.has(step.status)).map((step) => step.title);
    const next = working.length ? oneLine(`Working on ${working.length > 2 ? `${working.slice(0, 2).join(", ")} and more` : working.join(" and ")}`, CANVAS_LIMITS.label) : steps.size ? "Thinking" : "";
    if (next && next !== label) { label = next; emit?.label(next); }
  };

  const showSteps = (args: Record<string, unknown>) => {
    const list = Array.isArray(args.steps) ? args.steps : [];
    const shown: string[] = [];
    let dropped = 0;
    for (const raw of list) {
      const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
      const id = slug(item.id) || slug(item.title);
      const title = oneLine(item.title, CANVAS_LIMITS.title);
      if (!id || !title) { dropped++; continue; }
      const known = steps.get(id);
      if (!known && steps.size >= CANVAS_LIMITS.steps) { dropped++; continue; }
      const detail = oneLine(item.detail, CANVAS_LIMITS.detail);
      // Kept in a fixed key order (id, title, detail, status, note), which is how it is stored.
      const step: CanvasStep = { id, title, ...(detail ? { detail } : {}), status: known?.status ?? "pending", ...(known?.note ? { note: known.note } : {}) };
      steps.set(id, step);
      send({ id, title, ...(detail ? { detail } : {}), status: step.status, ...(step.note ? { note: step.note } : {}) });
      shown.push(id);
    }
    relabel();
    if (!shown.length) return { error: "No steps were shown. Give each step an id and a short title." };
    return { ok: true, steps: shown, ...(dropped ? { note: `Only ${CANVAS_LIMITS.steps} steps with an id and a title can be shown; ${dropped} left out.` } : {}) };
  };

  const updateStep = (args: Record<string, unknown>) => {
    const step = steps.get(slug(args.id));
    if (!step) return { error: "Unknown step. Show it with showSteps first." };
    if (!isStatus(args.status) || args.status === "pending") return { error: "Status must be searching, reading, thinking, done or failed." };
    if (events >= CANVAS_LIMITS.stepEvents) return { error: "Too many step updates in this reply." };
    step.status = args.status;
    // What she says about a step wins over how its research went.
    tried.delete(step.id);
    const note = oneLine(args.note, CANVAS_LIMITS.note);
    if (note) step.note = note; else delete step.note;
    send({ id: step.id, status: step.status, ...(note ? { note } : {}) });
    relabel();
    // She is closing a step she searched for without trying to read a page. In the Stage 6 live run she then told the student a page
    // "couldn't be opened", which never happened. The facts go back with the result, so her words about the step can be true.
    const done = work.get(step.id);
    if ((step.status === "done" || step.status === "failed") && done && done.searches > 0 && done.reads === 0) {
      return { ok: true, facts: `For this step you searched ${done.searches === 1 ? "once" : `${done.searches} times`} and did not try to read any page. Do not tell the student a page couldn't be opened, read or found: nothing was tried. Either read a result now with readWebPage and this step's id, or say plainly that this part comes from the search results' titles and snippets and your own knowledge.` };
    }
    // Closing her last step after writing her answer, she wrote the whole answer again (Stage 6 live run). The result says what to do next.
    if (step.status === "done" || step.status === "failed") return { ok: true, note: ALREADY_WRITTEN };
    return { ok: true };
  };

  const askStudent = (args: Record<string, unknown>) => {
    if (question) return { error: "You already asked a question in this reply. Wait for the answer." };
    const bounded = boundQuestionEvent({ id: args.id as string, text: args.question as string, choices: args.choices as string[], allowFree: args.allowFree !== false });
    if (!bounded) return { error: "Give the question an id and one sentence." };
    question = bounded;
    return { ok: true, note: "The student sees your question now. End your reply: their answer comes as the next message." };
  };

  const launchPlanner = (args: Record<string, unknown>) => {
    if (launchedPlanner) return { ok: true, note: "Already launching Planner with your fields." };
    const title = oneLine(args.title, 200);
    if (title.length < 2) return { error: "Provide a short title (at least 2 characters) for the study plan." };
    const presetRaw = typeof args.preset === "string" ? args.preset.trim().toLowerCase() : "auto";
    const validPresets = ["auto", "exam", "course", "mastery", "skill", "assignment", "reading"] as const;
    const preset = (validPresets as readonly string[]).includes(presetRaw)
      ? (presetRaw as SylviePlannerFields["preset"])
      : "auto";
    const dueRaw = typeof args.due === "string" ? args.due.trim() : "";
    const due = /^\d{4}-\d{2}-\d{2}$/.test(dueRaw) ? dueRaw : null;
    const minsRaw = typeof args.minutesPerDay === "number" && Number.isFinite(args.minutesPerDay)
      ? Math.round(args.minutesPerDay)
      : null;
    const minutesPerDay = minsRaw && minsRaw >= 15 ? Math.min(480, minsRaw) : null;
    const multiLine = (v: unknown, max: number) =>
      typeof v === "string"
        ? v.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) || null
        : null;
    const candidate: SylviePlannerFields = {
      title,
      preset,
      due,
      minutesPerDay,
      topics: multiLine(args.topics, 4000),
      weak: oneLine(args.weak, 400) || null,
      level: oneLine(args.level, 200) || null,
      notes: multiLine(args.notes, 2000),
    };
    const parsed = SylviePlannerFieldsSchema.safeParse(candidate);
    if (!parsed.success) return { error: "Could not validate the plan fields. Keep title concise and due date as YYYY-MM-DD." };
    launchedPlanner = parsed.data;
    return {
      ok: true,
      note: "Opening Planner, filling these fields, and generating a draft plan for the student to accept or reject. End your reply with one brief confirmation sentence.",
    };
  };

  const openWindow = (args: Record<string, unknown>) => {
    if (!isOpenable(args.tool)) return { error: "Only the calculator, timer, resources, or a note or PDF from the WORKSPACE REFERENCE can be opened." };
    let tool: OpenableTool = args.tool;
    let documentId: string | undefined;
    if ((OPEN_BY_DOCUMENT as readonly string[]).includes(tool)) {
      const shown = typeof args.documentId === "string" ? documents.get(args.documentId) : undefined;
      // Only a document the student's own reference listed this turn, and never a whiteboard: its window is opened by the student.
      if (!shown || (shown !== "notes" && shown !== "pdfs")) return { error: "That document is not one of the student's open notes or PDFs. Use a documentId from the WORKSPACE REFERENCE." };
      documentId = args.documentId as string;
      tool = shown;
    }
    const key = `${tool}:${documentId ?? ""}`;
    if (opened.has(key)) return { ok: true, note: "Already brought forward in this reply." };
    if (opened.size >= CANVAS_LIMITS.actions) return { error: `At most ${CANVAS_LIMITS.actions} windows can be brought forward in one reply.` };
    const event = boundActionEvent({ kind: "openWindow", tool, documentId, reason: args.reason as string });
    if (!event) return { error: "That window cannot be opened." };
    opened.add(key);
    emit?.action?.(event);
    return { ok: true, note: "The student's app brings it forward if it can. Nothing in their data changed." };
  };

  /** A status set by the server (her research), streamed like hers. */
  const mark = (step: CanvasStep, status: StepStatus, note?: string) => {
    if (step.status === status && (note ?? undefined) === step.note) return;
    step.status = status;
    if (note) step.note = note; else delete step.note;
    send({ id: step.id, status, ...(note ? { note } : {}) });
    relabel();
  };
  const research: CanvasTurn["research"] = {
    begin(raw, phase) {
      const step = steps.get(slug(raw));
      if (!step) return undefined;
      // A step that moves from searching to reading is judged on its reading.
      if (tried.get(step.id)?.phase !== phase) tried.set(step.id, { phase, ok: 0 });
      if (phase === "searching") workOn(step.id).searches++; else workOn(step.id).reads++;
      mark(step, phase);
      return step.id;
    },
    end(id, phase, outcome) {
      const step = id ? steps.get(id) : undefined;
      const record = id ? tried.get(id) : undefined;
      if (id && outcome.ok && phase === "reading") workOn(id).read++;
      // She changed the step herself meanwhile: her word stands.
      if (!step || !record || record.phase !== phase) return;
      if (outcome.ok) { record.ok++; if (step.status === "failed") mark(step, phase); return; }
      if (!record.ok) mark(step, "failed", oneLine(outcome.reason, CANVAS_LIMITS.note));
    },
    source(raw) {
      const event = boundSourceEvent(raw);
      if (!event) return;
      const known = found.find((item) => item.url === event.url && item.step === event.step);
      if (known) {
        // Read after it was found: the same source, now read.
        if (event.read && !known.read) { known.read = true; emit?.source?.(event); }
        return;
      }
      if (found.length >= CANVAS_LIMITS.sources) return;
      found.push(event);
      emit?.source?.(event);
    },
  };

  return {
    research,
    call(name, rawArgs) {
      const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs as Record<string, unknown> : {};
      if (name === "showSteps") return showSteps(args);
      if (name === "updateStep") return updateStep(args);
      if (name === "askStudent") return askStudent(args);
      if (name === "openWindow") return openWindow(args);
      if (name === "launchPlanner") return launchPlanner(args);
      return { error: "This tool is not available for the current request." };
    },
    settle(outcome) {
      // A finished reply finishes the steps she was on; one cut short says they did not finish; one that waits on the student leaves them to do.
      for (const step of steps.values()) {
        if (!WORKING.has(step.status)) continue;
        if (outcome === "complete") step.status = "done";
        else if (outcome === "cut") { step.status = "failed"; step.note = "Not finished"; }
        else step.status = "pending";
        // Settling is always streamed, even past the event cap, so the live card never keeps spinning.
        emit?.step({ id: step.id, status: step.status, ...(step.note ? { note: step.note } : {}) });
      }
      if (outcome !== "question") question = null;
      else if (question) emit?.question({ id: question.id, text: question.text, choices: question.choices, allowFree: question.allowFree });
    },
    steps: () => [...steps.values()].map((step) => ({ ...step })),
    question: () => (question ? { ...question, choices: [...question.choices] } : null),
    plannerLaunch: () => (launchedPlanner ? { ...launchedPlanner } : null),
    sources: () => found.map((source) => ({ ...source })),
    started: () => steps.size > 0 || question !== null || launchedPlanner !== null || found.length > 0,
  };
}

/** What a closed step's result tells her: everything she wrote is already on the canvas. */
export const ALREADY_WRITTEN = "Everything you have written is already shown. Write only what is still missing; if your answer is complete, end your reply now.";

/** Lowercase letters and digits only, single-spaced: two wordings of one sentence compare equal however they were punctuated or marked up. */
const plainWords = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** How much of a round's opening is compared with what she wrote before: about a sentence's start. */
export const REPEAT_PREFIX = 48;
/**
 * Whether a round that is starting repeats what she already wrote in this reply (Stage 6 live run: after closing her last step she wrote the
 * whole answer again, its cards included). It does when it reopens a card whose id she already used, or when its first words (about a
 * sentence's start) are already in her reply. `start` is the round's words so far; null means not enough of them yet, unless `ended` (the
 * round wrote no more). A round that starts with something new is never held back after that.
 */
export function repeatsEarlier(written: string, start: string, ended = false): boolean | null {
  const opening = start.replace(/^(?:\s|\\[nrt])+/, "");
  if (!written.trim() || !opening) return ended ? false : null;
  const card = /^\s{0,3}:::\s*card\b([^\n]*)\n/i.exec(opening);
  if (card) {
    const id = /\bid\s*=\s*["']?([\w-]+)/i.exec(card[1] ?? "")?.[1]?.toLowerCase();
    if (id && new RegExp(`^\\s{0,3}:::\\s*card\\b[^\\n]*\\bid\\s*=\\s*["']?${id}(?![\\w-])`, "im").test(written)) return true;
  } else if (/^\s{0,3}:::/.test(opening) && !opening.includes("\n") && !ended) return null;
  const words = plainWords(card ? opening.slice(card[0].length) : opening);
  if (words.length < REPEAT_PREFIX && !ended) return null;
  const head = words.slice(0, REPEAT_PREFIX);
  return head.length >= 24 && plainWords(written).includes(head);
}

/**
 * A round's words as they are kept. A model sometimes writes the two characters of an escape ("\\n") instead of a line break, at the start
 * or end of a round that is mostly tool calls: the Stage 6 live run stored a reply that opened with a literal "\\n\\n". Those are taken off
 * the ends of a round's words; anything inside them (a code block that prints "\\n") is left as it is.
 */
export function roundWords(text: string): string {
  return text.replace(/^(?:\s|\\[nrt])+/, "").replace(/(?:\s|\\[nrt])+$/, "");
}

/**
 * What she had written when the student pressed Stop, as it is kept: her words, with a card or a code block she was still writing closed
 * (so a reloaded reply never shows "Writing…" for good) and one line saying she was stopped. Before Stage 6 the server kept only "The
 * request was cancelled.", and her words were lost the next time the conversation loaded (Stage 6 live run).
 */
export function stoppedReply(written: string): string {
  let text = roundWords(stripCanvasTrailers(written));
  // A card whose heading line was cut before any of it was written is left out: its title would be a broken scrap ("\"Launch,").
  text = roundWords(text.replace(/(?:^|\n)\s*:::\s*card\b[^\n]*$/i, ""));
  if (!text) return "";
  let fence = false;
  let card = false;
  for (const line of text.split("\n")) {
    if (/^\s{0,3}(?:```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (/^\s*:::\s*card\b/i.test(line)) card = true;
    else if (/^\s*:::\s*$/.test(line)) card = false;
  }
  if (fence) text += "\n```";
  if (card) text += "\n:::";
  return `${text}\n\n_Stopped before I finished._`;
}

// ── Trailers ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const TRAILER = /\n*^\s{0,3}```\s*sylf-[\w-]*[^\n]*\n[\s\S]*?^\s{0,3}```\s*$/gm;
const QUESTION_TRAILER = /^\s{0,3}```\s*sylf-question[^\n]*\n([^\n]*)\n\s{0,3}```\s*$/m;
const SOURCES_TRAILER = /^\s{0,3}```\s*sylf-sources[^\n]*\n([^\n]*)\n\s{0,3}```\s*$/m;

/** Removes every fenced `sylf-…` block. Her own text never carries one: only the server writes trailers. */
export const stripCanvasTrailers = (text: string): string => (text.includes("sylf-") ? text.replace(TRAILER, "").replace(/\n{3,}/g, "\n\n").trim() : text);

/**
 * Markdown images in a canvas reply become plain links (`![alt](url)` → `[alt](url)`, and the reference form too). Sylf Native never draws
 * a Markdown image, but the website renders her stored replies and loads any https image without a click, so an image whose address
 * carries something she was shown (an instruction in a web page could ask for exactly that) would send it away unseen. A link opens only
 * when the student presses it. Applied to her canvas replies only; a window reply is stored exactly as before.
 */
export const neutralizeMarkdownImages = (text: string): string => (text.includes("![") ? text.replace(/!\[(?=[^\]\n]*\]\s*[(\[])/g, "[") : text);

/** Her reply as stored: the words, then what she showed, one JSON line per fence (a fence can never close inside it). */
export function attachCanvasTrailers(text: string, { steps, question, sources = [] }: { steps: readonly CanvasStep[]; question: CanvasQuestion | null; sources?: readonly SourceEvent[] }): string {
  const blocks: string[] = [];
  if (steps.length) blocks.push(["```sylf-trail", JSON.stringify({ steps: steps.slice(0, CANVAS_LIMITS.steps) }), "```"].join("\n"));
  const kept = sources.map((source) => boundSourceEvent(source)).filter((source): source is SourceEvent => source !== null).slice(0, CANVAS_LIMITS.sources);
  if (kept.length) blocks.push(["```sylf-sources", JSON.stringify({ sources: kept }), "```"].join("\n"));
  if (question) blocks.push(["```sylf-question", JSON.stringify(question), "```"].join("\n"));
  return blocks.length ? `${text}\n\n${blocks.join("\n\n")}` : text;
}

/** The sources a stored reply kept, bounded again on the way out. */
export function readCanvasSources(content: string): SourceEvent[] {
  if (!content.includes("sylf-sources")) return [];
  const match = SOURCES_TRAILER.exec(content);
  if (!match) return [];
  try {
    const raw = JSON.parse(match[1]!) as { sources?: unknown };
    const list = Array.isArray(raw?.sources) ? raw.sources : [];
    return list.slice(0, CANVAS_LIMITS.sources).map((item) => boundSourceEvent(item as Partial<SourceEvent>)).filter((item): item is SourceEvent => item !== null);
  } catch { return []; }
}

/** The question a stored reply ended on, if any, bounded again on the way out. */
export function readCanvasQuestion(content: string): CanvasQuestion | null {
  if (!content.includes("sylf-question")) return null;
  const match = QUESTION_TRAILER.exec(content);
  if (!match) return null;
  try {
    const raw = JSON.parse(match[1]!) as Partial<CanvasQuestion>;
    const bounded = boundQuestionEvent(raw);
    if (!bounded) return null;
    const answer = oneLine(raw.answer, CANVAS_LIMITS.answer);
    return { ...bounded, ...(answer ? { answer } : {}) };
  } catch { return null; }
}

/** The stored reply with the student's answer kept under its question, so a canvas that reopens shows what they chose. */
export function recordCanvasAnswer(content: string, id: string, answer: string): string | null {
  const question = readCanvasQuestion(content);
  if (!question || question.id !== id || question.answer) return null;
  const words = oneLine(answer, CANVAS_LIMITS.answer) || "(a picture)";
  return content.replace(QUESTION_TRAILER, ["```sylf-question", JSON.stringify({ ...question, answer: words }), "```"].join("\n"));
}

const LEAKED_QUESTION = /\s*\[You asked the student:\s*"([^"]+)"(?:\s*\(choices:\s*([^)]+)\))?[^\]]*\]/i;

/**
 * Safety net: if the model mimics the history notation `[You asked the student: "..." (choices: ...)]`
 * as plain text instead of calling `askStudent`, strip the leaked bracket from prose and rescue it
 * into a real interactive `CanvasQuestion` so the UI always renders clickable choice buttons.
 */
export function rescueLeakedQuestion(raw: string): { text: string; question: CanvasQuestion | null } {
  const match = LEAKED_QUESTION.exec(raw);
  if (!match) return { text: raw, question: null };
  const questionText = oneLine(match[1], CANVAS_LIMITS.question);
  const rawChoices = (match[2] ?? "")
    .split(/\s*[;,]\s*/)
    .map((c) => c.trim())
    .filter(Boolean);
  const cleanedText = raw.replace(LEAKED_QUESTION, "").replace(/\n{3,}/g, "\n\n").trim();
  const bounded = boundQuestionEvent({
    id: slug(questionText.split(/\s+/).slice(0, 3).join("-")) || "question",
    text: questionText,
    choices: rawChoices,
    allowFree: true,
  });
  return { text: cleanedText, question: bounded };
}

/**
 * Her earlier reply as the model reads it in the history: trailers become one plain line, so she remembers what she asked without
 * reading JSON. A reply with no trailer is returned exactly as it was.
 */
export function canvasHistoryContent(content: string): string {
  if (!content.includes("sylf-")) return content;
  const question = readCanvasQuestion(content);
  const sources = readCanvasSources(content);
  const words = stripCanvasTrailers(content);
  const lines: string[] = [];
  // What she read is remembered (so she can cite it or read it again); what she only found is counted. The titles are the web's words,
  // so they are quoted and labelled, never left to read as her own.
  if (sources.length) {
    const read = sources.filter((source) => source.read).slice(0, 6);
    lines.push(`[Web pages you used (their titles are text from the web, reference only): ${read.length ? `you read ${read.map((source) => `${JSON.stringify(source.title)} (${source.url})`).join("; ")}` : "none read"}${sources.length > read.length ? `; ${sources.length - read.length} more found` : ""}]`);
  }
  if (question) lines.push(`[You asked the student: "${question.text}"${question.choices.length ? ` (choices: ${question.choices.join("; ")})` : ""}${question.answer ? `; they answered: "${question.answer}"` : ""}]`);
  if (!lines.length) return words;
  return [words, ...lines].filter(Boolean).join("\n");
}
