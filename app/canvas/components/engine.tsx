"use client";

// Client wiring for the web Workspace engine. The snapshot store reads localStorage, so the models are created once, on the client,
// after mount. Until then `useWorkspaceReady()` is false and the page shows its loading skeleton, which keeps server and first
// client render identical (no hydration mismatch).
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { setConsentOwner } from "./sylvie/consent";
import { useOptionalUser } from "@/app/components/AuthProvider";
import { onClientCacheClear } from "@/lib/client-data-cache";
import { createWorkspaceModel, type WorkspaceModel } from "@/lib/workspace/model";
import { createSylvieCanvasModel, type SylvieCanvasModel } from "@/lib/workspace/sylvie-canvas";
import { bindFlushOnHide, createSnapshotStore, workspaceStorageKey, type SnapshotStore } from "@/lib/workspace/store";
import { INITIAL_WORKSPACE, type WorkspaceState } from "@/lib/workspace/windows";

interface Engine { workspace: WorkspaceModel; sylvie: SylvieCanvasModel }
interface Live { userId: string; engine: Engine; store: SnapshotStore; unbind: () => void }

const EngineContext = createContext<{ engine: Engine | null }>({ engine: null });

// One engine per signed-in user, shared across provider remounts so state never forks. Layout is stored per user, so the engine
// cannot exist until the user id is known, and it is rebuilt when the user changes.
let live: Live | null = null;
// After a logout clear the old user's engine must not come back (it would write their layout again) until the user is seen to change.
let suppressed: string | null = null;
const engineListeners = new Set<() => void>();
const notifyEngine = () => engineListeners.forEach((listener) => listener());

function disposeLive(flush: boolean) {
  if (!live) return;
  const old = live;
  live = null;
  if (flush) { old.engine.workspace.flush(); old.store.flush(); }
  old.unbind();
  old.store.dispose?.();
  setConsentOwner(null);
}

function ensureEngine(userId: string | null): Engine | null {
  if (typeof window === "undefined") return null;
  if (userId === null) { suppressed = null; disposeLive(true); return null; }
  if (suppressed === userId) return null;
  if (live && live.userId !== userId) disposeLive(true);
  if (!live) {
    let storage: Storage | undefined;
    try { storage = window.localStorage; } catch { storage = undefined; }
    const store = createSnapshotStore(storage, { key: workspaceStorageKey(userId) });
    const engine = { workspace: createWorkspaceModel(store), sylvie: createSylvieCanvasModel(store) };
    const unbind = bindFlushOnHide({ flush: () => { engine.workspace.flush(); store.flush(); } });
    setConsentOwner(userId);
    live = { userId, engine, store, unbind };
  }
  return live.engine;
}

/** Throws away the saved layout for this user and the in-memory engine, so a bad state cannot be written back. The next mount starts fresh. */
export function resetWorkspaceEngine(fallbackUserId?: string | number | null): void {
  const ids = new Set<string>();
  if (live) ids.add(live.userId);
  if (fallbackUserId !== null && fallbackUserId !== undefined) ids.add(String(fallbackUserId));
  disposeLive(false);
  try {
    for (const id of ids) window.localStorage.removeItem(workspaceStorageKey(id));
    if (ids.size === 0) window.localStorage.removeItem(workspaceStorageKey(null));
  } catch { /* storage unavailable */ }
  notifyEngine();
}

// Logout / session end: drop the engine without writing, and keep it dropped for that user.
if (typeof window !== "undefined") {
  onClientCacheClear(() => {
    suppressed = live?.userId ?? null;
    disposeLive(false);
    notifyEngine();
  });
}

const noopSubscribe = () => () => {};
const subscribeEngine = (listener: () => void) => { engineListeners.add(listener); return () => { engineListeners.delete(listener); }; };
const serverEngine = (): Engine | null => null;

export function WorkspaceEngineProvider({ children }: { children: ReactNode }) {
  const user = useOptionalUser();
  const userId = user ? String(user.id) : null;
  const getEngine = useCallback(() => ensureEngine(userId), [userId]);
  // The server snapshot is null, so hydration matches; the client then switches to the real engine once the user is known.
  const engine = useSyncExternalStore(subscribeEngine, getEngine, serverEngine);
  const value = useMemo(() => ({ engine }), [engine]);
  return <EngineContext.Provider value={value}>{children}</EngineContext.Provider>;
}

export function useWorkspaceReady(): boolean {
  return useContext(EngineContext).engine !== null;
}

export function useWorkspaceModel(): WorkspaceModel {
  const { engine } = useContext(EngineContext);
  if (!engine) throw new Error("useWorkspaceModel needs a ready WorkspaceEngineProvider; gate on useWorkspaceReady().");
  return engine.workspace;
}

export function useSylvieCanvasModel(): SylvieCanvasModel {
  const { engine } = useContext(EngineContext);
  if (!engine) throw new Error("useSylvieCanvasModel needs a ready WorkspaceEngineProvider; gate on useWorkspaceReady().");
  return engine.sylvie;
}

const initialWorkspace = () => INITIAL_WORKSPACE;

/** The workspace state; INITIAL_WORKSPACE until the engine is ready, so it is safe to call before `useWorkspaceReady()`. */
export function useWorkspaceState(): WorkspaceState {
  const { engine } = useContext(EngineContext);
  const model = engine?.workspace;
  return useSyncExternalStore(model ? model.subscribe : noopSubscribe, model ? model.state : initialWorkspace, initialWorkspace);
}
