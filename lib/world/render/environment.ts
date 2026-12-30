/**
 * Everything around the islands: sky, light, clouds, water, weather and the far view, driven by one clock.
 * Assumes NoToneMapping, sRGB output, and renderer.shadowMap enabled with PCFShadowMap.
 */
import * as THREE from "three";
import type { Quality, SkyMode, SkyState, Vec3, WaterBody, Weather } from "../contracts";
import { createClouds } from "./clouds";
import { createDistant } from "./distant";
import { createLighting, type LampPoint } from "./lighting";
import { sharedUniforms } from "./material";
import { hash2 } from "../voxel/noise";
import { createSkyDome, createSkySample, MOODS, sampleSky, stateAt, timeFor, type Mood } from "./sky";
import { createWater } from "./water";
import { createWeatherEffects, type WeatherAmounts } from "./weather";

const WEATHERS = Object.keys(MOODS) as Weather[];
const MOOD_KEYS = Object.keys(MOODS.clear) as (keyof Mood)[];
const COVER: Record<Weather, number> = { clear: 0.6, cloudy: 0.85, petals: 0.72, overcast: 1, rain: 1, mist: 0.4 };
const WIND: Record<Weather, number> = { clear: 0.45, cloudy: 0.6, petals: 0.9, overcast: 0.45, rain: 0.8, mist: 0.2 };
/** How long one stretch of automatic weather lasts. */
const SPELL = 170;

/** The calm, seeded sequence behind "auto": mostly fair, mist some dawns, rain rarely. */
export function autoWeather(spell: number, time01: number): Weather {
  if (spell === 0) return "clear";
  const roll = hash2(spell, 909);
  if (time01 > 0.2 && time01 < 0.32 && roll < 0.45) return "mist";
  if (roll < 0.44) return "clear";
  if (roll < 0.68) return "cloudy";
  if (roll < 0.88) return "petals";
  return roll < 0.95 ? "overcast" : "rain";
}

export interface EnvironmentOptions { quality: Quality; water: readonly WaterBody[]; reducedMotion: boolean }

export interface Environment {
  update(dt: number, camera: THREE.Camera, focus: Vec3): void;
  setSky(mode: SkyMode): void;
  setWeather(weather: Weather | "auto"): void;
  setQuality(quality: Quality): void;
  setLamps(points: readonly LampPoint[]): void;
  /**
   * The story's light, reached over a few seconds or at once. `gloom` (0 to 1) turns the day cold, grey and dim. `haze` (0 to 1)
   * cools it and thickens the air, and under 0 warms it.
   */
  setTone(gloom: number, haze: number, at?: "once"): void;
  state(): { sky: SkyState; weather: Weather; time: number };
  dispose(): void;
}

export function createEnvironment(scene: THREE.Scene, options: EnvironmentOptions): Environment {
  const { reducedMotion } = options;
  const sample = createSkySample();
  const dome = createSkyDome();
  const lighting = createLighting(scene, options.quality);
  const clouds = createClouds();
  const water = createWater(options.water);
  const effects = createWeatherEffects(options.quality, reducedMotion);
  const distant = createDistant();
  scene.add(dome.mesh, clouds.group, water.group, effects.group, distant.mesh);
  const fog = new THREE.Fog(0xffffff, 80, 500);
  const background = new THREE.Color();
  scene.fog = fog;
  scene.background = background;

  let mode: SkyMode = "cycle";
  let choice: Weather | "auto" = "auto";
  let weather: Weather = "clear";
  let elapsed = 0;
  let time = timeFor(mode, 0, new Date());
  /** How far the shown time still is from the chosen one, so a change of sky sweeps round instead of jumping. */
  let lag = 0;
  let drift = 0;
  let wind = WIND.clear;
  let cover = COVER.clear;
  const weights: Record<Weather, number> = { clear: 1, cloudy: 0, petals: 0, overcast: 0, rain: 0, mist: 0 };
  const mood: Mood = { ...MOODS.clear };
  const amounts: WeatherAmounts = { rain: 0, petals: 0, mist: 0 };
  const clock = new Date();
  let gloom = 0;
  let gloomGoal = 0;
  let haze = 0;
  let hazeGoal = 0;
  const cool = new THREE.Color(0xa9bdd6);
  const warm = new THREE.Color(0xffcf86);
  const ash = new THREE.Color(0x626a78);
  const tone = (): void => {
    const sky = [sample.zenith, sample.middle, sample.horizon, sample.fog, sample.sunColor, sample.skyAmbient, sample.glow, sample.cloudLight, sample.cloudShade];
    // By night the pale tint would brighten the sky, so it takes the sky's own darkness.
    const day = 1 - sample.night * 0.75;
    if (haze > 0) {
      for (const colour of sky) colour.lerp(cool, haze * 0.34 * day);
      sample.sunIntensity *= 1 - haze * 0.16;
      sample.fogNear *= 1 - haze * 0.6;
      sample.fogFar *= 1 - haze * 0.3;
    } else {
      for (const colour of [sample.horizon, sample.fog, sample.sunColor, sample.glow]) colour.lerp(warm, -haze * 0.5 * day);
      sample.sunIntensity *= 1 - haze * 0.12;
    }
    if (gloom > 0) {
      for (const colour of sky) colour.lerp(ash, gloom * 0.85 * day);
      sample.sunIntensity *= 1 - gloom * 0.62;
      sample.hemiIntensity *= 1 - gloom * 0.12;
      sample.rimIntensity *= 1 - gloom * 0.8;
      sample.glowAmount *= 1 - gloom * 0.9;
      sample.fogNear *= 1 - gloom * 0.45;
    }
  };

  // The camera is skipped: particles wrap round it inside their own shaders.
  const update = (...[dt, , focus]: Parameters<Environment["update"]>): void => {
    elapsed += dt;
    if (mode === "local") clock.setTime(Date.now());
    const target = timeFor(mode, elapsed, clock);
    lag *= Math.exp(-dt * 1.8);
    if (Math.abs(lag) < 1e-4) lag = 0;
    time = (((target - lag) % 1) + 1) % 1;

    weather = choice === "auto" ? autoWeather(Math.floor(elapsed / SPELL), time) : choice;
    const ease = 1 - Math.exp(-dt * 0.45);
    for (const name of MOOD_KEYS) mood[name] = 0;
    let coverNow = 0;
    let windNow = 0;
    for (const name of WEATHERS) {
      weights[name] += ((name === weather ? 1 : 0) - weights[name]) * ease;
      for (const key of MOOD_KEYS) mood[key] += MOODS[name][key] * weights[name];
      coverNow += COVER[name] * weights[name];
      windNow += WIND[name] * weights[name];
    }
    cover = coverNow;
    wind = windNow * (reducedMotion ? 0.25 : 1);
    drift += dt * (0.5 + wind * 1.6);
    amounts.rain = weights.rain;
    amounts.petals = weights.petals;
    amounts.mist = weights.mist;

    sampleSky(time, mood, sample);
    const turn = 1 - Math.exp(-dt * 0.85);
    gloom += (gloomGoal - gloom) * turn;
    haze += (hazeGoal - haze) * turn;
    tone();
    sharedUniforms.uTime.value = elapsed;
    sharedUniforms.uNight.value = sample.night;
    sharedUniforms.uWind.value = wind;
    fog.color.copy(sample.fog);
    fog.near = sample.fogNear;
    fog.far = sample.fogFar;
    background.copy(sample.horizon);
    dome.update(sample, reducedMotion ? 0 : elapsed, mood.grey, Math.max(weights.mist, weights.overcast, weights.rain * 0.6));
    lighting.update(dt, sample, focus);
    clouds.update(sample, drift, cover);
    water.update(sample, elapsed);
    effects.update(sample, elapsed, focus, wind, amounts);
    distant.update(sample, reducedMotion ? 0 : elapsed, Math.max(weights.mist * 0.9, weights.rain * 0.55, weights.overcast * 0.25));
  };

  const environment: Environment = {
    update,
    setSky(next) {
      if (next === mode) return;
      mode = next;
      if (mode === "local") clock.setTime(Date.now());
      const gap = timeFor(mode, elapsed, clock) - time;
      lag = gap - Math.round(gap);
    },
    setWeather(next) {
      choice = next;
    },
    setQuality(quality) {
      lighting.setQuality(quality);
      effects.setDensity(quality, reducedMotion);
    },
    setTone(nextGloom, nextHaze, at) {
      gloomGoal = nextGloom;
      hazeGoal = nextHaze;
      if (at) {
        gloom = nextGloom;
        haze = nextHaze;
      }
    },
    setLamps(points) {
      lighting.setLamps(points);
    },
    state: () => ({ sky: stateAt(time), weather, time }),
    dispose() {
      scene.remove(dome.mesh, clouds.group, water.group, effects.group, distant.mesh);
      dome.dispose();
      lighting.dispose();
      clouds.dispose();
      water.dispose();
      effects.dispose();
      distant.dispose();
      if (scene.fog === fog) scene.fog = null;
      if (scene.background === background) scene.background = null;
    },
  };
  return environment;
}
