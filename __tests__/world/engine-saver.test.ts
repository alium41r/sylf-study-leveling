// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveOutcome } from "@/lib/world/client";
import type { SaveState, WorldDoc } from "@/lib/world/contracts";
import { createSaver, SAVE_TIMES, type SaverOptions } from "@/lib/world/engine/saver";

const doc = { name: "island" } as WorldDoc;

function setup(patch: Partial<SaverOptions> = {}) {
  const states: SaveState[] = [];
  const send = vi.fn<SaverOptions["send"]>(async (_doc, revision) => ({ status: "saved", revision: revision + 1 }));
  const backup = vi.fn();
  const saver = createSaver({ revision: 1, snapshot: () => doc, backup, send, onState: (s) => states.push(s), ...patch });
  return { saver, send, backup, states };
}

describe("saver", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("backs up quickly, sends after a quiet spell and only then says saved", async () => {
    const { saver, send, backup, states } = setup();
    saver.dirty();
    await vi.advanceTimersByTimeAsync(SAVE_TIMES.backup);
    expect(backup).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SAVE_TIMES.quiet);
    expect(send).toHaveBeenCalledTimes(1);
    expect(states).toEqual(["unsaved", "saving", "saved"]);
    expect(saver.revision).toBe(2);
    saver.dispose();
  });

  it("sends during steady editing, never closer together than the gap", async () => {
    const at: number[] = [];
    const { saver } = setup({
      send: async (_doc, revision) => {
        at.push(Date.now());
        return { status: "saved", revision: revision + 1 };
      },
    });
    for (let i = 0; i < 25; i++) {
      saver.dirty();
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(at.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(SAVE_TIMES.gap);
    saver.dispose();
  });

  it("does not claim saved for work changed while the request was out", async () => {
    let answer: (outcome: SaveOutcome) => void = () => {};
    const { saver, states } = setup({ send: () => new Promise((resolve) => (answer = resolve)) });
    saver.dirty();
    const flushed = saver.flush();
    saver.dirty();
    answer({ status: "saved", revision: 2 });
    await flushed;
    expect(saver.state).toBe("unsaved");
    expect(saver.pending).toBe(true);
    expect(states).not.toContain("saved");
    saver.dispose();
  });

  it("takes back what is not owned, saves again once and never loops", async () => {
    let calls = 0;
    const onNotOwned = vi.fn(() => ++calls === 1);
    const { saver } = setup({ onNotOwned, send: async () => ({ status: "not-owned", items: ["wear:hat-straw"] }) });
    saver.dirty();
    await saver.flush();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onNotOwned).toHaveBeenNthCalledWith(1, ["wear:hat-straw"]);
    expect(onNotOwned).toHaveBeenCalledTimes(2);
    expect(saver.state).toBe("failed");
    saver.dispose();
  });

  it("retries with growing waits while offline", async () => {
    const send = vi.fn(async (): Promise<SaveOutcome> => ({ status: "offline" }));
    const { saver } = setup({ send });
    saver.dirty();
    await saver.flush();
    expect(saver.state).toBe("device");
    await vi.advanceTimersByTimeAsync(SAVE_TIMES.retry);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(SAVE_TIMES.retry);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(SAVE_TIMES.retry);
    expect(send).toHaveBeenCalledTimes(3);
    saver.dispose();
  });

  it("does not repeat a request the server refused", async () => {
    const send = vi.fn(async (): Promise<SaveOutcome> => ({ status: "unavailable" }) as SaveOutcome);
    const { saver } = setup({ send });
    saver.dirty();
    await saver.flush();
    await vi.advanceTimersByTimeAsync(SAVE_TIMES.retryMax * 2);
    expect(saver.state).toBe("failed");
    expect(send).toHaveBeenCalledTimes(1);
    saver.dispose();
  });

  it("stops sending on a conflict until the person chooses, keeping the device copy", async () => {
    const send = vi.fn<SaverOptions["send"]>(async () => ({ status: "conflict", doc: null, revision: 7 }));
    const { saver, backup } = setup({ send });
    saver.dirty();
    await saver.flush();
    saver.dirty();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(backup.mock.calls.length).toBeGreaterThanOrEqual(2);
    send.mockResolvedValue({ status: "saved", revision: 8 });
    await saver.keepMine();
    expect(send).toHaveBeenLastCalledWith(doc, 7);
    expect(saver.state).toBe("saved");
    saver.dispose();
  });
});
