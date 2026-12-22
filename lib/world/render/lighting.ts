/**
 * One sun (or moon) with a soft shadow that travels with the person, a sky and ground fill, a low warm rim from the
 * sun's side, and a small pool of warm lamps.
 * Assumes renderer.shadowMap.enabled with PCFShadowMap, NoToneMapping and sRGB output.
 */
import * as THREE from "three";
import type { Quality, Vec3 } from "../contracts";
import type { SkySample } from "./sky";

export interface LampPoint { x: number; y: number; z: number; color: number; radius: number }

const SHADOW: Record<Quality, { half: number; map: number }> = {
  low: { half: 34, map: 1024 },
  medium: { half: 42, map: 2048 },
  auto: { half: 42, map: 2048 },
  high: { half: 52, map: 3072 },
};
const LAMPS = 6;
const REACH = 140;

export interface Lighting {
  update(dt: number, sample: SkySample, focus: Vec3): void;
  setQuality(quality: Quality): void;
  setLamps(points: readonly LampPoint[]): void;
  dispose(): void;
}

interface Slot { light: THREE.PointLight; point: LampPoint | null; power: number }

export function createLighting(scene: THREE.Scene, quality: Quality): Lighting {
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 3;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  const rim = new THREE.DirectionalLight(0xffffff, 0);
  scene.add(sun, sun.target, hemi, rim, rim.target);

  const slots: Slot[] = Array.from({ length: LAMPS }, () => {
    const light = new THREE.PointLight(0xffc070, 0, 8, 1.6);
    // Always present, so the shader never recompiles when a lamp comes on.
    scene.add(light);
    return { light, point: null, power: 0 };
  });
  let lamps: readonly LampPoint[] = [];
  const wanted: LampPoint[] = [];
  const distances: number[] = [];

  let half = 0;
  const apply = (next: Quality): void => {
    const config = SHADOW[next];
    half = config.half;
    const camera = sun.shadow.camera;
    camera.left = camera.bottom = -half;
    camera.right = camera.top = half;
    camera.near = 1;
    camera.far = REACH * 2;
    camera.updateProjectionMatrix();
    if (sun.shadow.mapSize.x !== config.map) {
      sun.shadow.mapSize.set(config.map, config.map);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    // Roughly one and a half texels: enough to stop acne on flat tops without lifting shadows off their blocks.
    sun.shadow.normalBias = (half * 2 / config.map) * 1.6;
  };
  apply(quality);

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const at = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  /** Keeps the six lamps nearest the person, without sorting or allocating. */
  const choose = (focus: Vec3): void => {
    wanted.length = 0;
    distances.length = 0;
    for (const lamp of lamps) {
      const d = (lamp.x - focus.x) ** 2 + (lamp.y - focus.y) ** 2 + (lamp.z - focus.z) ** 2;
      let i = wanted.length;
      while (i > 0 && distances[i - 1] > d) i--;
      if (i >= LAMPS) continue;
      for (let j = Math.min(wanted.length, LAMPS - 1); j > i; j--) {
        wanted[j] = wanted[j - 1];
        distances[j] = distances[j - 1];
      }
      wanted[i] = lamp;
      distances[i] = d;
    }
  };

  const slotFor = (point: LampPoint | null): Slot | null => {
    for (const slot of slots) if (slot.point === point) return slot;
    return null;
  };

  return {
    update(dt, sample, focus) {
      // Snap the shadow's centre to whole texels in the light's own frame, so edges hold still while walking.
      forward.copy(sample.sunDir).negate();
      right.crossVectors(forward, UP).normalize();
      up.crossVectors(right, forward);
      const texel = (half * 2) / sun.shadow.mapSize.x;
      at.set(focus.x, focus.y, focus.z);
      const x = Math.round(at.dot(right) / texel) * texel;
      const y = Math.round(at.dot(up) / texel) * texel;
      const z = at.dot(forward);
      at.copy(right).multiplyScalar(x).addScaledVector(up, y).addScaledVector(forward, z);
      sun.target.position.copy(at);
      sun.position.copy(at).addScaledVector(sample.sunDir, REACH);
      sun.color.copy(sample.sunColor);
      sun.intensity = sample.sunIntensity;
      hemi.color.copy(sample.skyAmbient);
      hemi.groundColor.copy(sample.groundAmbient);
      hemi.intensity = sample.hemiIntensity;
      // Its target stays at the world's origin: only the direction matters without shadows.
      rim.position.copy(sample.rimDir);
      rim.color.copy(sample.rimColor);
      rim.intensity = sample.rimIntensity;

      const dark = THREE.MathUtils.smoothstep(sample.night, 0.3, 0.8);
      if (dark > 0) choose(focus);
      else wanted.length = 0;
      const rate = Math.min(1, dt * 3);
      for (const slot of slots) {
        const keep = slot.point !== null && wanted.includes(slot.point);
        slot.power += ((keep ? 1 : 0) - slot.power) * rate;
        if (!keep && slot.power < 0.02) {
          slot.point = null;
          slot.power = 0;
        }
      }
      for (const lamp of wanted) {
        if (slotFor(lamp)) continue;
        const free = slotFor(null);
        if (!free) break;
        free.point = lamp;
        free.light.position.set(lamp.x, lamp.y, lamp.z);
        free.light.color.setHex(lamp.color);
        free.light.distance = lamp.radius * 1.6;
      }
      for (const slot of slots) slot.light.intensity = slot.point ? slot.power * dark * slot.point.radius * 2.2 : 0;
    },
    setQuality: apply,
    setLamps(points) {
      lamps = points;
      for (const slot of slots) {
        slot.point = null;
        slot.power = 0;
      }
    },
    dispose() {
      sun.shadow.map?.dispose();
      sun.dispose();
      hemi.dispose();
      rim.dispose();
      for (const slot of slots) {
        slot.light.dispose();
        scene.remove(slot.light);
      }
      scene.remove(sun, sun.target, hemi, rim, rim.target);
    },
  };
}
