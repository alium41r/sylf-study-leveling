import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAMPFIRE_TIERS,
  consumePartyAutostart,
  formatShortDuration,
  getCampfireProgress,
  markPartyAutostart,
  readPartyTarget,
  rollPartyName,
  writePartyTarget,
} from "@/app/social/components/focus-party/focus-party-utils";
import { diffPartySnapshots, type PartySnapshot } from "@/app/social/components/focus-party/usePartyFeed";
import { shortStamp } from "@/app/social/components/comms/CommsParts";

function snapshot(
  members: Array<[number, string]>,
  states: Array<[number, PartySnapshot["states"] extends Map<number, infer V> ? V : never]>,
  campfireLevel = 0
): PartySnapshot {
  return { members: new Map(members), states: new Map(states), campfireLevel };
}

describe("campfire progress", () => {
  it("is unlit with no collective focus", () => {
    const p = getCampfireProgress(0);
    expect(p.tier.key).toBe("unlit");
    expect(p.next?.key).toBe("spark");
  });

  it("climbs tiers on collective focus thresholds", () => {
    expect(getCampfireProgress(1).tier.key).toBe("spark");
    expect(getCampfireProgress(15 * 60 - 1).tier.key).toBe("spark");
    expect(getCampfireProgress(15 * 60).tier.key).toBe("kindling");
    expect(getCampfireProgress(60 * 60).tier.key).toBe("campfire");
    expect(getCampfireProgress(3 * 60 * 60).tier.key).toBe("bonfire");
  });

  it("reports progress toward the next tier", () => {
    // Halfway from kindling (15m) to campfire (60m) is 37m30s
    const p = getCampfireProgress(37 * 60 + 30);
    expect(p.tier.key).toBe("kindling");
    expect(p.progress).toBeCloseTo(0.5, 5);
    expect(p.secondsToNext).toBe(22 * 60 + 30);
  });

  it("caps at the top tier", () => {
    const p = getCampfireProgress(100 * 60 * 60);
    expect(p.tier.key).toBe(CAMPFIRE_TIERS[CAMPFIRE_TIERS.length - 1].key);
    expect(p.next).toBeNull();
    expect(p.progress).toBe(1);
  });

  it("treats invalid input as zero", () => {
    expect(getCampfireProgress(Number.NaN).tier.key).toBe("unlit");
    expect(getCampfireProgress(-50).tier.key).toBe("unlit");
  });
});

describe("squad feed diffing", () => {
  const now = 1_700_000_000_000;

  it("reports joins and leaves", () => {
    const prev = snapshot([[1, "Me"], [2, "Dark"]], []);
    const next = snapshot([[1, "Me"], [3, "Nova"]], []);
    const items = diffPartySnapshots(prev, next, 1, now);
    expect(items.map((i) => [i.kind, i.actor])).toEqual([
      ["joined", "Nova"],
      ["left-party", "Dark"],
    ]);
  });

  it("reports timer transitions with the right wording", () => {
    const members: Array<[number, string]> = [[1, "Me"], [2, "Dark"], [3, "Nova"]];
    const prev = snapshot(members, [
      [2, { state: "FOCUSING", liveSeconds: 600 }],
      [3, { state: "PAUSED", liveSeconds: 300 }],
    ]);
    const next = snapshot(members, [
      [1, { state: "FOCUSING", liveSeconds: 1 }],
      [2, { state: "LEFT", liveSeconds: 1500 }],
      [3, { state: "FOCUSING", liveSeconds: 301 }],
    ]);
    const items = diffPartySnapshots(prev, next, 1, now);
    const byActor = Object.fromEntries(items.map((i) => [i.actor, i]));
    expect(byActor.Me.kind).toBe("focusing");
    expect(byActor.Me.isSelf).toBe(true);
    expect(byActor.Dark.kind).toBe("left-focus");
    expect(byActor.Dark.text).toContain("25m banked");
    expect(byActor.Nova.kind).toBe("resumed");
  });

  it("announces a campfire tier-up but not the first spark", () => {
    const members: Array<[number, string]> = [[1, "Me"]];
    expect(diffPartySnapshots(snapshot(members, [], 0), snapshot(members, [], 1), 1, now)).toHaveLength(0);
    const items = diffPartySnapshots(snapshot(members, [], 1), snapshot(members, [], 2), 1, now);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "campfire", text: "grew to Kindling", userId: null, isSelf: false });
  });

  it("is quiet when nothing changed", () => {
    const s = snapshot([[1, "Me"]], [[1, { state: "FOCUSING", liveSeconds: 10 }]], 1);
    const later = snapshot([[1, "Me"]], [[1, { state: "FOCUSING", liveSeconds: 20 }]], 1);
    expect(diffPartySnapshots(s, later, 1, now)).toEqual([]);
  });
});

describe("personal target and drop-in hand-off", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("round-trips a member's target and sanitises bad data", () => {
    expect(readPartyTarget(7)).toEqual({ minutes: null, label: "" });
    writePartyTarget(7, { minutes: 50, label: "Organic chem" });
    expect(readPartyTarget(7)).toEqual({ minutes: 50, label: "Organic chem" });
    expect(readPartyTarget(8)).toEqual({ minutes: null, label: "" });

    window.localStorage.setItem("sylf:party-target:9", JSON.stringify({ minutes: 9999, label: 4 }));
    expect(readPartyTarget(9)).toEqual({ minutes: null, label: "" });
    window.localStorage.setItem("sylf:party-target:10", "{not json");
    expect(readPartyTarget(10)).toEqual({ minutes: null, label: "" });
  });

  it("ignores targets without a signed-in member", () => {
    writePartyTarget(null, { minutes: 25, label: "x" });
    expect(window.localStorage.length).toBe(0);
    expect(readPartyTarget(null)).toEqual({ minutes: null, label: "" });
  });

  it("consumes an autostart mark once", () => {
    markPartyAutostart(42);
    expect(consumePartyAutostart(41)).toBe(false);
    expect(consumePartyAutostart(42)).toBe(true);
    expect(consumePartyAutostart(42)).toBe(false);
  });

  it("drops a stale autostart mark", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T10:00:00Z"));
    markPartyAutostart(5);
    vi.setSystemTime(new Date("2026-12-04T10:03:00Z"));
    expect(consumePartyAutostart(5)).toBe(false);
  });
});

describe("small formatters", () => {
  it("formats short durations", () => {
    expect(formatShortDuration(42)).toBe("42s");
    expect(formatShortDuration(12 * 60 + 5)).toBe("12m");
    expect(formatShortDuration(65 * 60)).toBe("1h 05m");
  });

  it("rolls a two-word party name from the random source", () => {
    expect(rollPartyName(() => 0)).toBe("Midnight Grind");
    expect(rollPartyName(() => 0.999)).toBe("Turbo Collective");
  });

  it("formats compact message timestamps", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    expect(shortStamp(null, now)).toBe("");
    expect(shortStamp("2026-12-04T11:59:40Z", now)).toBe("now");
    expect(shortStamp("2026-12-04T11:55:00Z", now)).toBe("5m");
    expect(shortStamp("2026-12-04T09:00:00Z", now)).toBe("3h");
  });
});

describe("room auto-hide", () => {
  it("hides after the idle delay only when enabled, and wakes on input", async () => {
    const { renderHook, act } = await import("@testing-library/react");
    const { useIdleHide } = await import("@/app/social/components/focus-party/useIdleHide");
    vi.useFakeTimers();
    window.localStorage.clear();
    const { result } = renderHook(() => useIdleHide(4000));
    expect(result.current.hidden).toBe(false);

    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.hidden).toBe(false);

    act(() => result.current.setEnabled(true));
    expect(window.localStorage.getItem("sylf:party-room-autohide")).toBe("1");
    act(() => vi.advanceTimersByTime(3900));
    expect(result.current.hidden).toBe(false);
    act(() => vi.advanceTimersByTime(200));
    expect(result.current.hidden).toBe(true);

    act(() => {
      window.dispatchEvent(new Event("pointermove"));
    });
    expect(result.current.hidden).toBe(false);

    act(() => result.current.setEnabled(false));
    act(() => vi.advanceTimersByTime(10000));
    expect(result.current.hidden).toBe(false);
    expect(window.localStorage.getItem("sylf:party-room-autohide")).toBeNull();
    vi.useRealTimers();
  });
});
