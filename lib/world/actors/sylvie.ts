/**
 * Sylvie as she stands in the world: about 1.1 m of hood, cape and starlight, floating a little off the ground.
 * She faces -z when unturned. Three draws: cape, hood, and the parts that shine on their own.
 */
import * as THREE from "three";
import type { Vec3 } from "../contracts";
import { sharedUniforms } from "../render/material";
import { Part, Spring, clamp, finite, joinGeometry, morphOf, seeded, voxelMaterial } from "./rig";

export type SylvieMood = "calm" | "glad" | "worried" | "sad";
export interface SylvieInput {
  /** Who she is speaking with, at about their head. Null lets her look ahead. */
  lookAt: Vec3 | null;
  speaking: boolean;
  mood: SylvieMood;
  reducedMotion: boolean;
}
export interface SylvieActor {
  /** Put this on the ground; she floats above it. She turns herself. */
  group: THREE.Group;
  readonly position: THREE.Vector3;
  update(dt: number, input: SylvieInput): void;
  appear(): void;
  vanish(): void;
  dispose(): void;
}

const WHITE = 0xf8f0de;
const SHADE = 0xe4dcd2;
const GOLD = 0xe9b85c;
const FACE = 0x1c2048;
const NIGHT = 0x2b3068;
const PURPLE = 0x7b64b8;
const VIOLET = 0x9a8ae0;
const IRIS = 0x6fd8ff;
const CORE = 0xeafcff;
const FLOAT = 0.25;
const EYE_Y = 0.665;
const EYE_X = 0.093;
const NECK = 0.5;
const CUBES = 28;
const GATHER = 0.9;

/** A box and its mirror image. */
function pair(part: Part, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number): void {
  part.box(x0, y0, z0, x1, y1, z1, hex);
  part.box(-x1, y0, z0, -x0, y1, z1, hex);
}

function hood(): Part {
  const p = new Part(0, NECK, 0, 0);
  // Layer by layer: height, half width, front edge, back edge, and half width of the face opening. The front falls
  // back as it rises and the back stays long, so the hood draws to a soft point leaning behind her.
  const layers: readonly (readonly [number, number, number, number, number, number])[] = [
    [0.5, 0.54, 0.27, -0.29, 0.17, 0.19], [0.54, 0.6, 0.31, -0.31, 0.215, 0.225], [0.6, 0.66, 0.33, -0.32, 0.235, 0.235], [0.66, 0.72, 0.32, -0.31, 0.245, 0.225],
    [0.72, 0.77, 0.295, -0.285, 0.245, 0.2], [0.77, 0.82, 0.26, -0.25, 0.245, 0.16], [0.82, 0.86, 0.22, -0.215, 0.248, 0.11], [0.86, 0.9, 0.17, -0.175, 0.255, 0.055],
    [0.9, 0.935, 0.125, -0.1, 0.265, 0], [0.935, 0.97, 0.085, -0.01, 0.285, 0], [0.97, 1.0, 0.052, 0.09, 0.31, 0], [1.0, 1.028, 0.026, 0.19, 0.33, 0],
  ];
  layers.forEach(([y0, y1, half, front, back, open], i) => {
    // The back corners step in, so it is round from the side and behind.
    const corner = half * 0.3;
    const sides = Math.max(-0.06, front);
    p.box(-half, y0, open === 0 ? front : sides, half, y1, back - 0.055, i < 2 ? SHADE : WHITE);
    p.box(-half + corner, y0, back - 0.055, half - corner, y1, back, i < 2 ? SHADE : WHITE);
    if (open === 0) return;
    pair(p, open, y0, front, half, y1, -0.06, WHITE);
    // Gold runs round the inside edge of the opening.
    pair(p, open - 0.004, y0, front - 0.012, open + 0.028, y1, front + 0.04, GOLD);
    p.box(-open, y0, -0.15, open, y1, -0.06, FACE);
  });
  p.box(-0.06, 0.9, -0.15, 0.06, 0.925, -0.09, GOLD);
  pair(p, 0.02, 0.475, -0.3, 0.21, 0.51, -0.23, GOLD);
  p.box(-0.21, 0.475, -0.24, 0.21, 0.5, -0.14, SHADE);
  // Lilac lining peeping out behind.
  pair(p, 0.3, 0.52, 0.0, 0.355, 0.62, 0.15, VIOLET);
  return p;
}

function cape(): Part {
  const p = new Part(0, NECK, 0, 0);
  // The body under the hood.
  p.box(-0.115, 0.3, -0.11, 0.115, 0.52, 0.09, NIGHT);
  p.box(-0.085, 0.2, -0.09, 0.085, 0.31, 0.07, NIGHT);
  pair(p, 0.004, 0.11, -0.07, 0.066, 0.21, 0.04, NIGHT);
  pair(p, 0.004, 0.055, -0.055, 0.046, 0.12, 0.025, NIGHT);
  pair(p, 0.004, 0.015, -0.045, 0.026, 0.06, 0.015, NIGHT);
  // Cape, falling in wider steps to a gold hem.
  const steps: readonly (readonly [number, number, number, number])[] = [[0.42, 0.52, 0.19, 0.12], [0.33, 0.42, 0.23, 0.14], [0.24, 0.33, 0.27, 0.165], [0.15, 0.24, 0.3, 0.19]];
  for (const [y0, y1, half, back] of steps) {
    p.box(-half, y0, 0.07, half, y1, back, PURPLE);
    pair(p, half - 0.035, y0, -0.01, half, y1, 0.08, PURPLE);
  }
  p.box(-0.305, 0.135, 0.065, 0.305, 0.16, 0.195, GOLD);
  pair(p, 0.21, 0.1, 0.07, 0.3, 0.14, 0.185, PURPLE);
  // Two cream coat tails in front, edged in gold.
  pair(p, 0.035, 0.34, -0.15, 0.15, 0.47, -0.105, WHITE);
  pair(p, 0.07, 0.25, -0.155, 0.19, 0.35, -0.11, WHITE);
  pair(p, 0.12, 0.17, -0.155, 0.215, 0.26, -0.115, WHITE);
  pair(p, 0.035, 0.32, -0.158, 0.07, 0.345, -0.108, GOLD);
  pair(p, 0.07, 0.23, -0.162, 0.12, 0.255, -0.112, GOLD);
  pair(p, 0.12, 0.145, -0.162, 0.215, 0.175, -0.112, GOLD);
  // Small sleeves.
  pair(p, 0.17, 0.37, -0.09, 0.27, 0.45, 0.03, VIOLET);
  pair(p, 0.25, 0.33, -0.095, 0.33, 0.42, 0.025, WHITE);
  pair(p, 0.26, 0.318, -0.1, 0.325, 0.338, 0.03, GOLD);
  // The clasp: a gold diamond holding a violet stone.
  p.box(-0.055, 0.44, -0.185, 0.055, 0.485, -0.14, GOLD);
  p.box(-0.025, 0.4, -0.185, 0.025, 0.525, -0.14, GOLD);
  p.box(-0.022, 0.445, -0.196, 0.022, 0.485, -0.18, VIOLET);
  return p;
}

/** How strongly each colour takes the moon: her white most, the gold a little, the rest not at all. */
function moonAttribute(geometry: THREE.BufferGeometry): void {
  const shades = ([[WHITE, 1], [SHADE, 1], [GOLD, 0.45]] as const).map(([hex, strength]) => ({ colour: new THREE.Color(hex), strength }));
  const colour = geometry.getAttribute("color");
  const moon = new Float32Array(colour.count);
  for (let i = 0; i < colour.count; i++) {
    // Boxes and undersides are toned a little darker, so compare the hue and not the exact value.
    const r = colour.getX(i) || 1;
    const match = shades.find(
      (shade) => Math.abs(colour.getY(i) / r - shade.colour.g / shade.colour.r) + Math.abs(colour.getZ(i) / r - shade.colour.b / shade.colour.r) < 0.004,
    );
    moon[i] = match?.strength ?? 0;
  }
  geometry.setAttribute("moon", new THREE.BufferAttribute(moon, 1));
}

/** At night her white and gold give off a pale light of their own. */
function moonlit(material: THREE.MeshLambertMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = sharedUniforms.uNight;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float moon;\nvarying float vMoon;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMoon = moon;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uNight;\nvarying float vMoon;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.78, 0.9, 1.15) * vMoon * uNight * 0.3;");
  };
  material.customProgramCacheKey = () => "sylvie-moonlit";
}

function halo(): Part {
  const p = new Part(0, NECK, 0, 0);
  const radius = 0.34;
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    // Open at the front, where the star sits.
    if (Math.abs(a - Math.PI * 1.5) < 0.28) continue;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius * 0.82;
    // Lifted at the front so it reads as a ring from eye level.
    const y = 1.05 - z * 0.1;
    p.box(x - 0.028, y, z - 0.022, x + 0.028, y + 0.018, z + 0.022, GOLD);
  }
  const z = -radius * 0.82;
  const y = 1.05 - z * 0.1 + 0.02;
  p.box(-0.032, y - 0.032, z - 0.02, 0.032, y + 0.032, z + 0.02, 0xffd98a);
  p.box(-0.014, y - 0.095, z - 0.014, 0.014, y + 0.095, z + 0.014, GOLD);
  p.box(-0.07, y - 0.014, z - 0.014, 0.07, y + 0.014, z + 0.014, GOLD);
  return p;
}

function eyes(): Part {
  const p = new Part(0, NECK, 0, 0);
  for (const s of [-1, 1]) {
    const x = s * EYE_X;
    // In two halves, so the middle has its own corners and the eye can bend into an arch.
    const at = (w: number, y0: number, y1: number, front: number, hex: number) => {
      p.box(x - w, EYE_Y + y0, -front, x, EYE_Y + y1, -0.146, hex);
      p.box(x, EYE_Y + y0, -front, x + w, EYE_Y + y1, -0.146, hex);
    };
    at(0.036, -0.032, 0.032, 0.166, IRIS);
    at(0.02, -0.056, 0.056, 0.163, IRIS);
    at(0.011, -0.078, 0.078, 0.16, IRIS);
    at(0.054, -0.012, 0.012, 0.161, IRIS);
    at(0.018, -0.022, 0.022, 0.17, CORE);
  }
  return p;
}

export function createSylvie(): SylvieActor {
  const lit = voxelMaterial();
  // A little light of her own, so the hood stays white in shade.
  lit.emissive.set(0x18151a);
  moonlit(lit);
  const shine = new THREE.MeshBasicMaterial({ vertexColors: true });
  const group = new THREE.Group();
  group.name = "sylvie";
  const float = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  head.position.y = NECK;
  head.rotation.order = "YXZ";
  body.rotation.order = "YXZ";
  group.add(float);
  float.add(body);
  body.add(head);

  const capeMesh = new THREE.Mesh(cape().geometry(), lit);
  capeMesh.position.y = NECK;
  moonAttribute(capeMesh.geometry);
  const hoodMesh = new THREE.Mesh(hood().geometry(), lit);
  moonAttribute(hoodMesh.geometry);

  const ring = halo().geometry();
  const haloCount = ring.getAttribute("position").count;
  const glow = joinGeometry([ring, eyes().geometry()]);
  /** Reshapes the eyes and leaves the halo alone. */
  const eyeShape = (move: (dx: number, dy: number, side: number) => [number, number]) =>
    morphOf(glow, (point, i) => {
      if (i < haloCount) return;
      const side = point.x < 0 ? -1 : 1;
      const [dx, dy] = move(point.x - side * EYE_X, point.y + NECK - EYE_Y, side);
      point.x = side * EYE_X + dx;
      point.y = EYE_Y - NECK + dy;
    });
  glow.morphAttributes.position = [
    eyeShape((dx, dy) => [dx, dy * 0.12]),
    // Glad: the eyes squeeze into two little arches.
    eyeShape((dx, dy) => [dx * 1.15, dy * 0.2 + 0.03 - Math.abs(dx) * 0.95]),
    // Sad: lower, smaller, outer corners down.
    eyeShape((dx, dy, side) => [dx, dy * 0.55 - 0.016 - dx * side * 0.55]),
  ];
  const glowMesh = new THREE.Mesh(glow, shine);
  head.add(hoodMesh, glowMesh);
  body.add(capeMesh);
  capeMesh.castShadow = hoodMesh.castShadow = true;

  const cubeGeometry = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const cubeMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cubes = new THREE.InstancedMesh(cubeGeometry, cubeMaterial, CUBES);
  const random = seeded(41);
  const tint = new THREE.Color();
  const paths = Array.from({ length: CUBES }, (_, i) => {
    cubes.setColorAt(i, tint.set([0xfff2d0, 0x9fe4ff, 0xc3b2ff, 0xffd98a][i % 4]));
    const angle = i * 2.4;
    return { angle, radius: 0.55 + random() * 0.45, y: FLOAT + 0.1 + random() * 0.85, start: -0.2 + random() * 1.3, late: random() * 0.3 };
  });
  cubes.visible = false;
  cubes.frustumCulled = false;
  group.add(cubes);
  const matrix = new THREE.Matrix4();

  const headYaw = new Spring();
  const bodyYaw = new Spring();
  const headPitch = new Spring();
  const tilt = new Spring();
  const glad = new Spring();
  const sad = new Spring();
  const droop = new Spring();
  let time = 0;
  let blinkIn = 2.5;
  let blink = 0;
  /** 0 gone, 1 here; `heading` is where it is going. */
  let presence = 1;
  let heading = 1;
  let calmly = false;

  const fade = (amount: number): void => {
    const see = amount < 0.999;
    for (const material of [lit, shine]) {
      if (material.transparent !== see) {
        material.transparent = see;
        material.needsUpdate = true;
      }
      material.opacity = see ? amount : 1;
    }
  };

  const update = (step: number, input: SylvieInput): void => {
    const dt = clamp(finite(step), 0, 0.1);
    if (dt === 0) return;
    time += dt;
    calmly = input.reducedMotion;
    const calm = calmly ? 0.35 : 1;

    // Where to look. The bearing is in her own world: 0 faces -z.
    let bearing = bodyYaw.x;
    let pitch = 0;
    const to = input.lookAt;
    if (to && Number.isFinite(to.x) && Number.isFinite(to.y) && Number.isFinite(to.z)) {
      const dx = to.x - group.position.x;
      const dz = to.z - group.position.z;
      const away = Math.hypot(dx, dz);
      if (away > 0.05) {
        const raw = Math.atan2(-dx, -dz);
        bearing = bodyYaw.x + Math.atan2(Math.sin(raw - bodyYaw.x), Math.cos(raw - bodyYaw.x));
        pitch = clamp(Math.atan2(to.y - (group.position.y + FLOAT + EYE_Y), away), -0.4, 0.4);
      }
    }
    const turned = bodyYaw.to(bearing, 2.6, dt);
    const neck = headYaw.to(clamp(bearing - turned, -0.75, 0.75), 9, dt);
    const low = droop.to(input.mood === "sad" ? 1 : input.mood === "worried" ? 0.35 : 0, 4, dt);
    const talk = input.speaking ? Math.sin(time * 7) * 0.035 * calm + Math.sin(time * 2.9) * 0.025 * calm : 0;
    const lean = tilt.to(input.mood === "worried" ? 0.17 : input.mood === "glad" ? -0.07 : input.mood === "sad" ? 0.06 : 0, 6, dt);

    body.rotation.y = turned;
    head.rotation.set(headPitch.to(pitch - low * 0.2, 8, dt) + talk, neck, lean);
    const breath = Math.sin(time * 1.7);
    float.position.y = FLOAT + breath * 0.035 * calm - low * 0.05 + (input.mood === "glad" ? Math.abs(Math.sin(time * 3.4)) * 0.035 * calm : 0);
    head.position.y = NECK + Math.sin(time * 1.7 - 0.7) * 0.006 * calm;
    // The cape hangs behind each movement by a moment.
    capeMesh.rotation.set(-0.05 - Math.sin(time * 1.7 - 1.2) * 0.07 * calm, -neck * 0.12, Math.sin(time * 1.15) * 0.05 * calm);

    if ((blinkIn -= dt) < 0) {
      blinkIn = 2.2 + random() * 3.5;
      blink = 0.14;
    }
    blink = Math.max(0, blink - dt);
    const influences = glowMesh.morphTargetInfluences!;
    const happy = glad.to(input.mood === "glad" ? 1 : 0, 9, dt);
    const blue = sad.to(input.mood === "sad" ? 1 : input.mood === "worried" ? 0.55 : 0, 7, dt);
    influences[0] = blink > 0 ? 1 - happy : 0;
    influences[1] = happy;
    influences[2] = blue;

    presence = heading > presence ? Math.min(heading, presence + dt / GATHER) : Math.max(heading, presence - dt / GATHER);
    const moving = presence !== heading;
    cubes.visible = moving && !calmly;
    float.visible = presence > (calmly ? 0.01 : 0.45);
    const size = calmly ? 1 : clamp((presence - 0.45) / 0.55, 0.001, 1);
    float.scale.setScalar(calmly ? 1 : 0.55 + 0.45 * size);
    fade(calmly ? presence : size);
    if (cubes.visible) {
      for (let i = 0; i < CUBES; i++) {
        const path = paths[i];
        const t = clamp((presence - path.late * 0.5) / 0.75, 0, 1);
        const radius = path.radius * (1 - t * t * (3 - 2 * t));
        const angle = path.angle + t * 2.2;
        const big = Math.sin(clamp(t, 0.02, 0.98) * Math.PI) * 1.1;
        matrix.makeScale(big, big, big).setPosition(Math.cos(angle) * radius, path.y + (1 - t) * path.start * 0.4, Math.sin(angle) * radius);
        cubes.setMatrixAt(i, matrix);
      }
      cubes.instanceMatrix.needsUpdate = true;
    }
  };

  float.position.y = FLOAT;

  return {
    group,
    position: group.position,
    update,
    appear() {
      if (presence === 1 && heading === 1) presence = 0;
      heading = 1;
      float.visible = false;
    },
    vanish() {
      heading = 0;
    },
    dispose() {
      for (const mesh of [capeMesh, hoodMesh, glowMesh]) mesh.geometry.dispose();
      lit.dispose();
      shine.dispose();
      cubeGeometry.dispose();
      cubeMaterial.dispose();
      cubes.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}
