import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { AnnotationSync, pageKeyRange } from "@/app/components/pdf-reader/annotation-sync";
import { decodeUpdate, seededPageDoc } from "@/lib/resources/annotation-keys";
import { clearClientCache } from "@/lib/client-data-cache";

const KEY = `pdf:${"c".repeat(64)}`;
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const stroke = (sync: AnnotationSync, page: number, name: string) => sync.page(page).getMap("pdf").set(name, 1);
const answer = (status = 200, body: unknown = { owner: "7", pages: [] }) => new Response(JSON.stringify(body), { status });

let fetchMock: ReturnType<typeof vi.fn>;
const posted = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

beforeEach(async () => {
  indexedDB.deleteDatabase("sylf-resources-ink");
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => (init?.method === "POST" ? answer(200, { ok: true }) : answer()));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("pageKeyRange", () => {
  it("covers every page number of one document and nothing of another", () => {
    const range = pageKeyRange("7", KEY);
    for (const page of [0, 1, 9, 10, 999]) expect(range.includes(`7|${KEY}|${page}`)).toBe(true);
    expect(range.includes(`8|${KEY}|1`)).toBe(false);
    expect(range.includes(`7|pdf:${"d".repeat(64)}|1`)).toBe(false);
  });
});

describe("AnnotationSync", () => {
  it("brings back every page this browser saved, not only the first", async () => {
    const first = new AnnotationSync(KEY, "7");
    await tick(20);
    for (const page of [0, 1, 2, 11]) stroke(first, page, `mark-${page}`);
    await first.flush();
    first.close();
    await tick(20);
    // What was saved leaves `pending`: the pages below come from the saved state, not from ink still waiting.
    const handle = await new Promise<IDBDatabase>((resolve) => { const r = indexedDB.open("sylf-resources-ink"); r.onsuccess = () => resolve(r.result); });
    const waiting = await new Promise<unknown[]>((resolve) => { const r = handle.transaction("pending").objectStore("pending").getAll(); r.onsuccess = () => resolve(r.result); });
    handle.close();
    expect(waiting).toEqual([]);

    const again = new AnnotationSync(KEY, "7");
    await tick(50);
    for (const page of [0, 1, 2, 11]) expect(again.page(page).getMap("pdf").get(`mark-${page}`)).toBe(1);
    again.close();
  });

  it("keeps another account's saved ink out of this one", async () => {
    const mine = new AnnotationSync(KEY, "7");
    await tick(20);
    stroke(mine, 1, "private");
    await mine.flush();
    mine.close();
    await tick(20);
    const other = new AnnotationSync(KEY, "8");
    await tick(50);
    expect(other.page(1).getMap("pdf").get("private")).toBeUndefined();
    other.close();
  });

  it("never sends the same updates twice when two flushes overlap", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return answer();
      await gate;
      return answer(200, { ok: true });
    });
    const sync = new AnnotationSync(KEY, "7");
    await tick(20);
    stroke(sync, 0, "a");
    const one = sync.flush();
    stroke(sync, 0, "b");
    const two = sync.flush(true);
    const three = sync.flush(true);
    await tick(10);
    release();
    await Promise.all([one, two, three]);
    const sent = posted().map(([, init]) => JSON.parse(init.body as string).updates.length);
    // First request carries "a"; one more carries "b"; nothing is sent twice and nothing is dropped.
    expect(sent.reduce((n: number, c: number) => n + c, 0)).toBe(2);
    expect(sync.status()).toBe("saved");
    sync.close();
  });

  it("names its account in what it sends, and stops for good when told it is another's", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => (init?.method === "POST" ? answer(409, { error: "x" }) : answer()));
    const sync = new AnnotationSync(KEY, "7");
    await tick(20);
    stroke(sync, 0, "a");
    await sync.flush();
    expect(JSON.parse(posted()[0][1].body as string).owner).toBe("7");
    expect(sync.status()).toBe("error");
    stroke(sync, 0, "b");
    await sync.flush();
    expect(posted()).toHaveLength(1);
    sync.close();
  });

  it("does not mix in ink the cookie's account owns when it is not the reader's", async () => {
    const other = seededPageDoc();
    other.getMap("pdf").set("theirs", 1);
    const update = btoa(String.fromCharCode(...Y.encodeStateAsUpdate(other)));
    fetchMock.mockImplementation(async () => answer(200, { owner: "9", pages: [{ page: 0, update }] }));
    const sync = new AnnotationSync(KEY, "7");
    await tick(30);
    expect(sync.page(0).getMap("pdf").get("theirs")).toBeUndefined();
    expect(sync.status()).toBe("error");
    sync.close();
  });

  it("sends a keepalive request only when its JSON fits the 64 KiB limit", async () => {
    const sync = new AnnotationSync(KEY, "7");
    await tick(20);
    sync.page(0).getMap("pdf").set("blob", "x".repeat(50_000));
    await sync.flush(true);
    expect(posted()[0][1].keepalive).toBe(false);
    stroke(sync, 0, "small");
    await sync.flush(true);
    expect(posted()[1][1].keepalive).toBe(true);
    sync.close();
  });

  it("tries a failed save again without another stroke", async () => {
    vi.useFakeTimers();
    let failing = true;
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return answer();
      if (failing) throw new TypeError("offline");
      return answer(200, { ok: true });
    });
    const sync = new AnnotationSync(KEY, "7");
    await vi.advanceTimersByTimeAsync(50);
    stroke(sync, 0, "a");
    await vi.advanceTimersByTimeAsync(1000);
    expect(sync.status()).toBe("offline");
    failing = false;
    await vi.advanceTimersByTimeAsync(9000);
    expect(sync.status()).toBe("saved");
    sync.close();
  });

  it("drops ink waiting in memory when the account signs out", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => (init?.method === "POST" ? answer(500, {}) : answer()));
    const sync = new AnnotationSync(KEY, "7");
    await tick(20);
    stroke(sync, 0, "a");
    await sync.flush();
    clearClientCache();
    await tick(50);
    fetchMock.mockClear();
    stroke(sync, 0, "b");
    await sync.flush();
    expect(posted()).toHaveLength(0);
    const databases = await indexedDB.databases();
    expect(databases.some((d) => d.name === "sylf-resources-ink")).toBe(false);
    sync.close();
  });
});
void decodeUpdate;
