// What Sylvie may see of the Workspace when she is on the canvas (Stage 4): the `workspace` payload sent with a canvas turn. It is built only
// with the student's consent ("yes", asked once on this device), from the windows that are open and not hidden from her, and it is kept
// inside the server's bounds (12 windows, 3,000 characters an excerpt, about 16 KB in all), which the server checks again.
//
// What each window gives: a note its title and the start of its typed text (`DocumentMeta.text`), a PDF its title, page and that page's
// text where the platform can read it (pdf.js on desktop; Android's renderer has no text, so only the page number), the calculator its
// expression and result, the timer the study session's state (read-only, never a record), resources the titles it lists, and a whiteboard
// or handwriting only its title ("Show Sylvie" sends a picture instead). Sylvie herself and audio are never described.
//
// This file is pure, so what is shared can be tested without a device: the caller gathers the library entries, page texts and session.
import type { WorkspaceState, WorkspaceWindow } from "@/lib/workspace/windows";
import type { SylvieConsent } from "./consent";
import type { WorkspaceReference, WorkspaceTool, WorkspaceWindowReference } from "@/lib/ai/sylvie/workspace-context";

/** What the client sends; the server adds `trimmed` when it parses (lib/ai/sylvie/workspace-context.ts). */
type SylvieWorkspace = Omit<WorkspaceReference, "trimmed">;
type SylvieWorkspaceTool = WorkspaceTool;
type SylvieWorkspaceWindow = WorkspaceWindowReference;
/** The website has no notes library yet; entries are optional and the windows describe themselves by title. */
export interface LibraryEntry { id: string; kind: "note" | "pdf" | "board" | "handwriting"; title: string; text: string; trashed: boolean; subjectId: string | null; pinned: boolean; updated: number }

/** The server's bounds (`lib/ai/sylvie/workspace-context.ts`), kept a little inside them. */
export const WORKSPACE_SHARE_LIMITS = { windows: 12, title: 120, excerpt: 3_000, total: 15_000, resources: 20, history: 3 } as const;

/** The windows Sylvie can be shown, by tool. */
const SHAREABLE: Readonly<Record<string, SylvieWorkspaceTool>> = { notes: "notes", pdfs: "pdfs", whiteboard: "whiteboard", calculator: "calculator", timer: "timer", resources: "resources" };
const LABEL: Record<SylvieWorkspaceTool, string> = { notes: "Note", pdfs: "PDF", whiteboard: "Whiteboard", calculator: "Calculator", timer: "Timer", resources: "Resources" };

export type ShareEntry = Pick<LibraryEntry, "id" | "kind" | "title" | "text" | "trashed" | "subjectId" | "pinned" | "updated">;
export interface ShareSources {
  state: Pick<WorkspaceState, "windows" | "focused" | "recent">;
  /** Sylvie's own window on the canvas, which is never described. */
  sylvieId: string | null;
  entries: readonly ShareEntry[];
  /** A PDF page's text by `<documentId>:<page index>`, where the platform could read it. */
  pageTexts?: Readonly<Record<string, string | null>>;
  /** The calculator's own engine, so the result here is the one the window shows. */
  evaluate?: (expression: string, angle: "DEG" | "RAD", ans: number) => { success: boolean; result: string } | null;
  /** The one study session, in words: "In progress: Review motion graphs (Physics)". */
  session?: string | null;
  /** The subject being studied, which Resources lists first, as it does on screen. */
  studying?: string | null;
}

/** A window Sylvie could be shown: open (not minimized), one of the tools she can read, and not her own. */
export function shareableWindows(state: Pick<WorkspaceState, "windows" | "recent">, sylvieId: string | null): WorkspaceWindow[] {
  const order = new Map(state.recent.map((id, index) => [id, index]));
  return state.windows
    .filter((window) => !window.minimized && window.id !== sylvieId && SHAREABLE[window.tool])
    .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
}

/** Whether this window is shared now: only with consent, and only while the student has not hidden it from her. */
export const isShared = (window: WorkspaceWindow, consent: SylvieConsent) => consent === "yes" && window.state.hiddenFromSylvie !== true;

/** The window as the strip names it: "PDF · Paper 1, page 4". */
export function shareLabel(window: WorkspaceWindow, entries: readonly ShareEntry[]): string {
  const tool = SHAREABLE[window.tool]!;
  const entry = typeof window.state.document === "string" ? entries.find((item) => item.id === window.state.document) : undefined;
  const title = entry?.title ?? (typeof window.state.title === "string" ? window.state.title : "");
  const page = tool === "pdfs" || entry?.kind === "pdf" ? (typeof window.state.page === "number" ? window.state.page : 0) + 1 : null;
  return [LABEL[entry?.kind === "pdf" ? "pdfs" : tool], title ? `${title}${page ? `, page ${page}` : ""}` : null].filter(Boolean).join(" · ");
}

const line = (text: string, max: number) => { const one = text.replace(/\s+/g, " ").trim(); return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one; };
const cut = (text: string, max: number) => { const clean = text.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim(); return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean; };

function describe(window: WorkspaceWindow, sources: ShareSources): SylvieWorkspaceWindow | null {
  const tool = SHAREABLE[window.tool]!;
  const base = { id: window.id };
  if (tool === "notes" || tool === "pdfs" || tool === "whiteboard") {
    const documentId = typeof window.state.document === "string" ? window.state.document : null;
    const entry = documentId ? sources.entries.find((item) => item.id === documentId && !item.trashed) : undefined;
    // A window that shows its library rather than a document says only which tool it is.
    if (!entry) return { ...base, tool, title: LABEL[tool] };
    const pageIndex = typeof window.state.page === "number" && window.state.page >= 0 ? Math.floor(window.state.page) : 0;
    const title = line(entry.title || LABEL[tool], WORKSPACE_SHARE_LIMITS.title);
    if (entry.kind === "pdf") {
      const text = sources.pageTexts?.[`${entry.id}:${pageIndex}`];
      return { ...base, tool: tool === "whiteboard" ? "notes" : tool, title, page: pageIndex + 1, documentId: entry.id, ...(text ? { excerpt: cut(text, WORKSPACE_SHARE_LIMITS.excerpt) } : {}) };
    }
    if (entry.kind === "board" || tool === "whiteboard") return { ...base, tool: "whiteboard", title, documentId: entry.id };
    // A typed note: its title and the start of its text. Handwriting has no text, so only its title goes.
    const text = entry.text ? cut(entry.text, WORKSPACE_SHARE_LIMITS.excerpt) : "";
    return { ...base, tool: "notes", title, documentId: entry.id, ...(text ? { excerpt: text } : {}) };
  }
  if (tool === "calculator") {
    const expression = typeof window.state.expression === "string" ? window.state.expression : "";
    const angle = window.state.angle === "RAD" ? "RAD" : "DEG";
    const ans = typeof window.state.ans === "number" ? window.state.ans : 0;
    const preview = expression && sources.evaluate ? sources.evaluate(expression, angle, ans) : null;
    const history = Array.isArray(window.state.history) ? window.state.history.map(String).slice(0, WORKSPACE_SHARE_LIMITS.history) : [];
    const lines = [expression ? `Expression: ${line(expression, 400)}` : "Expression: (empty)", preview ? `${preview.success ? "Result" : "Not a result"}: ${line(preview.result, 200)}` : null, `Angles in ${angle === "DEG" ? "degrees" : "radians"}`, ...history.map((item) => `Earlier: ${line(item, 200)}`)].filter(Boolean);
    return { ...base, tool, title: "Calculator", excerpt: lines.join("\n") };
  }
  if (tool === "timer") return { ...base, tool, title: "Timer", ...(sources.session ? { excerpt: line(sources.session, 300) } : {}) };
  // Resources: the titles it lists first, as on screen (the subject being studied, then pinned, then the newest).
  const titles = sources.entries
    .filter((entry) => !entry.trashed)
    .slice()
    .sort((a, b) => Number(b.subjectId === sources.studying) - Number(a.subjectId === sources.studying) || Number(b.pinned) - Number(a.pinned) || b.updated - a.updated)
    .slice(0, WORKSPACE_SHARE_LIMITS.resources)
    .map((entry) => `${LABEL[entry.kind === "pdf" ? "pdfs" : entry.kind === "board" ? "whiteboard" : "notes"]}: ${line(entry.title, 100)}`);
  return { ...base, tool: "resources", title: "Resources", ...(titles.length ? { excerpt: titles.join("\n") } : {}) };
}

/**
 * The `workspace` payload for a canvas turn, or null when nothing may be sent: no consent, or no open window the student shares. The windows
 * most recently used come first; `focused` names the one they last used, if it is shared.
 */
export function buildSylvieWorkspace(consent: SylvieConsent, sources: ShareSources): SylvieWorkspace | null {
  if (consent !== "yes") return null;
  const shared = shareableWindows(sources.state, sources.sylvieId).filter((window) => isShared(window, consent)).slice(0, WORKSPACE_SHARE_LIMITS.windows);
  const windows = shared.flatMap((window) => { const described = describe(window, sources); return described ? [described] : []; });
  if (!windows.length) return null;
  const workspace: SylvieWorkspace = { focused: windows.some((window) => window.id === sources.state.focused) ? sources.state.focused : null, windows };
  // Inside the whole bound: the longest excerpt is halved until it fits, then windows go from the end.
  while (JSON.stringify(workspace).length > WORKSPACE_SHARE_LIMITS.total) {
    const longest = workspace.windows.reduce<SylvieWorkspaceWindow | null>((best, window) => ((window.excerpt?.length ?? 0) > (best?.excerpt?.length ?? 0) ? window : best), null);
    if (longest?.excerpt && longest.excerpt.length > 200) longest.excerpt = `${longest.excerpt.slice(0, Math.floor(longest.excerpt.length / 2)).trimEnd()}…`;
    else if (longest?.excerpt) delete longest.excerpt;
    else if (workspace.windows.length > 1) workspace.windows.pop();
    else break;
  }
  if (workspace.focused && !workspace.windows.some((window) => window.id === workspace.focused)) workspace.focused = null;
  return workspace;
}

/** The documents a payload listed, the only ones her `openWindow` may bring forward this turn. */
export const sharedDocuments = (workspace: SylvieWorkspace | null) => new Set((workspace?.windows ?? []).flatMap((window) => (window.documentId ? [window.documentId] : [])));
