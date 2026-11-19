// Sound is owned by the shell, so changing Spaces, closing the dock or opening a second control never creates another player.
// Supports both the single primary track (catalog or local file) and up to MAX_AMBIENT_LAYERS simultaneous layered channels.
import { useSyncExternalStore } from "react";
import { createPlayer } from "./player";
import {
  AMBIENT_BY_ID,
  AMBIENT_MIX_PRESETS,
  MAX_AMBIENT_LAYERS,
  clampAudioVolume,
  type AmbientMixLayer,
} from "./mixer";

export interface AudioTrack { id: string; title: string; url: string; release?: () => void }
export type Playback = "loading" | "playing" | "paused" | "failed";
export interface AmbientLayerState { id: string; title: string; volume: number; status: Playback | "idle" }
export interface AudioState {
  track: AudioTrack | null;
  status: Playback | "idle";
  volume: number;
  layers: AmbientLayerState[];
  masterVolume: number;
  muted: boolean;
  activePresetId: string | null;
}
export interface Player { play(): void; pause(): void; setVolume(volume: number): void; dispose(): void }
export type PlayerFactory = (url: string, report: (status: Playback) => void) => Player | Promise<Player>;

const LOAD_TIMEOUT = 15_000;

export function createAudioEngine(makePlayer: PlayerFactory, resolveAssetUrl: (path: string) => string = (p) => p) {
  let state: AudioState = {
    track: null,
    status: "idle",
    volume: 0.6,
    layers: [],
    masterVolume: 0.85,
    muted: false,
    activePresetId: null,
  };
  let player: Player | null = null;
  let generation = 0;
  let wanted = false;
  let deadline: ReturnType<typeof setTimeout> | undefined;

  interface LayerRuntime {
    id: string;
    title: string;
    url: string;
    volume: number;
    status: Playback | "idle";
    wanted: boolean;
    generation: number;
    player: Player | null;
    deadline: ReturnType<typeof setTimeout> | undefined;
  }
  const layerRuntimes = new Map<string, LayerRuntime>();
  const listeners = new Set<() => void>();

  function syncLayersState(patchPreset?: string | null) {
    const layers: AmbientLayerState[] = [...layerRuntimes.values()].map((item) => ({
      id: item.id,
      title: item.title,
      volume: item.volume,
      status: item.status,
    }));
    state = {
      ...state,
      layers,
      ...(patchPreset !== undefined ? { activePresetId: patchPreset } : {}),
    };
    listeners.forEach((listener) => listener());
  }

  function effectiveVolume(base: number) {
    return state.muted ? 0 : clampAudioVolume(base * state.masterVolume, 0);
  }

  function publish(next: Partial<AudioState>) {
    if (Object.entries(next).every(([key, value]) => state[key as keyof AudioState] === value)) return;
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  }

  function unload() {
    generation += 1;
    wanted = false;
    clearTimeout(deadline);
    const previous = player;
    player = null;
    previous?.dispose();
  }

  function fail() {
    unload();
    publish({ status: "failed" });
  }

  function waitForPlayback() {
    clearTimeout(deadline);
    deadline = setTimeout(fail, LOAD_TIMEOUT);
  }

  function play(track: AudioTrack) {
    if (state.track?.id !== track.id || state.track.url !== track.url) {
      unload();
      state.track?.release?.();
      publish({ track });
    }
    if (wanted && state.status !== "paused") return;

    wanted = true;
    publish({ status: "loading" });
    waitForPlayback();
    const attempt = generation;
    const report = (status: Playback) => {
      if (generation !== attempt) return;
      if (status === "failed") { fail(); return; }
      if (!wanted) return;
      if (status === "loading") {
        if (state.status !== "loading") waitForPlayback();
        publish({ status });
      } else if (status === "playing") {
        clearTimeout(deadline);
        publish({ status });
      } else if (state.status === "playing") {
        clearTimeout(deadline);
        publish({ status });
      }
    };

    const begin = (ready: Player) => {
      if (attempt !== generation || !wanted) { ready.dispose(); return; }
      player = ready;
      try { ready.setVolume(effectiveVolume(state.volume)); ready.play(); }
      catch { fail(); }
    };
    try {
      if (player) begin(player);
      else {
        const created = makePlayer(track.url, report);
        if (created instanceof Promise) void created.then(begin, () => { if (attempt === generation) fail(); });
        else begin(created);
      }
    } catch {
      fail();
    }
  }

  function pause() {
    if (!state.track) return;
    wanted = false;
    clearTimeout(deadline);
    if (!player || state.status === "loading") unload();
    else player.pause();
    publish({ status: "paused" });
  }

  function stopPrimary() {
    unload();
    state.track?.release?.();
    publish({ status: "idle", track: null, volume: 0.6 });
  }

  function unloadLayer(runtime: LayerRuntime) {
    runtime.generation += 1;
    runtime.wanted = false;
    clearTimeout(runtime.deadline);
    const prev = runtime.player;
    runtime.player = null;
    prev?.dispose();
  }

  function startLayer(id: string, volume?: number, presetId: string | null = null): boolean {
    const entry = AMBIENT_BY_ID.get(id);
    if (!entry) return false;
    let runtime = layerRuntimes.get(id);
    if (!runtime) {
      if (layerRuntimes.size >= MAX_AMBIENT_LAYERS) return false;
      runtime = {
        id: entry.id,
        title: entry.title,
        url: resolveAssetUrl(entry.audioPath),
        volume: clampAudioVolume(volume ?? entry.defaultVolume, entry.defaultVolume),
        status: "loading",
        wanted: true,
        generation: 0,
        player: null,
        deadline: undefined,
      };
      layerRuntimes.set(id, runtime);
    } else {
      if (volume !== undefined) runtime.volume = clampAudioVolume(volume, runtime.volume);
      runtime.wanted = true;
      runtime.status = "loading";
    }
    syncLayersState(presetId);

    const activeRuntime = runtime;
    activeRuntime.generation += 1;
    const attempt = activeRuntime.generation;
    clearTimeout(activeRuntime.deadline);
    activeRuntime.deadline = setTimeout(() => {
      if (activeRuntime.generation !== attempt) return;
      unloadLayer(activeRuntime);
      activeRuntime.status = "failed";
      syncLayersState();
    }, LOAD_TIMEOUT);

    const report = (status: Playback) => {
      if (activeRuntime.generation !== attempt) return;
      if (status === "failed") {
        unloadLayer(activeRuntime);
        activeRuntime.status = "failed";
        syncLayersState();
        return;
      }
      if (!activeRuntime.wanted) return;
      if (status === "playing") clearTimeout(activeRuntime.deadline);
      activeRuntime.status = status;
      syncLayersState();
    };

    const begin = (ready: Player) => {
      if (activeRuntime.generation !== attempt || !activeRuntime.wanted) { ready.dispose(); return; }
      activeRuntime.player = ready;
      try { ready.setVolume(effectiveVolume(activeRuntime.volume)); ready.play(); }
      catch {
        unloadLayer(activeRuntime);
        activeRuntime.status = "failed";
        syncLayersState();
      }
    };

    try {
      if (activeRuntime.player) begin(activeRuntime.player);
      else {
        const created = makePlayer(activeRuntime.url, report);
        if (created instanceof Promise) {
          void created.then(begin, () => {
            if (activeRuntime.generation === attempt) {
              unloadLayer(activeRuntime);
              activeRuntime.status = "failed";
              syncLayersState();
            }
          });
        } else {
          begin(created);
        }
      }
    } catch {
      unloadLayer(activeRuntime);
      activeRuntime.status = "failed";
      syncLayersState();
    }
    return true;
  }

  function removeLayer(id: string, presetId: string | null = null): boolean {
    const runtime = layerRuntimes.get(id);
    if (!runtime) return false;
    unloadLayer(runtime);
    layerRuntimes.delete(id);
    syncLayersState(presetId);
    return true;
  }

  function toggleLayer(id: string): boolean {
    if (layerRuntimes.has(id)) return removeLayer(id, null);
    return startLayer(id, undefined, null);
  }

  function setLayerVolume(id: string, volume: number) {
    const runtime = layerRuntimes.get(id);
    if (!runtime) return;
    runtime.volume = clampAudioVolume(volume, runtime.volume);
    runtime.player?.setVolume(effectiveVolume(runtime.volume));
    syncLayersState(null);
  }

  function setMasterVolume(volume: number) {
    const masterVolume = clampAudioVolume(volume, state.masterVolume);
    state = { ...state, masterVolume };
    player?.setVolume(effectiveVolume(state.volume));
    for (const runtime of layerRuntimes.values()) runtime.player?.setVolume(effectiveVolume(runtime.volume));
    listeners.forEach((listener) => listener());
  }

  function setMuted(muted: boolean) {
    if (state.muted === muted) return;
    state = { ...state, muted };
    player?.setVolume(effectiveVolume(state.volume));
    for (const runtime of layerRuntimes.values()) runtime.player?.setVolume(effectiveVolume(runtime.volume));
    listeners.forEach((listener) => listener());
  }

  function stopLayers(presetId: string | null = null) {
    for (const runtime of layerRuntimes.values()) unloadLayer(runtime);
    layerRuntimes.clear();
    syncLayersState(presetId);
  }

  function applyLayers(layers: AmbientMixLayer[], presetId: string | null = null) {
    stopLayers(presetId);
    for (const layer of layers.slice(0, MAX_AMBIENT_LAYERS)) {
      startLayer(layer.id, layer.volume, presetId);
    }
  }

  function applyPreset(presetId: string): boolean {
    const preset = AMBIENT_MIX_PRESETS.find((item) => item.id === presetId);
    if (!preset) return false;
    applyLayers(preset.layers, preset.id);
    return true;
  }

  function stopAll() {
    unload();
    state.track?.release?.();
    for (const runtime of layerRuntimes.values()) unloadLayer(runtime);
    layerRuntimes.clear();
    state = {
      ...state,
      status: "idle",
      track: null,
      volume: 0.6,
      layers: [],
      activePresetId: null,
    };
    listeners.forEach((listener) => listener());
  }

  return {
    state: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    play,
    pause,
    toggle() { if (state.status === "playing" || state.status === "loading") pause(); else if (state.track) play(state.track); },
    stop: stopPrimary,
    stopAll,
    setVolume(volume: number) {
      const next = clampAudioVolume(volume, state.volume);
      player?.setVolume(effectiveVolume(next));
      publish({ volume: next });
    },
    toggleLayer,
    removeLayer: (id: string) => removeLayer(id, null),
    setLayerVolume,
    setMasterVolume,
    setMuted,
    applyPreset,
    applyLayers: (layers: AmbientMixLayer[]) => applyLayers(layers, null),
    stopLayers: () => stopLayers(null),
  };
}

let assetBase = "";
export function setAudioAssetResolver(resolver: (path: string) => string) {
  assetResolver = resolver;
}
let assetResolver = (path: string) => (assetBase ? `${assetBase}${path}` : path);

export const audioEngine = createAudioEngine(createPlayer, (path) => assetResolver(path));
export const useAudio = () => useSyncExternalStore(audioEngine.subscribe, audioEngine.state, audioEngine.state);
export function setAudioAssetOrigin(origin: string) { assetBase = origin; }
