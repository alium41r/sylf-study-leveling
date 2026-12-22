// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createStore, share } from "@/lib/world/engine/store";

describe("store", () => {
  it("keeps references for parts that did not change", () => {
    const before = { a: { n: 1 }, list: [{ id: 1 }, { id: 2 }] };
    const after = share(before, { a: { n: 1 }, list: [{ id: 1 }, { id: 3 }] });
    expect(after).not.toBe(before);
    expect(after.a).toBe(before.a);
    expect(after.list[0]).toBe(before.list[0]);
    expect(after.list[1]).not.toBe(before.list[1]);
    expect(share(before, { a: { n: 1 }, list: [{ id: 1 }, { id: 2 }] })).toBe(before);
  });

  it("publishes discrete changes at once and continuous ones at most ten times a second", () => {
    let now = 0;
    const store = createStore({ time: 0, mode: "explore" }, () => now);
    const listener = vi.fn();
    store.subscribe(listener);
    store.set({ mode: "build" });
    expect(listener).toHaveBeenCalledTimes(1);
    for (now = 10; now < 1000; now += 10) {
      store.drift({ time: now });
      store.tick(now);
    }
    expect(listener.mock.calls.length).toBeLessThanOrEqual(11);
    expect(store.get().time).toBeGreaterThan(800);
  });

  it("never lets a held value land on top of a newer one", () => {
    const store = createStore({ time: 0 }, () => 0);
    store.drift({ time: 1 });
    store.set({ time: 2 });
    store.tick(1000);
    expect(store.get().time).toBe(2);
  });
});
