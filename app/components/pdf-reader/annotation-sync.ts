"use client";
// A document's ink for the reader: one Yjs page document per page, seeded identically everywhere (lib/resources/annotation-keys),
// kept in this browser first and then saved to the student's account.
//
// - Every stroke is written to IndexedDB as it happens, so it shows at once, survives a reload and waits out a lost connection.
// - Changes are sent in batches a moment after the pen lifts, and at once when the page is hidden or the reader closes.
// - Opening a document applies what this browser has, then what the account has; Yjs merges both, in any order, without losing ink.
// The browser's copy is cleared with the rest of the signed-in data at sign-out (lib/client-data-cache `onClientCacheClear`).
import * as Y from "yjs";
import { onClientCacheClear } from "@/lib/client-data-cache";
import { ANNOTATION_LIMITS, decodeUpdate, encodeUpdate, seededPageDoc } from "@/lib/resources/annotation-keys";

const DB = "sylf-resources-ink";
const REMOTE = Symbol("remote");
const SEND_AFTER = 900;
const RETRY_AFTER = 8000;
/** A keepalive request may carry 64 KiB; the updates are base64 in JSON, a third larger. */
const KEEPALIVE_BYTES = 40_000;
export type SyncStatus = "loading" | "saved" | "saving" | "offline" | "error";

// ── IndexedDB: `pages` holds each page's state as last saved to the account, `pending` the changes not yet saved ────────────
interface PendingRow { id?: number; owner: string; key: string; page: number; update: Uint8Array }
let database: Promise<IDBDatabase | null> | null = null;
let current: IDBDatabase | null = null;
function db(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return (database ??= new Promise((resolve) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      const store = request.result;
      store.createObjectStore("pages");
      store.createObjectStore("pending", { keyPath: "id", autoIncrement: true }).createIndex("doc", ["owner", "key"]);
    };
    request.onsuccess = () => {
      const handle = request.result;
      // Another tab (or sign-out) deleting the database must never be held up by this connection.
      current = handle;
      handle.onversionchange = () => { handle.close(); if (current === handle) { current = null; database = null; } };
      resolve(handle);
    };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  }));
}
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
const asPromise = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
const pageKey = (owner: string, key: string, page: number) => `${owner}|${key}|${page}`;
/** Every page of one document's saved state: the prefix up to the page number, and the largest string after it. */
export const pageKeyRange = (owner: string, key: string) => IDBKeyRange.bound(`${owner}|${key}|`, `${owner}|${key}|\uffff`);
const live = new Set<AnnotationSync>();

if (typeof window !== "undefined") {
  onClientCacheClear(() => {
    // Ink still waiting in memory belongs to the account that has just signed out: it is dropped, never written again.
    for (const sync of [...live]) sync.abandon();
    const open = database;
    database = null;
    current = null;
    void (open ?? Promise.resolve(null)).then((handle) => { handle?.close(); try { indexedDB.deleteDatabase(DB); } catch { /* Nothing to clear. */ } });
  });
}

export class AnnotationSync {
  private readonly docs = new Map<number, Y.Doc>();
  /** Updates that arrived before their page was opened. */
  private readonly early = new Map<number, Uint8Array[]>();
  private readonly queue: { page: number; update: Uint8Array; row?: number; stored?: Promise<void> }[] = [];
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sending: Promise<void> | null = null;
  private closed = false;
  private abandoned = false;
  private pulled = false;
  private pulling = false;
  private pullTimer: ReturnType<typeof setTimeout> | null = null;
  private state: SyncStatus = "loading";
  private readonly onHide = () => { if (document.visibilityState === "hidden") void this.flush(true); };
  private readonly onOnline = () => { void this.pull(); if (this.queue.length) void this.flush(); };

  constructor(readonly key: string, private readonly owner: string, private readonly endpoint = "/api/resources/annotations") {
    if (typeof window !== "undefined") {
      document.addEventListener("visibilitychange", this.onHide);
      window.addEventListener("pagehide", this.onHide);
      window.addEventListener("online", this.onOnline);
    }
    live.add(this);
    void this.load();
  }

  status() { return this.state; }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private set(status: SyncStatus) { if (this.abandoned && status !== "error") return; if (this.state !== status) { this.state = status; this.listeners.forEach((l) => l()); } }

  /** The page's document, made on first use. Strokes written to it are kept and saved. */
  page(index: number): Y.Doc {
    let doc = this.docs.get(index);
    if (doc) return doc;
    doc = seededPageDoc();
    for (const update of this.early.get(index) ?? []) this.apply(doc, update);
    this.early.delete(index);
    doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE || origin === "seed" || this.closed) return;
      this.record(index, update);
    });
    this.docs.set(index, doc);
    return doc;
  }

  private apply(doc: Y.Doc, update: Uint8Array) {
    try { Y.applyUpdate(doc, update, REMOTE); } catch { /* A damaged update is skipped; the rest of the page still opens. */ }
  }
  private receive(page: number, update: Uint8Array) {
    const doc = this.docs.get(page);
    if (doc) this.apply(doc, update);
    else this.early.set(page, [...(this.early.get(page) ?? []), update]);
  }

  private async load() {
    // This browser first: it has the newest ink, including what has not reached the account yet.
    try {
      const handle = await db();
      if (handle) {
        const tx = handle.transaction(["pages", "pending"], "readonly");
        const pending = (await asPromise(tx.objectStore("pending").index("doc").getAll([this.owner, this.key]))) as PendingRow[];
        const range = pageKeyRange(this.owner, this.key);
        const keys = (await asPromise(tx.objectStore("pages").getAllKeys(range))) as string[];
        const saved = (await asPromise(tx.objectStore("pages").getAll(range))) as Uint8Array[];
        keys.forEach((k, i) => { const page = Number(k.slice(k.lastIndexOf("|") + 1)); if (Number.isInteger(page)) this.receive(page, saved[i]); });
        for (const row of pending) { this.receive(row.page, row.update); this.queue.push({ page: row.page, update: row.update, row: row.id }); }
      }
    } catch { /* No browser copy: the account's is enough. */ }
    await this.pull();
  }

  /** Then the account's copy. A failure is tried again when the connection returns, and after a pause. */
  private async pull() {
    if (this.pulled || this.pulling || this.closed || this.abandoned) return;
    this.pulling = true;
    try {
      const response = await fetch(`${this.endpoint}?key=${encodeURIComponent(this.key)}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw Object.assign(new Error(String(response.status)), { status: response.status });
      const body = (await response.json()) as { owner?: string; pages?: { page: number; update: string }[] };
      // The cookie may now belong to another account than the one this reader was opened for (a sign-in in another tab).
      // Its ink must never be mixed into this account's browser copy.
      if (body.owner !== undefined && body.owner !== this.owner) { this.abandon("error"); return; }
      if (this.abandoned) return;
      for (const entry of body.pages ?? []) {
        const update = decodeUpdate(entry.update);
        if (update && Number.isInteger(entry.page)) this.receive(entry.page, update);
      }
      this.pulled = true;
      this.set(this.queue.length ? "saving" : "saved");
      if (this.queue.length) void this.flush();
    } catch (error) {
      const status = (error as { status?: number }).status;
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      this.set(offline ? "offline" : "error");
      // A refusal (signed out, no access) will not change by asking again; a lost connection or a server fault may.
      if (status === undefined || status >= 500 || status === 429) this.pullTimer = setTimeout(() => { this.pullTimer = null; void this.pull(); }, RETRY_AFTER);
    } finally {
      this.pulling = false;
    }
  }

  private record(page: number, update: Uint8Array) {
    if (this.abandoned) return;
    const entry: { page: number; update: Uint8Array; row?: number; stored?: Promise<void> } = { page, update };
    this.queue.push(entry);
    entry.stored = db().then(async (handle) => {
      if (!handle) return;
      try {
        const tx = handle.transaction("pending", "readwrite");
        entry.row = (await asPromise(tx.objectStore("pending").add({ owner: this.owner, key: this.key, page, update } satisfies PendingRow))) as number;
        await done(tx);
      } catch { /* Kept in memory until it is saved. */ }
    });
    this.set("saving");
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, SEND_AFTER);
  }

  /** Sends what is waiting. `leaving`: the page is going away, so the request must outlive it. */
  async flush(leaving = false): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    // Whoever waited for a send to end may find another caller already started the next one: look again, with no gap
    // between the check and taking the turn, so two requests never take the same updates.
    while (this.sending) await this.sending;
    if (!this.queue.length || this.abandoned) return;
    this.sending = this.send(leaving).finally(() => { this.sending = null; });
    return this.sending;
  }

  /** A failed save is tried again after a pause, without waiting for the next stroke. */
  private retryLater(delay = RETRY_AFTER) {
    if (this.timer || this.closed || this.abandoned) return;
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, delay);
  }

  /** Stops saving for good: the account that wrote this has signed out, or the cookie belongs to someone else now. */
  abandon(status: SyncStatus = "error") {
    if (this.abandoned) return;
    this.abandoned = true;
    this.queue.length = 0;
    if (this.pullTimer) { clearTimeout(this.pullTimer); this.pullTimer = null; }
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.set(status);
  }

  private async send(leaving: boolean) {
    while (this.queue.length) {
      // One request at a time, within the server's limits; a page's updates are merged so long sessions send little.
      const batch: typeof this.queue = [];
      let bytes = 0;
      for (const entry of this.queue) {
        if (batch.length >= ANNOTATION_LIMITS.updatesPerRequest || (batch.length && bytes + entry.update.length > ANNOTATION_LIMITS.requestBytes / 2)) break;
        batch.push(entry);
        bytes += entry.update.length;
      }
      const byPage = new Map<number, Uint8Array[]>();
      for (const entry of batch) byPage.set(entry.page, [...(byPage.get(entry.page) ?? []), entry.update]);
      const updates = [...byPage].map(([page, list]) => ({ page, update: encodeUpdate(list.length === 1 ? list[0] : Y.mergeUpdates(list)) }));
      try {
        const response = await fetch(this.endpoint, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: this.key, owner: this.owner, updates }),
          keepalive: leaving && bytes < KEEPALIVE_BYTES,
        });
        if (!response.ok) {
          // Another account's cookie: nothing more may be sent for this reader.
          if (response.status === 409) { this.abandon("error"); return; }
          const retry = response.status >= 500 || response.status === 429;
          this.set(retry ? "offline" : "error");
          if (retry) this.retryLater();
          return;
        }
      } catch {
        this.set("offline");
        this.retryLater();
        return;
      }
      if (this.abandoned) return;
      this.queue.splice(0, batch.length);
      await this.settle(batch, [...byPage.keys()]);
    }
    this.set("saved");
  }

  /** What was saved leaves `pending`, and each page's browser copy becomes its whole state. */
  private async settle(batch: { row?: number; stored?: Promise<void> }[], pages: number[]) {
    try {
      // A row still being written is found by its id only once it has landed.
      await Promise.all(batch.map((entry) => entry.stored));
      const handle = await db();
      if (!handle) return;
      const tx = handle.transaction(["pages", "pending"], "readwrite");
      for (const entry of batch) if (entry.row !== undefined) tx.objectStore("pending").delete(entry.row);
      for (const page of pages) {
        const doc = this.docs.get(page);
        if (doc) tx.objectStore("pages").put(Y.encodeStateAsUpdate(doc), pageKey(this.owner, this.key, page));
      }
      await done(tx);
    } catch { /* The account has it; the browser copy catches up next time. */ }
  }

  /** Saves what is waiting and lets go of the pages. */
  close() {
    if (this.closed) return;
    void this.flush(true);
    this.closed = true;
    if (this.pullTimer) { clearTimeout(this.pullTimer); this.pullTimer = null; }
    live.delete(this);
    if (typeof window !== "undefined") {
      document.removeEventListener("visibilitychange", this.onHide);
      window.removeEventListener("pagehide", this.onHide);
      window.removeEventListener("online", this.onOnline);
    }
    // The docs stay readable until the last save has encoded them.
    void (this.sending ?? Promise.resolve()).finally(() => { for (const doc of this.docs.values()) doc.destroy(); this.docs.clear(); });
  }
}
