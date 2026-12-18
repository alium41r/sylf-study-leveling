import { afterEach, describe, expect, it, vi } from "vitest";
import { SNAPSHOT_DELAY_MS, WORKSPACE_STORAGE_KEY, bindFlushOnHide, createSnapshotStore } from "@/lib/workspace/store";

const memory = () => {
  const values = new Map<string, string>();
  const setItem = vi.fn((key: string, value: string) => void values.set(key, value));
  return { getItem: (key: string) => values.get(key) ?? null, setItem, values };
};

afterEach(() => vi.useRealTimers());

describe("snapshot store", () => {
  it("starts empty without storage", () => {
    const store = createSnapshotStore();
    expect(store.getSnapshot().state.snapshots).toEqual({});
    expect(() => { store.setSpaceSnapshot("workspace", { a: 1 }); store.flush(); }).not.toThrow();
  });

  it("debounces writes by 240ms and keeps only the last", () => {
    vi.useFakeTimers();
    const storage = memory();
    const store = createSnapshotStore(storage);
    store.setSpaceSnapshot("workspace", { n: 1 });
    vi.advanceTimersByTime(SNAPSHOT_DELAY_MS - 1);
    store.setSpaceSnapshot("workspace", { n: 2 });
    vi.advanceTimersByTime(SNAPSHOT_DELAY_MS - 1);
    expect(storage.setItem).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(JSON.parse(storage.values.get(WORKSPACE_STORAGE_KEY)!).snapshots.workspace).toEqual({ n: 2 });
  });

  it("updates memory and notifies at once, and unsubscribes", () => {
    const store = createSnapshotStore(memory());
    const listener = vi.fn();
    const off = store.subscribe(listener);
    store.setSpaceSnapshot("sylvieCanvas", { x: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().state.snapshots.sylvieCanvas).toEqual({ x: 1 });
    off();
    store.setSpaceSnapshot("sylvieCanvas", { x: 2 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("flush writes now and cancels the pending timer", () => {
    vi.useFakeTimers();
    const storage = memory();
    const store = createSnapshotStore(storage);
    store.setSpaceSnapshot("workspace", { n: 1 });
    store.flush();
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });

  it("restores a saved record", () => {
    const storage = memory();
    const first = createSnapshotStore(storage);
    first.setSpaceSnapshot("workspace", { n: 7 });
    first.flush();
    expect(createSnapshotStore(storage).getSnapshot().state.snapshots.workspace).toEqual({ n: 7 });
  });

  it.each(["{not json", "null", "[]", '{"snapshots":[]}', '"x"'])("falls back to empty for corrupt record %s", (raw) => {
    const storage = memory();
    storage.values.set(WORKSPACE_STORAGE_KEY, raw);
    expect(createSnapshotStore(storage).getSnapshot().state.snapshots).toEqual({});
  });

  it("survives storage that throws", () => {
    const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
    const store = createSnapshotStore(throwing);
    expect(store.getSnapshot().state.snapshots).toEqual({});
    store.setSpaceSnapshot("workspace", 1);
    expect(() => store.flush()).not.toThrow();
  });
});

describe("bindFlushOnHide", () => {
  it("flushes on hidden visibility and pagehide, then unsubscribes", () => {
    const flush = vi.fn();
    const off = bindFlushOnHide({ flush });
    const visibility = vi.spyOn(document, "visibilityState", "get");
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(flush).not.toHaveBeenCalled();
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(flush).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("pagehide"));
    expect(flush).toHaveBeenCalledTimes(2);
    off();
    window.dispatchEvent(new Event("pagehide"));
    expect(flush).toHaveBeenCalledTimes(2);
    visibility.mockRestore();
  });

  it("is a safe no-op with no window (SSR)", () => {
    vi.stubGlobal("window", undefined);
    try {
      const store = createSnapshotStore();
      const off = bindFlushOnHide(store);
      expect(typeof off).toBe("function");
      expect(() => off()).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
