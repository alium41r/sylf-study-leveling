import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { B, BLOCKS } from "@/lib/world/blocks";
import type { SkyState, Weather } from "@/lib/world/contracts";
import { autoWeather, createEnvironment } from "@/lib/world/render/environment";
import { createSkySample, DAY_SECONDS, MOODS, sampleSky, stateAt, timeFor, type SkySample } from "@/lib/world/render/sky";

const WEATHERS = Object.keys(MOODS) as Weather[];

/** Every number in a sample, in a fixed order. */
function flatten(sample: SkySample): number[] {
  return Object.values(sample).flatMap((value) => (value instanceof THREE.Color ? [value.r, value.g, value.b] : value instanceof THREE.Vector3 ? value.toArray() : [value as number]));
}

describe("sampleSky", () => {
  it("is finite through the whole day in every weather", () => {
    const out = createSkySample();
    for (const weather of WEATHERS)
      for (let i = 0; i <= 200; i++) expect(flatten(sampleSky(i / 200, weather, out)).every(Number.isFinite)).toBe(true);
  });

  it("is continuous, midnight included", () => {
    const a = createSkySample();
    const b = createSkySample();
    for (let i = 0; i <= 2000; i++) {
      // The sun's disc runs a full circle, so compare colours and intensities only.
      const before = sampleSky(i / 2000 - 0.00005, "clear", a);
      const after = sampleSky(i / 2000 + 0.00005, "clear", b);
      for (const key of ["zenith", "horizon", "sunColor", "fog"] as const) expect(Math.abs(before[key].r - after[key].r)).toBeLessThan(0.01);
      expect(Math.abs(before.sunIntensity - after.sunIntensity)).toBeLessThan(0.01);
      expect(before.sunDir.distanceTo(after.sunDir)).toBeLessThan(0.02);
    }
  });

  it("writes into the objects it was given", () => {
    const out = createSkySample();
    const { zenith, fog, sunDir } = out;
    expect(sampleSky(0.3, "rain", out)).toBe(out);
    sampleSky(0.8, "mist", out);
    expect(out.zenith).toBe(zenith);
    expect(out.fog).toBe(fog);
    expect(out.sunDir).toBe(sunDir);
  });

  it("keeps night bright enough to walk in", () => {
    const out = createSkySample();
    for (const weather of WEATHERS) {
      sampleSky(0, weather, out);
      expect(out.hemiIntensity * out.skyAmbient.b).toBeGreaterThan(0.3);
      expect(out.sunIntensity).toBeGreaterThan(0.2);
      expect(out.sunDir.y).toBeGreaterThan(0.5);
    }
  });

  it("flattens the light in bad weather and pulls mist close", () => {
    const clear = sampleSky(0.5, "clear", createSkySample());
    const rain = sampleSky(0.5, "rain", createSkySample());
    const mist = sampleSky(0.5, "mist", createSkySample());
    expect(rain.sunIntensity).toBeLessThan(clear.sunIntensity * 0.5);
    expect(mist.fogFar).toBeLessThan(clear.fogFar * 0.5);
  });
});

/** What a flat, sunlit, upward face shows on screen: the same sum three.js does for a Lambert surface. */
function sunlitTop(albedo: number, sample: SkySample): { hue: number; saturation: number } {
  const light = sample.skyAmbient.clone().multiplyScalar(sample.hemiIntensity);
  const key = sample.sunColor.clone().multiplyScalar(sample.sunIntensity * sample.sunDir.y);
  const rim = sample.rimColor.clone().multiplyScalar(sample.rimIntensity * Math.max(0, sample.rimDir.y));
  const shown = new THREE.Color(albedo).multiply(light.add(key).add(rim)).multiplyScalar(1 / Math.PI);
  const hex = shown.getHex(THREE.SRGBColorSpace);
  const [r, g, b] = [hex >> 16, (hex >> 8) & 255, hex & 255];
  const max = Math.max(r, g, b);
  const spread = max - Math.min(r, g, b);
  const hue = spread === 0 ? 0 : 60 * (max === r ? ((g - b) / spread + 6) % 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4);
  return { hue, saturation: spread / max };
}

describe("colour of things in daylight", () => {
  const dragonBody = 0x9fc6b7;
  it.each(["dawn", "day", "sunset"] as SkyState[])("keeps grass green and the dragon cyan at %s", (state) => {
    const sample = sampleSky(timeFor(state, 0, new Date()), "clear", createSkySample());
    const grass = sunlitTop(BLOCKS[B.grass]?.color ?? 0, sample);
    expect(grass.hue).toBeGreaterThanOrEqual(80);
    expect(grass.hue).toBeLessThanOrEqual(110);
    expect(grass.saturation).toBeGreaterThanOrEqual(0.45);
    const dragon = sunlitTop(dragonBody, sample);
    expect(dragon.hue).toBeGreaterThanOrEqual(155);
    expect(dragon.hue).toBeLessThanOrEqual(185);
    expect(dragon.saturation).toBeGreaterThanOrEqual(0.2);
  });
});

describe("timeFor", () => {
  const date = new Date(2026, 0, 1, 18, 0, 0);

  it("opens the cycle at golden hour and comes round after a day", () => {
    const start = timeFor("cycle", 0, date);
    expect(stateAt(start)).toBe("sunset");
    expect(timeFor("cycle", DAY_SECONDS, date)).toBeCloseTo(start);
    expect(timeFor("cycle", DAY_SECONDS / 2, date)).toBeCloseTo(start - 0.5);
  });

  it("follows the person's clock", () => {
    expect(timeFor("local", 999, date)).toBeCloseTo(0.75);
  });

  it("holds a chosen sky still", () => {
    for (const state of ["dawn", "day", "sunset", "dusk", "night"] as SkyState[]) {
      expect(timeFor(state, 0, date)).toBe(timeFor(state, 500, date));
      expect(stateAt(timeFor(state, 0, date))).toBe(state);
    }
  });
});

describe("stateAt", () => {
  it("changes at the boundaries", () => {
    expect([0.199, 0.2, 0.319, 0.32, 0.679, 0.68, 0.789, 0.79, 0.849, 0.85].map(stateAt)).toEqual(
      ["night", "dawn", "dawn", "day", "day", "sunset", "sunset", "dusk", "dusk", "night"],
    );
    expect(stateAt(1.5)).toBe("day");
    expect(stateAt(-0.1)).toBe("night");
  });
});

describe("autoWeather", () => {
  it("is repeatable, mostly fair, and misty only at dawn", () => {
    const spells = Array.from({ length: 1000 }, (_, i) => autoWeather(i, 0.5));
    expect(spells).toEqual(Array.from({ length: 1000 }, (_, i) => autoWeather(i, 0.5)));
    expect(spells.filter((w) => w === "clear" || w === "cloudy" || w === "petals").length).toBeGreaterThan(820);
    expect(spells.filter((w) => w === "rain").length).toBeLessThan(90);
    expect(spells).not.toContain("mist");
    expect(Array.from({ length: 50 }, (_, i) => autoWeather(i + 1, 0.25))).toContain("mist");
  });
});

describe("createEnvironment", () => {
  it("drives the scene and takes everything away again", () => {
    const scene = new THREE.Scene();
    const environment = createEnvironment(scene, {
      quality: "low",
      reducedMotion: true,
      water: [{ id: "f", kind: "fall", x0: 0, z0: 0, x1: 1, z1: 0.4, y: 0, bottom: -20 }],
    });
    const camera = new THREE.PerspectiveCamera();
    environment.setLamps([{ x: 0, y: 1, z: 0, color: 0xffc060, radius: 6 }]);
    environment.setSky("night");
    environment.setWeather("rain");
    for (let i = 0; i < 40; i++) environment.update(0.5, camera, { x: 0, y: 0, z: 0 });
    expect(environment.state().sky).toBe("night");
    expect(environment.state().weather).toBe("rain");
    expect(scene.children.filter((child) => child instanceof THREE.PointLight && child.intensity > 0)).toHaveLength(1);
    environment.dispose();
    expect(scene.children).toHaveLength(0);
    expect(scene.fog).toBeNull();
  });
});
