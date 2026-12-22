/**
 * Chunky clouds: a handful of shapes made of softly rounded blocks, instanced above and below the islands.
 * They drift in the vertex shader, so they cost no work on the CPU.
 */
import * as THREE from "three";
import { hash2 } from "../voxel/noise";
import type { SkySample } from "./sky";

const SHAPES = 6;
const PER_SHAPE = 9;
/** Clouds wrap round inside this distance, far enough out that haze hides the jump. */
const SPAN = 520;

/** A box with its edges rounded, pushed into shared arrays. */
function roundedBox(out: number[], normals: number[], index: number[], cx: number, cy: number, cz: number, w: number, h: number, d: number, radius: number): void {
  const box = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3);
  const position = box.getAttribute("position");
  const base = out.length / 3;
  const half = [w / 2, h / 2, d / 2];
  const r = Math.min(radius, ...half);
  const p = [0, 0, 0];
  const inner = [0, 0, 0];
  for (let v = 0; v < position.count; v++) {
    p[0] = position.getX(v);
    p[1] = position.getY(v);
    p[2] = position.getZ(v);
    for (let a = 0; a < 3; a++) {
      // The box's two middle rows of vertices become the edges of the rounded corners.
      const t = p[a];
      p[a] = Math.sign(t) * (Math.abs(t) > 0.4 ? half[a] : half[a] - r);
      inner[a] = Math.min(half[a] - r, Math.max(r - half[a], p[a]));
    }
    const nx = p[0] - inner[0], ny = p[1] - inner[1], nz = p[2] - inner[2];
    const length = Math.hypot(nx, ny, nz) || 1;
    out.push(cx + inner[0] + (nx / length) * r, cy + inner[1] + (ny / length) * r, cz + inner[2] + (nz / length) * r);
    normals.push(nx / length, ny / length, nz / length);
  }
  const source = box.getIndex();
  if (source) for (let i = 0; i < source.count; i++) index.push(base + source.getX(i));
  box.dispose();
}

/** A long flat base with two or three stacked puffs on it, about one unit per metre at scale 1. */
function shape(seed: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const rand = (n: number): number => hash2(seed * 31 + n, seed + 7 * n);
  const length = 19 + rand(1) * 9;
  roundedBox(positions, normals, index, 0, 1.6, 0, length, 3.6, 12 + rand(2) * 4, 1.3);
  const puffs = 3 + Math.floor(rand(3) * 2);
  for (let i = 0; i < puffs; i++) {
    const x = ((i + 0.5) / puffs - 0.5) * length * 0.82 + (rand(10 + i) - 0.5) * 3;
    const middle = 1 - Math.abs((i + 0.5) / puffs - 0.5) * 1.2;
    const w = 6 + rand(20 + i) * 4;
    const h = 3 + middle * 5 * (0.6 + rand(30 + i) * 0.5);
    roundedBox(positions, normals, index, x, 2.6 + h / 2, (rand(40 + i) - 0.5) * 5, w, h, 7 + rand(50 + i) * 5, 1.5);
    if (h > 4.5) roundedBox(positions, normals, index, x + (rand(60 + i) - 0.5) * 3, 2.6 + h + 1, (rand(70 + i) - 0.5) * 2, w * 0.58, 3, 6, 1.3);
  }
  roundedBox(positions, normals, index, length * 0.5, 1.2, 2, 7, 2.4, 8, 1);
  roundedBox(positions, normals, index, -length * 0.48, 1.4, -2, 8, 2.8, 9, 1.1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  return geometry;
}

const VERTEX = /* glsl */ `
attribute vec4 aPlace; // x, y, z, scale
attribute vec2 aKind;  // rank (when it appears as the sky fills), drift speed
uniform float uDrift, uCover, uSwell;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vHeight;
void main() {
  vec3 centre = aPlace.xyz;
  centre.x = mod(centre.x + uDrift * aKind.y + ${SPAN}.0, ${SPAN * 2}.0) - ${SPAN}.0;
  float present = smoothstep(aKind.x - 0.12, aKind.x + 0.02, uCover);
  vec3 world = centre + position * aPlace.w * present * uSwell;
  vWorld = world;
  vNormal = normal;
  vHeight = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uLight, uShade, uHaze, uGlow, uSunDir;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vHeight;
void main() {
  vec3 n = normalize(vNormal);
  vec3 toCloud = vWorld - cameraPosition;
  float range = length(toCloud);
  float facing = dot(n, uSunDir) * 0.5 + 0.5;
  float lit = clamp(0.35 * facing + 0.5 * (n.y * 0.5 + 0.5) + 0.04 * vHeight, 0.0, 1.0);
  vec3 col = mix(uShade, uLight, smoothstep(0.12, 0.85, lit));
  // Warm light catches the sides turned to a low sun.
  float toSun = max(dot(toCloud / range, uSunDir), 0.0);
  col += uGlow * (pow(toSun, 3.0) * 0.18 + max(dot(n, uSunDir), 0.0) * 0.08);
  float haze = smoothstep(90.0, ${SPAN}.0, range);
  col = mix(col, uHaze, haze * 0.88);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export interface Clouds {
  group: THREE.Group;
  /** `cover` is how much of the sky is filled, 0 to 1. `drift` is metres travelled by the breeze so far. */
  update(sample: SkySample, drift: number, cover: number): void;
  dispose(): void;
}

export function createClouds(): Clouds {
  const uniforms = {
    uDrift: { value: 0 }, uCover: { value: 0.6 }, uSwell: { value: 1 },
    uLight: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, toneMapped: false });
  const group = new THREE.Group();
  group.name = "clouds";
  const geometries: THREE.InstancedBufferGeometry[] = [];

  for (let s = 0; s < SHAPES; s++) {
    const source = shape(s + 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", source.getAttribute("position"));
    geometry.setAttribute("normal", source.getAttribute("normal"));
    geometry.setIndex(source.getIndex());
    const place = new Float32Array(PER_SHAPE * 4);
    const kind = new Float32Array(PER_SHAPE * 2);
    for (let i = 0; i < PER_SHAPE; i++) {
      const n = s * PER_SHAPE + i;
      const total = SHAPES * PER_SHAPE;
      // Spread by golden angle so no part of the horizon is left bare.
      const angle = n * 2.39996;
      // Three layers: a sea of cloud under the islands, a middle distance, and a few high overhead.
      const layer = n % 5;
      const below = layer < 2;
      const radius = below ? 90 + hash2(n, 3) * 330 : 150 + hash2(n, 3) * 290;
      const y = below ? -105 + hash2(n, 5) * 55 : layer === 4 ? 95 + hash2(n, 5) * 50 : 14 + hash2(n, 5) * 60;
      place.set([Math.cos(angle) * radius, y, Math.sin(angle) * radius, (below ? 1.5 : 1.1) + hash2(n, 9) * 0.9], i * 4);
      kind.set([((n * 17) % total) / total, 0.6 + hash2(n, 11) * 0.8], i * 2);
    }
    geometry.setAttribute("aPlace", new THREE.InstancedBufferAttribute(place, 4));
    geometry.setAttribute("aKind", new THREE.InstancedBufferAttribute(kind, 2));
    geometry.instanceCount = PER_SHAPE;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
    geometries.push(geometry);
  }

  return {
    group,
    update(sample, drift, cover) {
      uniforms.uDrift.value = drift;
      uniforms.uCover.value = cover;
      uniforms.uSwell.value = 1 + Math.max(0, cover - 0.75) * 2.2;
      uniforms.uLight.value.copy(sample.cloudLight);
      uniforms.uShade.value.copy(sample.cloudShade);
      uniforms.uHaze.value.copy(sample.horizon).lerp(sample.middle, 0.5);
      uniforms.uGlow.value.copy(sample.glow).multiplyScalar(sample.glowAmount);
      uniforms.uSunDir.value.copy(sample.sunDir);
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      material.dispose();
    },
  };
}
