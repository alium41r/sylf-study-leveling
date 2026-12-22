/**
 * The browser's side of saving. Every network save is first written to this device, and that copy is only dropped once the
 * server has confirmed it, so closing the tab or losing the connection never loses building work.
 */
import { apiFetch } from "@/lib/api-transport";
import type { Bag, WorldDoc, WorldLoad } from "./contracts";
import { parseWorldDoc, type WorldVersionInfo } from "./doc";

type Failure = { status: "unavailable" | "offline" | "unauthorised" };
/** `unavailable` may still carry the player, with no saved island, so the world can open and keep work on this device. */
export type LoadOutcome = { status: "loaded"; load: WorldLoad } | (Failure & { load?: WorldLoad });
export type SaveOutcome =
  | { status: "saved"; revision: number }
  | { status: "conflict"; doc: WorldDoc | null; revision: number }
  | { status: "over-budget"; missing: Partial<Bag> }
  | Failure;
export type HistoryOutcome = { status: "loaded"; versions: WorldVersionInfo[] } | Failure;
export type RestoreOutcome = { status: "saved"; revision: number; doc: WorldDoc } | { status: "conflict"; doc: WorldDoc | null; revision: number } | Failure;

/** Unsaved work on this device, and the server revision it was built on. */
export interface Backup {
  doc: WorldDoc;
  revision: number;
}

const storageKey = (userKey: string) => `sylf:world:${userKey}`;
const serialise = (doc: WorldDoc, revision: number) => JSON.stringify({ doc, revision });

function rawBackup(userKey: string): string | null {
  try {
    return localStorage.getItem(storageKey(userKey));
  } catch {
    return null;
  }
}

// Storage can be full, blocked or missing. Saving to the server still works then, so every access is allowed to fail.
export function writeBackup(userKey: string, doc: WorldDoc, revision: number): void {
  try {
    localStorage.setItem(storageKey(userKey), serialise(doc, revision));
  } catch {}
}

export function readBackup(userKey: string): Backup | null {
  try {
    const value = JSON.parse(rawBackup(userKey) ?? "null") as { doc?: unknown; revision?: unknown } | null;
    const parsed = parseWorldDoc(value?.doc);
    if (!parsed || !Number.isSafeInteger(value?.revision)) return null;
    return { doc: parsed.doc, revision: value!.revision as number };
  } catch {
    return null;
  }
}

export function clearBackup(userKey: string): void {
  try {
    localStorage.removeItem(storageKey(userKey));
  } catch {}
}

/** Two documents that mean the same island, whatever order their keys or finds are in. */
function same(a: WorldDoc, b: WorldDoc): boolean {
  const stable = (doc: WorldDoc) =>
    JSON.stringify({ ...doc, echoes: [...doc.echoes].sort(), guide: [...doc.guide].sort() }, (_key, value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1))) : value,
    );
  return stable(a) === stable(b);
}

/**
 * "server": use what the server sent; `drop` says the device copy holds nothing new and can be cleared.
 * "device": the server has not moved since this work was made, so carry on with it and save it.
 * "choose": both changed. Show both and let the person decide; neither is touched until they do.
 */
export type Reconciled = { use: "server"; drop: boolean } | { use: "device"; doc: WorldDoc } | { use: "choose"; device: WorldDoc };

export function reconcile(server: { doc: WorldDoc | null; revision: number }, backup: Backup | null): Reconciled {
  if (!backup) return { use: "server", drop: false };
  if (server.doc && same(server.doc, backup.doc)) return { use: "server", drop: true };
  if (!server.doc || backup.revision === server.revision) return { use: "device", doc: backup.doc };
  return { use: "choose", device: backup.doc };
}

type Answer = { response: Response; body: Record<string, unknown> } | null;

async function request(path: string, method = "GET", payload?: unknown): Promise<Answer> {
  try {
    const response = await apiFetch(path, {
      method,
      cache: "no-store",
      headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    return { response, body: body ?? {} };
  } catch {
    return null;
  }
}

/** Busy and broken servers are worth retrying, so they read as offline. A refused request does not. */
function failure(answer: Answer): Failure {
  if (!answer) return { status: "offline" };
  const { status } = answer.response;
  if (status === 401) return { status: "unauthorised" };
  if (status === 503 && answer.body.code === "world-unavailable") return { status: "unavailable" };
  return { status: status === 429 || status >= 500 || answer.response.ok ? "offline" : "unavailable" };
}

const conflictOf = (body: Record<string, unknown>) => ({
  status: "conflict" as const,
  doc: parseWorldDoc(body.doc)?.doc ?? null,
  revision: typeof body.revision === "number" ? body.revision : 0,
});

export async function loadWorld(): Promise<LoadOutcome> {
  const answer = await request("/api/world");
  if (answer?.response.ok && answer.body.player) return { status: "loaded", load: answer.body as unknown as WorldLoad };
  const failed = failure(answer);
  if (failed.status !== "unavailable" || !answer?.body.player) return failed;
  const { player, allowance } = answer.body as unknown as WorldLoad;
  return { ...failed, load: { doc: null, revision: 0, player, allowance } };
}

export async function saveWorld(userKey: string, doc: WorldDoc, revision: number): Promise<SaveOutcome> {
  writeBackup(userKey, doc, revision);
  const answer = await request("/api/world", "PUT", { doc, revision });
  if (answer?.response.ok && typeof answer.body.revision === "number") {
    // Newer work may have been backed up while this request was out; that copy must stay, now based on this revision.
    if (rawBackup(userKey) === serialise(doc, revision)) clearBackup(userKey);
    else {
      const newer = readBackup(userKey);
      if (newer) writeBackup(userKey, newer.doc, answer.body.revision);
    }
    return { status: "saved", revision: answer.body.revision };
  }
  if (answer?.response.status === 409) return conflictOf(answer.body);
  if (answer?.response.status === 422) return { status: "over-budget", missing: (answer.body.missing ?? {}) as Partial<Bag> };
  return failure(answer);
}

export async function loadHistory(): Promise<HistoryOutcome> {
  const answer = await request("/api/world/history");
  if (answer?.response.ok && Array.isArray(answer.body.versions)) return { status: "loaded", versions: answer.body.versions as WorldVersionInfo[] };
  return failure(answer);
}

export async function restoreHistory(id: string, revision: number): Promise<RestoreOutcome> {
  const answer = await request("/api/world/history", "POST", { id, revision });
  if (answer?.response.status === 409) return conflictOf(answer.body);
  const doc = answer?.response.ok ? parseWorldDoc(answer.body.doc)?.doc : undefined;
  if (doc && typeof answer?.body.revision === "number") return { status: "saved", revision: answer.body.revision, doc };
  return failure(answer);
}
