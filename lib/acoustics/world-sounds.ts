/**
 * The four World soundscapes sold in the Market, made on the spot with Web Audio: no files, and nothing that repeats on a
 * pattern a person could learn. Each is a few long noise beds, looped with a crossfaded seam and lengths that do not divide
 * into one another, under slow random swells, with small events (crackles, drops, chirps) scheduled a moment ahead.
 */

export type WorldSoundId = "hearth" | "rain" | "crickets" | "falls";

export const WORLD_SOUNDS: readonly { id: WorldSoundId; name: string; about: string }[] = [
  { id: "hearth", name: "Library hearth", about: "A warm fire, crackling low" },
  { id: "rain", name: "Rain on the glade", about: "Soft rain on leaves" },
  { id: "crickets", name: "Night crickets", about: "A still, warm night" },
  { id: "falls", name: "The falls", about: "Water falling, far enough away" },
];

export type NoiseKind = "white" | "pink" | "brown";
type Random = () => number;

/** Noise at a steady loudness (RMS 0.2), whose end runs into its start without a step. */
export function loopingNoise(kind: NoiseKind, length: number, fade: number, random: Random = Math.random): Float32Array {
  const raw = new Float32Array(length + fade);
  let brown = 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < raw.length; i++) {
    const white = random() * 2 - 1;
    if (kind === "white") raw[i] = white;
    else if (kind === "brown") {
      brown = (brown + 0.02 * white) / 1.02;
      raw[i] = brown;
    } else {
      // Paul Kellet's economy pink filter.
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      raw[i] = b0 + b1 + b2 + white * 0.1848;
    }
  }
  const out = raw.slice(0, length);
  // What would have come after the end is faded into the start, so the loop point is just the next sample.
  for (let i = 0; i < fade; i++) {
    const t = (i / fade) * (Math.PI / 2);
    out[i] = raw[i] * Math.sin(t) + raw[length + i] * Math.cos(t);
  }
  let mean = 0;
  for (const value of out) mean += value;
  mean /= length;
  let power = 0;
  for (let i = 0; i < length; i++) {
    out[i] -= mean;
    power += out[i] * out[i];
  }
  const gain = 0.2 / Math.sqrt(power / length || 1);
  for (let i = 0; i < length; i++) out[i] *= gain;
  return out;
}

const TRIM: Record<WorldSoundId, number> = { hearth: 0.85, rain: 1.6, crickets: 1.4, falls: 0.95 };

export interface Scene {
  /** Schedules everything that starts before `until`, in context seconds. Call again and again. */
  schedule: (until: number) => void;
}

/** Builds one soundscape into `out`. Works on a live or an offline context. */
export function buildScene(context: BaseAudioContext, destination: AudioNode, id: WorldSoundId, random: Random = Math.random): Scene {
  // Evens the four out, so changing between them does not change how loud the room is.
  const out = context.createGain();
  out.gain.value = TRIM[id];
  out.connect(destination);
  const rate = context.sampleRate;
  const between = (low: number, high: number) => low + random() * (high - low);
  /** Mostly short waits with the odd long one, as chance really is. */
  const wait = (mean: number) => -Math.log(1 - random() * 0.98) * mean;

  const buffer = (kind: NoiseKind, seconds: number) => {
    const data = loopingNoise(kind, Math.round(seconds * rate), Math.round(0.5 * rate), random);
    const made = context.createBuffer(1, data.length, rate);
    made.getChannelData(0).set(data);
    return made;
  };
  const filter = (type: BiquadFilterType, frequency: number, q = 0.7) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  };
  const panned = (pan: number): AudioNode => {
    if (!context.createStereoPanner) return out;
    const node = context.createStereoPanner();
    node.pan.value = pan;
    node.connect(out);
    return node;
  };
  const chain = (nodes: AudioNode[]) => nodes.reduce((from, to) => (from.connect(to), to));

  const swells: { gain: GainNode; level: number; depth: number; every: number; next: number }[] = [];
  /** A looping stretch of noise whose loudness drifts around its level. */
  const bed = (noise: AudioBuffer, filters: BiquadFilterNode[], level: number, pan: number, depth: number, every: number) => {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const gain = context.createGain();
    gain.gain.value = level;
    chain([source, ...filters, gain, panned(pan)]);
    source.start(0, between(0, noise.duration * 0.9));
    swells.push({ gain, level, depth, every, next: context.currentTime });
  };

  const events: { next: number; run: (at: number) => number }[] = [];
  /** `run` makes one sound at `at` and answers how long until the next. */
  const event = (first: number, run: (at: number) => number) => events.push({ next: context.currentTime + first, run });

  let grain: AudioBuffer | null = null;
  /** A short burst of noise through a filter: a crackle, a drop. */
  const tick = (at: number, frequency: number, q: number, level: number, decay: number, pan: number, type: BiquadFilterType = "bandpass") => {
    grain ??= buffer("white", 1);
    const source = context.createBufferSource();
    source.buffer = grain;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.002);
    gain.gain.setTargetAtTime(0, at + 0.002, decay);
    chain([source, filter(type, frequency, q), gain, panned(pan)]);
    source.start(at, random() * 0.5);
    source.stop(at + 0.01 + decay * 8);
  };
  /** A short pure tone that rises or falls as it dies away. */
  const tone = (at: number, from: number, to: number, level: number, attack: number, length: number, pan: number) => {
    const osc = context.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + attack);
    gain.gain.linearRampToValueAtTime(0, at + length);
    chain([osc, gain, panned(pan)]);
    osc.start(at);
    osc.stop(at + length + 0.02);
  };

  if (id === "hearth") {
    bed(buffer("brown", 11.3), [filter("lowpass", 320)], 0.55, -0.15, 0.25, 2.5);
    bed(buffer("brown", 17.9), [filter("lowpass", 260)], 0.4, 0.2, 0.25, 3.5);
    bed(buffer("pink", 13.7), [filter("bandpass", 700, 0.6)], 0.07, 0, 0.6, 0.7);
    event(0.1, (at) => {
      // Sometimes one spit, sometimes a little run of them.
      const count = random() < 0.18 ? 3 + Math.floor(random() * 5) : 1;
      const pan = between(-0.4, 0.4);
      let when = at;
      for (let i = 0; i < count; i++) {
        tick(when, between(1400, 4800), between(0.8, 3), 0.04 + 0.35 * random() ** 3, between(0.002, 0.009), pan);
        when += between(0.008, 0.07);
      }
      return wait(0.28);
    });
    event(3, (at) => {
      tick(at, between(250, 600), 1.2, between(0.15, 0.3), between(0.02, 0.05), between(-0.3, 0.3));
      return 1.5 + wait(5);
    });
  } else if (id === "rain") {
    bed(buffer("pink", 11.3), [filter("highpass", 500), filter("lowpass", 5200)], 0.22, -0.55, 0.2, 6);
    bed(buffer("pink", 17.9), [filter("highpass", 500), filter("lowpass", 5200)], 0.22, 0.55, 0.2, 7);
    bed(buffer("brown", 13.7), [filter("lowpass", 500)], 0.16, 0, 0.3, 5);
    event(0.05, (at) => {
      tick(at, between(1800, 6000), between(2, 7), 0.02 + 0.14 * random() ** 3, between(0.003, 0.012), between(-0.8, 0.8));
      return wait(0.05);
    });
    // A heavier drip off a leaf.
    event(1, (at) => {
      const pitch = between(700, 1500);
      tone(at, pitch, pitch * 1.7, between(0.008, 0.025), 0.004, between(0.04, 0.08), between(-0.7, 0.7));
      return 0.3 + wait(1.4);
    });
  } else if (id === "crickets") {
    bed(buffer("brown", 17.9), [filter("lowpass", 420)], 0.22, -0.3, 0.35, 8);
    bed(buffer("pink", 23.3), [filter("bandpass", 900, 0.4)], 0.025, 0.3, 0.5, 6);
    [
      { pitch: 4420, pan: -0.6, level: 0.022, gap: 0.82 },
      { pitch: 4790, pan: 0.5, level: 0.012, gap: 1.07 },
      { pitch: 4060, pan: 0.15, level: 0.008, gap: 1.43 },
      { pitch: 5150, pan: -0.2, level: 0.005, gap: 0.67 },
    ].forEach(({ pitch, pan, level, gap }, index) => {
      let left = 8 + Math.floor(random() * 30);
      event(index * 0.9 + random(), (at) => {
        const pulses = random() < 0.2 ? 2 : 3;
        for (let i = 0; i < pulses; i++) {
          const note = pitch * between(0.996, 1.004);
          tone(at + i * 0.034, note, note * 0.99, level, 0.006, 0.022, pan);
        }
        if (--left > 0) return gap * between(0.94, 1.08);
        left = 8 + Math.floor(random() * 30);
        return 3 + wait(5);
      });
    });
  } else {
    bed(buffer("brown", 11.3), [filter("lowpass", 800)], 0.4, -0.35, 0.12, 4);
    bed(buffer("brown", 17.9), [filter("lowpass", 700)], 0.4, 0.35, 0.12, 5);
    bed(buffer("pink", 13.7), [filter("bandpass", 1100, 0.5)], 0.17, 0.1, 0.22, 1.8);
    bed(buffer("pink", 23.3), [filter("highpass", 2800), filter("lowpass", 7000)], 0.05, -0.1, 0.35, 1.1);
    // The odd plunge into the pool below.
    event(0.4, (at) => {
      tick(at, between(280, 900), 2.5, between(0.03, 0.09), between(0.02, 0.06), between(-0.5, 0.5));
      return wait(0.45);
    });
  }

  return {
    schedule(until) {
      for (const swell of swells) {
        while (swell.next < until) {
          swell.gain.gain.setTargetAtTime(swell.level * between(1 - swell.depth, 1 + swell.depth), swell.next, swell.every / 3);
          swell.next += swell.every * between(0.6, 1.4);
        }
      }
      for (const item of events) {
        // After a sleeping machine, carry on from now; do not fire everything that was missed at once.
        if (item.next < context.currentTime) item.next = context.currentTime;
        while (item.next < until) item.next += Math.max(0.005, item.run(item.next));
      }
    },
  };
}
