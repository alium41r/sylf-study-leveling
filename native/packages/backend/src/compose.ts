// Everything joined, once, outside React. With no gateway this is a client that sends nothing: an app built without a backend makes no
// request, starts nothing and stays exactly what it was. With one, nothing happens until `start`, which only reads the device.
import { createAuthModel, type AuthModel } from "./auth-model";
import { createBackendClient, type BackendClient } from "./client";
import { createConnectivity, type Connectivity } from "./connectivity";
import type { AuthGateway } from "./gateway";
import { createJournalStorage, type PreferenceStore } from "./journal-storage";
import { createMutationQueue, type MutationQueue, type MutationQueuePort } from "./mutation-queue";
import { createPerfCollector, type PerfCollector } from "./perf";
import { createPresence } from "./presence";
import { createResourceStore, type ResourceCachePort, type ResourceStore } from "./resources";
import { createReads, type Reads } from "./reads";
import { createTimerDelivery, type TimerDelivery } from "./timer-delivery";

export interface BackendCachePort extends ResourceCachePort {
  enqueueMutation?: MutationQueuePort["enqueueMutation"];
  listMutations?: MutationQueuePort["listMutations"];
  updateMutation?: MutationQueuePort["updateMutation"];
  removeMutation?: MutationQueuePort["removeMutation"];
  clearMutationsByOwner?: MutationQueuePort["clearMutationsByOwner"];
}

export interface Backend {
  client: BackendClient;
  connectivity: Connectivity;
  resources: ResourceStore;
  auth: AuthModel;
  timer: TimerDelivery;
  /** Durable offline mutation queue for allowlisted user-owned edits only. */
  mutations: MutationQueue;
  /** Every typed read and write a screen uses, so screens never touch a path or a schema. */
  reads: Reads;
  /** Opt-in, PII-free request and resource timing collector (off by default). */
  perf: PerfCollector;
  /** Reads the device for a session and pre-hydrates hot cached resources. Safe to call once after the first frame. */
  start(): Promise<void>;
  /** The app came back to the front. */
  wake(): void;
  /** The app went behind something. Nothing runs from here until `wake`. */
  sleep(): void;
  /** An account was deleted: what this device kept of its unsent timer journal and local cache goes with it. */
  forgetOwner(ownerId: number): void;
  /** Clears persisted read cache cleanly without touching Notes or Timer Journal. */
  resetLocalCache(): Promise<void>;
  /** A deep link arrived. True when it belonged to a sign-in. */
  receiveLink(url: string): boolean;
}

export interface CreateBackendOptions {
  gateway: AuthGateway | null;
  preferences: PreferenceStore;
  cache?: BackendCachePort | null;
  hydrateKeys?: readonly string[];
  schemaVersion?: number;
  assetUrl?: (path: string) => string;
  perf?: PerfCollector;
}

const HYDRATE_TIMEOUT_MS = 300;

function toMutationQueuePort(cache: BackendCachePort | null): MutationQueuePort | null {
  if (
    cache &&
    typeof cache.enqueueMutation === "function" &&
    typeof cache.listMutations === "function" &&
    typeof cache.updateMutation === "function" &&
    typeof cache.removeMutation === "function" &&
    typeof cache.clearMutationsByOwner === "function"
  ) {
    return cache as MutationQueuePort;
  }
  return null;
}

export function createBackend({
  gateway,
  preferences,
  cache = null,
  hydrateKeys = [],
  schemaVersion,
  assetUrl,
  perf,
}: CreateBackendOptions): Backend {
  const perfCollector = perf ?? createPerfCollector();
  const connectivity = createConnectivity(() => gateway?.ping() ?? Promise.resolve(false));
  let authRef: AuthModel | null = null;
  const resources = createResourceStore({
    connectivity,
    perf: perfCollector,
    cache,
    getOwnerId: () => authRef?.getSnapshot().userId ?? null,
    schemaVersion,
  });
  const hydrateForOwner = (userId: number): Promise<void> => {
    if (!cache || hydrateKeys.length === 0) return Promise.resolve();
    const work = resources.hydrate(userId, hydrateKeys).then(() => undefined, () => undefined);
    // Bound cold-launch wait so a pathological storage lock never delays boot while still warming normal reads in ~2-5 ms.
    return Promise.race([
      work,
      new Promise<void>((resolve) => {
        setTimeout(resolve, HYDRATE_TIMEOUT_MS);
      }),
    ]);
  };

  const auth = createAuthModel(gateway, resources, {
    beforeRestoreCommit: (userId) => hydrateForOwner(userId),
  });
  authRef = auth;
  const client = createBackendClient({
    transport: gateway?.transport ?? null,
    connectivity,
    assetUrl,
    onSignedOut: () => auth.sessionEnded(),
    perf: perfCollector,
  });
  const journal = createJournalStorage(preferences);
  const timer = createTimerDelivery({ auth, client, storage: journal, connectivity });
  const reads = createReads(client);
  const mutations = createMutationQueue({
    auth,
    reads,
    resources,
    connectivity,
    storage: toMutationQueuePort(cache),
  });
  const presence = createPresence(() => reads.heartbeat());
  let owner = auth.getSnapshot().userId;

  auth.subscribe(() => {
    const snapshot = auth.getSnapshot();
    if (snapshot.userId !== owner) {
      const previousOwner = owner;
      client.reset();
      if (previousOwner !== null) {
        void cache?.deleteByOwner(previousOwner).catch(() => undefined);
      }
      owner = snapshot.userId;
      if (owner !== null && previousOwner !== null && cache && hydrateKeys.length > 0) {
        void resources.hydrate(owner, hydrateKeys);
      }
    }
    presence.update(snapshot.status === "signed-in");
  });

  return {
    client,
    connectivity,
    resources,
    auth,
    timer,
    mutations,
    reads,
    perf: perfCollector,
    start: () => auth.restore(),
    wake() {
      resources.wake();
      timer.wake();
      mutations.wake();
      presence.setForeground(true);
    },
    sleep() {
      presence.setForeground(false);
    },
    forgetOwner(ownerId) {
      const prefix = `sylf_timer_journal_v1:${ownerId}:`;
      for (let index = journal.length - 1; index >= 0; index--) {
        const name = journal.key(index);
        if (name?.startsWith(prefix)) journal.removeItem(name);
      }
      void cache?.deleteByOwner(ownerId).catch(() => undefined);
      void mutations.forgetOwner(ownerId).catch(() => undefined);
      void cache?.clearMutationsByOwner?.(ownerId).catch(() => undefined);
    },
    resetLocalCache: () => resources.resetLocalCache(),
    receiveLink: (url) => gateway?.receiveLink?.(url) ?? false,
  };
}
