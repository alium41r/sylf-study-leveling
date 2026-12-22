/**
 * The interface's view of the running world. Discrete changes are published at once, continuous ones at most ten times a
 * second, and any part that did not change keeps its reference so selectors stay quiet.
 */
const INTERVAL = 100;

const isPlain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;

/** `next`, reusing every part of `previous` that says the same thing. */
export function share<T>(previous: T, next: T): T {
  if (Object.is(previous, next)) return previous;
  if (Array.isArray(previous) && Array.isArray(next)) {
    const items = next.map((item, i) => share((previous as unknown[])[i], item));
    return items.length === previous.length && items.every((item, i) => item === (previous as unknown[])[i]) ? previous : (items as T);
  }
  if (isPlain(previous) && isPlain(next)) {
    const keys = Object.keys(next);
    const out: Record<string, unknown> = {};
    let same = keys.length === Object.keys(previous).length;
    for (const key of keys) {
      out[key] = share(previous[key], next[key]);
      if (out[key] !== previous[key] || !(key in previous)) same = false;
    }
    return same ? previous : (out as T);
  }
  return next;
}

interface Store<S extends object> {
  get(): S;
  subscribe(listener: () => void): () => void;
  /** Publishes now, if anything differs. */
  set(patch: Partial<S>): void;
  /** For values that move every frame: held until `tick` finds the last publish old enough. */
  drift(patch: Partial<S>): void;
  tick(now: number): void;
  clear(): void;
}

export function createStore<S extends object>(initial: S, clock: () => number = () => performance.now()): Store<S> {
  let state = initial;
  let held: Partial<S> | null = null;
  let last = -Infinity;
  const listeners = new Set<() => void>();

  const publish = (patch: Partial<S>): void => {
    const next = share(state, { ...state, ...patch });
    if (next === state) return;
    state = next;
    last = clock();
    for (const listener of listeners) listener();
  };

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set(patch) {
      // Held values ride along, so an older one can never land on top of this.
      const merged = held ? { ...held, ...patch } : patch;
      held = null;
      publish(merged);
    },
    drift(patch) {
      held = held ? Object.assign(held, patch) : { ...patch };
    },
    tick(now) {
      if (!held || now - last < INTERVAL) return;
      const patch = held;
      held = null;
      publish(patch);
    },
    clear() {
      listeners.clear();
      held = null;
    },
  };
}
