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
export type SyncStatus = "loading" | "saved" | "saving" | "offline" | "error";

// ── IndexedDB: `pages` holds each page's state as last saved to the account, `pending` the changes not yet saved ────────────
interface PendingRow { id?: number; owner: string; key: string; page: number; update: Uint8Array }
let database: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return (database ??= new Promise((resolve) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      const store = request.result;
      store.createObjectStore("pages");
      store.createObjectStore("pending", { keyPath: "id", autoIncrement: true }).createIndex("doc", ["owner", "key"]);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  }));
}
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
const asPromise = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
const pageKey = (owner: string, key: string, page: number) => `${owner}|${key}|${page}`;

if (typeof window !== "undefined") {
  onClientCacheClear(() => {
    const open = database;
    database = null;
    void (open ?? Promise.resolve(null)).then((handle) => { handle?.close(); try { indexedDB.deleteDatabase(DB); } catch { /* Nothing to clear. */ } });
  });
}

export class AnnotationSync {
  private readonly docs = new Map<number, Y.Doc>();
  /** Updates that arrived before their page was opened. */
  private readonly early = new Map<number, Uint8Array[]>();
  private readonly queue: { page: number; update: Uint8Array; row?: number }[] = [];
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sending: Promise<void> | null = null;
  private closed = false;
  private state: SyncStatus = "loading";
  private readonly onHide = () => { if (document.visibilityState === "hidden") void this.flush(true); };
  private readonly onOnline = () => { if (this.queue.length) void this.flush(); };

  constructor(readonly key: string, private readonly owner: string, private readonly endpoint = "/api/resources/annotations") {
    if (typeof window !== "undefined") {
      document.addEventListener("visibilitychange", this.onHide);
      window.addEventListener("pagehide", this.onHide);
      window.addEventListener("online", this.onOnline);
    }
    void this.load();
  }

  status() { return this.state; }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private set(status: SyncStatus) { if (this.state !== status) { this.state = status; this.listeners.forEach((l) => l()); } }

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
        const range = IDBKeyRange.bound(pageKey(this.owner, this.key, 0), pageKey(this.owner, this.key, 0) + "￿");
        const keys = (await asPromise(tx.objectStore("pages").getAllKeys(range))) as string[];
        const saved = (await asPromise(tx.objectStore("pages").getAll(range))) as Uint8Array[];
        keys.forEach((k, i) => { const page = Number(k.slice(k.lastIndexOf("|") + 1)); if (Number.isInteger(page)) this.receive(page, saved[i]); });
        for (const row of pending) { this.receive(row.page, row.update); this.queue.push({ page: row.page, update: row.update, row: row.id }); }
      }
    } catch { /* No browser copy: the account's is enough. */ }
    // Then the account.
    try {
      const response = await fetch(`${this.endpoint}?key=${encodeURIComponent(this.key)}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as { pages?: { page: number; update: string }[] };
      for (const entry of body.pages ?? []) {
        const update = decodeUpdate(entry.update);
        if (update && Number.isInteger(entry.page)) this.receive(entry.page, update);
      }
      this.set(this.queue.length ? "saving" : "saved");
      if (this.queue.length) void this.flush();
    } catch {
      this.set(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error");
    }
  }

  private record(page: number, update: Uint8Array) {
    const entry: { page: number; update: Uint8Array; row?: number } = { page, update };
    this.queue.push(entry);
    void db().then(async (handle) => {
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
    if (this.sending) { await this.sending; if (!this.queue.length) return; }
    if (!this.queue.length) return;
    this.sending = this.send(leaving).finally(() => { this.sending = null; });
    return this.sending;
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
          body: JSON.stringify({ key: this.key, updates }),
          keepalive: leaving && bytes < 60_000,
        });
        if (!response.ok) { this.set(response.status >= 500 || response.status === 429 ? "offline" : "error"); return; }
      } catch {
        this.set("offline");
        return;
      }
      this.queue.splice(0, batch.length);
      await this.settle(batch, [...byPage.keys()]);
    }
    this.set("saved");
  }

  /** What was saved leaves `pending`, and each page's browser copy becomes its whole state. */
  private async settle(batch: { row?: number }[], pages: number[]) {
    try {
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
    if (typeof window !== "undefined") {
      document.removeEventListener("visibilitychange", this.onHide);
      window.removeEventListener("pagehide", this.onHide);
      window.removeEventListener("online", this.onOnline);
    }
    // The docs stay readable until the last save has encoded them.
    void (this.sending ?? Promise.resolve()).finally(() => { for (const doc of this.docs.values()) doc.destroy(); this.docs.clear(); });
  }
}
