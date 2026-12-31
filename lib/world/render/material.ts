/**
 * The one material every voxel is drawn with: Lambert light, plus a tone for each cell, soft occlusion,
 * a fine bevel line at cell edges, windows that light at night and leaves that lean in the wind.
 */
import * as THREE from "three";
import type { MeshData } from "../voxel/mesh";

/** Shared by every voxel material, so the engine sets them once a frame. `uWind` is strength, 0 still to 1 breezy. */
export const sharedUniforms = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uWind: { value: 0.5 },
  /** How brightly each part of the world's own light burns, by the story: see `regionOf`. */
  uLit: { value: [1, 1, 1, 1, 1, 1, 1, 1] },
  /** How drained of colour the world is, 0 to 1. The lamp by the book keeps its own. */
  uDrain: { value: 0 },
  /** The golden tree: brightness, the light it gives, the share of its crown that has gone (its model is built to it), and how brown the leaves are. */
  uTree: { value: new THREE.Vector4(1, 0, 0, 0) },
};

export const REGIONS = { story: 0, plaza: 1, bridges: 2, library: 3, market: 4, far: 5, home: 6, tree: 7 } as const;

/** Which part of the world a point belongs to. The vertex shader below says the same in GLSL. */
export function regionOf(x: number, y: number, z: number): number {
  if (y < 8.2 && Math.hypot(x + 3, z + 22) < 1.6) return REGIONS.story;
  if (y < -5 && z > 42) return x < 0 ? REGIONS.library : REGIONS.market;
  if (x <= -60) return REGIONS.home;
  if (x > 47 && z < 0 && z > -30) return REGIONS.far;
  if (y > 8.2 && Math.hypot(x - 1, z + 23) < 10) return REGIONS.tree;
  return x < -36 || x > 36 || z < -32.5 ? REGIONS.bridges : REGIONS.plaza;
}

export interface VoxelMaterialOptions {
  cell: number;
  sway?: boolean;
  /** A pale blueprint of something not built yet. */
  ghost?: boolean;
  /** The golden tree, whose leaves brown and glow with the story. */
  leaves?: boolean;
  /** Which of two surfaces in the same place is seen: the higher. Without it they flicker through each other. */
  layer?: number;
}

const VERTEX_PARS = /* glsl */ `
attribute vec4 shade;
varying vec4 vShade;
varying vec3 vCellPos;
varying vec3 vCellNormal;
varying vec3 vSeed;
uniform float uLit[8];
uniform float uDrain;
varying vec2 vStory;
int voxelRegion(vec3 p) {
  if (p.y < 8.2 && length(p.xz - vec2(-3.0, -22.0)) < 1.6) return 0;
  if (p.y < -5.0 && p.z > 42.0) return p.x < 0.0 ? 3 : 4;
  if (p.x <= -60.0) return 6;
  if (p.x > 47.0 && p.z < 0.0 && p.z > -30.0) return 5;
  if (p.y > 8.2 && length(p.xz - vec2(1.0, -23.0)) < 10.0) return 7;
  return p.x < -36.0 || p.x > 36.0 || p.z < -32.5 ? 2 : 1;
}
#ifdef VOXEL_SWAY
uniform float uTime;
uniform float uWind;
#endif
vec3 voxelLinear(vec3 c) {
  return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045)));
}
`;

const VERTEX_COLOR = /* glsl */ `
vColor = vec4(voxelLinear(color), 1.0);
#ifdef USE_INSTANCING_COLOR
vColor.rgb *= instanceColor.rgb;
#endif
`;

const VERTEX_BEGIN = /* glsl */ `
#include <begin_vertex>
vShade = shade;
vCellPos = position;
vCellNormal = normal;
vSeed = vec3(0.0);
#ifdef USE_INSTANCING
vSeed = floor(instanceMatrix[3].xyz * 4.0);
#endif
#ifdef VOXEL_SWAY
if (shade.w > 0.5) {
  vec4 swayAt = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  swayAt = instanceMatrix * swayAt;
  #endif
  swayAt = modelMatrix * swayAt;
  // Long wavelengths keep neighbouring quads together, so no cracks open between them.
  float phase = dot(swayAt.xyz, vec3(0.35, 0.22, 0.27));
  float gust = 0.7 + 0.3 * sin(uTime * 0.43 + phase * 0.6);
  transformed.x += sin(uTime * 1.5 + phase) * 0.055 * uWind * gust;
  transformed.z += sin(uTime * 1.1 + phase * 1.3) * 0.04 * uWind * gust;
  transformed.y += sin(uTime * 1.9 + phase) * 0.012 * uWind;
}
#endif
vec4 storyAt = vec4(position, 1.0);
#ifdef USE_INSTANCING
storyAt = instanceMatrix * storyAt;
#endif
storyAt = modelMatrix * storyAt;
int region = voxelRegion(storyAt.xyz);
vStory = vec2(uLit[region], region == 0 ? 0.0 : region == ${REGIONS.library} ? min(uDrain, 0.15) : uDrain);
`;

const FRAGMENT_PARS = /* glsl */ `
uniform float uCell;
uniform float uNight;
varying vec4 vShade;
varying vec3 vCellPos;
varying vec3 vCellNormal;
varying vec3 vSeed;
varying vec2 vStory;
#ifdef VOXEL_TREE
uniform vec4 uTree;
#endif
float voxelHash(vec3 p) {
  p = fract((p + 101.0) * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
`;

// Runs after color_fragment. Works out this cell's tone and how close the pixel is to the cell's edge.
const FRAGMENT_TONE = /* glsl */ `
vec3 cellNormal = normalize(vCellNormal);
vec3 cellSpace = vCellPos / uCell;
vec3 cellId = floor(cellSpace - cellNormal * 0.5) + vSeed;
vec3 axis = abs(cellNormal);
bool isSide = axis.y < 0.5;
// In-face coordinates: on side faces the second one points up.
vec2 faceUv = axis.y > 0.5 ? cellSpace.xz : (axis.x > 0.5 ? cellSpace.zy : cellSpace.xy);
vec2 local = fract(faceUv);
vec2 blur = max(fwidth(faceUv), vec2(1e-4));
float near = 1.0 - smoothstep(12.0, 26.0, length(vViewPosition));
// Lines keep a similar real width on small and large cells.
float lineWidth = clamp(0.022 / uCell, 0.03, 0.1);
vec2 lowEdge = 1.0 - smoothstep(vec2(lineWidth) - blur * 0.5, vec2(lineWidth) + blur * 0.8, local);
vec2 highEdge = 1.0 - smoothstep(vec2(lineWidth) - blur * 0.5, vec2(lineWidth) + blur * 0.8, 1.0 - local);
float edgeAny = max(max(lowEdge.x, lowEdge.y), max(highEdge.x, highEdge.y));
`;

const SOLID_TONE = /* glsl */ `
${FRAGMENT_TONE}
float grain = vShade.y;
float toneA = voxelHash(cellId) - 0.5;
float toneB = voxelHash(cellId.yzx + 17.0) - 0.5;
// Broad patches, three cells wide, give big surfaces shape before detail.
float patchTone = voxelHash(floor(cellId / 3.0) + 53.0) - 0.5;
diffuseColor.rgb *= 1.0 + (toneA * 0.17 + patchTone * 0.08) * grain;
diffuseColor.rgb *= vec3(1.0 + toneB * 0.075 * grain, 1.0, 1.0 - toneB * 0.075 * grain);
float crest = isSide ? highEdge.y * near : 0.0;
float seam = edgeAny * near * (1.0 - crest);
diffuseColor.rgb *= 1.0 - seam * (isSide ? 0.11 : 0.065);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.3 + 0.012, crest);
#ifdef VOXEL_TREE
// Only leaves sway, and that is how they are told from wood.
bool leaf = vShade.w > 0.5;
if (leaf) {
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.36, 0.5), uTree.w);
}
diffuseColor.rgb *= uTree.x;
#endif
// A lamp or window the story has not lit has dark glass.
if (vShade.z > 0.0) diffuseColor.rgb *= mix(0.2, 1.0, min(vStory.x, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.21, 0.72, 0.07)) * 0.9), vStory.y);
`;

// A blueprint is unlit, so it reads the same at noon and at night. Faces differ only slightly.
const GHOST_TONE = /* glsl */ `
${FRAGMENT_TONE}
float ghostLine = edgeAny * (0.4 + 0.6 * near);
float facing = 0.86 + 0.14 * cellNormal.y + 0.06 * cellNormal.x;
vec3 ghostColor = mix(vec3(0.4, 0.58, 0.86) * facing, vec3(0.88, 0.95, 1.0), ghostLine);
diffuseColor = vec4(0.0, 0.0, 0.0, mix(opacity, 0.85, ghostLine));
`;

const GHOST_LIGHT = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance = ghostColor;
`;

// Occlusion mostly shades the sky light, with a little on the sun so crevices still read at sunset.
const FRAGMENT_AO = /* glsl */ `
#include <aomap_fragment>
float occlusion = vShade.x;
reflectedLight.indirectDiffuse *= occlusion * occlusion;
reflectedLight.directDiffuse *= mix(1.0, occlusion, 0.45);
`;

const FRAGMENT_GLOW = /* glsl */ `
#include <emissivemap_fragment>
// Lit glass shows by day too, so that a lamp coming on is seen at any hour.
totalEmissiveRadiance += diffuseColor.rgb * vShade.z * mix(0.42, 0.95, uNight) * vStory.x * step(0.5, vStory.x);
#ifdef VOXEL_TREE
totalEmissiveRadiance += diffuseColor.rgb * uTree.y * (leaf ? 1.0 : 0.3);
#endif
`;

const cache = new Map<string, THREE.Material>();

export function createVoxelMaterial({ cell, sway = false, ghost = false, leaves = false, layer = 0 }: VoxelMaterialOptions): THREE.Material {
  const key = `${cell}:${sway}:${ghost}:${leaves}:${layer}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  if (ghost) {
    material.transparent = true;
    material.opacity = 0.42;
    material.depthWrite = false;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
  } else if (layer > 0) {
    // Two steps of the depth buffer a layer: more than rounding can undo, and far too little to show through anything.
    material.polygonOffset = true;
    material.polygonOffsetUnits = -2 * layer;
  }
  if (sway || leaves) material.defines = { ...(sway ? { VOXEL_SWAY: "" } : {}), ...(leaves ? { VOXEL_TREE: "" } : {}) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, { uCell: { value: cell } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <color_vertex>", VERTEX_COLOR)
      .replace("#include <begin_vertex>", VERTEX_BEGIN);
    let fragment = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${ghost ? GHOST_TONE : SOLID_TONE}`);
    fragment = fragment.replace("#include <emissivemap_fragment>", ghost ? GHOST_LIGHT : FRAGMENT_GLOW);
    if (!ghost) fragment = fragment.replace("#include <aomap_fragment>", FRAGMENT_AO);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => `sylf-voxel:${sway}:${ghost}:${leaves}`;
  // A disposed material must not be handed out again.
  material.addEventListener("dispose", () => cache.delete(key));
  cache.set(key, material);
  return material;
}

export function toGeometry(data: MeshData): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(data.position, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(data.normal, 3, true));
  geometry.setAttribute("color", new THREE.BufferAttribute(data.color, 3, true));
  geometry.setAttribute("shade", new THREE.BufferAttribute(data.shade, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(data.index, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
