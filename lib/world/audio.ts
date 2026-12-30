/**
 * Sylf World's sound, synthesised with the Web Audio API: no files and no network. It stays silent until a user gesture
 * calls unlock(), and it stays silent for good where Web Audio is missing or fails.
 */

export type WorldSound =
  | "step-grass" | "step-stone" | "step-wood" | "jump" | "land" | "glide-open" | "place" | "remove" | "paint" | "rotate"
  | "invalid" | "step-complete" | "echo" | "ui" | "dragon" | "column" | "splash"
  | "page" | "appear" | "lamp" | "buy" | "chapter";

export interface AmbienceFrame {
  /** 0 by day, 1 at full night. */
  night: number;
  rain: number;
  wind: number;
  /** The dark chapter: a low wind and no birds. */
  hush?: boolean;
  /** Metres to the nearest falling water. Silent past 28 m. */
  waterDistance: number;
  gliding: boolean;
  indoors: boolean;
  dt: number;
}

export interface WorldAudio {
  /** Creates or resumes the context. Call it from a user gesture. */
  unlock(): void;
  setVolume(volume: number, muted: boolean): void;
  update(frame: AmbienceFrame): void;
  play(sound: WorldSound): void;
  suspend(): void;
  resume(): void;
  /** Stops every source and closes the context. Safe to call twice. */
  dispose(): void;
}

type AudioContextCtor = new () => AudioContext;

interface Noise {
  filter: BiquadFilterType;
  freq: number;
  q: number;
  gain: number;
}

interface Recipe {
  wave: OscillatorType;
  from: number;
  to: number;
  dur: number;
  gain: number;
  attack: number;
  noise?: Noise;
}

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  sfx: GainNode;
  amb: GainNode;
  ambTone: BiquadFilterNode;
  white: AudioBuffer;
  wind: { gain: GainNode; filter: BiquadFilterNode };
  water: { gain: GainNode; filter: BiquadFilterNode };
  rain: { gain: GainNode; filter: BiquadFilterNode };
}

const MAX_VOICES = 12;
const NOISE_SECONDS = 2;
const WATER_RANGE = 28;
const MASTER_LEVEL = 0.75;
const SEED = 0x5e1f2026;

/** Each one-shot sound, as a short glide with an optional breath of filtered noise. */
const RECIPES = {
  "step-grass": { wave: "sine", from: 420, to: 380, dur: 0.09, gain: 0.03, attack: 0.006, noise: { filter: "bandpass", freq: 1600, q: 0.9, gain: 0.035 } },
  "step-stone": { wave: "triangle", from: 260, to: 200, dur: 0.07, gain: 0.028, attack: 0.002, noise: { filter: "highpass", freq: 3200, q: 0.7, gain: 0.012 } },
  "step-wood": { wave: "triangle", from: 430, to: 360, dur: 0.06, gain: 0.03, attack: 0.002, noise: { filter: "bandpass", freq: 900, q: 1.2, gain: 0.012 } },
  jump: { wave: "sine", from: 340, to: 560, dur: 0.16, gain: 0.035, attack: 0.01 },
  land: { wave: "sine", from: 200, to: 110, dur: 0.2, gain: 0.045, attack: 0.004, noise: { filter: "lowpass", freq: 520, q: 0.5, gain: 0.02 } },
  "glide-open": { wave: "sine", from: 600, to: 900, dur: 0.5, gain: 0.012, attack: 0.12, noise: { filter: "bandpass", freq: 1500, q: 0.6, gain: 0.03 } },
  place: { wave: "triangle", from: 523, to: 523, dur: 0.14, gain: 0.04, attack: 0.003 },
  remove: { wave: "triangle", from: 330, to: 220, dur: 0.12, gain: 0.035, attack: 0.003 },
  paint: { wave: "sine", from: 660, to: 700, dur: 0.25, gain: 0.02, attack: 0.03, noise: { filter: "highpass", freq: 4000, q: 0.5, gain: 0.006 } },
  rotate: { wave: "sine", from: 480, to: 560, dur: 0.08, gain: 0.02, attack: 0.005 },
  invalid: { wave: "triangle", from: 180, to: 150, dur: 0.14, gain: 0.035, attack: 0.004 },
  ui: { wave: "sine", from: 880, to: 880, dur: 0.05, gain: 0.015, attack: 0.002 },
  dragon: { wave: "sine", from: 1200, to: 1700, dur: 0.12, gain: 0.018, attack: 0.01 },
  column: { wave: "sine", from: 220, to: 440, dur: 1, gain: 0.02, attack: 0.25, noise: { filter: "bandpass", freq: 500, q: 0.8, gain: 0.012 } },
  splash: { wave: "sine", from: 300, to: 150, dur: 0.14, gain: 0.02, attack: 0.003, noise: { filter: "bandpass", freq: 1800, q: 0.9, gain: 0.05 } },
  page: { wave: "sine", from: 300, to: 260, dur: 0.18, gain: 0.004, attack: 0.03, noise: { filter: "bandpass", freq: 2600, q: 0.7, gain: 0.03 } },
  appear: { wave: "sine", from: 660, to: 1320, dur: 1.1, gain: 0.02, attack: 0.3, noise: { filter: "highpass", freq: 5000, q: 0.5, gain: 0.006 } },
  lamp: { wave: "sine", from: 370, to: 560, dur: 0.6, gain: 0.02, attack: 0.08 },
  buy: { wave: "triangle", from: 780, to: 1175, dur: 0.18, gain: 0.03, attack: 0.004 },
} satisfies Record<string, Recipe>;

type RecipeSound = keyof typeof RECIPES;

const BELL_PARTIALS: readonly (readonly [number, number])[] = [[523.25, 0.5], [1046.5, 0.18], [1569.8, 0.08]];
const BELL_DURATION = 1.5;
const WOOD_NOTE_LOW: Recipe = { wave: "triangle", from: 392, to: 392, dur: 0.18, gain: 0.035, attack: 0.002 };
const WOOD_NOTE_HIGH: Recipe = { wave: "triangle", from: 523.25, to: 523.25, dur: 0.22, gain: 0.035, attack: 0.002 };
const CHIRP_TONE: Recipe = { wave: "sine", from: 4300, to: 4300, dur: 0.025, gain: 0.006, attack: 0.004 };

function audioContextCtor(): AudioContextCtor | null {
  const g = globalThis as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

/** A small seeded generator, so repeats vary the same way on every visit. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/** Runs an action and drops any failure, so a broken audio device never reaches the game. */
function quietly(action: () => unknown): void {
  try {
    Promise.resolve(action()).catch(() => undefined);
  } catch {
    // Silent by design.
  }
}

/** Two seconds of noise, made once. Both ends fade so the loop never clicks. */
function makeNoise(ctx: AudioContext, brown: boolean): AudioBuffer {
  const length = Math.round(ctx.sampleRate * NOISE_SECONDS);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const rand = seeded(brown ? 0xb0b0 : 0x1ee7);
  const fade = Math.round(ctx.sampleRate * 0.1);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = rand() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    } else {
      data[i] = white;
    }
    const edge = Math.min(i, length - 1 - i);
    if (edge < fade) data[i] *= edge / fade;
  }
  return buffer;
}

function build(ctx: AudioContext, track: (node: AudioScheduledSourceNode) => void): Graph {
  const master = ctx.createGain();
  master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 12;
  comp.ratio.value = 3;
  comp.attack.value = 0.01;
  comp.release.value = 0.3;
  master.connect(comp);
  comp.connect(ctx.destination);

  const sfx = ctx.createGain();
  sfx.gain.value = 0.9;
  sfx.connect(master);

  const amb = ctx.createGain();
  const ambTone = ctx.createBiquadFilter();
  ambTone.type = "lowpass";
  ambTone.frequency.value = 20000;
  amb.connect(ambTone);
  ambTone.connect(master);

  const white = makeNoise(ctx, false);
  const brown = makeNoise(ctx, true);
  const loop = (buffer: AudioBuffer, filter: BiquadFilterType, freq: number, q: number) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(f);
    f.connect(gain);
    gain.connect(amb);
    track(src);
    src.start();
    return { gain, filter: f };
  };

  return {
    ctx,
    master,
    sfx,
    amb,
    ambTone,
    white,
    wind: loop(brown, "lowpass", 400, 0.4),
    water: loop(white, "bandpass", 900, 0.8),
    rain: loop(white, "highpass", 2200, 0.5),
  };
}

export function createWorldAudio(): WorldAudio {
  const rand = seeded(SEED);
  const live = new Set<AudioScheduledSourceNode>();
  const voiceEnds: number[] = [];
  let graph: Graph | null = null;
  let dead = false;
  let disposed = false;
  let volume = 0.6;
  let muted = false;
  let birdIn = 4;
  let cricketIn = 3;

  const track = (node: AudioScheduledSourceNode) => {
    live.add(node);
    node.onended = () => {
      live.delete(node);
    };
  };

  /** Keeps at most MAX_VOICES sounds sounding; extras are quietly dropped. */
  const claim = (now: number, duration: number): boolean => {
    let kept = 0;
    for (const end of voiceEnds) if (end > now) voiceEnds[kept++] = end;
    voiceEnds.length = kept;
    if (kept >= MAX_VOICES) return false;
    voiceEnds.push(now + duration);
    return true;
  };

  const envelope = (g: Graph, when: number, peak: number, attack: number, dur: number): GainNode => {
    const env = g.ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), when + Math.max(attack, 0.002));
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    return env;
  };

  const breath = (g: Graph, spec: Noise, when: number, dur: number, peak: number, bus: AudioNode) => {
    const src = g.ctx.createBufferSource();
    src.buffer = g.white;
    const f = g.ctx.createBiquadFilter();
    f.type = spec.filter;
    f.frequency.value = spec.freq;
    f.Q.value = spec.q;
    const env = envelope(g, when, peak * spec.gain, 0.005, dur);
    src.connect(f);
    f.connect(env);
    env.connect(bus);
    track(src);
    src.start(when, rand() * 1.5, dur + 0.05);
    src.stop(when + dur + 0.05);
  };

  const tone = (g: Graph, rec: Recipe, when: number, bus: AudioNode, scale = 1) => {
    const osc = g.ctx.createOscillator();
    osc.type = rec.wave;
    osc.frequency.setValueAtTime(rec.from, when);
    if (rec.to !== rec.from) osc.frequency.exponentialRampToValueAtTime(rec.to, when + rec.dur);
    osc.detune.value = (rand() * 2 - 1) * 35;
    const env = envelope(g, when, rec.gain * scale, rec.attack, rec.dur);
    osc.connect(env);
    env.connect(bus);
    track(osc);
    osc.start(when);
    osc.stop(when + rec.dur + 0.02);
    if (rec.noise) breath(g, rec.noise, when, rec.dur, scale, bus);
  };

  const bell = (g: Graph, freq: number, gain: number, when: number) => {
    const env = envelope(g, when, gain, 0.12, BELL_DURATION);
    env.connect(g.sfx);
    // Two slightly detuned partials beat against each other, which gives the slow shimmer.
    for (const cents of [-(7 + rand() * 3), 7 + rand() * 3]) {
      const osc = g.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      osc.detune.value = cents;
      osc.connect(env);
      track(osc);
      osc.start(when);
      osc.stop(when + BELL_DURATION + 0.05);
    }
  };

  const play = (sound: WorldSound) => {
    const g = graph;
    if (!g) return;
    const now = g.ctx.currentTime;
    if (sound === "echo") {
      if (!claim(now, BELL_DURATION)) return;
      for (const [freq, gain] of BELL_PARTIALS) bell(g, freq, gain * 0.05, now);
      return;
    }
    if (sound === "step-complete") {
      if (!claim(now, 0.4)) return;
      tone(g, WOOD_NOTE_LOW, now, g.sfx);
      tone(g, WOOD_NOTE_HIGH, now + 0.11, g.sfx);
      return;
    }
    if (sound === "chapter") {
      if (!claim(now, BELL_DURATION)) return;
      // Two bells, the second a fifth up.
      for (const [freq, gain] of BELL_PARTIALS) bell(g, freq, gain * 0.04, now);
      for (const [freq, gain] of BELL_PARTIALS) bell(g, freq * 1.5, gain * 0.03, now + 0.28);
      return;
    }
    const rec: Recipe = RECIPES[sound as RecipeSound];
    if (!claim(now, rec.dur)) return;
    tone(g, rec, now, g.sfx);
  };

  /** Birds chirp by day in quiet, seeded gaps. Crickets pulse at night. */
  const scheduleAmbience = (g: Graph, frame: { night: number; rain: number; gliding: boolean }, dt: number) => {
    birdIn -= dt;
    cricketIn -= dt;
    const now = g.ctx.currentTime;
    if (cricketIn <= 0) {
      cricketIn = 1.5 + rand() * 2.5;
      if (frame.night > 0.35 && claim(now, 0.3)) {
        const count = 3 + Math.floor(rand() * 3);
        for (let i = 0; i < count; i++) tone(g, CHIRP_TONE, now + 0.02 + i * 0.045, g.amb, frame.night);
      }
    }
    if (birdIn <= 0) {
      birdIn = 7 + rand() * 14;
      const day = (1 - frame.night) * (1 - frame.rain);
      if (day > 0.5 && !frame.gliding && claim(now, 0.6)) {
        const notes = 1 + Math.floor(rand() * 3);
        const base = 2600 + rand() * 800;
        for (let i = 0; i < notes; i++) {
          const rec: Recipe = {
            wave: "sine",
            from: base,
            to: base * (1.12 + rand() * 0.2),
            dur: 0.07 + rand() * 0.07,
            gain: 0.014 * day,
            attack: 0.012,
          };
          tone(g, rec, now + 0.02 + i * 0.17, g.amb);
        }
      }
    }
  };

  return {
    unlock() {
      if (dead || disposed) return;
      if (!graph) {
        const Ctor = audioContextCtor();
        if (!Ctor) {
          dead = true;
          return;
        }
        try {
          graph = build(new Ctor(), track);
        } catch {
          dead = true;
          return;
        }
        const g = graph;
        g.master.gain.setValueAtTime(0, g.ctx.currentTime);
        g.master.gain.setTargetAtTime(muted ? 0 : volume * MASTER_LEVEL, g.ctx.currentTime, 0.12);
      }
      const ctx = graph.ctx;
      if (ctx.state === "suspended") quietly(() => ctx.resume());
    },

    setVolume(next, isMuted) {
      volume = clamp01(next);
      muted = isMuted;
      const g = graph;
      if (!g) return;
      const now = g.ctx.currentTime;
      g.master.gain.cancelScheduledValues(now);
      g.master.gain.setValueAtTime(g.master.gain.value, now);
      g.master.gain.setTargetAtTime(muted ? 0 : volume * MASTER_LEVEL, now, 0.12);
    },

    update(frame) {
      const g = graph;
      if (!g) return;
      const now = g.ctx.currentTime;
      const dt = Number.isFinite(frame.dt) ? Math.min(Math.max(frame.dt, 0), 0.25) : 0;
      const night = clamp01(frame.night);
      const rain = clamp01(frame.rain);
      const wind = clamp01(frame.wind);
      const closeness = clamp01(1 - frame.waterDistance / WATER_RANGE);
      const gliding = frame.gliding;

      const hush = !!frame.hush;
      g.wind.gain.gain.setTargetAtTime(0.012 + wind * 0.03 + (gliding ? 0.02 : 0) + (hush ? 0.03 : 0), now, 1.2);
      g.wind.filter.frequency.setTargetAtTime(hush ? 240 : 380 + wind * 500 + (gliding ? 300 : 0), now, 1.2);
      g.water.gain.gain.setTargetAtTime(0.035 * closeness ** 1.5, now, 0.6);
      g.water.filter.frequency.setTargetAtTime(700 + closeness * 400, now, 0.6);
      g.rain.gain.gain.setTargetAtTime(0.03 * rain, now, 1);
      g.rain.filter.frequency.setTargetAtTime(2200 - rain * 600, now, 1);
      g.amb.gain.setTargetAtTime(frame.indoors ? 0.35 : 1, now, 0.5);
      g.ambTone.frequency.setTargetAtTime(frame.indoors ? 900 : 20000, now, 0.5);

      if (!hush) scheduleAmbience(g, { night, rain, gliding }, dt);
    },

    play,

    suspend() {
      const g = graph;
      if (g) quietly(() => g.ctx.suspend());
    },

    resume() {
      const g = graph;
      if (g) quietly(() => g.ctx.resume());
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      const g = graph;
      graph = null;
      if (!g) return;
      for (const node of live) quietly(() => node.stop());
      live.clear();
      voiceEnds.length = 0;
      g.master.disconnect();
      quietly(() => g.ctx.close());
    },
  };
}
