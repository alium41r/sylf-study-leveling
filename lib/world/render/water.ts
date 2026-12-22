/**
 * Pools, streams and falls in one see-through mesh, plus chunky foam in a second. No reflections or render targets.
 */
import * as THREE from "three";
import type { WaterBody } from "../contracts";
import { hash2 } from "../voxel/noise";
import type { SkySample } from "./sky";

/** Falls longer than this never land: they thin into mist. */
const ENDLESS = 6;

const WATER_VERTEX = /* glsl */ `
attribute vec4 aSurface; // u, v in metres, width, height of this face
attribute vec3 aInfo;    // 0 flat or 1 falling, bottom y, top y
varying vec4 vSurface;
varying vec3 vInfo, vWorld;
#include <fog_pars_vertex>
void main() {
  vSurface = aSurface;
  vInfo = aInfo;
  vWorld = position;
  vec4 mvPosition = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const WATER_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uLight, uSky;
varying vec4 vSurface;
varying vec3 vInfo, vWorld;
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() {
  vec3 view = normalize(cameraPosition - vWorld);
  vec3 col;
  float alpha;
  vec3 foam = vec3(0.82, 0.93, 0.95);
  if (vInfo.x < 0.5) {
    vec2 cell = floor(vWorld.xz * 2.0) * 0.5;
    float wave = sin(dot(cell, vec2(1.7, 0.9)) + uTime * 1.3) + sin(dot(cell, vec2(-0.8, 2.1)) - uTime * 0.9);
    float edge = min(min(vSurface.x, vSurface.z - vSurface.x), min(vSurface.y, vSurface.w - vSurface.y));
    col = mix(vec3(0.27, 0.66, 0.70), vec3(0.07, 0.31, 0.48), smoothstep(0.2, 2.6, edge));
    col *= 1.0 + 0.11 * step(0.7, wave) - 0.09 * step(wave, -0.7);
    // Short pale dashes that wink on and off across the surface.
    vec2 spot = floor(vec2(vWorld.x * 1.6, vWorld.z * 4.0));
    float beat = uTime * 0.5 + hash(spot) * 7.0;
    float glint = step(0.962, hash(spot + floor(beat) * 0.37)) * sin(fract(beat) * 3.14159);
    col = mix(col, foam, glint * 0.8);
    float lip = 1.0 - step(0.14 + 0.1 * step(0.3, sin(floor((vWorld.x + vWorld.z) * 4.0) * 2.3 + uTime * 1.6)), edge);
    col = mix(col, foam, lip * 0.85);
    float graze = pow(1.0 - max(view.y, 0.0), 3.0);
    col = mix(col * uLight, uSky, 0.1 + graze * 0.55);
    alpha = mix(0.86, 0.96, max(lip, graze));
  } else {
    float column = floor(vSurface.x * 4.0);
    float speed = 3.0 + hash(vec2(column, 3.0)) * 1.4;
    float run = (vWorld.y + uTime * speed + hash(vec2(column, 9.0)) * 7.0) / 0.75;
    float tone = hash(vec2(column, floor(run)));
    col = tone > 0.78 ? vec3(0.66, 0.87, 0.91) : tone > 0.36 ? vec3(0.28, 0.62, 0.74) : vec3(0.18, 0.50, 0.68);
    float above = vWorld.y - vInfo.y;
    float below = vInfo.z - vWorld.y;
    alpha = 0.88;
    float lip = step(below, 0.22 + 0.2 * hash(vec2(column, floor(uTime * 3.0))));
    col = mix(col, foam, lip);
    if (vInfo.z - vInfo.y > ${ENDLESS}.0) {
      float fall = clamp(below / (vInfo.z - vInfo.y), 0.0, 1.0);
      col = mix(col, foam, smoothstep(0.35, 0.95, fall));
      alpha *= 1.0 - smoothstep(0.45, 1.0, fall);
    } else {
      col = mix(col, foam, step(above, 0.25 + 0.3 * hash(vec2(column, floor(uTime * 4.0)))));
    }
    col *= uLight;
  }
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const FOAM_VERTEX = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aFoam; // size, phase, travel, opacity
uniform float uTime;
varying float vShade, vAlpha;
#include <fog_pars_vertex>
void main() {
  float life = fract(uTime * (aFoam.z > 2.0 ? 0.12 : 0.8) + aFoam.y);
  float swell = sin(life * 3.14159);
  vec3 centre = aAt;
  centre.y += aFoam.z > 2.0 ? -life * aFoam.z : swell * aFoam.z;
  centre.x += sin(aFoam.y * 40.0 + uTime * 0.7) * 0.12;
  centre.z += cos(aFoam.y * 31.0 + uTime * 0.6) * 0.12;
  vec3 world = centre + position * aFoam.x * (0.55 + 0.45 * swell);
  vShade = 0.86 + 0.14 * max(normal.y, 0.0) - 0.1 * abs(normal.x);
  vAlpha = aFoam.w * smoothstep(0.0, 0.2, swell);
  vec4 mvPosition = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FOAM_FRAGMENT = /* glsl */ `
uniform vec3 uLight;
varying float vShade, vAlpha;
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(vec3(0.84, 0.92, 0.95) * vShade * uLight, vAlpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

interface Arrays { position: number[]; surface: number[]; info: number[]; index: number[] }

/** Adds one rectangle from its corners, ordered bottom left, bottom right, top right, top left. */
function quad(into: Arrays, corners: readonly (readonly [number, number, number])[], width: number, height: number, info: readonly [number, number, number]): void {
  const base = into.position.length / 3;
  const uv = [[0, 0], [width, 0], [width, height], [0, height]];
  corners.forEach((corner, i) => {
    into.position.push(...corner);
    into.surface.push(uv[i][0], uv[i][1], width, height);
    into.info.push(...info);
  });
  into.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

export interface Water {
  group: THREE.Group;
  update(sample: SkySample, time: number): void;
  dispose(): void;
}

export function createWater(bodies: readonly WaterBody[]): Water {
  const group = new THREE.Group();
  group.name = "water";
  const sheet: Arrays = { position: [], surface: [], info: [], index: [] };
  const at: number[] = [];
  const foam: number[] = [];
  let n = 0;
  const puff = (x: number, y: number, z: number, size: number, travel: number, opacity: number): void => {
    n++;
    at.push(x, y, z);
    foam.push(size * (0.7 + hash2(n, 1) * 0.6), hash2(n, 2), travel, opacity);
  };

  for (const body of bodies) {
    const x0 = Math.min(body.x0, body.x1), x1 = Math.max(body.x0, body.x1);
    const z0 = Math.min(body.z0, body.z1), z1 = Math.max(body.z0, body.z1);
    const w = x1 - x0, d = z1 - z0;
    const { y, bottom } = body;
    if (body.kind !== "fall") {
      quad(sheet, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], w, d, [0, y, y]);
      continue;
    }
    const info = [1, bottom, y] as const;
    const h = y - bottom;
    quad(sheet, [[x0, bottom, z1], [x1, bottom, z1], [x1, y, z1], [x0, y, z1]], w, h, info);
    quad(sheet, [[x1, bottom, z0], [x0, bottom, z0], [x0, y, z0], [x1, y, z0]], w, h, info);
    quad(sheet, [[x1, bottom, z1], [x1, bottom, z0], [x1, y, z0], [x1, y, z1]], d, h, info);
    quad(sheet, [[x0, bottom, z0], [x0, bottom, z1], [x0, y, z1], [x0, y, z0]], d, h, info);
    quad(sheet, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], w, d, info);
    const around = (i: number, salt: number): [number, number] => [x0 + hash2(i, salt) * w, z0 + hash2(i, salt + 1) * d];
    for (let i = 0; i < Math.ceil((w + d) * 2); i++) {
      const [x, z] = around(i, 11);
      puff(x, y, z, 0.2, 0.12, 0.9);
    }
    if (h > ENDLESS) {
      // Spray drifting away where an endless fall gives out.
      for (let i = 0; i < 34; i++) {
        const [x, z] = around(i, 21);
        puff(x + (hash2(i, 25) - 0.5) * 2, bottom + h * (0.18 + hash2(i, 26) * 0.3), z + (hash2(i, 27) - 0.5) * 2, 0.65, 4 + hash2(i, 28) * 4, 0.3);
      }
    } else {
      for (let i = 0; i < Math.ceil((w + d) * 5); i++) {
        const [x, z] = around(i, 31);
        puff(x + (hash2(i, 35) - 0.5) * 1.3, bottom + 0.1, z + (hash2(i, 36) - 0.5) * 1.3, 0.42, 0.45, 0.94);
      }
    }
  }

  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 },
    uLight: { value: new THREE.Color(1, 1, 1) },
    uSky: { value: new THREE.Color() },
  };
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const add = (geometry: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, side: THREE.Side): void => {
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side, transparent: true, depthWrite: false, fog: true, toneMapped: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
    geometries.push(geometry);
    materials.push(material);
  };

  if (sheet.index.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(sheet.position, 3));
    geometry.setAttribute("aSurface", new THREE.Float32BufferAttribute(sheet.surface, 4));
    geometry.setAttribute("aInfo", new THREE.Float32BufferAttribute(sheet.info, 3));
    geometry.setIndex(sheet.index);
    add(geometry, WATER_VERTEX, WATER_FRAGMENT, THREE.FrontSide);
  }
  if (at.length) {
    const cube = new THREE.BoxGeometry(1, 1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", cube.getAttribute("position"));
    geometry.setAttribute("normal", cube.getAttribute("normal"));
    geometry.setIndex(cube.getIndex());
    geometry.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 3));
    geometry.setAttribute("aFoam", new THREE.InstancedBufferAttribute(new Float32Array(foam), 4));
    geometry.instanceCount = at.length / 3;
    add(geometry, FOAM_VERTEX, FOAM_FRAGMENT, THREE.FrontSide);
  }

  return {
    group,
    update(sample, time) {
      uniforms.uTime.value = time;
      // What a flat white surface would receive, so water dims with the land around it.
      const sun = sample.sunIntensity * Math.max(0.15, sample.sunDir.y) * 0.3183;
      const sky = sample.hemiIntensity * 0.3183;
      uniforms.uLight.value.setRGB(
        sample.sunColor.r * sun + sample.skyAmbient.r * sky,
        sample.sunColor.g * sun + sample.skyAmbient.g * sky,
        sample.sunColor.b * sun + sample.skyAmbient.b * sky,
      );
      uniforms.uSky.value.copy(sample.middle);
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
