// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionOutcome, SaveOutcome } from "@/lib/world/client";
import type { WorldDoc } from "@/lib/world/contracts";
import { createActions } from "@/lib/world/engine/actions";
import { createSaver } from "@/lib/world/engine/saver";

const ok = { status: "ok", progress: {}, allowance: {} } as unknown as ActionOutcome;

describe("actions while the island will not save", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    let enough = false;
    let busy = false;
    const send = vi.fn(async (_doc: WorldDoc, revision: number): Promise<SaveOutcome> => (enough ? { status: "saved", revision: revision + 1 } : { status: "over-budget", missing: { timber: 5 } }));
    const saver = createSaver({ revision: 1, snapshot: () => ({}) as WorldDoc, backup: () => {}, send, onState: () => {} });
    const act = createActions({ saver, isBusy: () => busy, setBusy: (value) => (busy = value), closed: () => false, apply: () => void (enough = true) });
    saver.dirty();
    return { act, saver, send };
  }

  it("lets the materials be bought, then saves", async () => {
    const { act, saver } = setup();
    const buy = vi.fn(async () => ok);
    expect(await act(buy)).toEqual({ ok: true });
    expect(buy).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(saver.pending).toBe(false);
    saver.dispose();
  });

  it("will not finish anything until the island is saved", async () => {
    const { act, saver } = setup();
    const finish = vi.fn(async () => ok);
    expect(await act(finish, "saved")).toMatchObject({ ok: false, code: "unsaved" });
    expect(finish).not.toHaveBeenCalled();
    saver.dispose();
  });

  it("answers a second call with busy", async () => {
    const { act, saver } = setup();
    const [first, second] = await Promise.all([act(async () => ok), act(async () => ok)]);
    expect(first).toEqual({ ok: true });
    expect(second).toMatchObject({ ok: false, code: "busy" });
    saver.dispose();
  });
});
