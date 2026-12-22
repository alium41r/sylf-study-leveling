/** Rising air made visible: a slow upward swirl of small wisps, one draw call a column, moved entirely on the GPU. */
import * as THREE from "three";
import type { AirColumn } from "../contracts";
import { hash2 } from "../voxel/noise";

const WISPS = 110;

const VERTEX = /* glsl */ `
attribute vec4 seed;
uniform float uTime;
uniform float uRadius;
uniform float uHeight;
varying float vAlpha;
varying float vLight;
#include <fog_pars_vertex>
void main() {
  float t = fract(seed.x + uTime * (0.035 + seed.w * 0.03));
  float angle = seed.y * 6.2832 + uTime * 0.7 + t * 9.0;
  float reach = uRadius * (0.45 + seed.z * 0.55) * (1.0 + 0.25 * sin(t * 6.2832));
  // Longer than tall, and lying along the swirl.
  vec3 shape = position * vec3(0.34, 0.08, 0.08) * (0.5 + seed.w);
  float c = cos(-angle - 1.5708);
  float s = sin(-angle - 1.5708);
  shape.xz = mat2(c, -s, s, c) * shape.xz;
  vec3 at = vec3(cos(angle) * reach, t * uHeight, sin(angle) * reach) + shape;
  vAlpha = sin(t * 3.14159) * 0.75;
  vLight = 0.85 + 0.15 * normal.y;
  vec4 mvPosition = modelViewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
varying float vAlpha;
varying float vLight;
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(vec3(0.87, 0.95, 0.92) * vLight, vAlpha);
  #include <fog_fragment>
  #include <colorspace_fragment>
}
`;

interface ColumnEffects {
  add(column: AirColumn): void;
  update(time: number): void;
  dispose(): void;
}

export function createColumnEffects(scene: THREE.Scene): ColumnEffects {
  const time = { value: 0 };
  const built: { mesh: THREE.Mesh; material: THREE.ShaderMaterial }[] = [];
  const box = new THREE.BoxGeometry(1, 1, 1);

  return {
    add(column) {
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.index = box.index;
      geometry.setAttribute("position", box.getAttribute("position"));
      geometry.setAttribute("normal", box.getAttribute("normal"));
      const seeds = new Float32Array(WISPS * 4);
      for (let i = 0; i < seeds.length; i++) seeds[i] = hash2(i, 4211);
      geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
      geometry.instanceCount = WISPS;
      const height = column.top - column.bottom;
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), Math.hypot(height / 2, column.radius * 1.5));
      const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uRadius: { value: column.radius }, uHeight: { value: height } },
        transparent: true,
        depthWrite: false,
        fog: true,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(column.x, column.bottom, column.z);
      scene.add(mesh);
      built.push({ mesh, material });
    },
    update(seconds) {
      time.value = seconds;
    },
    dispose() {
      for (const { mesh, material } of built) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        material.dispose();
      }
      built.length = 0;
      box.dispose();
    },
  };
}
