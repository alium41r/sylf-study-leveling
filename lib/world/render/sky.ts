/**
 * The sky: what every hour of the day and every weather looks like, and the dome that draws it.
 * time01 runs through a day: 0 midnight, 0.25 six in the morning, 0.5 noon.
 */
import * as THREE from "three";
import type { SkyMode, SkyState, Weather } from "../contracts";

export const DAY_SECONDS = 24 * 60;
/** The cycle opens on golden hour, the sky the world is at its best in. */
const CYCLE_START = 0.715;

const COLOR_KEYS = ["zenith", "middle", "horizon", "below", "glow", "sunColor", "skyAmbient", "groundAmbient", "fog", "cloudLight", "cloudShade", "rimColor"] as const;
const NUMBER_KEYS = ["sunIntensity", "hemiIntensity", "glowAmount", "fogNear", "fogFar", "stars", "night", "sunElevation", "sunAzimuth", "rimIntensity"] as const;
type ColorKey = (typeof COLOR_KEYS)[number];
type NumberKey = (typeof NUMBER_KEYS)[number];

export type SkyKey = Record<ColorKey, THREE.Color> & Record<NumberKey, number>;

/** Azimuth is in degrees from south toward east, so negative comes from the west. It steers the key light, sun or moon. */
function key(colors: Record<ColorKey, number>, numbers: Record<NumberKey, number>): SkyKey {
  const made = { ...numbers } as SkyKey;
  for (const name of COLOR_KEYS) made[name] = new THREE.Color(colors[name]);
  return made;
}

export const SKY_KEYS: Record<SkyState, SkyKey> = {
  dawn: key(
    { zenith: 0x9fb6e4, middle: 0xd9cbe4, horizon: 0xffdfc9, below: 0xbfc4e4, glow: 0xffe6bd, sunColor: 0xf7f9e8, skyAmbient: 0xc0c8e2, groundAmbient: 0xc6b2bc, fog: 0xe8d5da, cloudLight: 0xfff0e6, cloudShade: 0xc3b5d6, rimColor: 0xffb08a },
    { sunIntensity: 3.3, hemiIntensity: 2.85, glowAmount: 0.8, fogNear: 70, fogFar: 520, stars: 0, night: 0.15, sunElevation: 20, sunAzimuth: 68, rimIntensity: 0.55 },
  ),
  day: key(
    { zenith: 0x78acea, middle: 0x95c1f2, horizon: 0xc6e1f8, below: 0x9fc0ea, glow: 0xfff5d8, sunColor: 0xfbf8e6, skyAmbient: 0xc4daf8, groundAmbient: 0xc8bab4, fog: 0xb6d4f3, cloudLight: 0xffffff, cloudShade: 0xc3d3ee, rimColor: 0xfff0d0 },
    { sunIntensity: 2.6, hemiIntensity: 1.8, glowAmount: 0.35, fogNear: 110, fogFar: 640, stars: 0, night: 0, sunElevation: 54, sunAzimuth: 28, rimIntensity: 0 },
  ),
  sunset: key(
    { zenith: 0x9896d4, middle: 0xe3b3d8, horizon: 0xffd3b0, below: 0xc7a6c6, glow: 0xffeda6, sunColor: 0xf7fbe6, skyAmbient: 0xbcc4e6, groundAmbient: 0xc4aebc, fog: 0xeec0c2, cloudLight: 0xffd6d0, cloudShade: 0xc79ac6, rimColor: 0xff9a58 },
    { sunIntensity: 3.4, hemiIntensity: 2.5, glowAmount: 1, fogNear: 80, fogFar: 560, stars: 0, night: 0.12, sunElevation: 27, sunAzimuth: -58, rimIntensity: 0.9 },
  ),
  dusk: key(
    { zenith: 0x575894, middle: 0x9679ad, horizon: 0xeaa4a6, below: 0x72628e, glow: 0xffa882, sunColor: 0xd8b4c0, skyAmbient: 0xaeb0e4, groundAmbient: 0x8c7894, fog: 0x9d7ea6, cloudLight: 0xe0a9bc, cloudShade: 0x76659c, rimColor: 0xf08068 },
    { sunIntensity: 1.5, hemiIntensity: 2.2, glowAmount: 0.65, fogNear: 65, fogFar: 480, stars: 0.3, night: 0.65, sunElevation: 17, sunAzimuth: -74, rimIntensity: 0.5 },
  ),
  night: key(
    { zenith: 0x111a44, middle: 0x1d2b60, horizon: 0x374980, below: 0x1d2854, glow: 0x6c7fc4, sunColor: 0x9db6ff, skyAmbient: 0x91a4ee, groundAmbient: 0x6a5c88, fog: 0x283763, cloudLight: 0x8a97cc, cloudShade: 0x39467a, rimColor: 0x8090d0 },
    { sunIntensity: 1.2, hemiIntensity: 1.65, glowAmount: 0.18, fogNear: 60, fogFar: 450, stars: 1, night: 1, sunElevation: 46, sunAzimuth: 34, rimIntensity: 0 },
  ),
};

/** When each key holds. Repeating a state makes it last; dusk before dawn keeps the first light from turning grey. */
const STOPS: readonly (readonly [number, SkyState])[] = [
  [0, "night"], [0.185, "night"], [0.225, "dusk"], [0.262, "dawn"], [0.3, "dawn"], [0.38, "day"], [0.63, "day"],
  [0.71, "sunset"], [0.755, "sunset"], [0.81, "dusk"], [0.875, "night"], [1, "night"],
];

const STATE_TIME: Record<SkyState, number> = { dawn: 0.27, day: 0.5, sunset: 0.735, dusk: 0.81, night: 0 };

const wrap = (time01: number): number => time01 - Math.floor(time01);

export function stateAt(time01: number): SkyState {
  const t = wrap(time01);
  if (t < 0.2 || t >= 0.85) return "night";
  if (t < 0.32) return "dawn";
  if (t < 0.68) return "day";
  return t < 0.79 ? "sunset" : "dusk";
}

export function timeFor(mode: SkyMode, elapsedSeconds: number, date: Date): number {
  if (mode === "cycle") return wrap(CYCLE_START + elapsedSeconds / DAY_SECONDS);
  if (mode === "local") return (date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds()) / 86400;
  return STATE_TIME[mode];
}

/** What a weather does to a clear sky. Every field blends linearly, so weathers can fade into one another. */
export interface Mood { grey: number; dim: number; sun: number; hemi: number; fogNear: number; fogFar: number; lift: number; cloudGrey: number }

export const MOODS: Record<Weather, Mood> = {
  clear: { grey: 0, dim: 0, sun: 1, hemi: 1, fogNear: 1, fogFar: 1, lift: 0, cloudGrey: 0 },
  cloudy: { grey: 0.06, dim: 0, sun: 0.94, hemi: 1.02, fogNear: 1, fogFar: 1, lift: 0, cloudGrey: 0 },
  petals: { grey: 0, dim: 0, sun: 1, hemi: 1.03, fogNear: 1, fogFar: 1, lift: 0.02, cloudGrey: 0 },
  overcast: { grey: 0.8, dim: 0.14, sun: 0.28, hemi: 1.2, fogNear: 0.7, fogFar: 0.7, lift: 0, cloudGrey: 0.5 },
  rain: { grey: 0.82, dim: 0.27, sun: 0.2, hemi: 1.12, fogNear: 0.45, fogFar: 0.55, lift: 0, cloudGrey: 0.7 },
  mist: { grey: 0.28, dim: 0, sun: 0.55, hemi: 1.15, fogNear: 0.1, fogFar: 0.23, lift: 0.3, cloudGrey: 0.1 },
};

export interface SkySample extends SkyKey {
  /** Toward the key light (sun by day, moon by night). */
  sunDir: THREE.Vector3;
  /** Toward the low warm rim light. */
  rimDir: THREE.Vector3;
  /** Toward the sun's disc, which sets far lower than the key light ever goes. */
  discDir: THREE.Vector3;
  moonDir: THREE.Vector3;
}

export function createSkySample(): SkySample {
  const sample = { rimDir: new THREE.Vector3(0, 0, 1), sunDir: new THREE.Vector3(0, 1, 0), discDir: new THREE.Vector3(0, 1, 0), moonDir: new THREE.Vector3() } as SkySample;
  for (const name of COLOR_KEYS) sample[name] = new THREE.Color();
  for (const name of NUMBER_KEYS) sample[name] = 0;
  return sample;
}

const DEG = Math.PI / 180;
function direction(out: THREE.Vector3, azimuth: number, elevation: number): void {
  const flat = Math.cos(elevation * DEG);
  out.set(Math.sin(azimuth * DEG) * flat, Math.sin(elevation * DEG), Math.cos(azimuth * DEG) * flat);
}

/** Washes a colour toward a cool grey of the same brightness, then darkens it. */
function weathered(color: THREE.Color, grey: number, dim: number): void {
  const lum = color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722;
  const light = 1 - dim;
  color.setRGB(
    (color.r + (lum * 0.93 - color.r) * grey) * light,
    (color.g + (lum * 1.0 - color.g) * grey) * light,
    (color.b + (lum * 1.13 - color.b) * grey) * light,
  );
}

const WHITE = new THREE.Color(0xffffff);

export function sampleSky(time01: number, weather: Weather | Mood, out: SkySample): SkySample {
  const t = wrap(time01);
  let next = 1;
  while (next < STOPS.length - 1 && t >= STOPS[next][0]) next++;
  const [t0, from] = STOPS[next - 1];
  const [t1, to] = STOPS[next];
  const linear = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  const f = linear * linear * (3 - 2 * linear);
  const a = SKY_KEYS[from];
  const b = SKY_KEYS[to];
  for (const name of COLOR_KEYS) out[name].lerpColors(a[name], b[name], f);
  for (const name of NUMBER_KEYS) out[name] = a[name] + (b[name] - a[name]) * f;

  const mood = typeof weather === "string" ? MOODS[weather] : weather;
  for (const name of COLOR_KEYS) weathered(out[name], mood.grey, mood.dim);
  out.cloudLight.multiplyScalar(1 - mood.cloudGrey * 0.45);
  out.cloudShade.multiplyScalar(1 - mood.cloudGrey * 0.55);
  const lift = mood.lift * (1 - out.night * 0.8);
  out.fog.lerp(WHITE, lift);
  out.horizon.lerp(out.fog, Math.min(1, mood.lift * 2));
  out.below.lerp(out.fog, Math.min(1, mood.lift * 2));
  out.sunIntensity *= mood.sun;
  out.rimIntensity *= mood.sun * mood.sun * Math.max(0, 1 - mood.grey);
  out.hemiIntensity *= mood.hemi;
  out.glowAmount *= Math.max(0, 1 - mood.grey * 1.15);
  out.stars *= Math.max(0, 1 - mood.grey * 1.2);
  out.fogNear *= mood.fogNear;
  out.fogFar *= mood.fogFar;

  direction(out.sunDir, out.sunAzimuth, out.sunElevation);
  direction(out.discDir, (0.5 - t) * 360, Math.sin((t - 0.25) * Math.PI * 2) * 52 + 2.5);
  direction(out.moonDir, 148, 34);
  // The rim comes level from wherever the sun's disc is, so it warms walls and leaves the ground's colour alone.
  out.rimDir.set(out.discDir.x, 0, out.discDir.z).normalize().setY(0.1).normalize();
  return out;
}

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = gl_Position.w;
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uZenith, uMiddle, uHorizon, uBelow, uGlow, uDisc, uCloud;
uniform vec3 uSunDir, uMoonDir;
uniform float uGlowAmount, uStars, uNight, uTime, uVeil, uLayers;
varying vec3 vDir;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col;
  if (y >= 0.0) {
    col = mix(uHorizon, uMiddle, smoothstep(0.0, 0.18, y));
    // Away from the sun the upper colour comes down sooner, so evening runs from peach through pink to lavender.
    float away = 0.5 - 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5));
    col = mix(col, uZenith, smoothstep(0.08 - 0.05 * away, 0.52 - 0.14 * away, y));
  } else {
    // The world floats: below is more sky, a soft bed of far haze, never a floor.
    col = mix(uHorizon, uBelow, smoothstep(0.0, 0.55, -y));
  }

  // Long soft streaks of distant cloud, lying along the horizon and thinning upward.
  float band = smoothstep(0.34, 0.02, abs(y + 0.03));
  float deck = smoothstep(0.02, 0.3, -y) * smoothstep(0.95, 0.45, -y);
  if (band + deck > 0.001) {
    float n = noise(vec3(d.x * 3.2, y * 22.0, d.z * 3.2) + vec3(uTime * 0.004, 0.0, 0.0));
    n = n * 0.65 + noise(vec3(d.x * 8.0, y * 46.0, d.z * 8.0)) * 0.35;
    col = mix(col, uCloud, smoothstep(0.5, 0.82, n) * band * 0.42);
    float m = noise(d * vec3(4.5, 11.0, 4.5) + vec3(uTime * 0.003, 7.0, 0.0));
    col = mix(col, uCloud, smoothstep(0.45, 0.85, m) * deck * 0.22);
  }

  if (uLayers > 0.01) {
    // Mist and overcast lie in banks: a heavy ceiling, a pale shelf at eye height and dimmer depths under it.
    float h = y + (noise(vec3(d.x * 2.6, y * 7.0, d.z * 2.6) + vec3(uTime * 0.006, 0.0, 0.0)) - 0.5) * 0.16;
    float shelf = exp(-pow((h - 0.03) / 0.07, 2.0)) + 0.7 * exp(-pow((h + 0.42) / 0.09, 2.0));
    float dark = 0.75 * smoothstep(0.08, 0.5, h) + exp(-pow((h + 0.2) / 0.1, 2.0)) + smoothstep(0.55, 0.95, -h);
    col *= 1.0 - 0.2 * uLayers * min(dark, 1.0);
    col = mix(col, min(col * 1.22 + 0.03, vec3(1.0)), uLayers * min(shelf, 1.0));
  }

  float toSun = max(dot(d, uSunDir), 0.0);
  float flatSun = max(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0);
  float horizonGlow = pow(flatSun, 3.0) * exp(-abs(y - 0.02) * 6.5);
  float wide = pow(toSun, 7.0) * 0.4 + pow(toSun, 90.0) * 0.45;
  col = mix(col, uGlow, clamp((horizonGlow * 0.8 + wide) * uGlowAmount, 0.0, 0.92));
  col = mix(col, uDisc, smoothstep(0.99925, 0.99955, toSun) * (1.0 - uNight) * (1.0 - uVeil) * smoothstep(-0.05, 0.01, uSunDir.y));

  if (uNight > 0.3) {
    // A moon with softly squared shoulders, so it belongs with the blocks.
    vec3 right = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(right, uMoonDir);
    float facing = step(0.9, dot(d, uMoonDir));
    vec2 m = vec2(dot(d, right), dot(d, up)) / 0.03;
    float r = pow(pow(abs(m.x), 4.0) + pow(abs(m.y), 4.0), 0.25);
    float moon = (1.0 - smoothstep(0.9, 1.0, r)) * facing;
    float crater = step(length(m - vec2(0.3, 0.25)), 0.24) + step(length(m + vec2(0.35, 0.05)), 0.17) + step(length(m - vec2(0.05, -0.45)), 0.13);
    vec3 face = vec3(0.78, 0.82, 0.93) - 0.12 * crater;
    float show = smoothstep(0.3, 0.9, uNight) * (1.0 - uVeil);
    float halo = pow(max(dot(d, uMoonDir), 0.0), 60.0);
    col += vec3(0.07, 0.09, 0.18) * halo * show;
    col = mix(col, face, moon * show);
  }

  if (uStars > 0.01) {
    // Square stars on the faces of a cube around the world.
    vec3 a = abs(d);
    float major = max(a.x, max(a.y, a.z));
    vec2 uv = (a.x == major ? d.yz : a.y == major ? d.xz : d.xy) / major;
    float face = a.x == major ? 1.0 + sign(d.x) : a.y == major ? 4.0 + sign(d.y) : 7.0 + sign(d.z);
    vec2 grid = uv * 72.0;
    vec3 id = vec3(floor(grid), face);
    float h = hash(id);
    if (h > 0.975) {
      vec2 at = vec2(hash(id + 3.1), hash(id + 5.7)) * 0.6 + 0.2;
      vec2 off = abs(fract(grid) - at);
      float size = h > 0.996 ? 0.17 : 0.095;
      float star = 1.0 - step(size, max(off.x, off.y));
      float twinkle = 0.75 + 0.25 * sin(uTime * (0.7 + 2.0 * hash(id + 9.0)) + h * 400.0);
      col = mix(col, vec3(0.86, 0.9, 1.0), star * twinkle * uStars * smoothstep(-0.3, 0.12, y));
    }
  }

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
}`;

export interface SkyDome {
  mesh: THREE.Mesh;
  /** `veil` hides the sun and moon behind cloud, `layers` banks the sky for mist and overcast; both 0 to 1. */
  update(sample: SkySample, time: number, veil: number, layers: number): void;
  dispose(): void;
}

export function createSkyDome(): SkyDome {
  const uniforms = {
    uZenith: { value: new THREE.Color() }, uMiddle: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
    uBelow: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uDisc: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uGlowAmount: { value: 0 }, uStars: { value: 0 }, uNight: { value: 0 }, uTime: { value: 0 }, uVeil: { value: 0 }, uLayers: { value: 0 },
  };
  const geometry = new THREE.SphereGeometry(1, 32, 24);
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "sky";
  mesh.frustumCulled = false;
  // Drawn after solid things so only the pixels that are really sky get shaded.
  mesh.renderOrder = 1000;
  return {
    mesh,
    update(sample, time, veil, layers) {
      uniforms.uLayers.value = layers;
      uniforms.uZenith.value.copy(sample.zenith);
      uniforms.uMiddle.value.copy(sample.middle);
      uniforms.uHorizon.value.copy(sample.horizon);
      uniforms.uBelow.value.copy(sample.below);
      uniforms.uGlow.value.copy(sample.glow);
      uniforms.uDisc.value.copy(sample.sunColor).lerp(WHITE, 0.55);
      uniforms.uCloud.value.copy(sample.cloudLight).lerp(sample.horizon, 0.4);
      uniforms.uSunDir.value.copy(sample.discDir);
      uniforms.uMoonDir.value.copy(sample.moonDir);
      uniforms.uGlowAmount.value = sample.glowAmount;
      uniforms.uStars.value = sample.stars;
      uniforms.uNight.value = sample.night;
      uniforms.uTime.value = time;
      uniforms.uVeil.value = veil;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
