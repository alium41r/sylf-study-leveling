import { Platform } from "react-native";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  audioCtx ??= new Ctor();
  if (audioCtx.state === "suspended") void audioCtx.resume().catch(() => undefined);
  return audioCtx;
}

export function primePhaseChime(): void {
  getAudioContext();
}

export function playPhaseChime(kind: "break" | "focus" | "done"): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const notes = kind === "done" ? [523.25, 659.25, 783.99] : kind === "break" ? [587.33, 440] : [440, 587.33];
  const base = ctx.currentTime;
  notes.forEach((freq, index) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, base + index * 0.14);
    gain.gain.setValueAtTime(0.0001, base + index * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.08, base + index * 0.14 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, base + index * 0.14 + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(base + index * 0.14);
    osc.stop(base + index * 0.14 + 0.6);
  });
}
