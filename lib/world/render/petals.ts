/**
 * What the story adds to the air: gold leaves coming down from the golden tree, lanterns over the plaza once it is all told, and
 * smoke from a finished cottage. All of the movement is in shaders, and each is one draw.
 */
import * as THREE from "three";
import { seeded } from "../actors/rig";
import { sharedUniforms } from "./material";

const MOST = 320;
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
    const reach = Math.sqrt(random()) * 8;
    position.set([at.x + Math.cos(angle) * reach, at.y, at.z + Math.sin(angle) * reach], i * 3);
    seed[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const material = new THREE.PointsMaterial({ color: 0xf2c35a, size: 0.2, transparent: true, opacity: 0.95, depthWrite: false });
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

export interface Ornament {
  object: THREE.Object3D;
  dispose(): void;
}

const LANTERNS = 26;

/** Small lanterns hanging in the air round the plaza, each rising and falling a little. */
export function createSkyLanterns(reducedMotion: boolean): Ornament {
  const random = seeded(31);
  const geometry = new THREE.BoxGeometry(0.38, 0.5, 0.38);
  const material = new THREE.MeshBasicMaterial({ color: 0xffc56a, fog: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uStill = { value: reducedMotion ? 0 : 1 };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uStill;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
transformed.y += sin(uTime * uStill * 0.6 + float(gl_InstanceID) * 2.4) * 0.4;`,
      );
  };
  material.customProgramCacheKey = () => "sylf-sky-lanterns";
  const mesh = new THREE.InstancedMesh(geometry, material, LANTERNS);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < LANTERNS; i++) {
    const angle = (i / LANTERNS) * Math.PI * 2 + random() * 0.4;
    const reach = 6 + random() * 11;
    mesh.setMatrixAt(i, matrix.makeTranslation(Math.cos(angle) * reach, 5 + random() * 7, Math.sin(angle) * reach));
  }
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    object: mesh,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}

const PUFFS = 22;

export interface Smoke extends Ornament {
  /** Where the chimney is, or null for no smoke. */
  set(at: { x: number; y: number; z: number } | null): void;
}

export function createSmoke(reducedMotion: boolean): Smoke {
  const geometry = new THREE.BufferGeometry();
  const seed = new Float32Array(PUFFS);
  for (let i = 0; i < PUFFS; i++) seed[i] = i / PUFFS;
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PUFFS * 3), 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const material = new THREE.PointsMaterial({ color: 0xe9e4dc, size: 0.75, transparent: true, opacity: 0.55, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uStill = { value: reducedMotion ? 0 : 1 };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uStill;\nattribute float seed;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
float age = fract(seed + uTime * uStill * 0.09);
transformed.y += age * 3.6;
transformed.x += age * age * 1.4 + sin(uTime * uStill * 0.8 + seed * 30.0) * 0.12;
transformed.z += sin(uTime * uStill * 0.6 + seed * 17.0) * 0.15;`,
      );
  };
  material.customProgramCacheKey = () => "sylf-smoke";
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  return {
    object: points,
    set(at) {
      points.visible = !!at;
      if (at) points.position.set(at.x, at.y, at.z);
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
