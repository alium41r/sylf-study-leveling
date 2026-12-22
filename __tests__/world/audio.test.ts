/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorldAudio, type AmbienceFrame } from "@/lib/world/audio";

interface Call { method: string; value: number; time: number }

class FakeParam {
  value = 0;
  calls: Call[] = [];
  private log(method: string, value: number, time: number) {
    this.calls.push({ method, value, time });
  }
  setValueAtTime(value: number, time: number) { this.value = value; this.log("setValueAtTime", value, time); return this; }
  linearRampToValueAtTime(value: number, time: number) { this.log("linearRampToValueAtTime", value, time); return this; }
  exponentialRampToValueAtTime(value: number, time: number) { this.log("exponentialRampToValueAtTime", value, time); return this; }
  setTargetAtTime(value: number, time: number, _tc: number) { this.log("setTargetAtTime", value, time); return this; }
  cancelScheduledValues(time: number) { this.log("cancelScheduledValues", 0, time); return this; }
}

class FakeNode {
  connections: FakeNode[] = [];
  connect(node: FakeNode) { this.connections.push(node); return node; }
  disconnect() { this.connections = []; }
}

class FakeGain extends FakeNode { gain = new FakeParam(); }
class FakeFilter extends FakeNode {
  type = "lowpass";
  frequency = new FakeParam();
  Q = new FakeParam();
}
class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}
class FakeSource extends FakeNode {
  type = "sine";
  buffer: unknown = null;
  loop = false;
  detune = new FakeParam();
  frequency = new FakeParam();
  onended: (() => void) | null = null;
  started = 0;
  stopped = 0;
  start() { this.started++; }
  stop() {
    this.stopped++;
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  currentTime = 0;
  sampleRate = 8000;
  state: "running" | "suspended" | "closed" = "suspended";
  destination = new FakeNode();
  closeCalls = 0;
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createGain() { const g = new FakeGain(); this.gains.push(g); return g; }
  createBiquadFilter() { return new FakeFilter(); }
  createDynamicsCompressor() { return new FakeCompressor(); }
  createOscillator() { const s = new FakeSource(); this.sources.push(s); return s; }
  createBufferSource() { const s = new FakeSource(); this.sources.push(s); return s; }
  createBuffer(_channels: number, length: number, _rate: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  resume() { this.state = "running"; return Promise.resolve(); }
  suspend() { this.state = "suspended"; return Promise.resolve(); }
  close() { this.closeCalls++; this.state = "closed"; return Promise.resolve(); }
}

const frame: AmbienceFrame = { night: 0, rain: 0, wind: 0.5, waterDistance: 10, gliding: false, indoors: false, dt: 0.1 };

afterEach(() => {
  FakeAudioContext.instances = [];
  vi.unstubAllGlobals();
});

describe("createWorldAudio", () => {
  it("stays silent before unlock", () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const audio = createWorldAudio();
    audio.setVolume(0.8, false);
    audio.update(frame);
    audio.play("jump");
    audio.play("echo");
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  it("never throws without AudioContext, or when it fails to construct", () => {
    const audio = createWorldAudio();
    expect(() => {
      audio.unlock();
      audio.update(frame);
      audio.play("ui");
      audio.suspend();
      audio.resume();
      audio.dispose();
    }).not.toThrow();

    class Broken {
      constructor() { throw new Error("no audio device"); }
    }
    vi.stubGlobal("AudioContext", Broken);
    const broken = createWorldAudio();
    expect(() => {
      broken.unlock();
      broken.unlock();
      broken.play("place");
      broken.update(frame);
      broken.dispose();
    }).not.toThrow();
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  it("caps sounding voices at twelve and drops the extras", () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const audio = createWorldAudio();
    audio.unlock();
    const ctx = FakeAudioContext.instances[0];
    const before = ctx.sources.length;
    for (let i = 0; i < 20; i++) audio.play("ui");
    expect(ctx.sources.length - before).toBe(12);
    audio.dispose();
  });

  it("dispose stops every source and closes the context once", () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const audio = createWorldAudio();
    audio.unlock();
    audio.update(frame);
    audio.play("jump");
    audio.play("echo");
    const ctx = FakeAudioContext.instances[0];
    audio.dispose();
    audio.dispose();
    expect(ctx.sources.length).toBeGreaterThan(0);
    for (const source of ctx.sources) expect(source.stopped).toBeGreaterThan(0);
    expect(ctx.closeCalls).toBe(1);
    expect(() => audio.play("ui")).not.toThrow();
  });

  it("muted ramps the master gain to zero", () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const audio = createWorldAudio();
    audio.unlock();
    const ctx = FakeAudioContext.instances[0];
    const master = ctx.gains[0];
    audio.setVolume(0.8, false);
    const audible = master.gain.calls.filter((c) => c.method === "setTargetAtTime").at(-1);
    expect(audible?.value).toBeGreaterThan(0);
    audio.setVolume(0.8, true);
    const muted = master.gain.calls.filter((c) => c.method === "setTargetAtTime").at(-1);
    expect(muted?.value).toBe(0);
    expect(master.gain.calls.some((c) => c.method === "setValueAtTime" && c.value === 0)).toBe(true);
    audio.dispose();
  });
});
