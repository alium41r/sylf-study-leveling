"use client";

/**
 * CustomAudioContext — React Context for Custom Audio Playback
 *
 * Architecture decision: Custom audio uses HTMLAudioElement (not WebAudio API)
 * because users import finite-length songs with seek/loop/time-display needs.
 * The existing AcousticsAudioEngine uses WebAudio BufferSource nodes which
 * don't support efficient seeking and would require decoding entire large files
 * into memory.
 *
 * Custom audio coexists with built-in ambience — it does NOT stop ambient
 * layers or the nature soundscape engine. The existing engine suspends its
 * entire AudioContext on pause; custom audio has its own independent lifecycle.
 *
 * High-frequency playback time is NOT pushed through React context.
 * Components subscribe to time updates via a ref-based callback pattern.
 */

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  useEffect,
  useMemo,
} from "react";
import { usePathname } from "next/navigation";
import type { CustomAudioEntry } from "@/lib/acoustics/custom-audio-store";
import { audioEngine } from "@/lib/acoustics/audio-engine";
import * as clientCache from "@/lib/client-data-cache";

// ─── Types ──────────────────────────────────────────────────────

export interface CustomAudioState {
  /** Currently selected/active track ID */
  activeTrackId: string | null;
  /** Whether custom audio is currently playing */
  isPlaying: boolean;
  /** Duration of current track in seconds */
  duration: number;
  /** Volume 0-100 */
  volume: number;
  /** Whether loop is enabled */
  loop: boolean;
  /** Loading state during import or track switching */
  isLoading: boolean;
  /** Error message if something went wrong */
  error: string | null;
}

export interface CustomAudioContextType extends CustomAudioState {
  /** All imported entries in the library */
  library: CustomAudioEntry[];
  /** Currently active custom audio entry */
  activeEntry: CustomAudioEntry | null;
  /** Set active track ID manually */
  setActiveTrackId: (id: string | null) => void;
  /** Refresh library from IndexedDB */
  refreshLibrary: () => Promise<void>;
  /** Import a file from the user's device */
  importFile: (file: File) => Promise<{ success: boolean; error?: string }>;
  /** Start playing a track by ID */
  playTrack: (id: string) => Promise<void>;
  /** Pause current track */
  pause: () => void;
  /** Resume current track */
  resume: () => void;
  /** Toggle play/pause */
  togglePlay: () => void;
  /** Play next track in custom audio library */
  playNextTrack: () => void;
  /** Play previous track in custom audio library */
  playPreviousTrack: () => void;
  /** Seek to a specific time in seconds */
  seek: (time: number) => void;
  /** Restart current track from beginning */
  restart: () => void;
  /** Set volume (0-100) */
  setVolume: (vol: number) => void;
  /** Toggle mute / restore previous volume */
  toggleMute: () => void;
  /** Toggle loop on/off */
  toggleLoop: () => void;
  /** Rename a library entry */
  renameTrack: (id: string, newTitle: string) => Promise<boolean>;
  /** Remove a track from the library */
  removeTrack: (id: string) => Promise<boolean>;
  /**
   * Subscribe to high-frequency playback time updates.
   * Returns an unsubscribe function. The callback receives currentTime in seconds.
   * This avoids pushing time through React context which would cause app-wide renders.
   */
  subscribeToTime: (callback: (currentTime: number) => void) => () => void;
  /** Get current playback time (imperative, no re-render) */
  getCurrentTime: () => number;
}

export const CustomAudioContext = createContext<CustomAudioContextType | null>(null);

// ─── Provider ───────────────────────────────────────────────────

export function CustomAudioProvider({ children }: { children: React.ReactNode }) {
  const [library, setLibrary] = useState<CustomAudioEntry[]>([]);
  const [state, setState] = useState<CustomAudioState>({
    activeTrackId: null,
    isPlaying: false,
    duration: 0,
    volume: 75,
    loop: false,
    isLoading: false,
    error: null,
  });

  // Refs for the audio element and time subscribers
  const pathname = usePathname();
  const isPublicAuthRoute =
    pathname === "/" || pathname === "/login" || pathname === "/register";
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const activeTrackIdRef = useRef<string | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const timeSubscribersRef = useRef<Set<(time: number) => void>>(new Set());
  const rafRef = useRef<number | null>(null);
  const hasLoadedLibraryRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const playRequestGenRef = useRef<number>(0);

  // Lazily import the store to avoid SSR issues
  const storeRef = useRef<typeof import("@/lib/acoustics/custom-audio-store") | null>(null);

  const getStore = useCallback(async () => {
    if (!storeRef.current) {
      storeRef.current = await import("@/lib/acoustics/custom-audio-store");
    }
    return storeRef.current;
  }, []);

  // ─── Time update loop ───────────────────────────────────────

  const stopTimeUpdates = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startTimeUpdates = useCallback(() => {
    if (rafRef.current !== null) return;
    if (!isPlayingRef.current || timeSubscribersRef.current.size === 0) return;
    if (typeof document !== "undefined" && document.hidden) return;

    const tick = () => {
      rafRef.current = null;
      if (!isPlayingRef.current || timeSubscribersRef.current.size === 0) return;
      if (typeof document !== "undefined" && document.hidden) return;
      const audio = audioRef.current;
      if (audio) {
        const time = audio.currentTime;
        timeSubscribersRef.current.forEach((cb) => cb(time));
      }
      if (
        isPlayingRef.current &&
        timeSubscribersRef.current.size > 0 &&
        (typeof document === "undefined" || !document.hidden)
      ) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  // ─── Library operations ─────────────────────────────────────

  const refreshLibrary = useCallback(async () => {
    hasLoadedLibraryRef.current = true;
    try {
      const store = await getStore();
      const entries = await store.listAudio();
      if (mountedRef.current) {
        setLibrary(entries);
      }
    } catch {
      if (mountedRef.current) {
        setLibrary([]);
      }
    }
  }, [getStore]);

  // ─── Initialize ─────────────────────────────────────────────

  useEffect(() => {
    mountedRef.current = true;
    // Create the shared audio element lazily when provider mounts
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = "auto";
      audioRef.current = audio;
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopTimeUpdates();
      } else if (isPlayingRef.current && timeSubscribersRef.current.size > 0) {
        const audio = audioRef.current;
        if (audio) {
          const time = audio.currentTime;
          timeSubscribersRef.current.forEach((cb) => cb(time));
        }
        startTimeUpdates();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const onPlayIntent = (event: Event) => {
      const source = (event as CustomEvent<{ source?: string }>).detail?.source;
      if (source === "acoustics") {
        playRequestGenRef.current += 1;
        audioRef.current?.pause();
      }
    };
    window.addEventListener("sylf:audio-play-intent", onPlayIntent);

    const subscribers = timeSubscribersRef.current;

    return () => {
      mountedRef.current = false;
      isPlayingRef.current = false;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("sylf:audio-play-intent", onPlayIntent);
      stopTimeUpdates();
      subscribers.clear();
      if (audioRef.current) {
        audioRef.current.onplay = null;
        audioRef.current.onpause = null;
        audioRef.current.onended = null;
        audioRef.current.onloadedmetadata = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current.src = "";
      }
      // Revoke object URLs only if store was actually loaded
      if (storeRef.current) {
        storeRef.current.revokeAllPlaybackUrls();
      }
    };
  }, [startTimeUpdates, stopTimeUpdates]);

  // Skip opening IndexedDB `custom-audio` eagerly on unauthenticated `/` and `/login`.
  // Load lazily when signed in, navigating to an app route, or when user interacts.
  useEffect(() => {
    const ownerId =
      typeof clientCache.getClientCacheOwner === "function"
        ? clientCache.getClientCacheOwner()
        : null;
    if (!hasLoadedLibraryRef.current && (!isPublicAuthRoute || ownerId !== null)) {
      void refreshLibrary();
    }
  }, [isPublicAuthRoute, refreshLibrary]);

  // ─── Audio event handlers ───────────────────────────────────

  const setupAudioListeners = useCallback(
    (audio: HTMLAudioElement) => {
      audio.onplay = () => {
        isPlayingRef.current = true;
        setState((prev) => ({ ...prev, isPlaying: true, error: null }));
        startTimeUpdates();
      };

      audio.onpause = () => {
        isPlayingRef.current = false;
        setState((prev) => ({ ...prev, isPlaying: false }));
        stopTimeUpdates();
      };

      audio.onended = () => {
        isPlayingRef.current = false;
        setState((prev) => ({ ...prev, isPlaying: false }));
        stopTimeUpdates();
        // Notify time subscribers of reset to 0 if not looping
        if (!audio.loop) {
          timeSubscribersRef.current.forEach((cb) => cb(0));
        }
      };

      audio.onloadedmetadata = () => {
        setState((prev) => ({
          ...prev,
          duration: audio.duration || 0,
          isLoading: false,
        }));
      };

      audio.onerror = () => {
        isPlayingRef.current = false;
        setState((prev) => ({
          ...prev,
          isPlaying: false,
          isLoading: false,
          error: "Failed to play this audio file. It may be corrupt or unsupported.",
        }));
        stopTimeUpdates();
      };
    },
    [startTimeUpdates, stopTimeUpdates]
  );

  const importFile = useCallback(
    async (file: File): Promise<{ success: boolean; error?: string }> => {
      setState((prev) => ({ ...prev, isLoading: true, error: null }));
      try {
        const store = await getStore();
        const result = await store.importAudio(file);
        if (result.success) {
          await refreshLibrary();
          setState((prev) => ({
            ...prev,
            isLoading: false,
            activeTrackId: prev.activeTrackId || (result.entry ? result.entry.id : null),
          }));
          return { success: true };
        } else {
          setState((prev) => ({
            ...prev,
            isLoading: false,
            error: result.error || "Import failed.",
          }));
          return { success: false, error: result.error };
        }
      } catch (e: unknown) {
        const msg = (e as { message?: string })?.message || "Import failed.";
        setState((prev) => ({ ...prev, isLoading: false, error: msg }));
        return { success: false, error: msg };
      }
    },
    [getStore, refreshLibrary]
  );

  // ─── Playback controls ─────────────────────────────────────

  const playTrack = useCallback(
    async (id: string) => {
      const audio = audioRef.current;
      if (!audio) return;

      const gen = ++playRequestGenRef.current;

      // Pause built-in soundscape so they don't clash
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("sylf:audio-play-intent", { detail: { source: "custom" } })
        );
      }
      if (audioEngine.getIsPlaying()) {
        audioEngine.pause();
      }

      setState((prev) => ({
        ...prev,
        isLoading: true,
        error: null,
        activeTrackId: id,
      }));

      try {
        const store = await getStore();
        if (!mountedRef.current || gen !== playRequestGenRef.current) return;

        // Revoke previous URL if different track
        const prevTrackId = activeTrackIdRef.current || state.activeTrackId || "";
        if (activeUrlRef.current && prevTrackId && prevTrackId !== id) {
          store.revokePlaybackUrl(prevTrackId);
        }
        activeTrackIdRef.current = id;

        if (!hasLoadedLibraryRef.current) {
          void refreshLibrary();
        }

        const url = await store.getPlaybackUrl(id);
        if (!mountedRef.current || gen !== playRequestGenRef.current) return;
        if (!url) {
          setState((prev) => ({
            ...prev,
            isLoading: false,
            error: "Audio file not found in library.",
          }));
          return;
        }

        activeUrlRef.current = url;
        setupAudioListeners(audio);
        audio.src = url;
        audio.volume = state.volume / 100;
        audio.loop = state.loop;
        await audio.play();
      } catch {
        if (!mountedRef.current || gen !== playRequestGenRef.current) return;
        isPlayingRef.current = false;
        setState((prev) => ({
          ...prev,
          isLoading: false,
          isPlaying: false,
          error: "Failed to start playback.",
        }));
      }
    },
    [getStore, refreshLibrary, setupAudioListeners, state.activeTrackId, state.volume, state.loop]
  );

  const pause = useCallback(() => {
    playRequestGenRef.current += 1;
    audioRef.current?.pause();
  }, []);

  const resume = useCallback(() => {
    const audio = audioRef.current;
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("sylf:audio-play-intent", { detail: { source: "custom" } })
      );
    }
    if (audioEngine.getIsPlaying()) {
      audioEngine.pause();
    }
    if (audio && audio.src) {
      audio.play().catch(() => {});
    } else if (state.activeTrackId) {
      playTrack(state.activeTrackId);
    } else if (library.length > 0) {
      playTrack(library[0].id);
    }
  }, [state.activeTrackId, library, playTrack]);

  const togglePlay = useCallback(() => {
    if (state.isPlaying) {
      pause();
    } else {
      resume();
    }
  }, [state.isPlaying, pause, resume]);

  const playNextTrack = useCallback(() => {
    if (library.length === 0) return;
    const currentIndex = library.findIndex((t) => t.id === state.activeTrackId);
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % library.length : 0;
    playTrack(library[nextIndex].id);
  }, [library, state.activeTrackId, playTrack]);

  const playPreviousTrack = useCallback(() => {
    if (library.length === 0) return;
    const currentIndex = library.findIndex((t) => t.id === state.activeTrackId);
    const prevIndex =
      currentIndex >= 0
        ? (currentIndex - 1 + library.length) % library.length
        : library.length - 1;
    playTrack(library[prevIndex].id);
  }, [library, state.activeTrackId, playTrack]);

  const setActiveTrackId = useCallback((id: string | null) => {
    setState((prev) => ({ ...prev, activeTrackId: id }));
  }, []);

  const seek = useCallback((time: number) => {
    const audio = audioRef.current;
    if (audio && audio.src && isFinite(time)) {
      audio.currentTime = Math.max(0, Math.min(time, audio.duration || 0));
    }
  }, []);

  const restart = useCallback(() => {
    seek(0);
    resume();
  }, [seek, resume]);

  const lastNonZeroVolumeRef = useRef<number>(75);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(100, vol));
    if (clamped > 0) {
      lastNonZeroVolumeRef.current = clamped;
    }
    setState((prev) => ({ ...prev, volume: clamped }));
    if (audioRef.current) {
      audioRef.current.volume = clamped / 100;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setState((prev) => {
      const next = prev.volume > 0 ? 0 : (lastNonZeroVolumeRef.current || 75);
      if (audioRef.current) {
        audioRef.current.volume = next / 100;
      }
      return { ...prev, volume: next };
    });
  }, []);

  const toggleLoop = useCallback(() => {
    setState((prev) => {
      const newLoop = !prev.loop;
      if (audioRef.current) {
        audioRef.current.loop = newLoop;
      }
      return { ...prev, loop: newLoop };
    });
  }, []);

  // ─── Library management ─────────────────────────────────────

  const renameTrack = useCallback(
    async (id: string, newTitle: string): Promise<boolean> => {
      const store = await getStore();
      const ok = await store.renameAudio(id, newTitle);
      if (ok) await refreshLibrary();
      return ok;
    },
    [getStore, refreshLibrary]
  );

  const removeTrack = useCallback(
    async (id: string): Promise<boolean> => {
      const store = await getStore();

      // If removing the currently active track, stop playback
      if (state.activeTrackId === id) {
        playRequestGenRef.current += 1;
        isPlayingRef.current = false;
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.src = "";
        }
        stopTimeUpdates();
        setState((prev) => ({
          ...prev,
          activeTrackId: null,
          isPlaying: false,
          duration: 0,
        }));
      }

      const ok = await store.removeAudio(id);
      if (ok) await refreshLibrary();
      return ok;
    },
    [getStore, refreshLibrary, state.activeTrackId, stopTimeUpdates]
  );

  // ─── Time subscription (no React re-renders) ───────────────

  const subscribeToTime = useCallback(
    (callback: (currentTime: number) => void): (() => void) => {
      timeSubscribersRef.current.add(callback);
      // Start updates if we have subscribers, audio is playing, and tab is visible
      if (isPlayingRef.current) {
        startTimeUpdates();
      }
      return () => {
        timeSubscribersRef.current.delete(callback);
        if (timeSubscribersRef.current.size === 0) {
          stopTimeUpdates();
        }
      };
    },
    [startTimeUpdates, stopTimeUpdates]
  );

  const getCurrentTime = useCallback((): number => {
    return audioRef.current?.currentTime || 0;
  }, []);

  // ─── Render ─────────────────────────────────────────────────

  const activeEntry = useMemo(
    () => library.find((t) => t.id === state.activeTrackId) || null,
    [library, state.activeTrackId]
  );

  const contextValue = useMemo<CustomAudioContextType>(
    () => ({
      ...state,
      library,
      activeEntry,
      setActiveTrackId,
      refreshLibrary,
      importFile,
      playTrack,
      pause,
      resume,
      togglePlay,
      playNextTrack,
      playPreviousTrack,
      seek,
      restart,
      setVolume,
      toggleMute,
      toggleLoop,
      renameTrack,
      removeTrack,
      subscribeToTime,
      getCurrentTime,
    }),
    [
      state,
      library,
      activeEntry,
      setActiveTrackId,
      refreshLibrary,
      importFile,
      playTrack,
      pause,
      resume,
      togglePlay,
      playNextTrack,
      playPreviousTrack,
      seek,
      restart,
      setVolume,
      toggleMute,
      toggleLoop,
      renameTrack,
      removeTrack,
      subscribeToTime,
      getCurrentTime,
    ]
  );

  return (
    <CustomAudioContext.Provider value={contextValue}>
      {children}
    </CustomAudioContext.Provider>
  );
}

// ─── Safe Default Context (for standalone testing / outside provider) ──
const DEFAULT_CUSTOM_AUDIO: CustomAudioContextType = {
  library: [],
  activeTrackId: null,
  activeEntry: null,
  isPlaying: false,
  duration: 0,
  volume: 75,
  loop: false,
  isLoading: false,
  error: null,
  importFile: async () => ({ success: false, error: "CustomAudioProvider not mounted" }),
  playTrack: async () => {},
  pause: () => {},
  resume: () => {},
  togglePlay: () => {},
  setActiveTrackId: () => {},
  playNextTrack: () => {},
  playPreviousTrack: () => {},
  seek: () => {},
  restart: () => {},
  setVolume: () => {},
  toggleMute: () => {},
  toggleLoop: () => {},
  renameTrack: async () => false,
  removeTrack: async () => false,
  refreshLibrary: async () => {},
  subscribeToTime: () => () => {},
  getCurrentTime: () => 0,
};

// ─── Hook ───────────────────────────────────────────────────────

export function useCustomAudio(): CustomAudioContextType {
  const context = useContext(CustomAudioContext);
  return context || DEFAULT_CUSTOM_AUDIO;
}
