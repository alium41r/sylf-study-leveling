// A tiny localStorage-backed snapshot store: the subset of Sylf Native's SpacesStore that the Workspace model and the Sylvie
// canvas model use. Snapshots change often (every drag settles into one), so writes wait for a short pause; a flush writes at once
// and is wired to the page being hidden. Nothing here touches `window` at module scope, so it is safe to import on the server.

export interface WorkspaceStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }

export type SnapshotKey = "workspace" | "sylvieCanvas";

export interface SnapshotRecord {
  version: 1;
  snapshots: Partial<Record<SnapshotKey, unknown>>;
}

export interface SnapshotStore {
  getSnapshot(): { state: SnapshotRecord };
  subscribe(listener: () => void): () => void;
  setSpaceSnapshot(key: SnapshotKey, value: unknown): void;
  flush(): void;
  /** Cancels any pending write and makes the store inert: later flushes write nothing (logout, layout reset). */
  dispose?(): void;
}

/** Structural alias so the ported models compile unchanged. */
export type SpacesStore = SnapshotStore;

export const WORKSPACE_STORAGE_KEY = "sylf.web.workspace.v1";
export const SNAPSHOT_DELAY_MS = 240;
/** A continuous stream of changes still reaches storage at least this often. */
export const SNAPSHOT_MAX_WAIT_MS = 2000;

/** The record key for one signed-in user; the bare `WORKSPACE_STORAGE_KEY` is only used when no user is known. */
export function workspaceStorageKey(userId: string | number | null | undefined): string {
  return userId === null || userId === undefined ? WORKSPACE_STORAGE_KEY : `${WORKSPACE_STORAGE_KEY}:${userId}`;
}

const EMPTY: SnapshotRecord = { version: 1, snapshots: {} };

export function createSnapshotStore(
  storage?: WorkspaceStorage,
  opts: { delay?: number; maxWait?: number; key?: string } = {},
): SnapshotStore {
  const delay = opts.delay ?? SNAPSHOT_DELAY_MS;
  const maxWait = opts.maxWait ?? SNAPSHOT_MAX_WAIT_MS;
  const key = opts.key ?? WORKSPACE_STORAGE_KEY;

  const load = (): SnapshotRecord => {
    try {
      const raw = storage?.getItem(key);
      if (!raw) return EMPTY;
      const parsed = JSON.parse(raw) as { snapshots?: unknown } | null;
      const snapshots = parsed && typeof parsed === "object" && parsed.snapshots && typeof parsed.snapshots === "object" && !Array.isArray(parsed.snapshots)
        ? (parsed.snapshots as SnapshotRecord["snapshots"])
        : null;
      return snapshots ? { version: 1, snapshots } : EMPTY;
    } catch {
      return EMPTY; // A corrupt record must never stop the page from loading.
    }
  };

  let snapshot = { state: load() };
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let maxTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const cancelTimers = () => {
    if (timer) { clearTimeout(timer); timer = undefined; }
    if (maxTimer) { clearTimeout(maxTimer); maxTimer = undefined; }
  };

  const flush = () => {
    cancelTimers();
    if (disposed) return;
    try { storage?.setItem(key, JSON.stringify(snapshot.state)); } catch { /* Storage full or blocked: the workspace still works this session. */ }
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setSpaceSnapshot(snapshotKey, value) {
      snapshot = { state: { ...snapshot.state, snapshots: { ...snapshot.state.snapshots, [snapshotKey]: value } } };
      listeners.forEach((listener) => listener());
      if (disposed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, delay);
      if (!maxTimer) maxTimer = setTimeout(flush, maxWait);
    },
    flush,
    dispose() { disposed = true; cancelTimers(); },
  };
}

/** Flushes when the page is hidden or unloaded, the moments a debounced write could otherwise be lost. Returns an unsubscribe. */
export function bindFlushOnHide(store: Pick<SnapshotStore, "flush">): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};
  const onVisibility = () => { if (document.visibilityState === "hidden") store.flush(); };
  const onHide = () => store.flush();
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onHide);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onHide);
  };
}
