import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRESENCE_BEAT_MS, createPresence } from "./presence";

describe("presence", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("defaults to a 5-minute heartbeat cadence, beats on sign-in, and stops at sign-out", () => {
    expect(PRESENCE_BEAT_MS).toBe(300_000);
    const beat = vi.fn(async () => undefined); const presence = createPresence(beat);
    presence.update(true);
    expect(beat).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(299_999);
    expect(beat).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(beat).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(600_000);
    expect(beat).toHaveBeenCalledTimes(4);
    presence.update(false);
    vi.advanceTimersByTime(900_000);
    expect(beat).toHaveBeenCalledTimes(4);
  });
  it("sends nothing in the background, and says so again on return", () => {
    const beat = vi.fn(async () => undefined); const presence = createPresence(beat);
    presence.update(true); presence.setForeground(false);
    vi.advanceTimersByTime(900_000);
    expect(beat).toHaveBeenCalledTimes(1);
    presence.setForeground(true);
    expect(beat).toHaveBeenCalledTimes(2);
  });
  it("sends nothing with nobody signed in", () => {
    const beat = vi.fn(async () => undefined); const presence = createPresence(beat);
    presence.setForeground(true);
    vi.advanceTimersByTime(900_000);
    expect(beat).not.toHaveBeenCalled();
  });
  it("carries on after a failed beat", async () => {
    const beat = vi.fn(async () => { throw new Error("offline"); }); const presence = createPresence(beat);
    presence.update(true);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(beat).toHaveBeenCalledTimes(2);
  });
});
