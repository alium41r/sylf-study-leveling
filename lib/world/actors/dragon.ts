/**
 * The companion dragon: 0.8 m at the shoulder, facing -z. It decides for itself where to be: at the person's side,
 * a little behind their pace, wandering when they stop and floating where there is nothing to stand on.
 */
import * as THREE from "three";
import type { PetMode, Vec3 } from "../contracts";
import { Part, Spring, clamp, finite, lerp, partMesh, seeded, voxelMaterial } from "./rig";

export interface DragonInput {
  /** The person's feet. */
  target: Vec3;
  targetVel: Vec3;
  targetGliding: boolean;
  targetSitting: boolean;
  ground: (x: number, z: number, fromY: number) => number | null;
  reducedMotion: boolean;
  /** Absent means follow. */
  mode?: PetMode;
  /** Where it was told to sit, or the middle of where it lives. */
  spot?: Vec3;
  /** How far from `spot` it roams at home, in metres. */
  radius?: number;
  bed?: Vec3 | null;
}
/** The pet's things, by catalogue id. */
export interface PetWear { scarf?: string | null; bell?: string | null; ribbon?: string | null }
export type DragonReaction = "greet" | "joy" | "curious" | "sleep";
export interface DragonActor {
  group: THREE.Group;
  update(dt: number, input: DragonInput): void;
  react(kind: DragonReaction): void;
  setWear(wear: PetWear): void;
  readonly position: THREE.Vector3;
  dispose(): void;
}

const TEAL = 0x9fc6b7;
const LIGHT = 0xabd0c0;
const DEEP = 0x6c9c93;
const CREAM = 0xe9e2c2;
const INK = 0x493a37;
const LEG_LENGTH = 0.4;
const BODY_Y = 0.45;
/** The most it will step down on its own, in metres. */
const DROP = 0.6;
/** How high the cushion of a bed holds it. */
const BED_LIFT = 0.1;

function bodyPart(): Part {
  const p = new Part(0, BODY_Y, 0, 0.011);
  p.box(-0.31, 0.37, -0.3, 0.31, 0.79, 0.36, TEAL);
  p.box(-0.3, 0.22, -0.3, 0.3, 0.38, 0.28, CREAM);
  p.box(-0.29, 0.25, 0.27, 0.29, 0.38, 0.36, CREAM);
  p.box(-0.22, 0.78, -0.2, 0.22, 0.84, 0.28, LIGHT);
  // Chest bib under the chin.
  p.box(-0.26, 0.23, -0.36, 0.26, 0.6, -0.28, CREAM);
  return p;
}

function headPart(): Part {
  const p = new Part(0, 0.66, -0.28, 0.011);
  p.box(-0.33, 0.8, -0.7, 0.33, 1.25, -0.18, TEAL);
  p.box(-0.33, 0.55, -0.7, 0.33, 0.81, -0.38, CREAM);
  p.box(-0.33, 0.55, -0.385, 0.33, 0.81, -0.18, TEAL);
  p.box(-0.29, 1.245, -0.66, 0.29, 1.27, -0.24, LIGHT);
  p.box(-0.1, 0.665, -0.805, 0.1, 0.775, -0.69, LIGHT);
  for (const s of [-1, 1]) {
    const x = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    const low = x(0.18, 0.33);
    p.box(low[0], 1.23, -0.53, low[1], 1.39, -0.37, DEEP);
    const high = x(0.19, 0.32);
    p.box(high[0], 1.37, -0.42, high[1], 1.51, -0.27, DEEP);
  }
  return p;
}

type Face = "open" | "happy" | "closed";
function eyesPart(face: Face): Part {
  const p = new Part(0, 0.66, -0.28, 0.004);
  for (const s of [-1, 1]) {
    const x = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    if (face === "open") {
      const eye = x(0.15, 0.232);
      p.box(eye[0], 0.81, -0.712, eye[1], 0.912, -0.69, INK);
    } else if (face === "happy") {
      const top = x(0.155, 0.235);
      p.box(top[0], 0.87, -0.712, top[1], 0.915, -0.69, INK);
      for (const [a, b] of [[0.11, 0.16], [0.23, 0.28]]) {
        const side = x(a, b);
        p.box(side[0], 0.825, -0.712, side[1], 0.877, -0.69, INK);
      }
    } else {
      const lid = x(0.14, 0.245);
      p.box(lid[0], 0.84, -0.712, lid[1], 0.868, -0.69, INK);
    }
  }
  return p;
}

function mouthPart(open: boolean): Part {
  const p = new Part(0, 0.66, -0.28, 0.004);
  if (open) {
    p.box(-0.085, 0.565, -0.712, 0.085, 0.665, -0.69, 0x6e3f3f);
    p.box(-0.055, 0.565, -0.722, 0.055, 0.605, -0.7, 0xd9867c);
  } else {
    p.box(-0.055, 0.612, -0.712, 0.055, 0.64, -0.69, 0x7b4a45);
    p.box(-0.082, 0.636, -0.71, -0.048, 0.662, -0.69, 0x7b4a45);
    p.box(0.048, 0.636, -0.71, 0.082, 0.662, -0.69, 0x7b4a45);
  }
  return p;
}

function earPart(s: number): Part {
  const x = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
  const p = new Part(s * 0.32, 1.1, -0.32, 0.009);
  const root = x(0.32, 0.41);
  p.box(root[0], 1.02, -0.42, root[1], 1.18, -0.26, DEEP);
  const end = x(0.39, 0.465);
  p.box(end[0], 0.94, -0.38, end[1], 1.08, -0.23, DEEP);
  return p;
}

function legPart(s: number, z: number): Part {
  const cx = s * 0.29;
  const p = new Part(cx, LEG_LENGTH, z, 0.01);
  p.box(cx - 0.11, 0.07, z - 0.11, cx + 0.11, 0.45, z + 0.11, TEAL);
  p.box(cx - 0.118, 0, z - 0.16, cx + 0.118, 0.1, z + 0.11, LIGHT);
  return p;
}

/** Each of the pet's things, on the body or the head, written in the dragon's standing space. */
const PET_WEAR: Record<string, { slot: keyof PetWear; on: "body" | "head"; build: (p: Part) => void }> = {
  "pet:scarf-pet": {
    slot: "scarf", on: "body",
    build: (p) => {
      // A neckerchief worn low and loose: round in front of the legs, its point hanging on the chest.
      p.box(-0.35, 0.385, -0.475, 0.35, 0.49, -0.36, 0xc4483a);
      p.box(-0.35, 0.4, -0.37, -0.3, 0.52, -0.2, 0xc4483a);
      p.box(0.3, 0.4, -0.37, 0.35, 0.52, -0.2, 0xc4483a);
      p.box(-0.355, 0.415, -0.482, 0.355, 0.44, -0.47, 0xe9b06a);
      p.box(-0.25, 0.32, -0.46, 0.25, 0.39, -0.36, 0xc4483a);
      p.box(-0.17, 0.255, -0.466, 0.17, 0.325, -0.36, 0xc4483a);
      p.box(-0.09, 0.19, -0.472, 0.09, 0.26, -0.36, 0xc4483a);
    },
  },
  "pet:bell": {
    slot: "bell", on: "body",
    build: (p) => {
      p.box(-0.27, 0.47, -0.385, 0.27, 0.5, -0.35, 0x74492f);
      p.box(-0.045, 0.45, -0.44, 0.045, 0.485, -0.37, 0xb98a35);
      p.box(-0.07, 0.36, -0.455, 0.07, 0.455, -0.36, 0xf0c04e);
      p.box(-0.082, 0.34, -0.462, 0.082, 0.372, -0.355, 0xd9a43c);
      p.box(-0.018, 0.305, -0.425, 0.018, 0.345, -0.39, 0x74492f);
    },
  },
  "pet:ribbon-pet": {
    slot: "ribbon", on: "head",
    build: (p) => {
      p.box(-0.02, 1.265, -0.53, 0.05, 1.33, -0.46, 0xb04a62);
      p.box(-0.15, 1.265, -0.525, -0.015, 1.36, -0.47, 0xe2708a);
      p.box(0.045, 1.265, -0.525, 0.18, 1.36, -0.47, 0xe2708a);
      p.box(-0.07, 1.26, -0.46, -0.02, 1.29, -0.34, 0xe2708a);
      p.box(0.05, 1.26, -0.46, 0.1, 1.29, -0.34, 0xb04a62);
    },
  },
};

const TAIL: { pivot: [number, number]; boxes: [number, number, number, number, number, number, number][] }[] = [
  { pivot: [0.5, 0.34], boxes: [[-0.19, 0.38, 0.34, 0.19, 0.67, 0.52, TEAL], [-0.17, 0.3, 0.33, 0.17, 0.39, 0.5, CREAM]] },
  { pivot: [0.48, 0.51], boxes: [[-0.135, 0.39, 0.5, 0.135, 0.61, 0.66, TEAL], [-0.12, 0.33, 0.5, 0.12, 0.4, 0.64, CREAM]] },
  { pivot: [0.47, 0.65], boxes: [[-0.085, 0.4, 0.64, 0.085, 0.55, 0.78, TEAL], [-0.05, 0.46, 0.76, 0.05, 0.58, 0.86, LIGHT]] },
];

export function createDragon(): DragonActor {
  const material = voxelMaterial();
  const group = new THREE.Group();
  group.name = "dragon";
  const root = new THREE.Group();
  const body = new THREE.Group();
  group.add(root);
  root.add(body);
  body.position.y = BODY_Y;

  const meshes: THREE.Mesh[] = [];
  const attach = (parent: THREE.Object3D, part: Part): THREE.Mesh => {
    const mesh = partMesh(part, material);
    mesh.receiveShadow = false;
    parent.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  attach(body, bodyPart());

  const head = new THREE.Group();
  head.position.set(0, 0.66 - BODY_Y, -0.28);
  head.rotation.order = "YXZ";
  body.add(head);
  attach(head, headPart());
  const eyes = { open: attach(head, eyesPart("open")), happy: attach(head, eyesPart("happy")), closed: attach(head, eyesPart("closed")) };
  const mouths = { smile: attach(head, mouthPart(false)), open: attach(head, mouthPart(true)) };
  for (const mesh of [...Object.values(eyes), ...Object.values(mouths)]) mesh.castShadow = false;
  const ears = [-1, 1].map((s) => {
    const node = new THREE.Group();
    node.position.set(s * 0.32, 1.1 - 0.66, -0.04);
    head.add(node);
    attach(node, earPart(s));
    return { s, node };
  });

  // Diagonal pairs trot together; at a gallop the front pair leads and the back pair follows.
  const legs = [[-1, -0.19, 0, 0], [1, -0.19, 0.5, 0.08], [-1, 0.24, 0.5, 0.5], [1, 0.24, 0, 0.58]].map(([s, z, trot, gallop]) => {
    const node = new THREE.Group();
    node.position.set(s * 0.29, LEG_LENGTH, z);
    node.rotation.order = "ZXY";
    root.add(node);
    attach(node, legPart(s, z));
    return { s, z, front: z < 0, trot, gallop, node };
  });

  const tail: THREE.Group[] = [];
  let parent: THREE.Object3D = body;
  let from: [number, number] = [BODY_Y, 0];
  for (const segment of TAIL) {
    const node = new THREE.Group();
    const [y, z] = segment.pivot;
    node.position.set(0, y - from[0], z - from[1]);
    node.rotation.order = "YXZ";
    parent.add(node);
    const part = new Part(0, y, z, 0.01);
    for (const box of segment.boxes) part.box(...box);
    attach(node, part);
    tail.push(node);
    parent = node;
    from = segment.pivot;
  }

  const puffMaterial = new THREE.MeshLambertMaterial({ color: 0xf4efe0, transparent: true, depthWrite: false });
  const puffGeometry = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  const puff = new THREE.InstancedMesh(puffGeometry, puffMaterial, 8);
  puff.visible = false;
  puff.frustumCulled = false;
  group.add(puff);
  const matrix = new THREE.Matrix4();

  const worn = new Map<keyof PetWear, THREE.Mesh>();
  const shed = (slot: keyof PetWear): void => {
    const mesh = worn.get(slot);
    mesh?.geometry.dispose();
    mesh?.removeFromParent();
    worn.delete(slot);
  };
  const setWear = (wear: PetWear): void => {
    for (const slot of ["scarf", "bell", "ribbon"] as const) {
      const id = wear?.[slot] ?? "";
      if (worn.get(slot)?.name === id && id) continue;
      shed(slot);
      const thing = Object.prototype.hasOwnProperty.call(PET_WEAR, id) ? PET_WEAR[id] : null;
      if (!thing || thing.slot !== slot) continue;
      const part = thing.on === "body" ? new Part(0, BODY_Y, 0, 0.006) : new Part(0, 0.66, -0.28, 0.006);
      thing.build(part);
      const mesh = partMesh(part, material);
      mesh.name = id;
      (thing.on === "body" ? body : head).add(mesh);
      worn.set(slot, mesh);
    }
  };

  const random = seeded(23);
  const velocity = { x: 0, z: 0 };
  const heading = { x: 0, z: -1 };
  const wanderAt = { x: 1.5, z: 0 };
  const sit = new Spring();
  const curl = new Spring();
  const fly = new Spring();
  const pace = new Spring();
  const height = new Spring();
  const tilt = new Spring();
  const nose = new Spring();
  const appear = new Spring(1);
  const headYaw = new Spring();
  const ear = [new Spring(), new Spring()];
  let yaw = 0;
  let time = 0;
  let phase = 0;
  let side = 1;
  let idleFor = 0;
  let wanderIn = 3;
  let sniffLeft = 0;
  let earIn = 2;
  let earSide = 0;
  let blinkIn = 2;
  let blink = 0;
  let chasing = false;
  let placed = false;
  let mood: DragonReaction | null = null;
  let moodFor = 0;
  let moodLength = 1;
  let puffLeft = 0;

  // Its own day, when it is not following.
  let lastMode: PetMode = "follow";
  let chore: "walk" | "pause" | "nap" | "greet" = "pause";
  let choreFor = 2;
  const errand = { x: 0, z: 0 };
  let toBed = false;
  let greetIn = 0;
  let settled = 0;
  let stuck = 0;
  let resting = 0;

  const react = (kind: DragonReaction): void => {
    mood = kind;
    moodLength = kind === "greet" ? 1.5 : kind === "joy" ? 1.6 : kind === "curious" ? 2.6 : 3600;
    moodFor = moodLength;
    if (kind !== "sleep") idleFor = 0;
  };

  const poof = (): void => {
    puffLeft = 0.6;
    appear.x = 0.05;
    appear.v = 0;
  };

  /** Whether it may put its paws there: ground, and no drop off the edge of things. */
  const footing = (input: DragonInput, x: number, z: number, fromY: number): boolean => {
    const under = input.ground(x, z, fromY + 1.2);
    return under !== null && Number.isFinite(under) && fromY - under <= DROP;
  };

  interface Plan { goalX: number; goalZ: number; gait: number; sit: boolean; sleep: boolean; face: boolean; lift: number }
  const plan: Plan = { goalX: 0, goalZ: 0, gait: 0, sit: false, sleep: false, face: false, lift: 0 };

  /** What it wants to be doing while it lives by itself. Fills in `plan`. */
  const ownDay = (dt: number, input: DragonInput, mode: "home" | "sit", spot: Vec3): void => {
    const at = group.position;
    const tx = input.target.x;
    const tz = input.target.z;
    const near = Math.hypot(at.x - tx, at.z - tz);
    const beside = Math.abs(input.target.y - at.y) < 2.5;
    plan.sit = plan.sleep = plan.face = false;
    plan.lift = 0;
    greetIn = Math.max(0, greetIn - dt);

    if (mode === "sit") {
      const off = Math.hypot(spot.x - at.x, spot.z - at.z);
      plan.goalX = spot.x;
      plan.goalZ = spot.z;
      plan.gait = 2.6;
      // A push from someone walking through it is not worth getting up for.
      const there = off < (settled > 0 ? 0.7 : 0.2);
      settled = there ? settled + dt : 0;
      if (there) {
        plan.goalX = at.x;
        plan.goalZ = at.z;
        const watching = beside && near < 6;
        plan.sleep = settled > 40 && !(beside && near < 3);
        plan.sit = !plan.sleep;
        plan.face = watching && !plan.sleep;
      }
      return;
    }

    const radius = clamp(finite(input.radius ?? 4, 4), 1, 20);
    const bed = input.bed ?? null;
    choreFor -= dt;

    if (chore !== "greet" && greetIn <= 0 && beside && near < 7 && near > 1.4) {
      chore = "greet";
      choreFor = 9;
    }
    if (chore === "greet") {
      // Stand a step short of the person, on the side it came from.
      const k = near > 0.01 ? 1.3 / near : 0;
      plan.goalX = tx + (at.x - tx) * k;
      plan.goalZ = tz + (at.z - tz) * k;
      plan.gait = 3.4;
      plan.face = true;
      if (near < 1.7) {
        greetIn = 90;
        react("greet");
        chore = "pause";
        choreFor = 3.5;
      } else if (near > 9 || choreFor <= 0 || stuck > 0.6) {
        greetIn = 30;
        chore = "pause";
        choreFor = 1;
      }
      return;
    }

    if (chore === "walk") {
      plan.goalX = errand.x;
      plan.goalZ = errand.z;
      plan.gait = 1.1;
      const off = Math.hypot(errand.x - at.x, errand.z - at.z);
      if (off < 0.2 || choreFor <= 0 || stuck > 0.6) {
        if (toBed && off < 0.35) {
          chore = "nap";
          choreFor = 25 + random() * 30;
        } else {
          chore = "pause";
          choreFor = 2 + random() * 4;
          sniffLeft = random() < 0.55 ? 2.5 : 0;
        }
      }
      return;
    }

    plan.goalX = at.x;
    plan.goalZ = at.z;
    plan.gait = 1.1;
    if (chore === "nap") {
      plan.sleep = true;
      if (toBed && bed) {
        plan.goalX = bed.x;
        plan.goalZ = bed.z;
        plan.lift = BED_LIFT;
      }
      if (choreFor <= 0) {
        chore = "pause";
        choreFor = 3;
        toBed = false;
      }
      return;
    }

    // Pausing. Watch the person if they are close, and then pick the next thing to do.
    plan.face = beside && near < 3.5;
    plan.sit = plan.face;
    if (choreFor > 0 || plan.face) return;
    const roll = random();
    toBed = bed !== null && roll < 0.25;
    if (toBed && bed) {
      errand.x = bed.x;
      errand.z = bed.z;
      chore = "walk";
      choreFor = 20;
    } else if (!bed && roll < 0.18) {
      chore = "nap";
      choreFor = 12 + random() * 14;
    } else {
      const angle = random() * Math.PI * 2;
      const far = Math.sqrt(random()) * radius;
      const x = spot.x + Math.cos(angle) * far;
      const z = spot.z + Math.sin(angle) * far;
      if (footing(input, x, z, at.y)) {
        errand.x = x;
        errand.z = z;
        chore = "walk";
        choreFor = 12;
      } else choreFor = 0.3;
    }
  };

  const update = (step: number, input: DragonInput): void => {
    const dt = clamp(finite(step), 0, 0.1);
    if (dt === 0) return;
    const tx = input.target.x;
    const ty = input.target.y;
    const tz = input.target.z;
    if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tz)) return;
    time += dt;
    const at = group.position;
    const calm = input.reducedMotion ? 0.35 : 1;
    const tvx = clamp(finite(input.targetVel.x), -30, 30);
    const tvy = clamp(finite(input.targetVel.y), -60, 60);
    const tvz = clamp(finite(input.targetVel.z), -30, 30);
    const targetSpeed = Math.hypot(tvx, tvz);
    const moving = targetSpeed > 0.4;
    if (moving) {
      const k = 1 - Math.exp(-4 * dt);
      heading.x += (tvx / targetSpeed - heading.x) * k;
      heading.z += (tvz / targetSpeed - heading.z) * k;
      const length = Math.hypot(heading.x, heading.z) || 1;
      heading.x /= length;
      heading.z /= length;
    }

    const spot = input.spot;
    const mode: PetMode = input.mode && input.mode !== "follow" && spot && Number.isFinite(spot.x + spot.y + spot.z) ? input.mode : "follow";
    if (mode !== lastMode) {
      lastMode = mode;
      chore = "pause";
      choreFor = 1.5;
      settled = 0;
      toBed = false;
      stuck = 0;
      wanderAt.x = wanderAt.z = 0;
      idleFor = 0;
    }

    if (mode !== "follow" && spot) {
      // Too far to walk, or walled off for a while: it turns up at its place, never at the person's.
      const away = Math.hypot(at.x - spot.x, at.z - spot.z);
      if (!placed || away > 25 || Math.abs(at.y - spot.y) > 6 || (away > (input.radius ?? 4) + 2 && stuck > 2)) {
        at.set(spot.x, spot.y, spot.z);
        velocity.x = velocity.z = 0;
        height.x = spot.y;
        height.v = 0;
        stuck = 0;
        settled = 0;
        if (placed) poof();
        placed = true;
      }
    } else if (!placed || Math.hypot(at.x - tx, at.y - ty, at.z - tz) > 25) {
      at.set(tx - heading.z * 1.5 * side, ty, tz + heading.x * 1.5 * side);
      velocity.x = velocity.z = 0;
      height.x = ty;
      height.v = 0;
      if (placed) poof();
      placed = true;
    }

    const home = mode !== "follow";
    const flying = !home && input.targetGliding;
    idleFor = moving || flying || Math.abs(tvy) > 1 ? 0 : idleFor + dt;
    if (mood) {
      moodFor -= dt;
      // Sleep ends the moment the person sets off.
      if (moodFor <= 0 || (!home && mood === "sleep" && (moving || flying))) mood = null;
    }

    let asleep = false;
    let sitting = false;
    let wantX = 0;
    let wantZ = 0;
    let dx = 0;
    let dz = 0;
    if (mode === "follow" || !spot) {
      // Which side to hold: whichever it is already on, so it never cuts across the person.
      const across = (at.x - tx) * -heading.z + (at.z - tz) * heading.x;
      if (Math.abs(across) > 0.7) side = across > 0 ? 1 : -1;
      // In the air it keeps clear of the glider's wings.
      const beside = flying ? 3 : 1.45;
      const lead = moving ? 0.25 : 0;
      let goalX = tx - heading.z * beside * side + heading.x * lead;
      let goalZ = tz + heading.x * beside * side + heading.z * lead;

      asleep = mood === "sleep" || (idleFor > (input.targetSitting ? 14 : 45) && mood === null);
      sitting = !asleep && !flying && !moving && (input.targetSitting || idleFor > 24 || mood === "greet" || mood === "curious");
      if (moving || flying || idleFor < 3) {
        wanderAt.x = 0;
        wanderAt.z = 0;
        wanderIn = 2;
      } else if (!sitting && !asleep && (wanderIn -= dt) < 0) {
        wanderIn = 4 + random() * 5;
        wanderAt.x = (random() - 0.5) * 2.4;
        wanderAt.z = (random() - 0.5) * 2.4;
        sniffLeft = random() < 0.6 ? 2.5 : 0;
      }
      goalX += wanderAt.x;
      goalZ += wanderAt.z;

      dx = goalX - at.x;
      dz = goalZ - at.z;
      const gap = Math.hypot(dx, dz);
      // Hysteresis, so small shuffles by the person do not set it twitching.
      if (gap > (moving ? 0.25 : 0.75) || flying) chasing = true;
      else if (gap < 0.15) chasing = false;
      if (sitting || asleep) chasing = gap > 2.2;
      if (chasing) {
        const wandering = !moving && !flying && gap < 2.5;
        const top = wandering ? 1.1 : flying ? Math.max(12, targetSpeed * 1.4) : Math.max(8.5, targetSpeed * 1.3);
        wantX = (moving ? tvx : 0) + dx * 2.4;
        wantZ = (moving ? tvz : 0) + dz * 2.4;
        const want = Math.hypot(wantX, wantZ);
        if (want > top) {
          wantX *= top / want;
          wantZ *= top / want;
        }
      }
    } else {
      ownDay(dt, input, mode, spot);
      asleep = mood === "sleep" || (plan.sleep && mood === null);
      sitting = !asleep && (plan.sit || mood === "greet" || mood === "curious");
      dx = plan.goalX - at.x;
      dz = plan.goalZ - at.z;
      const gap = Math.hypot(dx, dz);
      if (gap > 0.2) chasing = true;
      else if (gap < 0.08) chasing = false;
      // It gets to its bed before it lies down.
      const travelling = chasing && gap > (plan.sleep ? 0.25 : 0.7);
      if (travelling) asleep = sitting = false;
      if (chasing && !asleep && !sitting) {
        const pace = Math.min(plan.gait, gap * 2.4);
        wantX = (dx / gap) * pace;
        wantZ = (dz / gap) * pace;
      }
    }
    const ease = 1 - Math.exp(-(flying ? 4 : 6) * dt);
    velocity.x += (wantX - velocity.x) * ease;
    velocity.z += (wantZ - velocity.z) * ease;
    if (home) {
      // Try each way on its own, so it slides along an edge instead of going over it.
      const ahead = 0.3;
      const nx = at.x + velocity.x * dt;
      if (footing(input, nx + Math.sign(velocity.x) * ahead, at.z, at.y)) at.x = nx;
      else velocity.x = 0;
      const nz = at.z + velocity.z * dt;
      if (footing(input, at.x, nz + Math.sign(velocity.z) * ahead, at.y)) at.z = nz;
      else velocity.z = 0;
      stuck = Math.hypot(wantX, wantZ) > 0.3 && Math.hypot(velocity.x, velocity.z) < 0.2 ? stuck + dt : Math.max(0, stuck - dt * 0.25);
    } else {
      at.x += velocity.x * dt;
      at.z += velocity.z * dt;
    }

    // Never inside the person.
    dx = at.x - tx;
    dz = at.z - tz;
    const near = Math.hypot(dx, dz);
    if (near < 1 && Math.abs(at.y - ty) < 1.6) {
      const push = (1 - near) * Math.min(1, dt * 9);
      const px = at.x + (near > 0.01 ? dx / near : -heading.z * side) * push;
      const pz = at.z + (near > 0.01 ? dz / near : heading.x * side) * push;
      if (!home || footing(input, px, pz, at.y)) {
        at.x = px;
        at.z = pz;
      }
    }

    const ground = flying ? null : input.ground(at.x, at.z, (home ? at.y : Math.max(at.y, ty)) + 1.2);
    const standing = ground !== null && Number.isFinite(ground) && (home || Math.abs(ground - ty) < 2.6);
    resting = lerp(resting, home && asleep ? plan.lift : 0, 1 - Math.exp(-5 * dt));
    // At home it keeps its height where the ground gives out; only a follower takes to the air.
    const rest = standing ? (ground as number) + resting : home ? at.y : ty + (flying ? 0.25 : 0.35);
    const gapY = rest - at.y;
    const floating = !home && (flying || !standing || Math.abs(gapY) > 1.3);
    height.to(rest, floating ? 4.5 : 22, dt);
    // A step up is climbed at once, so the paws never sink into it.
    if (standing && !floating && height.x < rest - 0.03) height.x = rest - 0.03;
    at.y = height.x;

    const speed = Math.hypot(velocity.x, velocity.z);
    const aimX = speed > 0.5 ? velocity.x : tx - at.x;
    const aimZ = speed > 0.5 ? velocity.z : tz - at.z;
    const keepFacing = home
      ? asleep || (speed <= 0.5 && !plan.face && mood === null)
      : asleep || (speed <= 0.5 && !sitting && mood === null && idleFor > 3);
    if (!keepFacing) {
      const goalYaw = Math.atan2(-aimX, -aimZ);
      const turn = Math.atan2(Math.sin(goalYaw - yaw), Math.cos(goalYaw - yaw));
      yaw += turn * (1 - Math.exp(-(speed > 0.5 ? 9 : 4) * dt));
    }
    group.rotation.y = yaw;

    const f = clamp(fly.to(floating ? 1 : 0, 7, dt), 0, 1);
    const s = clamp(sit.to(sitting && !floating ? 1 : 0, 7, dt), 0, 1);
    const c = clamp(curl.to(asleep && !floating && speed < 0.3 ? 1 : 0, 3.5, dt), 0, 1);
    const w = clamp(pace.to(floating ? 0 : clamp(speed / 0.6, 0, 1), 10, dt), 0, 1);
    const gallop = clamp((speed - 4) / 2, 0, 1);
    const stride = lerp(0.42 + 0.17 * speed, 0.7 + 0.19 * speed, gallop);
    const duty = lerp(0.52, 0.34, gallop);
    phase = (phase + (speed / stride) * dt) % 1;
    const swing = Math.asin(clamp((stride * duty) / (2 * LEG_LENGTH), 0, 0.8));

    let hop = 0;
    let spin = 0;
    const gone = mood ? moodLength - moodFor : 0;
    if (mood === "greet" && gone < 0.9) hop = Math.abs(Math.sin((gone / 0.45) * Math.PI)) * 0.24 * calm;
    if (mood === "joy") {
      const t = clamp(gone / 0.95, 0, 1);
      spin = input.reducedMotion ? 0 : (t * t * (3 - 2 * t)) * Math.PI * 2;
      hop = Math.sin(t * Math.PI) * 0.38 * calm;
    }
    root.rotation.y = spin;
    const bob = Math.abs(Math.sin(phase * Math.PI * 2)) * lerp(0.035, 0.09, gallop) * w * calm;
    const float = (Math.sin(time * 3.1) * 0.07 + 0.05) * f * calm;
    root.position.y = hop + float;
    const scale = clamp(appear.to(1, 16, dt, 0.5), 0.02, 1.3);
    root.scale.setScalar(scale);

    const breath = Math.sin(time * (c > 0.5 ? 1.5 : 2.6)) * calm;
    const rock = Math.sin(phase * Math.PI * 2) * 0.09 * gallop * w * calm;
    const pitch = rock + 0.42 * s + Math.sin(time * 3.1 - 0.9) * 0.08 * f * calm;
    body.position.y = BODY_Y + bob - 0.22 * c - 0.02 * s + breath * 0.004;
    body.rotation.set(pitch, 0, Math.sin(phase * Math.PI * 2) * 0.03 * w * calm);
    body.scale.set(1, 1 + breath * (0.008 + 0.018 * c), 1);

    for (const leg of legs) {
      const p = (phase + lerp(leg.trot, leg.gallop, gallop)) % 1;
      let angle: number;
      let lift = 0;
      if (p < duty) angle = swing * (1 - (2 * p) / duty);
      else {
        const t = (p - duty) / (1 - duty);
        angle = -swing * Math.cos(Math.PI * t);
        lift = Math.sin(Math.PI * t) * lerp(0.09, 0.16, gallop);
      }
      angle *= w;
      lift *= w;
      // Keep the sole on the floor as the block leg tips.
      let y = LEG_LENGTH * Math.cos(angle) + (angle > 0 ? 0.16 : 0.11) * Math.abs(Math.sin(angle)) + lift;
      let z = leg.z;
      let out = 0;
      let spread = 0;
      const paddle = Math.sin(time * 7 + (leg.front ? 0 : Math.PI) + leg.s * 0.9) * 0.3 * calm;
      // Drawn up under the body, front paws paddling ahead and hind paws trailing.
      angle = lerp(angle, (leg.front ? 0.7 : -1.2) + paddle * (leg.front ? 1 : 0.5), f);
      y = lerp(y, leg.front ? 0.45 : 0.47, f);
      if (leg.front) {
        angle = lerp(angle, 0.04, s);
        y = lerp(y, LEG_LENGTH, s);
        // Lifted paws for a hello.
        if (mood === "greet" || mood === "joy") {
          const wave = clamp(Math.min(gone * 5, moodFor * 4), 0, 1);
          angle = lerp(angle, 0.75 + Math.sin(time * 13 + leg.s) * 0.2 * calm, wave);
          y = lerp(y, 0.6, wave);
          out = leg.s * 1.25 * wave;
          spread = 0.09 * wave;
        }
      } else {
        angle = lerp(angle, 1.45, s);
        y = lerp(y, 0.1, s);
        z = lerp(z, 0.18, s);
      }
      angle = lerp(angle, leg.front ? 1.45 : -1.4, c);
      y = lerp(y, 0.11, c);
      out = lerp(out, leg.s * 0.12, c);
      leg.node.position.set(leg.s * (0.29 + spread), y, z);
      leg.node.rotation.set(angle, 0, out);
    }

    const sniff = (sniffLeft = Math.max(0, sniffLeft - dt)) > 0 && speed < 0.4 && s < 0.2 && c < 0.2 && f < 0.2 ? 1 : 0;
    const down = nose.to(sniff, 7, dt);
    const curious = tilt.to(mood === "curious" ? 1 : 0, 8, dt, 0.7);
    // Look towards the person when standing about.
    const dirX = tx - at.x;
    const dirZ = tz - at.z;
    const bearing = Math.atan2(-dirX, -dirZ) - yaw;
    const turned = Math.atan2(Math.sin(bearing), Math.cos(bearing));
    const unseen = home && Math.hypot(dirX, dirZ) > 6;
    const gaze = headYaw.to(c > 0.3 || speed > 0.5 || sniff || unseen ? 0 : clamp(turned, -0.8, 0.8), 6, dt);
    head.position.set(0, 0.66 - BODY_Y - 0.1 * down - 0.1 * c, -0.28 - 0.04 * down);
    head.rotation.set(
      -pitch * 0.85 - (0.38 + Math.sin(time * 9) * 0.05) * down - 0.12 * c + rock * 0.3 + (mood === "joy" ? 0.12 : 0) + breath * 0.012,
      gaze + 0.5 * c,
      0.34 * curious + 0.16 * c,
    );

    if ((earIn -= dt) < 0) {
      earIn = 2.5 + random() * 4;
      earSide = random() < 0.5 ? 0 : 1;
      ear[earSide].v += 9 * calm;
    }
    for (let i = 0; i < ears.length; i++) {
      const part = ears[i];
      const flick = ear[i].to(0, 18, dt, 0.35);
      part.node.rotation.set(-w * 0.12 - flick * 0.4, 0, part.s * (flick - 0.25 * c + 0.2 * f * Math.sin(time * 5)));
    }

    const happyTail = mood === "joy" || mood === "greet" ? 1 : 0;
    const wagRate = happyTail ? 11 : speed > 0.5 ? 7 : 2.2;
    for (let i = 0; i < tail.length; i++) {
      const wag = Math.sin(time * wagRate - i * 0.9) * (happyTail ? 0.35 : 0.14) * calm * (1 - c);
      const wave = Math.sin(time * 3.1 - 1.8 - i * 0.9) * 0.2 * f * calm;
      tail[i].rotation.set(wave - (i === 0 ? pitch * 0.7 : 0.05 * s), wag + c * 0.85, 0);
    }

    if ((blinkIn -= dt) < 0) {
      blinkIn = 2 + random() * 3.5;
      blink = 0.12;
    }
    blink = Math.max(0, blink - dt);
    const face: Face = c > 0.4 ? "closed" : mood === "greet" || (mood === "joy" && gone < 0.9) ? "happy" : blink > 0 ? "closed" : "open";
    eyes.open.visible = face === "open";
    eyes.happy.visible = face === "happy";
    eyes.closed.visible = face === "closed";
    const gaping = mood === "joy" || (gallop > 0.6 && f < 0.5);
    mouths.open.visible = gaping;
    mouths.smile.visible = !gaping;

    puffLeft = Math.max(0, puffLeft - dt);
    puff.visible = puffLeft > 0;
    if (puff.visible) {
      const t = 1 - puffLeft / 0.6;
      puffMaterial.opacity = 0.85 * (1 - t);
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const out = 0.25 + Math.sqrt(t) * 0.7;
        const size = 1.2 * (1 - t * 0.7);
        matrix.makeScale(size, size, size).setPosition(Math.cos(angle) * out, 0.3 + (i % 3) * 0.22 + t * 0.2, Math.sin(angle) * out);
        puff.setMatrixAt(i, matrix);
      }
      puff.instanceMatrix.needsUpdate = true;
    }
  };

  // A still, whole face before the first update.
  eyes.happy.visible = eyes.closed.visible = mouths.open.visible = false;

  return {
    group,
    update,
    react,
    setWear,
    position: group.position,
    dispose() {
      for (const mesh of meshes) mesh.geometry.dispose();
      for (const slot of [...worn.keys()]) shed(slot);
      puffGeometry.dispose();
      puffMaterial.dispose();
      puff.dispose();
      material.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}
