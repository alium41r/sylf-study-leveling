/**
 * The live half of friends in the world: one private Realtime channel per person (see the migration for who may do what).
 * A person speaks only on their own channel and listens on their friends'. Every message is billed, so this sends little:
 * state when it changes, movement only while somebody is there to see it.
 */
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { readMove, readState } from "./protocol";
import type { Companion, CompanyMove, CompanyState, CompanyStatus, CompanyStudy } from "./types";

export interface CompanyLinkOptions {
  me: { id: number; share: { online: boolean; session: boolean } };
  friends: readonly { id: number; name: string }[];
  connect(): Promise<SupabaseClient | null>;
  on: {
    company(list: Companion[]): void;
    move(id: number, move: CompanyMove): void;
    wave(id: number): void;
    status(status: CompanyStatus): void;
  };
}

export interface CompanyLink {
  state(next: CompanyState): void;
  move(next: CompanyMove): void;
  wave(): void;
  dispose(): void;
}

const TRACK_GAP = 1000;
const MOVE_GAP = 125;
const WAVE_GAP = 1000;
/** Ten channels a second. */
const JOIN_GAP = 100;
const RETRY_GAP = 5000;
const RETRIES = 3;

/** What a channel being left will finish with. A new link must wait for it, or `channel()` hands back the old one. */
const leaving = new WeakMap<SupabaseClient, Map<string, Promise<unknown>>>();

interface Friend {
  companion: Companion;
  /** The sender's own clock for the position held. */
  stamp: number;
}

const turn = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Whether there is anything a friend would see. */
function moved(a: CompanyMove, b: CompanyMove): boolean {
  return (
    Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 0.02 ||
    turn(a.yaw, b.yaw) > 0.03 ||
    Math.abs(a.speed - b.speed) > 0.2 ||
    (a.speed === 0) !== (b.speed === 0) ||
    a.grounded !== b.grounded ||
    a.gliding !== b.gliding
  );
}

/** A running clock is the same clock while it would still show the same time, however often it is restated. */
function sameStudy(a: CompanyStudy | null, b: CompanyStudy | null): boolean {
  if (!a || !b) return a === b;
  if (a.phase !== b.phase || a.paused !== b.paused) return false;
  if (a.paused || a.phase !== "focus") return Math.abs(a.seconds - b.seconds) < 1;
  return Math.abs(a.at - a.seconds * 1000 - (b.at - b.seconds * 1000)) < 2000;
}

const sameState = (a: CompanyState, b: CompanyState): boolean =>
  a.island === b.island &&
  !moved(a.move, b.move) &&
  sameStudy(a.study, b.study) &&
  JSON.stringify([a.seat, a.look, a.wear]) === JSON.stringify([b.seat, b.look, b.wear]);

/** The server's refusal of a join, as opposed to a lost connection or a passing fault, which mend themselves. */
function refused(error: unknown): boolean {
  const cause = (error as { cause?: { reason?: unknown; code?: unknown } } | undefined)?.cause;
  return typeof cause?.code !== "number" && typeof cause?.reason === "string" && /permission|unauthori[sz]ed/i.test(cause.reason);
}

const stampOf = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

export function createCompanyLink({ me, friends, connect, on }: CompanyLinkOptions): CompanyLink {
  let sb: SupabaseClient | null = null;
  let disposed = false;
  let status: CompanyStatus | null = null;
  const channels = new Map<number, RealtimeChannel>();
  /** Who is subscribed right now. My own id is in it once my channel can be spoken on. */
  const live = new Set<number>();
  const retries = new Map<number, number>();
  const here = new Map<number, Friend>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const queue: number[] = [];
  let joining = false;

  /** The newest state asked for, when it was taken, and the one friends already have. */
  let wanted: { state: CompanyState; taken: number } | null = null;
  let tracked: CompanyState | null = null;
  let trackedAt = -Infinity;
  let trackTimer: ReturnType<typeof setTimeout> | null = null;
  let pending: CompanyMove | null = null;
  let sent: CompanyMove | null = null;
  let sentAt = -Infinity;
  let moveTimer: ReturnType<typeof setTimeout> | null = null;
  let wavedAt = -Infinity;

  const later = (work: () => void, delay: number): ReturnType<typeof setTimeout> => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      work();
    }, delay);
    timers.add(timer);
    return timer;
  };

  const say = (next: CompanyStatus): void => {
    if (next === status) return;
    status = next;
    on.status(next);
  };

  const announce = (): void => on.company([...here.values()].map((friend) => friend.companion));
  const forget = (id: number): void => {
    if (here.delete(id)) announce();
  };

  /** My own channel, once it can be spoken on. */
  const voice = (): RealtimeChannel | null => (live.has(me.id) ? (channels.get(me.id) ?? null) : null);

  const flushTrack = (): void => {
    const channel = voice();
    if (!channel || !wanted || trackTimer) return;
    if (tracked && sameState(tracked, wanted.state)) return;
    const wait = trackedAt + TRACK_GAP - Date.now();
    if (wait > 0) {
      trackTimer = later(() => {
        trackTimer = null;
        flushTrack();
      }, wait);
      return;
    }
    tracked = wanted.state;
    trackedAt = Date.now();
    void channel.track({ ...wanted.state, tracked: wanted.taken });
  };

  const broadcast = (event: "move" | "wave", payload: object): void => {
    void voice()?.send({ type: "broadcast", event, payload });
  };

  const flushMove = (): void => {
    // With nobody to see it, nothing is sent and nothing is remembered as sent.
    if (!pending || moveTimer || !voice() || here.size === 0) return;
    if (sent && !moved(sent, pending)) return;
    const wait = sentAt + MOVE_GAP - Date.now();
    if (wait > 0) {
      // Comes back for the latest one, so the move that ends a walk is never lost.
      moveTimer = later(() => {
        moveTimer = null;
        flushMove();
      }, wait);
      return;
    }
    sent = pending;
    sentAt = Date.now();
    broadcast("move", { ...pending, sent: sentAt });
  };

  const sync = (id: number, name: string, channel: RealtimeChannel): void => {
    // Only the owner can track here, whatever keys or ids the entries claim.
    const metas = Object.values(channel.presenceState<Record<string, unknown>>()).flat();
    // Latest first, so two devices show as the one most recently used.
    metas.reverse().sort((a, b) => stampOf(b.tracked) - stampOf(a.tracked));
    let state: CompanyState | null = null;
    let stamp = 0;
    for (const meta of metas) {
      state = readState(meta);
      if (state) {
        stamp = stampOf(meta.tracked);
        break;
      }
    }
    if (!state) return forget(id);
    const before = here.get(id);
    if (before && before.stamp > stamp) {
      state = { ...state, move: before.companion.state.move };
      stamp = before.stamp;
    }
    here.set(id, { companion: { id, name, state }, stamp });
    if (!before || JSON.stringify(before.companion.state) !== JSON.stringify(state)) announce();
    if (!before) flushMove();
  };

  const listen = (id: number, name: string, channel: RealtimeChannel): void => {
    channel
      .on("presence", { event: "sync" }, () => {
        if (channels.get(id) === channel) sync(id, name, channel);
      })
      .on("broadcast", { event: "move" }, ({ payload }) => {
        const friend = here.get(id);
        const move = readMove(payload);
        if (channels.get(id) !== channel || !friend || !move) return;
        const stamp = stampOf((payload as { sent?: unknown }).sent);
        if (stamp < friend.stamp) return;
        here.set(id, { companion: { ...friend.companion, state: { ...friend.companion.state, move } }, stamp });
        on.move(id, move);
      })
      .on("broadcast", { event: "wave" }, () => {
        if (channels.get(id) === channel && here.has(id)) on.wave(id);
      });
  };

  const remove = (id: number): void => {
    const channel = channels.get(id);
    if (!channel || !sb) return;
    channels.delete(id);
    live.delete(id);
    const topic = `world:${id}`;
    const map = leaving.get(sb) ?? new Map<string, Promise<unknown>>();
    leaving.set(sb, map);
    map.set(topic, sb.removeChannel(channel).catch(() => undefined));
  };

  const changed = (id: number, result: string, error?: Error): void => {
    if (result === "SUBSCRIBED") {
      live.add(id);
      retries.delete(id);
      say("connected");
      if (id === me.id) {
        // A new join has no presence yet, whatever was tracked before.
        tracked = null;
        sent = null;
        flushTrack();
        flushMove();
      }
      return;
    }
    live.delete(id);
    forget(id);
    if (refused(error)) {
      // No longer friends, or they have gone private.
      remove(id);
      if (channels.size === 0 && queue.length === 0) say("off");
      return;
    }
    if (status === "connected" && live.size === 0) say("reconnecting");
    // Supabase rejoins after a fault, but not after the server has closed a channel.
    if (result === "CLOSED") {
      const tries = retries.get(id) ?? 0;
      remove(id);
      if (tries >= RETRIES) return;
      retries.set(id, tries + 1);
      later(() => enqueue(id), RETRY_GAP * (tries + 1));
    }
  };

  const open = async (id: number): Promise<void> => {
    const client = sb;
    if (!client) return;
    await leaving.get(client)?.get(`world:${id}`);
    if (disposed || channels.has(id)) return;
    const mine = id === me.id;
    const channel = client.channel(`world:${id}`, {
      config: { private: true, presence: { key: mine ? String(id) : "" }, broadcast: { self: false } },
    });
    channels.set(id, channel);
    const friend = mine ? undefined : friends.find((entry) => entry.id === id);
    if (friend) listen(id, friend.name, channel);
    channel.subscribe((result, error) => {
      // A channel that has been dropped says nothing more that matters.
      if (!disposed && channels.get(id) === channel) changed(id, result, error);
    });
  };

  const drain = (): void => {
    const id = queue.shift();
    joining = id !== undefined;
    if (id === undefined) return;
    void open(id);
    later(drain, JOIN_GAP);
  };
  function enqueue(id: number): void {
    queue.push(id);
    if (!joining) drain();
  }

  say("connecting");
  void connect()
    .catch(() => null)
    .then((client) => {
      if (disposed) return;
      if (!client) return say("off");
      sb = client;
      if (me.share.online) enqueue(me.id);
      for (const friend of friends) if (friend.id !== me.id) enqueue(friend.id);
      if (!me.share.online && friends.length === 0) say("connected");
    });

  return {
    state(next) {
      if (disposed) return;
      wanted = { state: me.share.session ? next : { ...next, study: null }, taken: Date.now() };
      flushTrack();
    },
    move(next) {
      if (disposed) return;
      pending = next;
      flushMove();
    },
    wave() {
      if (disposed || here.size === 0 || Date.now() - wavedAt < WAVE_GAP) return;
      wavedAt = Date.now();
      broadcast("wave", {});
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      queue.length = 0;
      // Leaving a channel also takes the presence in it away.
      for (const id of [...channels.keys()]) remove(id);
      here.clear();
    },
  };
}
