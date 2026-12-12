/**
 * Hand-testing seam for the Notes harness, without Playwright: with `?fake` in the address, the page answers its own API calls
 * with the same synthetic account, connection and Drive relay that browser.mjs serves through Playwright. Drive files are kept in
 * this browser's IndexedDB (database "qa-fake-drive"), so a reload finds them. Imported first by main.tsx; never by production.
 */
const enabled = typeof location !== "undefined" && new URLSearchParams(location.search).has("fake");

if (enabled) {
  const libraryId = "00000000-0000-4000-8000-00000000f00d";
  const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(71)));
  const user = {
    id: 1, email: "synthetic@example.test", username: "notes_qa", name: "Notes QA", hunterRank: "E", level: 1, currentXP: 0,
    xpToNextLevel: 100, hp: 100, maxHp: 100, streakDays: 1, totalStudyMinutes: 0, sylph: 100, hasCompletedOnboarding: true,
    createdAt: "2026-10-20T00:00:00Z",
  };
  const connection = () => ({
    descriptor: { format: "sylf-notes", formatVersion: 1, minimumReaderVersion: 1, libraryId, ownerRef: "1", bindingGeneration: 1, extensions: {} },
    binding: { provider: "google-drive", accountId: "synthetic-google", rootId: "synthetic-root", generation: 1, verifiedAt: new Date().toISOString(), probeHash: "0".repeat(64) },
    label: "synthetic@example.test",
    status: "ACTIVE",
  });

  const db = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("qa-fake-drive", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  type Stored = { file: { id: string; hash: string; version: string }; bytes: ArrayBuffer };
  const store = async <T,>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) => {
    const s = (await db).transaction("files", mode).objectStore("files");
    return new Promise<T>((resolve, reject) => { const r = run(s); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  };

  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return real(input, init);
    const path = url.pathname;
    if (path === "/api/user/stats") return json(user);
    if (path === "/api/subjects") return json([{ id: 1, name: "Further Mathematics" }]);
    if (path === "/api/notes/connection") return json({ configured: true, connection: connection() });
    if (path === "/api/notes/unlock") return json({ ...connection(), vaultKey: key, headerVerified: true });
    if (path === "/api/notes/drive") {
      if (url.searchParams.get("action") === "upload") {
        const bytes = await request.arrayBuffer();
        const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
        const file = { id: crypto.randomUUID(), hash, version: "1" };
        await store("readwrite", (s) => s.put({ file, bytes } satisfies Stored, file.id));
        return json({ file });
      }
      const body = await request.json();
      if (body.action === "list") return json({ files: ((await store("readonly", (s) => s.getAll())) as Stored[]).map((v) => v.file) });
      if (body.action === "read") {
        const item = (await store("readonly", (s) => s.get(body.fileId))) as Stored | undefined;
        return item ? new Response(item.bytes, { headers: { "content-type": "application/octet-stream" } }) : json({ error: "missing" }, 404);
      }
    }
    if (path === "/api/invites" || /\/api\/(notifications|calendar\/reminders)/.test(path)) return json([]);
    if (path === "/api/timer/state") return json({ session: null });
    return json({ success: true, items: [], notifications: [], unreadCount: 0 });
  };
}

export {};
