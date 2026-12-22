/**
 * The far archipelago: the five neighbour islands nobody has claimed, and small hazy islets further out.
 * Built once from coarse cells and drawn in a single call.
 */
import * as THREE from "three";
import { B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { createGrid, fillBox, setBlock } from "../voxel/grid";
import { meshGrid } from "../voxel/mesh";
import { hash2 } from "../voxel/noise";
import type { SkySample } from "./sky";

type Feature = "none" | "tree" | "blossom" | "ruin";
interface Site { x: number; y: number; z: number; radius: number; cell: number; feature: Feature; haze: number }

/** North, west and east clusters, kept far, small and pale so only real places look like places to go. */
const NEIGHBOURS: readonly Site[] = [
  { x: -69, y: 1, z: -153, radius: 10, cell: 2, feature: "none", haze: 0.42 },
  { x: 24, y: 1, z: -168, radius: 9, cell: 2, feature: "none", haze: 0.45 },
  { x: -141, y: -1, z: -105, radius: 9, cell: 2, feature: "none", haze: 0.42 },
  { x: 147, y: 0, z: -60, radius: 10, cell: 2, feature: "none", haze: 0.42 },
  { x: 144, y: -2, z: 57, radius: 9, cell: 2, feature: "none", haze: 0.42 },
];

/** Bearing in degrees from north, distance, height, radius. */
const FAR: readonly (readonly [number, number, number, number, Feature])[] = [
  [-22, 240, 48, 11, "tree"], [16, 330, 70, 14, "ruin"], [52, 210, 22, 9, "blossom"], [97, 300, -46, 15, "tree"],
  [138, 230, 38, 10, "none"], [178, 380, 4, 18, "tree"], [-138, 260, -62, 13, "ruin"], [-98, 320, 30, 12, "blossom"],
  [-62, 190, -34, 8, "tree"], [-44, 420, 112, 16, "none"],
];

const SITES: readonly Site[] = [
  ...NEIGHBOURS,
  ...FAR.map(([bearing, distance, y, radius, feature]): Site => {
    const angle = (bearing * Math.PI) / 180;
    return { x: Math.sin(angle) * distance, y, z: -Math.cos(angle) * distance, radius, cell: radius / 6, feature, haze: 0.2 };
  }),
];

function lump(grid: VoxelGrid, cx: number, cy: number, cz: number, r: number, flat: number, block: number): void {
  for (let y = Math.floor(cy - r * flat); y <= cy + r * flat; y++)
    for (let z = Math.floor(cz - r); z <= cz + r; z++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++)
        if (Math.hypot((x - cx) / r, (y - cy) / (r * flat), (z - cz) / r) <= 1) setBlock(grid, x, y, z, block);
}

/** A little floating island whose grass surface is at the site's height. */
function build(site: Site, seed: number): VoxelGrid {
  const r = Math.round(site.radius / site.cell);
  const wide = r * 2 + 3;
  const deep = Math.ceil(r * 1.9) + 2;
  const grid = createGrid(`distant-${seed}`, site.cell, { x: site.x - (wide / 2) * site.cell, y: site.y - deep * site.cell, z: site.z - (wide / 2) * site.cell }, wide, deep + 12, wide);
  const mid = (wide - 1) / 2;
  for (let z = 0; z < wide; z++)
    for (let x = 0; x < wide; x++) {
      const edge = Math.hypot(x - mid, z - mid) / r + (hash2((x >> 1) + 64 * (z >> 1), seed) - 0.5) * 0.3;
      if (edge > 1) continue;
      const depth = Math.max(2, Math.round((1 - edge * edge) * r * 1.35 + hash2((x >> 1) + 64 * (z >> 1), seed + 40) * 3));
      for (let d = 0; d < depth; d++) setBlock(grid, x, deep - 1 - d, z, d === 0 ? B.grass : d <= r * 0.3 ? B.soil : d <= r * 0.75 ? B.rock : B.rockDark);
    }
  const m = Math.round(mid);
  // One low terrace gives the silhouette a second step.
  if (r > 4) lump(grid, m - r * 0.35, deep, m - r * 0.2, r * 0.42, 0.25, B.grass);
  if (site.feature === "tree" || site.feature === "blossom") {
    fillBox(grid, m, deep, m, m, deep + 3, m, B.darkwood);
    const leaf = site.feature === "tree" ? B.leafDark : B.sakura;
    lump(grid, m, deep + 5, m, 3.2, 0.7, leaf);
    lump(grid, m + 2, deep + 4, m + 1, 2.2, 0.7, leaf);
  } else if (site.feature === "ruin") {
    // A broken gateway: two stout posts, a lintel and a fallen stump.
    for (const [x, h] of [[-3, 4], [0, 4], [3, 1]] as const) fillBox(grid, m + x, deep, m, m + x + 1, deep + h, m + 1, B.stone);
    fillBox(grid, m - 3, deep + 5, m, m + 1, deep + 5, m + 1, B.sandstone);
  }
  return grid;
}

function merged(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const extra: number[] = []; // haze, bob phase, occlusion
  const index: number[] = [];
  SITES.forEach((site, i) => {
    const grid = build(site, i + 1);
    const data = meshGrid(grid);
    if (!data) return;
    const base = positions.length / 3;
    for (let v = 0; v < data.position.length / 3; v++) {
      positions.push(data.position[v * 3] + grid.origin.x, data.position[v * 3 + 1] + grid.origin.y, data.position[v * 3 + 2] + grid.origin.z);
      normals.push(data.normal[v * 3] / 127, data.normal[v * 3 + 1] / 127, data.normal[v * 3 + 2] / 127);
      colors.push(data.color[v * 3] / 255, data.color[v * 3 + 1] / 255, data.color[v * 3 + 2] / 255);
      extra.push(site.haze, hash2(i, 77) * 6.28, data.shade[v * 4] / 255);
    }
    for (const at of data.index) index.push(base + at);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("tint", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("extra", new THREE.Float32BufferAttribute(extra, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

const VERTEX = /* glsl */ `
attribute vec3 tint;
attribute vec3 extra;
uniform float uTime;
varying vec3 vColor, vNormal, vWorld;
varying float vHaze;
void main() {
  vec3 p = position;
  p.y += sin(uTime * 0.21 + extra.y) * 0.35;
  vColor = pow(tint, vec3(2.2)) * (0.45 + 0.55 * extra.z);
  vNormal = normal;
  vWorld = p;
  vHaze = extra.x;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uSun, uSky, uGround, uSunDir, uHorizon, uBelow;
uniform float uThick;
varying vec3 vColor, vNormal, vWorld;
varying float vHaze;
void main() {
  vec3 n = normalize(vNormal);
  vec3 light = mix(uGround, uSky, n.y * 0.5 + 0.5) + uSun * max(dot(n, uSunDir), 0.0);
  vec3 col = vColor * light * 0.3183;
  vec3 ray = vWorld - cameraPosition;
  float range = length(ray);
  vec3 air = mix(uHorizon, uBelow, smoothstep(0.0, 0.55, -ray.y / range));
  // In thick weather the air is layered: heavier overhead, paler in the depths.
  air *= 1.0 + uThick * (0.16 * smoothstep(0.0, -50.0, vWorld.y) - 0.18 * smoothstep(-5.0, 60.0, vWorld.y));
  float haze = clamp(vHaze + (1.0 - vHaze) * smoothstep(100.0, 600.0, range) * 0.75, 0.0, 0.93);
  haze = mix(haze, 0.97, uThick * smoothstep(40.0, 220.0, range));
  gl_FragColor = vec4(mix(col, air, haze), 1.0);
  #include <colorspace_fragment>
}`;

export interface Distant {
  mesh: THREE.Mesh;
  /** `thick` is how much mist or rain swallows the far view, 0 to 1. */
  update(sample: SkySample, time: number, thick: number): void;
  dispose(): void;
}

export function createDistant(): Distant {
  const uniforms = {
    uTime: { value: 0 }, uThick: { value: 0 },
    uSun: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() }, uBelow: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  };
  const geometry = merged();
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, toneMapped: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "distant";
  return {
    mesh,
    update(sample, time, thick) {
      uniforms.uTime.value = time;
      uniforms.uThick.value = thick;
      uniforms.uSun.value.copy(sample.sunColor).multiplyScalar(sample.sunIntensity);
      uniforms.uSky.value.copy(sample.skyAmbient).multiplyScalar(sample.hemiIntensity);
      uniforms.uGround.value.copy(sample.groundAmbient).multiplyScalar(sample.hemiIntensity);
      uniforms.uSunDir.value.copy(sample.sunDir);
      uniforms.uHorizon.value.copy(sample.horizon);
      uniforms.uBelow.value.copy(sample.below);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
