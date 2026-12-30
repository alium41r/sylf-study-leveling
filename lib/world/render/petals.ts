/** Gold leaves coming down from the golden tree, more of them as the story goes on. All of the movement is in the shader. */
import * as THREE from "three";
import { seeded } from "../actors/rig";
import { sharedUniforms } from "./material";

const MOST = 160;
const FALL = 9;

export interface TreePetals {
  points: THREE.Points;
  /** 0 is none, 1 is the most. */
  set(amount: number): void;
  dispose(): void;
}

export function createTreePetals(at: { x: number; y: number; z: number }, reducedMotion: boolean): TreePetals {
  const random = seeded(77);
  const position = new Float32Array(MOST * 3);
  const seed = new Float32Array(MOST);
  for (let i = 0; i < MOST; i++) {
    const angle = random() * Math.PI * 2;
    const reach = Math.sqrt(random()) * 6.5;
    position.set([at.x + Math.cos(angle) * reach, at.y, at.z + Math.sin(angle) * reach], i * 3);
    seed[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const material = new THREE.PointsMaterial({ color: 0xf2c35a, size: 0.14, transparent: true, opacity: 0.95, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uStill = { value: reducedMotion ? 0 : 1 };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uStill;\nattribute float seed;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
float age = fract(seed + uTime * uStill * (0.035 + seed * 0.02));
transformed.y -= age * ${FALL.toFixed(1)};
transformed.x += sin(uTime * uStill * 0.9 + seed * 40.0) * 0.5;
transformed.z += cos(uTime * uStill * 0.7 + seed * 23.0) * 0.5;`,
      );
  };
  material.customProgramCacheKey = () => "sylf-tree-petals";
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  return {
    points,
    set(amount) {
      const count = Math.round(Math.min(1, Math.max(0, amount)) * MOST);
      geometry.setDrawRange(0, count);
      points.visible = count > 0;
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
