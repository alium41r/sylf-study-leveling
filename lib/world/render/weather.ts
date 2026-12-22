/**
 * Rain, blown petals, mist wisps and splashes. Every particle is animated in its vertex shader and wraps round the
 * camera or the person, so the whole lot costs a few uniforms a frame.
 */
import * as THREE from "three";
import type { Quality, Vec3 } from "../contracts";
import { hash2 } from "../voxel/noise";
import type { SkySample } from "./sky";

const RAIN_VERTEX = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime, uWind;
varying float vAlpha;
void main() {
  vec3 box = vec3(30.0, 22.0, 30.0);
  vec3 fall = vec3(2.2 * uWind, -16.0 - 4.0 * aSeed.y, 0.8 * uWind);
  vec3 p = cameraPosition + (fract(aSeed + fall * uTime / box - cameraPosition / box) - 0.5) * box;
  vec3 along = normalize(fall);
  vec3 side = normalize(cross(along, p - cameraPosition));
  float range = length(p - cameraPosition);
  vAlpha = smoothstep(3.0, 6.5, range) * (1.0 - smoothstep(11.0, 16.0, range)) * (1.0 - position.y);
  p += side * position.x * 0.019 - along * position.y * 0.9;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const RAIN_FRAGMENT = /* glsl */ `
uniform vec3 uTint;
uniform float uAmount;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(uTint, vAlpha * uAmount * 0.85);
  #include <colorspace_fragment>
}`;

const PETAL_VERTEX = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime, uWind;
varying float vShade, vAlpha, vKind;
void main() {
  vec3 box = vec3(30.0, 15.0, 30.0);
  vec3 drift = vec3(1.7, -0.75, 0.55) * (0.7 + 0.6 * aSeed.x) * uTime;
  float phase = aSeed.z * 6.283;
  vec3 p = cameraPosition + (fract(aSeed + drift / box - cameraPosition / box) - 0.5) * box;
  p += vec3(sin(uTime * 1.3 + phase), sin(uTime * 2.1 + phase) * 0.4, cos(uTime * 1.1 + phase)) * 0.45 * uWind;
  float spin = uTime * (1.4 + aSeed.y * 2.0) + phase;
  vec3 a = normalize(vec3(cos(spin), sin(spin * 0.7), sin(spin)));
  vec3 b = normalize(cross(a, vec3(0.3, 1.0, sin(spin * 0.6))));
  vec3 corner = a * position.x * 0.2 + b * position.y * 0.14;
  vShade = 0.82 + 0.18 * abs(cross(a, b).y);
  vKind = fract(aSeed.x * 7.0);
  float range = length(p - cameraPosition);
  vAlpha = smoothstep(1.8, 3.6, range) * (1.0 - smoothstep(11.0, 15.0, range));
  gl_Position = projectionMatrix * viewMatrix * vec4(p + corner, 1.0);
}`;

const PETAL_FRAGMENT = /* glsl */ `
uniform vec3 uTint;
uniform float uAmount;
varying float vShade, vAlpha, vKind;
void main() {
  vec3 col = vKind > 0.66 ? vec3(1.0, 0.62, 0.55) : vKind > 0.33 ? vec3(0.88, 0.42, 0.52) : vec3(0.73, 0.29, 0.35);
  gl_FragColor = vec4(col * uTint * vShade, vAlpha * uAmount);
  #include <colorspace_fragment>
}`;

const SPLASH_VERTEX = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime;
uniform vec3 uFocus;
varying vec2 vAt;
varying float vLife;
void main() {
  float beat = uTime * 1.7 + aSeed.z;
  vLife = fract(beat);
  vec2 box = vec2(20.0);
  vec2 spot = fract(aSeed.xy + floor(beat) * vec2(0.618, 0.414));
  vec2 xz = uFocus.xz + (fract(spot - uFocus.xz / box) - 0.5) * box;
  vAt = position.xy * 2.0;
  float size = 0.05 + 0.17 * vLife;
  vec3 p = vec3(xz.x + position.x * size, uFocus.y + 0.04, xz.y - position.y * size);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const SPLASH_FRAGMENT = /* glsl */ `
uniform vec3 uTint;
uniform float uAmount;
varying vec2 vAt;
varying float vLife;
void main() {
  // Square ripples, to match the blocks they land on.
  float d = max(abs(vAt.x), abs(vAt.y));
  float ring = step(0.72, d);
  gl_FragColor = vec4(uTint, ring * (1.0 - vLife) * uAmount * 0.3);
  #include <colorspace_fragment>
}`;

const WISP_VERTEX = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime;
uniform vec3 uFocus;
varying vec2 vAt;
varying float vAlpha, vSeed;
void main() {
  vec3 box = vec3(90.0, 1.0, 90.0);
  vec3 p = uFocus;
  p.xz += (fract(aSeed.xz + vec2(uTime * 0.006 * (0.5 + aSeed.y), 0.0) - uFocus.xz / box.xz) - 0.5) * box.xz;
  p.y += -7.0 + aSeed.y * aSeed.y * 13.0;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float range = -mv.z;
  mv.xy += position.xy * vec2(20.0, 5.0) * (0.6 + 0.8 * aSeed.x);
  vAt = position.xy * 2.0;
  vSeed = aSeed.x * 20.0;
  vec2 from = abs(p.xz - uFocus.xz) / (box.xz * 0.5);
  vAlpha = smoothstep(7.0, 20.0, range) * (1.0 - smoothstep(0.65, 1.0, max(from.x, from.y)));
  gl_Position = projectionMatrix * mv;
}`;

const WISP_FRAGMENT = /* glsl */ `
uniform vec3 uTint;
uniform float uAmount;
varying vec2 vAt;
varying float vAlpha, vSeed;
void main() {
  float lumps = 0.7 + 0.3 * sin(vAt.x * 5.0 + vSeed) * sin(vAt.y * 3.0 + vSeed * 1.7);
  float soft = max(0.0, 1.0 - dot(vAt, vAt));
  gl_FragColor = vec4(uTint, soft * soft * lumps * vAlpha * uAmount * 0.55);
  #include <colorspace_fragment>
}`;

export interface WeatherAmounts { rain: number; petals: number; mist: number }

export interface WeatherEffects {
  group: THREE.Group;
  update(sample: SkySample, time: number, focus: Vec3, wind: number, amounts: WeatherAmounts): void;
  /** `calm` thins out moving things for people who ask for less motion. */
  setDensity(quality: Quality, calm: boolean): void;
  dispose(): void;
}

interface Effect { mesh: THREE.Mesh; geometry: THREE.InstancedBufferGeometry; material: THREE.ShaderMaterial; count: number }

export function createWeatherEffects(quality: Quality, calm: boolean): WeatherEffects {
  const group = new THREE.Group();
  group.name = "weather";
  const shared = { uTime: { value: 0 }, uWind: { value: 0.5 }, uFocus: { value: new THREE.Vector3() } };

  const make = (count: number, salt: number, shape: THREE.PlaneGeometry, vertexShader: string, fragmentShader: string): Effect => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", shape.getAttribute("position"));
    geometry.setIndex(shape.getIndex());
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < seeds.length; i++) seeds[i] = hash2(i, salt);
    geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 3));
    const uniforms = { ...shared, uTint: { value: new THREE.Color() }, uAmount: { value: 0 } };
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 2000;
    group.add(mesh);
    return { mesh, geometry, material, count };
  };

  const rain = make(1500, 101, new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), RAIN_VERTEX, RAIN_FRAGMENT);
  const petals = make(620, 202, new THREE.PlaneGeometry(1, 1), PETAL_VERTEX, PETAL_FRAGMENT);
  const splashes = make(170, 303, new THREE.PlaneGeometry(1, 1), SPLASH_VERTEX, SPLASH_FRAGMENT);
  const wisps = make(34, 404, new THREE.PlaneGeometry(1, 1), WISP_VERTEX, WISP_FRAGMENT);
  const effects = [rain, petals, splashes, wisps];

  const setDensity = (next: Quality, less: boolean): void => {
    const share = (next === "low" ? 0.55 : 1) * (less ? 0.4 : 1);
    for (const effect of effects) effect.geometry.instanceCount = Math.round(effect.count * share);
  };
  setDensity(quality, calm);

  const show = (effect: Effect, amount: number, tint: THREE.Color): void => {
    effect.mesh.visible = amount > 0.01;
    effect.material.uniforms.uAmount.value = amount;
    (effect.material.uniforms.uTint.value as THREE.Color).copy(tint);
  };
  const tint = new THREE.Color();

  return {
    group,
    update(sample, time, focus, wind, amounts) {
      shared.uTime.value = time;
      shared.uWind.value = wind;
      shared.uFocus.value.set(focus.x, focus.y, focus.z);
      const night = 1 - sample.night * 0.55;
      tint.setRGB(0.78, 0.86, 1.0).multiplyScalar(night);
      show(rain, amounts.rain, tint);
      show(splashes, amounts.rain, tint);
      tint.copy(sample.sunColor).lerp(sample.skyAmbient, 0.4).lerp(WHITE, 0.45).multiplyScalar(1 - sample.night * 0.5);
      show(petals, amounts.petals, tint);
      tint.copy(sample.fog).lerp(WHITE, 0.3 * (1 - sample.night));
      show(wisps, amounts.mist, tint);
    },
    setDensity,
    dispose() {
      for (const effect of effects) {
        effect.geometry.dispose();
        effect.material.dispose();
      }
    },
  };
}

const WHITE = new THREE.Color(0xffffff);
