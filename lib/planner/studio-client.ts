"use client";

import { apiFetch, fetchWithTimeout } from "@/lib/api-transport";
import { invalidateClientCache } from "@/lib/client-data-cache";
import type {
  Block,
  Confidence,
  CriticScore,
  PlanDiff,
  PlanPreset,
  PlanningSnapshot,
  Reason,
  Signal,
  SolveResult,
  StudioSettings,
  Syllabus,
  SyllabusUnit,
  WhatIf,
  WorkItem,
  WorkModel,
} from "./kernel";

export interface StudioProposal {
  id: string;
  state: string;
  workflow: string;
  source: string;
  summary: string;
  baseVersion: number;
  createdAt: string;
  diff: PlanDiff;
  verification: {
    pass: boolean;
    quality: number;
    checks: number;
    failures: number;
    critics: CriticScore[];
  };
  interpretation: string | null;
  strategy: string | null;
  notes: string[];
  model: WorkModel;
  result: Omit<SolveResult, "demand" | "stats" | "kept">;
}

export interface StudioState {
  readiness: {
    enabled: boolean;
    ai: boolean;
    reason: string | null;
    model: string;
  };
  version: number;
  settings: StudioSettings;
  snapshot: PlanningSnapshot;
  model: WorkModel;
  blocks: Block[];
  plan: Omit<SolveResult, "demand" | "stats" | "kept"> & {
    quality: number;
    critics: CriticScore[];
  };
  proposal: StudioProposal | null;
  signals: Signal[];
  history: {
    id: string;
    sequence: number | null;
    source: string;
    workflow: string;
    summary: string;
    at: string | null;
  }[];
  lockedGoals: { id: number; title: string; targetDate: string | null }[];
  facts: {
    commitments: number;
    quests: number;
    sessions: number;
    calendarComplete: boolean;
  };
  calibrationNotes: Record<string, string>;
  repaired: { summary: string } | null;
  feedback?: Record<string, { round: number; verdict: string }>;
}

export type StudioEvent =
  | { type: "stage"; stage: string; text: string }
  | { type: "interpretation"; text: string; fast: boolean }
  | { type: "strategy"; goal: string; text: string }
  | { type: "item"; goal: string | null; item: WorkItem }
  | {
      type: "syllabus";
      goal: string;
      name: string;
      source: Syllabus["source"];
      units: number;
    }
  | { type: "unit"; goal: string; unit: SyllabusUnit }
  | { type: "units_reset"; goal: string }
  | { type: "preview"; blocks: Block[]; summary: string; unplaced: number }
  | { type: "text"; delta: string }
  | { type: "proposal"; proposal: StudioProposal }
  | { type: "notice"; text: string }
  | { type: "error"; status: number; code: string; message: string }
  | { type: "done"; result: unknown };

export interface PlanRequest {
  preset?: PlanPreset | "auto";
  minutesPerDay?: number | null;
  daysPerWeek?: number | null;
  sessionMinutes?: number | null;
  start?: string | null;
  level?: string | null;
  weak?: string | null;
  target?: string | null;
  topics?: string | null;
}

export interface SyllabusEdit {
  goal: string;
  units?: { key: string; confidence?: Confidence | null; included?: boolean }[];
  add?: { title: string; points?: string[] }[];
  checked?: boolean;
}

export type BlockEdit =
  | { kind: "move"; block: string; date: string; start: number }
  | { kind: "pin" | "unpin" | "skip" | "restore"; block: string };

export type StudioWorkflow =
  | { workflow: "command"; key: string; text: string }
  | ({
      workflow: "add_goal";
      key: string;
      title?: string;
      type?: string;
      due?: string | null;
      subjectId?: number | null;
      priority?: number;
      notes?: string;
      goalKey?: string;
    } & PlanRequest)
  | { workflow: "answer"; key: string; question: string; answer: string }
  | { workflow: "recheck"; key: string; goal: string; note?: string | null }
  | { workflow: "brief" }
  | { workflow: "question"; text: string }
  | { workflow: "explain"; block: string };

export class StudioClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message);
  }
}

export function newStudioKey(): string {
  const rand = () => Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, "0");
  return `s${Date.now().toString(36)}${rand()}${rand()}`;
}

export function invalidateStudioCaches() {
  for (const prefix of [
    "/api/planner",
    "/api/quests",
    "/api/goals",
    "/api/calendar",
    "/api/dashboard",
    "/api/ai-usage",
  ]) {
    invalidateClientCache(prefix);
  }
}

async function studioJson<T>(
  path: string,
  init: RequestInit,
  timeoutMs = 30_000
): Promise<T> {
  let response: Response;
  try {
    response = await fetchWithTimeout(
      (input, opts) => apiFetch(String(input), opts),
      path,
      {
        credentials: "include",
        cache: "no-store",
        ...init,
        headers: {
          ...(init.body instanceof FormData
            ? {}
            : { "Content-Type": "application/json" }),
          ...(init.headers ?? {}),
        },
      },
      timeoutMs
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new StudioClientError(
      "Could not reach the planner. Check your connection and try again.",
      0,
      "NETWORK"
    );
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new StudioClientError(
      "Could not read the planner response.",
      response.status,
      "BAD_RESPONSE"
    );
  }
  if (!response.ok) {
    const record = payload as { error?: string; code?: string };
    throw new StudioClientError(
      record?.error || "Planner request failed.",
      response.status,
      record?.code || "STUDIO_ERROR"
    );
  }
  return payload as T;
}

const postAction = <T>(body: unknown, signal?: AbortSignal) =>
  studioJson<T>("/api/planner/studio", {
    method: "POST",
    body: JSON.stringify(body),
    signal,
  });

export const studioClient = {
  state: (signal?: AbortSignal) =>
    studioJson<StudioState>("/api/planner/studio", { method: "GET", signal }),

  open: (signal?: AbortSignal) =>
    postAction<StudioState>({ action: "open" }, signal),

  accept: (proposalId: string, key: string) =>
    postAction<{
      state: StudioState;
      committed: { version: number; summary: string; replayed: boolean } | null;
      rebased: StudioProposal | null;
    }>({ action: "accept", proposalId, key }),

  discard: (proposalId: string) =>
    postAction<{ state: StudioState }>({ action: "discard", proposalId }),

  undo: (key: string) =>
    postAction<{ state: StudioState; committed: { summary: string } }>({
      action: "undo",
      key,
    }),

  direct: (key: string, edits: BlockEdit[]) =>
    postAction<{ state: StudioState; committed: { summary: string } }>({
      action: "direct",
      key,
      edits,
    }),

  whatIf: (key: string, whatIf: WhatIf) =>
    postAction<{ state: StudioState; proposal: StudioProposal | null }>({
      action: "whatif",
      key,
      whatIf,
    }),

  syllabus: (key: string, edit: SyllabusEdit) =>
    postAction<{ state: StudioState; proposal: StudioProposal | null }>({
      action: "syllabus",
      key,
      ...edit,
    }),

  feedback: (goal: string, verdict: "accurate" | "dismissed") =>
    postAction<{ state: StudioState }>({ action: "feedback", goal, verdict }),

  settings: (settings: Partial<StudioSettings>) =>
    postAction<{ state: StudioState }>({ action: "settings", settings }),

  explain: (block: string) =>
    postAction<{
      reasons: Reason[];
      sentence: string | null;
      calibration: string | null;
    }>({ action: "explain", block }),

  importSyllabus: async (
    file: File,
    signal?: AbortSignal
  ): Promise<{ text: string; partial: boolean; partialReason: string | null }> => {
    const form = new FormData();
    form.set("file", file);
    return studioJson<{
      text: string;
      partial: boolean;
      partialReason: string | null;
    }>("/api/planner/studio/import", { method: "POST", body: form, signal }, 30_000);
  },

  stream: async (
    workflow: StudioWorkflow,
    onEvent: (event: StudioEvent) => void,
    signal?: AbortSignal
  ): Promise<unknown> => {
    let response: Response;
    try {
      response = await apiFetch("/api/planner/studio/stream", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson",
        },
        body: JSON.stringify(workflow),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      throw new StudioClientError(
        "Could not reach the planner. Check your connection and try again.",
        0,
        "NETWORK"
      );
    }

    if (!response.ok) {
      let message = "Planner could not start.";
      let code = "STUDIO_ERROR";
      try {
        const json = (await response.json()) as { error?: string; code?: string };
        if (json.error) message = json.error;
        if (json.code) code = json.code;
      } catch {
        /* ignore */
      }
      throw new StudioClientError(message, response.status, code);
    }

    let result: unknown = null;
    let failure: Extract<StudioEvent, { type: "error" }> | null = null;
    let buffer = "";

    const handleLine = (raw: string) => {
      const line = raw.trim();
      if (!line) return;
      try {
        const event = JSON.parse(line) as StudioEvent;
        if (event.type === "done") result = event.result;
        if (event.type === "error") failure = event;
        onEvent(event);
      } catch {
        /* skip malformed line */
      }
    };

    const reader = response.body?.getReader();
    if (!reader) {
      const text = await response.text();
      for (const line of text.split("\n")) handleLine(line);
    } else {
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          handleLine(buffer.slice(0, nl));
          buffer = buffer.slice(nl + 1);
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) handleLine(buffer);
    }

    if (failure) {
      const f = failure as Extract<StudioEvent, { type: "error" }>;
      throw new StudioClientError(f.message, f.status, f.code);
    }
    return result;
  },
};
