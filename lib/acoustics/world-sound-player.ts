/**
 * Plays one World soundscape at a time, outside React so it carries on when the sound tool is closed. It steps aside when
 * another of Sylf's players starts, and stops on sign out.
 */
import { buildScene, type WorldSoundId } from "./world-sounds";
import { onClientCacheClear } from "@/lib/client-data-cache";

export const PREVIEW_SECONDS = 15;
const AHEAD_SECONDS = 2.5;
const EVERY_MS = 400;
const FADE_IN = 1.5;
const FADE_OUT = 0.5;

export interface WorldSoundState {
  id: WorldSoundId | null;
  playing: boolean;
  /** Playing as a short try by someone who does not own the sounds. */
  preview: boolean;
  volume: number;
  /** Sounds already tried. */
  tried: readonly WorldSoundId[];
}

let state: WorldSoundState = { id: null, playing: false, preview: false, volume: 70, tried: [] };
const listeners = new Set<() => void>();
const publish = (next: Partial<WorldSoundState>) => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

let running: { context: AudioContext; master: GainNode; timer: ReturnType<typeof setInterval>; end?: ReturnType<typeof setTimeout> } | null = null;
let bound = false;

/** Loudness follows the square of the slider, so the lower half is usable. */
const level = (volume: number) => (volume / 100) ** 2 * 0.9;

function close() {
  if (!running) return;
  const { context, master, timer, end } = running;
  running = null;
  clearInterval(timer);
  clearTimeout(end);
  try {
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + FADE_OUT);
  } catch {
    // The context is already gone.
  }
  setTimeout(() => void context.close().catch(() => {}), FADE_OUT * 1000 + 50);
}

function bind() {
  if (bound || typeof window === "undefined") return;
  bound = true;
  window.addEventListener("sylf:audio-play-intent", () => worldSoundPlayer.stop());
  onClientCacheClear(() => {
    worldSoundPlayer.stop();
    publish({ id: null, tried: [] });
  });
}

export const worldSoundPlayer = {
  getState: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** False when this browser cannot make the sound. */
  play(id: WorldSoundId, preview = false): boolean {
    bind();
    close();
    try {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const context = new Context();
      void context.resume?.()?.catch?.(() => {});
      const master = context.createGain();
      const soften = context.createBiquadFilter();
      soften.type = "lowpass";
      soften.frequency.value = 9000;
      const limit = context.createDynamicsCompressor();
      limit.threshold.value = -14;
      limit.ratio.value = 3;
      master.connect(soften);
      soften.connect(limit);
      limit.connect(context.destination);
      const scene = buildScene(context, master, id);
      const now = context.currentTime;
      master.gain.setValueAtTime(0, now);
      master.gain.linearRampToValueAtTime(level(state.volume), now + FADE_IN);
      // A try is faded out on the audio clock too, so a throttled tab cannot stretch it.
      if (preview) {
        master.gain.setValueAtTime(level(state.volume), now + PREVIEW_SECONDS - 2);
        master.gain.linearRampToValueAtTime(0, now + PREVIEW_SECONDS);
      }
      scene.schedule(now + AHEAD_SECONDS);
      running = {
        context,
        master,
        timer: setInterval(() => scene.schedule(context.currentTime + AHEAD_SECONDS), EVERY_MS),
        end: preview ? setTimeout(() => worldSoundPlayer.stop(), PREVIEW_SECONDS * 1000) : undefined,
      };
      publish({ id, playing: true, preview, tried: preview && !state.tried.includes(id) ? [...state.tried, id] : state.tried });
      return true;
    } catch {
      close();
      publish({ playing: false, preview: false });
      return false;
    }
  },
  stop() {
    if (!running && !state.playing) return;
    close();
    publish({ playing: false, preview: false });
  },
  setVolume(volume: number) {
    publish({ volume });
    if (running && !state.preview) running.master.gain.setTargetAtTime(level(volume), running.context.currentTime, 0.05);
  },
};
