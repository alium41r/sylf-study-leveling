/**
 * What falls or hangs behind a person who has bought a trail: a small pool of pieces in one draw, no light.
 * The group stays at the world's origin and pieces are placed in world coordinates, so they stay where they were shed.
 */
import * as THREE from "three";
import type { Vec3 } from "../contracts";
import { Part, clamp, finite, seeded } from "./rig";

export const TRAIL_IDS: readonly string[] = ["wear:trail-petals", "wear:trail-stars"];

export interface TrailState {
  /** The person's feet. */
  position: Vec3;
  moving: boolean;
  gliding: boolean;
  reducedMotion: boolean;
}
export interface Trail {
  group: THREE.Object3D;
  update(dt: number, state: TrailState): void;
  dispose(): void;
}

const POOL = 48;
const PETALS = [0xf4b0c4, 0xffd4dc, 0xe78fa8, 0xfff0ee];
const STARS = [0xffe9a3, 0xfff8dd, 0xbfe6ff, 0xd9c8ff];

interface Kind {
  colours: readonly number[];
  /** Metres between pieces. */
  step: number;
  life: number;
  /** Downward drift, metres a second. */
  fall: number;
  tumble: number;
}
const KINDS: Record<string, Kind> = {
  "wear:trail-petals": { colours: PETALS, step: 0.22, life: 2.1, fall: 0.42, tumble: 3 },
  "wear:trail-stars": { colours: STARS, step: 0.2, life: 1.6, fall: 0.04, tumble: 1.6 },
};

/** A little sweep of the trail's pieces, for a picture in the shop. */
export function buildTrailSample(part: Part, id: string): void {
  const kind = KINDS[id];
  if (!kind) return;
  for (let i = 0; i < 9; i++) {
    const x = -0.56 + i * 0.14;
    const y = Math.sin(i * 0.75) * 0.14 + i * 0.035;
    const r = 0.028 + i * 0.006;
    const colour = kind.colours[i % kind.colours.length];
    if (id === "wear:trail-petals") {
      part.box(x - r, y - r * 0.35, -0.02, x + r, y + r * 0.35, 0.02, colour);
      part.box(x - r * 0.6, y - r * 0.75, -0.02, x + r * 0.6, y + r * 0.75, 0.02, colour);
    } else {
      part.box(x - r * 0.25, y - r * 1.3, -0.016, x + r * 0.25, y + r * 1.3, 0.016, colour);
      part.box(x - r * 0.6, y - r * 0.65, -0.02, x + r * 0.6, y + r * 0.65, 0.02, colour);
      part.box(x - r * 0.9, y - r * 0.22, -0.024, x + r * 0.9, y + r * 0.22, 0.024, colour);
    }
  }
}

/** An unknown id gives a trail that sheds nothing. */
export function createTrail(id: string): Trail {
  const group = new THREE.Group();
  group.name = id;
  if (!Object.hasOwn(KINDS, id)) return { group, update: () => {}, dispose: () => void group.removeFromParent() };
  const kind = KINDS[id];
  const petals = id === "wear:trail-petals";
  // A petal is a thin flake; a star is a sharp eight sided gem.
  const geometry = petals ? new THREE.BoxGeometry(0.15, 0.025, 0.105) : new THREE.OctahedronGeometry(0.1).scale(0.7, 1.25, 0.7);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geometry, material, POOL);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  group.add(mesh);

  const random = seeded(67);
  const colour = new THREE.Color();
  for (let i = 0; i < POOL; i++) mesh.setColorAt(i, colour.set(kind.colours[i % kind.colours.length]));
  const x = new Float32Array(POOL);
  const y = new Float32Array(POOL);
  const z = new Float32Array(POOL);
  const age = new Float32Array(POOL).fill(Infinity);
  const phase = new Float32Array(POOL);
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const nothing = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < POOL; i++) mesh.setMatrixAt(i, nothing);
  mesh.visible = false;

  const last = { x: 0, y: 0, z: 0 };
  let seen = false;
  let travelled = 0;
  let next = 0;

  return {
    group,
    update(step, state) {
      const dt = clamp(finite(step), 0, 0.1);
      const at = state.position;
      if (dt === 0 || !Number.isFinite(at.x + at.y + at.z)) return;
      const moved = seen ? Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) : 0;
      // A jump across the map leaves no streak behind it.
      if (moved > 4) {
        age.fill(Infinity);
        for (let i = 0; i < POOL; i++) mesh.setMatrixAt(i, nothing);
      } else if (state.moving || state.gliding) travelled += moved;
      last.x = at.x;
      last.y = at.y;
      last.z = at.z;
      seen = true;

      // Fewer and stiller under reduced motion.
      const still = state.reducedMotion;
      const gap = kind.step * (still ? 2.5 : 1);
      for (let count = 0; travelled >= gap && count < 4; count++) {
        travelled -= gap;
        const spread = state.gliding ? 0.9 : 0.35;
        x[next] = at.x + (random() - 0.5) * spread;
        y[next] = at.y + (state.gliding ? 0.5 + random() * 0.9 : 0.15 + random() * 0.55);
        z[next] = at.z + (random() - 0.5) * spread;
        age[next] = 0;
        phase[next] = random() * 6.28;
        next = (next + 1) % POOL;
      }
      travelled = Math.min(travelled, gap);

      let alive = false;
      for (let i = 0; i < POOL; i++) {
        if (age[i] >= kind.life) continue;
        age[i] += dt;
        if (age[i] >= kind.life) {
          mesh.setMatrixAt(i, nothing);
          continue;
        }
        alive = true;
        const t = age[i] / kind.life;
        y[i] -= kind.fall * dt * (still ? 0.3 : 1);
        const sway = still ? 0 : Math.sin(age[i] * 2.4 + phase[i]) * (petals ? 0.12 : 0.02);
        const spin = still ? 0 : age[i] * kind.tumble;
        const twinkle = petals || still ? 1 : 0.75 + Math.sin(age[i] * 11 + phase[i]) * 0.25;
        const grow = Math.min(1, t * 8) * (1 - t * t) * twinkle;
        euler.set(petals ? phase[i] + spin : 0, phase[i] + spin * 0.7, petals ? Math.sin(phase[i] + spin) : 0);
        matrix.compose(place.set(x[i] + sway, y[i], z[i]), turn.setFromEuler(euler), size.setScalar(grow));
        mesh.setMatrixAt(i, matrix);
      }
      mesh.visible = alive;
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
      group.removeFromParent();
    },
  };
}
