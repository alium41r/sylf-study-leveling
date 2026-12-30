/**
 * What falls or hangs behind a person who has bought a trail: a small pool of pieces in one draw, no light.
 * The group stays at the world's origin and pieces are placed in world coordinates, so they stay where they were shed.
 */
import * as THREE from "three";
import type { Vec3 } from "../contracts";
import { sharedUniforms } from "../render/material";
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

const POOL = 110;
const PETALS = [0xf096b2, 0xffc4d2, 0xdd6f92, 0xffe3ea];
// Warm and saturated enough to show against a pale day sky; at night they are turned up.
const STARS = [0xffbf3d, 0xffdc73, 0x6fbdf5, 0xab8ff5];

interface Kind {
  colours: readonly number[];
  /** Metres between pieces. */
  step: number;
  /** The shortest life, and how much longer the luckiest last. Most go early, so the trail thins out behind. */
  life: number;
  linger: number;
}
const KINDS: Record<string, Kind> = {
  "wear:trail-petals": { colours: PETALS, step: 0.075, life: 0.8, linger: 2.6 },
  "wear:trail-stars": { colours: STARS, step: 0.055, life: 0.6, linger: 1.8 },
};

/** A four pointed sparkle with a little depth, so it never turns into a line. */
function sparkle(): THREE.BufferGeometry {
  const rim: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const out = i % 2 ? 0.028 : i % 4 ? 0.12 : 0.085;
    rim.push([Math.cos(angle) * out, Math.sin(angle) * out]);
  }
  const points: number[] = [];
  for (let i = 0; i < 8; i++) {
    const [ax, ay] = rim[i];
    const [bx, by] = rim[(i + 1) % 8];
    points.push(0, 0, 0.03, ax, ay, 0, bx, by, 0, 0, 0, -0.03, bx, by, 0, ax, ay, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

/** A little sweep of the trail's pieces, for a picture in the shop. */
export function buildTrailSample(part: Part, id: string): void {
  const kind = KINDS[id];
  if (!kind) return;
  const random = seeded(19);
  for (let i = 0; i < 30; i++) {
    const t = i / 29;
    const x = -0.6 + t * 1.2 + (random() - 0.5) * 0.08;
    const y = Math.sin(t * 6.5) * 0.14 + t * 0.2 + (random() - 0.5) * 0.16 * (1.2 - t);
    const r = (0.018 + t * 0.04) * (0.6 + random() * 0.8);
    const z = (random() - 0.5) * 0.1;
    const colour = kind.colours[i % kind.colours.length];
    if (id === "wear:trail-petals") {
      part.box(x - r, y - r * 0.35, z - 0.01, x + r, y + r * 0.35, z + 0.01, colour);
      part.box(x - r * 0.6, y - r * 0.75, z - 0.01, x + r * 0.6, y + r * 0.75, z + 0.01, colour);
    } else {
      part.box(x - r * 0.25, y - r * 1.3, z - 0.008, x + r * 0.25, y + r * 1.3, z + 0.008, colour);
      part.box(x - r * 0.6, y - r * 0.6, z - 0.01, x + r * 0.6, y + r * 0.6, z + 0.01, colour);
      part.box(x - r, y - r * 0.2, z - 0.012, x + r, y + r * 0.2, z + 0.012, colour);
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
  const geometry = petals ? new THREE.BoxGeometry(0.15, 0.022, 0.105) : sparkle();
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
  const life = new Float32Array(POOL);
  const big = new Float32Array(POOL);
  const floor = new Float32Array(POOL);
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
  /** Metres walked in all, which is what the ribbon waves along. */
  let along = 0;
  let next = 0;

  /** One piece at a point on the path, `side` being the unit vector across it. */
  const shed = (px: number, py: number, pz: number, sideX: number, sideZ: number, gliding: boolean, still: boolean): void => {
    const loose = gliding ? 1.7 : 1;
    let across: number;
    let up: number;
    if (petals) {
      across = (random() - 0.5) * 0.7 * loose;
      up = gliding ? 0.3 + random() * 1.1 : 0.12 + random() * 0.85;
      big[next] = 0.6 + random() * random() * 1.4;
    } else {
      // One waving ribbon, with a few loose sparks about it.
      const stray = next % 6 === 0;
      const wave = along * 2.6;
      across = (still ? 0 : Math.cos(wave) * 0.15) + (random() - 0.5) * (stray ? 0.8 : 0.07) * loose;
      up = (gliding ? 0.8 : 0.74) + (still ? 0 : Math.sin(wave) * 0.26) + (random() - 0.5) * (stray ? 0.75 : 0.08);
      big[next] = stray ? 0.6 + random() * 0.6 : 0.95 + random() * random() * 1.05;
    }
    x[next] = px + sideX * across;
    y[next] = py + up;
    z[next] = pz + sideZ * across;
    floor[next] = gliding ? -Infinity : py + 0.015;
    age[next] = 0;
    life[next] = kind.life + kind.linger * random() * random();
    phase[next] = random() * 6.28;
    next = (next + 1) % POOL;
  };

  return {
    group,
    update(step, state) {
      const dt = clamp(finite(step), 0, 0.1);
      const at = state.position;
      if (dt === 0 || !Number.isFinite(at.x + at.y + at.z)) return;
      const still = state.reducedMotion;
      const dx = at.x - last.x;
      const dy = at.y - last.y;
      const dz = at.z - last.z;
      const moved = seen ? Math.hypot(dx, dy, dz) : 0;
      // A jump across the map leaves no streak behind it.
      if (moved > 4) {
        age.fill(Infinity);
        for (let i = 0; i < POOL; i++) mesh.setMatrixAt(i, nothing);
      } else if ((state.moving || state.gliding) && moved > 1e-5) {
        // Half as many under reduced motion.
        const gap = kind.step * (still ? 2 : 1);
        const flat = Math.hypot(dx, dz) || 1;
        // Spread along the frame's own stretch of path, so a fast runner leaves no bunches.
        let done = gap - travelled;
        for (let count = 0; done <= moved && count < 12; count++, done += gap) {
          const back = 1 - done / moved;
          along += gap;
          shed(at.x - dx * back, at.y - dy * back, at.z - dz * back, -dz / flat, dx / flat, state.gliding, still);
        }
        travelled = (travelled + moved) % gap;
      }
      last.x = at.x;
      last.y = at.y;
      last.z = at.z;
      seen = true;

      const night = sharedUniforms.uNight.value;
      if (!petals) material.color.setScalar(1 + night * 0.7);

      let alive = false;
      for (let i = 0; i < POOL; i++) {
        if (age[i] >= life[i]) continue;
        age[i] += dt;
        if (age[i] >= life[i]) {
          mesh.setMatrixAt(i, nothing);
          continue;
        }
        alive = true;
        const t = age[i] / life[i];
        const grow = Math.min(1, age[i] * 14);
        let px = x[i];
        let scale: number;
        if (petals) {
          const fall = (0.5 + 0.18 * Math.sin(phase[i] * 3)) * (still ? 0.4 : 1);
          y[i] = Math.max(floor[i], y[i] - fall * dt);
          // Tumbling dies away just above the ground, so it lands flat and stays.
          const air = still ? 0 : clamp((y[i] - floor[i]) / 0.25, 0, 1);
          const spin = age[i] * (2.4 + (i % 5) * 0.5);
          px += Math.sin(age[i] * 2.6 + phase[i]) * 0.14 * air;
          euler.set(Math.sin(spin + phase[i]) * 1.4 * air, phase[i] + spin * 0.4 * air, Math.cos(spin * 0.8 + phase[i]) * 1.1 * air);
          // The older ones are smaller too, which thins the far end.
          scale = big[i] * grow * (1 - 0.45 * t) * Math.min(1, (1 - t) * 4);
        } else {
          y[i] -= 0.03 * dt;
          const twinkle = still ? 1 : 0.72 + 0.4 * Math.max(0, Math.sin(age[i] * 9 + phase[i])) ** 2;
          euler.set(0, phase[i] + (still ? 0 : age[i] * 1.2), still ? 0 : Math.sin(age[i] * 1.5 + phase[i]) * 0.25);
          scale = big[i] * grow * (1 - t * t) * twinkle * (1 + night * 0.18);
        }
        matrix.compose(place.set(px, y[i], z[i]), turn.setFromEuler(euler), size.setScalar(scale));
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
