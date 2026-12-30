/**
 * When the island is written: to this device almost at once, to Sylf a little later and never too often, one request at a
 * time. "saved" is only said once the server has confirmed exactly what the person has now.
 */
import type { SaveOutcome } from "../client";
import type { Bag, SaveState, WorldDoc } from "../contracts";

export const SAVE_TIMES = { backup: 400, quiet: 2500, gap: 8000, retry: 2000, retryMax: 60_000 } as const;

export interface SaverOptions {
  revision: number;
  /** Set when both the device and the server changed before this session: nothing is sent until the person chooses. */
  theirs?: { doc: WorldDoc | null; revision: number } | null;
  /** What the server should hold: no draft changes. */
  snapshot(): WorldDoc;
  /** What this device should hold. */
  backup(doc: WorldDoc, revision: number): void;
  send(doc: WorldDoc, revision: number): Promise<SaveOutcome>;
  onState(state: SaveState): void;
  onOverBudget?(missing: Partial<Bag>): void;
  /** Takes what is not owned out of the working copy. False when there was nothing to take out, which stops the retries. */
  onNotOwned?(items: string[]): boolean;
}

export interface Saver {
  readonly state: SaveState;
  readonly revision: number;
  /** The server's copy while there is a conflict. */
  readonly theirs: { doc: WorldDoc | null; revision: number } | null;
  /** True when the server does not yet hold the latest change. */
  readonly pending: boolean;
  readonly busy: boolean;
  dirty(): void;
  /** Writes the device copy now. */
  keep(): void;
  /** Saves now. Resolves when the request has been answered. */
  flush(): Promise<void>;
  /** Settles a conflict by writing over the server's copy. */
  keepMine(): Promise<void>;
  /** Forgets local changes after the server's copy has been taken. */
  reset(revision: number): void;
  dispose(): void;
}

export function createSaver(options: SaverOptions): Saver {
  let revision = options.revision;
  let theirs: Saver["theirs"] = options.theirs ?? null;
  let state: SaveState = theirs ? "conflict" : "saved";
  /** Counts changes; `confirmed` is the count the server holds. */
  let version = theirs ? 1 : 0;
  let confirmed = 0;
  let firstDirty = 0;
  let lastSend = -Infinity;
  let failures = 0;
  let backupTimer: ReturnType<typeof setTimeout> | null = null;
  let sendTimer: ReturnType<typeof setTimeout> | null = null;
  let flight: Promise<void> | null = null;
  let disposed = false;

  const set = (next: SaveState): void => {
    if (next === state) return;
    state = next;
    options.onState(next);
  };

  const keep = (): void => {
    if (backupTimer) clearTimeout(backupTimer);
    backupTimer = null;
    if (version !== confirmed) options.backup(options.snapshot(), revision);
  };

  const cancelSend = (): void => {
    if (sendTimer) clearTimeout(sendTimer);
    sendTimer = null;
  };

  const schedule = (delay: number): void => {
    cancelSend();
    if (disposed) return;
    sendTimer = setTimeout(() => {
      sendTimer = null;
      void send();
    }, Math.max(0, delay));
  };

  const plan = (): void => {
    const now = Date.now();
    schedule(Math.max(Math.min(now + SAVE_TIMES.quiet, firstDirty + SAVE_TIMES.gap), lastSend + SAVE_TIMES.gap) - now);
  };

  const run = async (): Promise<void> => {
    cancelSend();
    const sent = version;
    lastSend = Date.now();
    firstDirty = lastSend;
    set("saving");
    let outcome: SaveOutcome;
    try {
      outcome = await options.send(options.snapshot(), revision);
    } catch {
      outcome = { status: "offline" };
    }
    if (outcome.status === "saved") {
      revision = outcome.revision;
      confirmed = sent;
      failures = 0;
      if (version === confirmed) return set("saved");
      set("unsaved");
      // The answer cleared or rewrote the device copy, so put the newer work back.
      keep();
      return plan();
    }
    keep();
    if (outcome.status === "conflict") {
      theirs = { doc: outcome.doc, revision: outcome.revision };
      return set("conflict");
    }
    if (outcome.status === "not-owned") {
      if (!options.onNotOwned?.(outcome.items)) return set("failed");
      version++;
      set("unsaved");
      keep();
      return plan();
    }
    if (outcome.status === "over-budget") {
      options.onOverBudget?.(outcome.missing);
      return set("failed");
    }
    // Anything else the server refused would be refused again, so it waits for the next change.
    if (outcome.status === "unavailable") return set("failed");
    set("device");
    if (outcome.status === "offline") schedule(Math.min(SAVE_TIMES.retryMax, SAVE_TIMES.retry * 2 ** failures++));
  };

  const send = (): Promise<void> => {
    if (flight) return flight;
    if (disposed || theirs || version === confirmed) return Promise.resolve();
    flight = run().finally(() => {
      flight = null;
    });
    return flight;
  };

  return {
    get state() {
      return state;
    },
    get revision() {
      return revision;
    },
    get theirs() {
      return theirs;
    },
    get pending() {
      return version !== confirmed;
    },
    get busy() {
      return flight !== null;
    },
    dirty() {
      if (disposed) return;
      if (version === confirmed) firstDirty = Date.now();
      version++;
      backupTimer ??= setTimeout(keep, SAVE_TIMES.backup);
      if (theirs) return;
      if (!flight) {
        set("unsaved");
        plan();
      }
    },
    keep,
    async flush() {
      keep();
      // A request already out carries older work, so send again once it has answered.
      if (flight) await flight;
      await send();
    },
    async keepMine() {
      if (!theirs) return;
      revision = theirs.revision;
      theirs = null;
      if (version === confirmed) version++;
      set("unsaved");
      await send();
    },
    reset(next) {
      cancelSend();
      if (backupTimer) clearTimeout(backupTimer);
      backupTimer = null;
      revision = next;
      theirs = null;
      confirmed = version;
      failures = 0;
      set("saved");
    },
    dispose() {
      disposed = true;
      cancelSend();
      if (backupTimer) clearTimeout(backupTimer);
      backupTimer = null;
    },
  };
}
