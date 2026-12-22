/**
 * Islands on request: from the worker when there is one, otherwise made here, one island to a task with their meshing left
 * to the frame budget.
 */
import type { IslandId } from "../contracts";
import { generateIsland, type MadeIsland } from "./islands";

/** A worker that has said nothing for this long is taken to be broken. */
const PATIENCE_MS = 12_000;

type Reply = (MadeIsland & { id: IslandId; started?: false }) | { id: IslandId; started: true };
interface Waiting { resolve(made: MadeIsland): void; reject(error: unknown): void }

export function createIslandLoader() {
  let worker: Worker | null = null;
  const waiting = new Map<IslandId, Waiting>();
  const asked = new Map<IslandId, Promise<MadeIsland>>();
  let patience: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const here = (id: IslandId, { resolve, reject }: Waiting): void => {
    setTimeout(() => {
      if (closed) return;
      try {
        resolve({ build: generateIsland(id), meshes: null });
      } catch (error) {
        reject(error);
      }
    }, 0);
  };

  const stop = (): void => {
    if (patience) clearTimeout(patience);
    patience = null;
    worker?.terminate();
    worker = null;
  };
  /** Everything still owed is made on this thread instead. */
  const giveUp = (): void => {
    stop();
    for (const [id, owed] of waiting) here(id, owed);
    waiting.clear();
  };
  const watch = (): void => {
    if (patience) clearTimeout(patience);
    patience = waiting.size ? setTimeout(giveUp, PATIENCE_MS) : null;
  };

  try {
    worker = new Worker(new URL("./islands.worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", (event: MessageEvent<Reply>) => {
      const reply = event.data;
      if (!reply.started) {
        waiting.get(reply.id)?.resolve(reply);
        waiting.delete(reply.id);
      }
      watch();
    });
    worker.addEventListener("error", giveUp);
    worker.addEventListener("messageerror", giveUp);
  } catch {
    worker = null;
  }

  return {
    /** The same promise however often an island is asked for, until it fails. */
    load(id: IslandId): Promise<MadeIsland> {
      const known = asked.get(id);
      if (known) return known;
      const made = new Promise<MadeIsland>((resolve, reject) => {
        const owed = { resolve, reject };
        if (!worker) return here(id, owed);
        waiting.set(id, owed);
        worker.postMessage(id);
        watch();
      });
      asked.set(id, made);
      made.catch(() => asked.delete(id));
      return made;
    },
    dispose(): void {
      closed = true;
      waiting.clear();
      stop();
    },
  };
}
