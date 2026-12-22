// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const generate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/world/engine/islands", () => ({ generateIsland: generate }));

import { createIslandLoader } from "@/lib/world/engine/loader";

class StubWorker {
  static last: StubWorker;
  listeners = new Map<string, (event: unknown) => void>();
  terminated = false;
  constructor() {
    StubWorker.last = this;
  }
  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, listener);
  }
  postMessage(): void {}
  terminate(): void {
    this.terminated = true;
  }
  emit(type: string, data?: unknown): void {
    this.listeners.get(type)?.({ data });
  }
}

describe("island loader", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", StubWorker);
    generate.mockReset().mockImplementation((id: string) => ({ id }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("takes islands from the worker", async () => {
    const loader = createIslandLoader();
    const made = loader.load("home");
    expect(loader.load("home")).toBe(made);
    StubWorker.last.emit("message", { id: "home", started: true });
    StubWorker.last.emit("message", { id: "home", build: { id: "home" }, meshes: [] });
    await expect(made).resolves.toMatchObject({ build: { id: "home" }, meshes: [] });
    expect(generate).not.toHaveBeenCalled();
    loader.dispose();
  });

  it("makes them here when the worker fails", async () => {
    const loader = createIslandLoader();
    const made = loader.load("library");
    StubWorker.last.emit("error");
    await vi.advanceTimersByTimeAsync(0);
    await expect(made).resolves.toEqual({ build: { id: "library" }, meshes: null });
    expect(StubWorker.last.terminated).toBe(true);
    loader.dispose();
  });

  it("waits afresh each time the worker starts an island", async () => {
    const loader = createIslandLoader();
    void loader.load("dawnreach");
    await vi.advanceTimersByTimeAsync(10_000);
    StubWorker.last.emit("message", { id: "dawnreach", started: true });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(generate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(generate).toHaveBeenCalledWith("dawnreach");
    loader.dispose();
  });

  it("rejects when this thread fails too, and tries again when asked again", async () => {
    generate.mockImplementationOnce(() => {
      throw new Error("no memory");
    });
    const loader = createIslandLoader();
    const made = loader.load("market");
    const failed = expect(made).rejects.toThrow("no memory");
    StubWorker.last.emit("error");
    await vi.advanceTimersByTimeAsync(0);
    await failed;
    const again = loader.load("market");
    expect(again).not.toBe(made);
    await vi.advanceTimersByTimeAsync(0);
    await expect(again).resolves.toEqual({ build: { id: "market" }, meshes: null });
    loader.dispose();
  });
});
