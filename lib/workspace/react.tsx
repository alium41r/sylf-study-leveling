"use client";

// Client wiring for the web Workspace engine. The snapshot store reads localStorage, so the models are created once, on the client,
// after mount. Until then `useWorkspaceReady()` is false and the page shows its loading skeleton, which keeps server and first
// client render identical (no hydration mismatch).
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { createWorkspaceModel, type WorkspaceModel } from "./model";
import { createSylvieCanvasModel, type SylvieCanvasModel } from "./sylvie-canvas";
import { bindFlushOnHide, createSnapshotStore } from "./store";
import { INITIAL_WORKSPACE, type WorkspaceState } from "./windows";

interface Engine { workspace: WorkspaceModel; sylvie: SylvieCanvasModel }

const EngineContext = createContext<{ engine: Engine | null }>({ engine: null });

// One engine per page load, shared across provider remounts so state never forks.
let shared: Engine | null = null;
function ensureEngine(): Engine | null {
  if (typeof window === "undefined") return null;
  if (!shared) {
    let storage: Storage | undefined;
    try { storage = window.localStorage; } catch { storage = undefined; }
    const store = createSnapshotStore(storage);
    shared = { workspace: createWorkspaceModel(store), sylvie: createSylvieCanvasModel(store) };
    const { workspace } = shared;
    bindFlushOnHide({ flush: () => { workspace.flush(); store.flush(); } });
  }
  return shared;
}

const noopSubscribe = () => () => {};
const serverEngine = (): Engine | null => null;

export function WorkspaceEngineProvider({ children }: { children: ReactNode }) {
  // The server snapshot is null, so hydration matches; the client then switches to the real engine.
  const engine = useSyncExternalStore(noopSubscribe, ensureEngine, serverEngine);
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
