/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_LOOK } from "@/lib/world/actors/looks";
import { createCompanyLink } from "@/lib/world/company/link";
import { readMove, readState } from "@/lib/world/company/protocol";
import type { Companion, CompanyMove, CompanyState, CompanyStatus } from "@/lib/world/company/types";

const NOW = 1_800_000_000_000;
const move = (over: Partial<CompanyMove> = {}): CompanyMove => ({ x: 1, y: 0, z: 2, yaw: 0, speed: 0, vy: 0, grounded: true, gliding: false, ...over });
const state = (over: Partial<CompanyState> = {}): CompanyState => ({
  island: "library",
  move: move(),
  seat: null,
  look: { ...DEFAULT_LOOK },
  wear: { head: null, neck: null, back: null, glider: null, trail: null },
  study: null,
  ...over,
});

class FakeChannel {
  handlers = new Map<string, (message: { payload?: unknown }) => void>();
  status: ((result: string, error?: Error) => void) | null = null;
  presence: Record<string, unknown[]> = {};
  track = vi.fn(async (_payload: Record<string, unknown>) => "ok");
  send = vi.fn(async (_message: { type: string; event: string; payload: Record<string, unknown> }) => "ok");
  constructor(readonly topic: string, readonly options: { config: { private: boolean; presence: { key: string }; broadcast: { self: boolean } } }) {}
  on(type: string, filter: { event: string }, callback: (message: { payload?: unknown }) => void) {
    this.handlers.set(`${type}:${filter.event}`, callback);
    return this;
  }
  subscribe(callback: (result: string, error?: Error) => void) {
    this.status = callback;
    return this;
  }
  presenceState() {
    return this.presence;
  }
  join() {
    this.status!("SUBSCRIBED");
  }
  arrive(metas: unknown[], key = "x") {
    this.presence = metas.length ? { [key]: metas } : {};
    this.handlers.get("presence:sync")!({});
  }
  hear(event: "move" | "wave", payload: unknown) {
    this.handlers.get(`broadcast:${event}`)!({ payload });
  }
}

function setup(share = { online: true, session: true }, friends = [{ id: 2, name: "Bea" }]) {
  const channels = new Map<string, FakeChannel>();
  const made: string[] = [];
  const removed: string[] = [];
  const client = {
    channel: (topic: string, options: FakeChannel["options"]) => {
      const channel = new FakeChannel(topic, options);
      channels.set(topic, channel);
      made.push(topic);
      return channel;
    },
    removeChannel: async (channel: FakeChannel) => {
      removed.push(channel.topic);
      return "ok";
    },
  };
  const seen = { company: [] as Companion[][], move: [] as [number, CompanyMove][], wave: [] as number[], status: [] as CompanyStatus[] };
  const link = createCompanyLink({
    me: { id: 1, share },
    friends,
    connect: async () => client as unknown as SupabaseClient,
    on: {
      company: (list) => seen.company.push(list),
      move: (id, next) => seen.move.push([id, next]),
      wave: (id) => seen.wave.push(id),
      status: (status) => seen.status.push(status),
    },
  });
  const channel = (id: number) => channels.get(`world:${id}`)!;
  return { link, seen, made, removed, channels, channel };
}

/** Lets `connect` resolve and every queued channel open. */
const settle = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);

async function together(share?: { online: boolean; session: boolean }) {
  const it = setup(share);
  await settle();
  for (const channel of it.channels.values()) channel.join();
  it.channel(2).arrive([{ ...state(), tracked: NOW }]);
  return it;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("readers", () => {
  it("clamps numbers to the world and keeps only what it knows", () => {
    expect(readMove({ ...move(), x: 9000, y: -9000, z: -9000, speed: 500, extra: 1 })).toEqual(move({ x: 400, y: -120, z: -400, speed: 20 }));
    const read = readState({
      ...state(),
      look: { tunic: 123 },
      wear: { head: "wear:hat-wool", neck: "wear:hat-wool", back: "<script>" },
      seat: { id: "library-desk-a", spot: { x: 1, y: 0, z: 1, yaw: 0, pose: "floor", more: true } },
      id: 99,
      name: "Impostor",
    });
    expect(read).toEqual(state({ wear: { head: "wear:hat-wool", neck: null, back: null, glider: null, trail: null }, seat: { id: "library-desk-a", spot: { x: 1, y: 0, z: 1, yaw: 0, pose: "floor" } } }));
  });

  it("refuses what cannot be drawn", () => {
    for (const bad of [null, 7, "x", [], { ...move(), x: Number.NaN }, { ...move(), y: Infinity }, { ...move(), grounded: 1 }]) expect(readMove(bad)).toBeNull();
    expect(readState({ ...state(), island: "toString" })).toBeNull();
    expect(readState({ ...state(), move: null })).toBeNull();
    expect(readState({ ...state(), seat: { id: "a b<", spot: move() } })?.seat).toBeNull();
    expect(readState({ ...state(), seat: { id: "a".repeat(81), spot: move() } })?.seat).toBeNull();
  });

  it("bounds a study clock", () => {
    const read = (study: object) => readState({ ...state(), study: { phase: "focus", paused: false, seconds: 10, at: NOW, ...study } })!.study;
    expect(read({ seconds: 999_999 })?.seconds).toBe(43_200);
    expect(read({ at: NOW + 60_000 })?.at).toBe(NOW);
    expect(read({ at: NOW + 4000 })?.at).toBe(NOW + 4000);
    expect(read({ at: NOW - 13 * 3_600_000 })).toBeNull();
    expect(read({ phase: "nap" })).toBeNull();
  });
});

describe("link", () => {
  it("opens private channels, its own with its id as the presence key", async () => {
    const { channel, made } = setup();
    await settle();
    expect(made).toEqual(["world:1", "world:2"]);
    expect(channel(1).options.config).toEqual({ private: true, presence: { key: "1" }, broadcast: { self: false } });
    expect(channel(2).options.config.private).toBe(true);
  });

  it("joins at most ten channels a second", async () => {
    const { made } = setup(undefined, Array.from({ length: 30 }, (_, index) => ({ id: index + 2, name: "f" })));
    await vi.advanceTimersByTimeAsync(999);
    expect(made).toHaveLength(10);
    await settle(5000);
    expect(made).toHaveLength(31);
  });

  it("names a friend from the list, whatever the entry claims", async () => {
    const { channel, seen } = await together();
    channel(2).arrive([{ ...state(), tracked: NOW, id: 9, name: "Impostor" }], "9");
    expect(seen.company.at(-1)).toEqual([{ id: 2, name: "Bea", state: state() }]);
    channel(2).hear("move", { ...move({ x: 5 }), id: 9, sent: NOW + 1 });
    expect(seen.move).toEqual([[2, move({ x: 5 })]]);
  });

  it("never tracks in a friend's channel", async () => {
    const { link, channel } = await together();
    link.state(state());
    link.move(move({ x: 3 }));
    link.wave();
    await settle(3000);
    expect(channel(2).track).not.toHaveBeenCalled();
    expect(channel(2).send).not.toHaveBeenCalled();
  });

  it("shows the most recently tracked of two devices, and keeps the newer position", async () => {
    const { channel, seen } = await together();
    channel(2).arrive([{ ...state({ island: "market" }), tracked: NOW + 10 }, { ...state(), tracked: NOW }]);
    expect(seen.company.at(-1)![0].state.island).toBe("market");
    channel(2).hear("move", { ...move({ x: 8 }), sent: NOW + 100 });
    channel(2).arrive([{ ...state({ island: "home" }), tracked: NOW + 10 }]);
    expect(seen.company.at(-1)![0].state.move.x).toBe(8);
    channel(2).arrive([{ ...state({ move: move({ x: 4 }) }), tracked: NOW + 200 }]);
    expect(seen.company.at(-1)![0].state.move.x).toBe(4);
    channel(2).hear("move", { ...move({ x: 8 }), sent: NOW + 100 });
    expect(seen.move).toHaveLength(1);
  });

  it("tells the world when a friend leaves, and then ignores them", async () => {
    const { channel, seen } = await together();
    channel(2).hear("wave", {});
    expect(seen.wave).toEqual([2]);
    channel(2).arrive([]);
    expect(seen.company.at(-1)).toEqual([]);
    channel(2).hear("move", { ...move(), sent: NOW + 5 });
    channel(2).hear("wave", {});
    expect(seen.move).toEqual([]);
    expect(seen.wave).toEqual([2]);
  });

  it("tracks at most once a second, the last one winning, and not for the same state", async () => {
    const { link, channel } = await together();
    link.state(state());
    link.state(state({ island: "market" }));
    link.state(state({ island: "home" }));
    expect(channel(1).track).toHaveBeenCalledTimes(1);
    await settle(1000);
    expect(channel(1).track).toHaveBeenCalledTimes(2);
    expect(channel(1).track.mock.calls[1][0]).toMatchObject({ island: "home", tracked: NOW + 1000 });
    link.state(state({ island: "home" }));
    await settle(2000);
    expect(channel(1).track).toHaveBeenCalledTimes(2);
  });

  it("does not resend a running clock that only moved on", async () => {
    const { link, channel } = await together();
    const study = { phase: "focus" as const, paused: false, seconds: 100, at: Date.now() };
    link.state(state({ study }));
    await settle(5000);
    link.state(state({ study: { ...study, seconds: 105, at: study.at + 5000 } }));
    await settle(2000);
    expect(channel(1).track).toHaveBeenCalledTimes(1);
    link.state(state({ study: { ...study, paused: true } }));
    expect(channel(1).track).toHaveBeenCalledTimes(2);
  });

  it("sends at most eight moves a second and always the last one", async () => {
    const { link, channel } = await together();
    for (let step = 1; step <= 100; step++) {
      link.move(move({ x: step, speed: 3 }));
      await vi.advanceTimersByTimeAsync(10);
    }
    link.move(move({ x: 100 }));
    await settle();
    const calls = channel(1).send.mock.calls;
    expect(calls.length).toBeLessThanOrEqual(10);
    expect(calls.at(-1)![0]).toMatchObject({ type: "broadcast", event: "move", payload: { x: 100, speed: 0 } });
  });

  it("sends nothing for a twitch, or when nobody is there", async () => {
    const { link, channel } = await together();
    link.move(move());
    await settle(200);
    link.move(move({ x: 1.01, yaw: 0.02 }));
    await settle(200);
    expect(channel(1).send).toHaveBeenCalledTimes(1);
    channel(2).arrive([]);
    link.move(move({ x: 30 }));
    link.wave();
    await settle();
    expect(channel(1).send).toHaveBeenCalledTimes(1);
    channel(2).arrive([{ ...state(), tracked: NOW }]);
    expect(channel(1).send).toHaveBeenCalledTimes(2);
  });

  it("opens no channel of its own when not sharing that it is online", async () => {
    const { link, made, seen, channel } = setup({ online: false, session: true });
    await settle();
    expect(made).toEqual(["world:2"]);
    channel(2).join();
    channel(2).arrive([{ ...state(), tracked: NOW }]);
    link.state(state());
    link.move(move({ x: 9 }));
    link.wave();
    await settle();
    expect(seen.company.at(-1)).toHaveLength(1);
    expect(channel(2).track).not.toHaveBeenCalled();
    expect(channel(2).send).not.toHaveBeenCalled();
  });

  it("keeps the study clock to itself when sessions are private", async () => {
    const { link, channel } = await together({ online: true, session: false });
    link.state(state({ study: { phase: "focus", paused: false, seconds: 60, at: Date.now() } }));
    expect(channel(1).track.mock.calls[0][0].study).toBeNull();
  });

  it("tracks again after a reconnect", async () => {
    const { link, channel, seen, removed } = await together();
    link.state(state());
    await settle(2000);
    channel(1).status!("CHANNEL_ERROR", new Error("socket closed: 1006", { cause: { code: 1006, reason: "" } }));
    channel(2).status!("CHANNEL_ERROR", new Error("channel error: connection lost"));
    expect(seen.status.at(-1)).toBe("reconnecting");
    expect(seen.company.at(-1)).toEqual([]);
    expect(removed).toEqual([]);
    channel(1).join();
    expect(seen.status.at(-1)).toBe("connected");
    expect(channel(1).track).toHaveBeenCalledTimes(2);
  });

  it("drops a channel it is refused, quietly", async () => {
    const { channel, seen, removed } = await together();
    const reason = "Unauthorized: You do not have permissions to read from this Channel topic: world:2";
    channel(2).status!("CHANNEL_ERROR", new Error(reason, { cause: { reason } }));
    expect(removed).toEqual(["world:2"]);
    expect(seen.company.at(-1)).toEqual([]);
    expect(seen.status.at(-1)).toBe("connected");
  });

  it("opens again a channel the server closed", async () => {
    const { channel, made } = await together();
    channel(2).status!("CLOSED");
    await settle(6000);
    expect(made).toEqual(["world:1", "world:2", "world:2"]);
  });

  it("leaves everything and no timer behind", async () => {
    const { link, channel, removed, seen } = await together();
    link.state(state());
    link.state(state({ island: "home" }));
    link.move(move());
    link.move(move({ x: 4 }));
    const count = seen.company.length;
    link.dispose();
    expect(removed.sort()).toEqual(["world:1", "world:2"]);
    expect(vi.getTimerCount()).toBe(0);
    link.state(state());
    link.move(move({ x: 7 }));
    channel(2).arrive([{ ...state(), tracked: NOW }]);
    expect(seen.company).toHaveLength(count);
    expect(channel(1).track).toHaveBeenCalledTimes(1);
  });

  it("is off and does nothing without a live connection", async () => {
    const status: CompanyStatus[] = [];
    const link = createCompanyLink({
      me: { id: 1, share: { online: true, session: true } },
      friends: [{ id: 2, name: "Bea" }],
      connect: async () => null,
      on: { company: vi.fn(), move: vi.fn(), wave: vi.fn(), status: (next) => status.push(next) },
    });
    await settle();
    link.state(state());
    link.move(move());
    link.wave();
    expect(status).toEqual(["connecting", "off"]);
    expect(vi.getTimerCount()).toBe(0);
    link.dispose();
  });
});
