/** The person in the world: 1.9 m, feet at the group's origin, facing -z. Moved entirely by springs and a stride clock. */
import * as THREE from "three";
import type { AvatarLook, Wear, WearSlot } from "../contracts";
import { createGlider } from "./glider";
import { parseLook } from "./looks";
import { Part, Spring, clamp, finite, lerp, seeded, voxelMaterial } from "./rig";
import { type HairCover, type WearPiece, wearMaterial, wearPiece } from "./wear";

export interface AvatarMotion {
  /** Horizontal metres per second. */
  speed: number;
  vy: number;
  grounded: boolean;
  /** Radians per second, positive turning left. */
  turnRate: number;
  /** Forward metres per second squared. */
  accel: number;
  gliding: boolean;
  sitting: boolean;
  /** How they sit: on a seat unless told otherwise, or cross legged on the floor. */
  pose?: "chair" | "floor";
  /** Impact speed on the frame of landing, otherwise 0. */
  landed: number;
  gesture: "place" | "wave" | null;
  reducedMotion: boolean;
}
export interface AvatarActor {
  group: THREE.Group;
  setLook(look: AvatarLook): void;
  /** Puts on what `wear` names and takes off the rest. Unknown ids are nothing. */
  setWear(wear: Wear): void;
  update(dt: number, motion: AvatarMotion): void;
  dispose(): void;
}

const HIP = 0.76;
/** Hip height when sitting on the floor itself. */
const CROSSED_HIP = 0.2;
const KNEE = 0.43;
const ANKLE = 0.11;
const THIGH = HIP - KNEE;
const SHIN = KNEE - ANKLE;
const HIP_X = 0.125;
const SHOULDER_X = 0.315;
const SHOULDER_Y = 1.25;
const ELBOW_Y = 0.99;
const NECK_Y = 1.35;
const EYE_Y = 1.562;

const shade = (hex: number, k: number): number =>
  (Math.min(255, Math.round(((hex >> 16) & 255) * k)) << 16) | (Math.min(255, Math.round(((hex >> 8) & 255) * k)) << 8) | Math.min(255, Math.round((hex & 255) * k));

function torsoPart(look: AvatarLook): Part {
  const { tunic, trim, skin } = look;
  const belt = 0x8a5a3a;
  const p = new Part(0, HIP, 0);
  p.box(-0.228, 0.645, -0.14, 0.228, 0.81, 0.14, tunic);
  p.box(-0.242, 0.605, -0.15, 0.242, 0.66, 0.15, trim);
  // The stepped point of the undershirt below the belt.
  p.box(-0.14, 0.652, -0.158, 0.14, 0.69, -0.135, trim);
  p.box(-0.09, 0.682, -0.161, 0.09, 0.725, -0.135, trim);
  p.box(-0.042, 0.718, -0.164, 0.042, 0.77, -0.135, trim);
  p.box(-0.246, 0.8, -0.156, 0.246, 0.885, 0.156, belt);
  p.box(-0.058, 0.79, -0.182, 0.058, 0.895, -0.15, 0x9d8c74);
  p.box(-0.024, 0.818, -0.19, 0.024, 0.866, -0.17, shade(belt, 0.6));
  p.box(-0.232, 0.875, -0.14, 0.232, 1.31, 0.14, tunic);
  p.box(-0.062, 0.89, -0.151, 0.062, 1.24, -0.13, trim);
  p.box(-0.092, 1.2, -0.154, 0.092, 1.31, -0.13, trim);
  p.box(-0.04, 1.255, -0.16, 0.04, 1.32, -0.14, shade(skin, 0.92));
  p.box(-0.2, 1.3, -0.125, 0.2, 1.335, 0.13, tunic);
  for (const s of [-1, 1]) {
    const x = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    const collar = x(0.045, 0.13);
    p.box(collar[0], 1.285, -0.162, collar[1], 1.352, -0.07, trim);
    const cap = x(0.215, 0.375);
    p.box(cap[0], 1.19, -0.125, cap[1], 1.32, 0.125, tunic);
    const top = x(0.215, 0.325);
    p.box(top[0], 1.318, -0.105, top[1], 1.352, 0.105, tunic);
    const lip = x(0.228, 0.398);
    p.box(lip[0], 1.16, -0.137, lip[1], 1.215, 0.137, shade(tunic, 0.94));
    const under = x(0.232, 0.385);
    p.box(under[0], 1.128, -0.118, under[1], 1.165, 0.118, trim);
  }
  p.box(-0.13, 1.285, 0.07, 0.13, 1.345, 0.158, trim);
  return p;
}

function headPart(look: AvatarLook, cover: HairCover): Part {
  const { skin, hair } = look;
  const low = shade(hair, 0.9);
  const p = new Part(0, NECK_Y, 0);
  // Under a hat or hood the hair stops where the cloth begins, so none of it pokes through.
  const top = cover === "none" ? Infinity : 1.8;
  const half = cover === "hood" ? 0.24 : Infinity;
  // A hood closes down to its mantle, so long hair stops there.
  const bottom = cover === "hood" ? 1.36 : -Infinity;
  const lock = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number): void => {
    if (y0 < top && y1 > bottom) p.box(Math.max(x0, -half), Math.max(y0, bottom), z0, Math.min(x1, half), Math.min(y1, top), Math.min(z1, cover === "hood" ? 0.25 : Infinity), hex);
  };
  p.box(-0.08, 1.3, -0.075, 0.08, 1.4, 0.085, shade(skin, 0.86));
  p.box(-0.155, 1.372, -0.182, 0.155, 1.42, 0.15, skin);
  p.box(-0.19, 1.405, -0.19, 0.19, 1.79, 0.18, skin);
  p.box(-0.034, 1.47, -0.238, 0.034, 1.552, -0.18, shade(skin, 0.96));
  p.box(-0.045, 1.424, -0.196, 0.045, 1.44, -0.17, shade(skin, 0.72));
  for (const s of [-1, 1]) {
    const x = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    const ear = x(0.18, 0.238);
    p.box(ear[0], 1.49, -0.035, ear[1], 1.615, 0.05, shade(skin, 0.97));
    const brow = x(0.035, 0.135);
    p.box(brow[0], 1.615, -0.2, brow[1], 1.645, -0.18, shade(hair, 0.82));
  }
  const style = look.hairStyle;
  if (style === 0 || style === 2) {
    lock(-0.185, 1.855, -0.175, 0.185, 1.9, 0.175, hair);
    lock(-0.22, 1.805, -0.21, 0.22, 1.86, 0.215, hair);
    lock(-0.238, 1.73, -0.205, 0.238, 1.81, 0.225, hair);
    // Uneven fringe, heavier on the left as on the sheet.
    const fringe: [number, number, number][] = [[-0.24, -0.15, 1.6], [-0.15, -0.085, 1.65], [-0.085, -0.015, 1.69], [-0.015, 0.06, 1.638], [0.06, 0.135, 1.685], [0.135, 0.19, 1.645], [0.19, 0.24, 1.605]];
    fringe.forEach(([a, b, y], i) => lock(a, y, i % 2 ? -0.218 : -0.232, b, 1.775, -0.17, i % 2 ? low : hair));
    for (const s of [-1, 1]) {
      const x = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
      const side = x(0.182, 0.242);
      lock(side[0], 1.575, -0.198, side[1], 1.75, -0.075, low);
      lock(side[0], 1.625, -0.085, side[1], 1.75, 0.06, hair);
      lock(side[0], 1.475, 0.055, side[1], 1.75, 0.2, hair);
      const puff = x(0.225, 0.25);
      lock(puff[0], 1.6, -0.01, puff[1], 1.74, 0.17, low);
    }
    lock(-0.232, 1.52, 0.155, 0.232, 1.79, 0.232, hair);
    lock(-0.2, 1.57, 0.215, 0.2, 1.77, 0.252, hair);
    lock(-0.185, 1.47, 0.14, 0.185, 1.53, 0.222, hair);
    lock(-0.125, 1.425, 0.13, 0.125, 1.48, 0.205, low);
    if (style === 2) {
      lock(-0.228, 1.33, 0.155, 0.228, 1.53, 0.238, hair);
      lock(-0.2, 1.24, 0.16, 0.04, 1.34, 0.232, hair);
      lock(0.035, 1.27, 0.16, 0.2, 1.34, 0.228, low);
      lock(-0.15, 1.175, 0.165, -0.035, 1.25, 0.222, low);
      lock(0.06, 1.21, 0.165, 0.15, 1.28, 0.22, low);
      for (const s of [-1, 1]) {
        const x: [number, number] = s < 0 ? [-0.248, -0.185] : [0.185, 0.248];
        lock(x[0], 1.34, 0.015, x[1], 1.5, 0.17, low);
      }
    }
  } else {
    const crop = style === 1;
    lock(-0.165, 1.835, -0.16, 0.165, crop ? 1.868 : 1.885, 0.165, hair);
    lock(-0.205, 1.74, -0.205, 0.205, 1.84, 0.2, hair);
    lock(-0.21, 1.715, -0.21, -0.05, 1.76, -0.17, low);
    lock(0.02, 1.728, -0.208, 0.21, 1.76, -0.17, low);
    for (const s of [-1, 1]) {
      const x = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
      const side = x(0.182, crop ? 0.208 : 0.218);
      lock(side[0], 1.63, -0.19, side[1], 1.75, -0.07, low);
      lock(side[0], 1.62, -0.07, side[1], 1.75, 0.06, hair);
      lock(side[0], 1.52, 0.055, side[1], 1.75, 0.19, hair);
    }
    lock(-0.2, crop ? 1.54 : 1.5, 0.16, 0.2, 1.79, 0.208, hair);
    // The tied knot sits lower under a hat, and is tucked away altogether inside a hood.
    if (!crop && cover !== "hood") {
      const drop = cover === "hat" ? 0.16 : 0;
      p.box(-0.075, 1.7 - drop, 0.2, 0.075, 1.82 - drop, 0.25, 0x8a5a3a);
      p.box(-0.12, 1.69 - drop, 0.22, 0.12, 1.87 - drop, 0.31, hair);
      p.box(-0.085, 1.72 - drop, 0.3, 0.085, 1.84 - drop, 0.35, low);
      p.box(-0.08, 1.6 - drop, 0.2, 0.08, 1.7 - drop, 0.27, hair);
    }
  }
  return p;
}

function eyesPart(look: AvatarLook): Part {
  const p = new Part(0, EYE_Y, 0, 0.003);
  for (const s of [-1, 1]) {
    const x = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    const white = x(0.042, 0.07);
    p.box(white[0], 1.525, -0.199, white[1], 1.6, -0.185, 0xf1ead9);
    const iris = x(0.07, 0.122);
    p.box(iris[0], 1.525, -0.2, iris[1], 1.6, -0.185, look.eyes);
    const pupil = x(0.07, 0.098);
    p.box(pupil[0], 1.55, -0.206, pupil[1], 1.6, -0.19, shade(look.eyes, 0.42));
  }
  return p;
}

function upperArmPart(look: AvatarLook, s: number): Part {
  const cx = s * 0.325;
  const p = new Part(s * SHOULDER_X, SHOULDER_Y, 0);
  p.box(cx - 0.072, 1.09, -0.08, cx + 0.072, 1.27, 0.08, look.trim);
  p.box(cx - 0.078, 0.965, -0.086, cx + 0.078, 1.1, 0.086, shade(look.trim, 0.97));
  return p;
}

function forearmPart(look: AvatarLook, s: number): Part {
  const cx = s * 0.33;
  const p = new Part(s * SHOULDER_X, ELBOW_Y, 0);
  p.box(cx - 0.069, 0.885, -0.074, cx + 0.069, 1.0, 0.074, look.trim);
  p.box(cx - 0.096, 0.76, -0.104, cx + 0.096, 0.895, 0.104, look.tunic);
  p.box(cx - 0.07, 0.625, -0.07, cx + 0.07, 0.765, 0.07, look.skin);
  p.box(cx - s * 0.045 - 0.028, 0.66, -0.108, cx - s * 0.045 + 0.028, 0.72, -0.06, shade(look.skin, 0.95));
  return p;
}

function thighPart(look: AvatarLook, s: number): Part {
  const cx = s * HIP_X;
  return new Part(cx, HIP, 0).box(cx - 0.085, 0.4, -0.094, cx + 0.085, 0.76, 0.094, look.trousers);
}

function shinPart(look: AvatarLook, s: number): Part {
  const cx = s * HIP_X;
  const p = new Part(cx, KNEE, 0);
  p.box(cx - 0.081, 0.28, -0.089, cx + 0.081, 0.45, 0.089, look.trousers);
  p.box(cx - 0.09, 0.115, -0.1, cx + 0.09, 0.3, 0.1, look.boots);
  p.box(cx - 0.108, 0.245, -0.12, cx + 0.108, 0.325, 0.12, shade(look.boots, 1.1));
  return p;
}

function footPart(look: AvatarLook, s: number): Part {
  const cx = s * HIP_X;
  const p = new Part(cx, ANKLE, 0);
  p.box(cx - 0.096, 0.02, -0.112, cx + 0.096, 0.14, 0.106, look.boots);
  p.box(cx - 0.096, 0.02, -0.182, cx + 0.096, 0.09, -0.108, look.boots);
  p.box(cx - 0.1, 0, -0.186, cx + 0.1, 0.028, 0.11, shade(look.boots, 0.72));
  return p;
}

interface Leg { side: number; offset: number; thigh: THREE.Group; shin: THREE.Group; foot: THREE.Group }
interface Arm { side: number; upper: THREE.Group; fore: THREE.Group }

export function createAvatar(initial: AvatarLook): AvatarActor {
  const material = voxelMaterial();
  const group = new THREE.Group();
  group.name = "avatar";
  const body = new THREE.Group();
  const hips = new THREE.Group();
  const torso = new THREE.Group();
  const head = new THREE.Group();
  group.add(body);
  body.add(hips);
  hips.add(torso);
  torso.add(head);
  head.position.set(0, NECK_Y - HIP, 0);

  const meshes: THREE.Mesh[] = [];
  const builders: ((look: AvatarLook) => Part)[] = [];
  const attach = (parent: THREE.Object3D, build: (look: AvatarLook) => Part): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.castShadow = true;
    parent.add(mesh);
    meshes.push(mesh);
    builders.push(build);
    return mesh;
  };
  const joint = (parent: THREE.Object3D, x: number, y: number, z = 0): THREE.Group => {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    node.rotation.order = "ZXY";
    parent.add(node);
    return node;
  };

  let cover: HairCover = "none";
  attach(torso, torsoPart);
  const headMesh = attach(head, (look) => headPart(look, cover));
  const eyes = attach(head, eyesPart);
  eyes.position.set(0, EYE_Y - NECK_Y, 0);
  eyes.castShadow = false;

  const arms: Arm[] = [-1, 1].map((side) => {
    const upper = joint(torso, side * SHOULDER_X, SHOULDER_Y - HIP);
    const fore = joint(upper, 0, ELBOW_Y - SHOULDER_Y);
    attach(upper, (look) => upperArmPart(look, side));
    attach(fore, (look) => forearmPart(look, side));
    return { side, upper, fore };
  });
  const legs: Leg[] = [-1, 1].map((side) => {
    const thigh = joint(hips, side * HIP_X, 0);
    const shin = joint(thigh, 0, -THIGH);
    const foot = joint(shin, 0, -SHIN);
    attach(thigh, (look) => thighPart(look, side));
    attach(shin, (look) => shinPart(look, side));
    attach(foot, (look) => footPart(look, side));
    return { side, offset: side < 0 ? 0 : 0.5, thigh, shin, foot };
  });

  let safe = parseLook(initial);
  const setLook = (look: AvatarLook): void => {
    safe = parseLook(look);
    meshes.forEach((mesh, i) => {
      mesh.geometry.dispose();
      mesh.geometry = builders[i](safe).geometry();
    });
  };
  setLook(initial);

  const cloth = wearMaterial();
  const worn = new Map<WearSlot, WearPiece>();
  const shed = (piece: WearPiece): void => {
    piece.mesh.geometry.dispose();
    piece.mesh.removeFromParent();
  };
  const setWear = (wear: Wear): void => {
    const sail = wear?.glider ?? null;
    if (sail !== sails) {
      sails = sail;
      glider.dispose();
      glider = createGlider(material, sails);
      hang();
    }
    for (const slot of ["head", "neck", "back"] as const) {
      const id = wear?.[slot] ?? null;
      const old = worn.get(slot);
      if (old && old.mesh.name === id) continue;
      if (old) shed(old);
      worn.delete(slot);
      const piece = wearPiece(id, cloth);
      if (!piece || piece.slot !== slot) {
        piece?.mesh.geometry.dispose();
        continue;
      }
      // The mesh already sits at its pivot in the standing avatar; take off the joint's own place.
      if (slot === "head") {
        piece.mesh.position.y -= NECK_Y;
        head.add(piece.mesh);
      } else {
        piece.mesh.position.y -= HIP;
        torso.add(piece.mesh);
      }
      worn.set(slot, piece);
    }
    const next = worn.get("head")?.cover ?? "none";
    if (next !== cover) {
      cover = next;
      headMesh.geometry.dispose();
      headMesh.geometry = headPart(safe, cover).geometry();
    }
  };

  let sails: string | null = null;
  let glider = createGlider(material);
  const hang = (): void => {
    glider.object.position.set(0, 1.71 - HIP, -0.3);
    torso.add(glider.object);
  };
  hang();

  const random = seeded(7);
  const move = new Spring();
  const run = new Spring();
  const air = new Spring();
  const glide = new Spring();
  const sit = new Spring();
  const cross = new Spring();
  const crouch = new Spring();
  const bank = new Spring();
  const lean = new Spring();
  const fallPose = new Spring();
  const shift = new Spring();
  const gazeSpring = new Spring();
  const nod = new Spring();
  const waveWeight = new Spring();
  const placeWeight = new Spring();
  let phase = 0;
  let time = 0;
  let airTime = 1;
  let wasGrounded = true;
  let lastGesture: AvatarMotion["gesture"] = null;
  let waveLeft = 0;
  let placeLeft = 0;
  let shiftTarget = 0;
  let shiftIn = 4;
  let lookTarget = 0;
  let lookIn = 6;
  let blinkIn = 2;
  let blink = 0;

  const update = (step: number, motion: AvatarMotion): void => {
    const dt = clamp(finite(step), 0, 0.1);
    if (dt === 0) return;
    time += dt;
    const speed = clamp(finite(motion.speed), 0, 12);
    const vy = clamp(finite(motion.vy), -60, 60);
    const calm = motion.reducedMotion ? 0.35 : 1;
    const gliding = motion.gliding && !motion.grounded;
    const sitting = motion.sitting && motion.grounded;

    const landed = finite(motion.landed);
    if (landed > 1) crouch.v += clamp(landed / 14, 0.15, 1) * 5.5 * calm;
    if (wasGrounded && !motion.grounded && vy > 1) airTime = 0;
    wasGrounded = motion.grounded;
    airTime += dt;

    const w = move.to(motion.grounded && !sitting ? clamp(speed / 0.7, 0, 1) : 0, 12, dt);
    const r = run.to(clamp((speed - 3.5) / 2.5, 0, 1), 8, dt);
    const a = air.to(motion.grounded ? 0 : 1, motion.grounded ? 22 : 16, dt);
    const g = glide.to(gliding ? 1 : 0, 11, dt);
    const s = sit.to(sitting ? 1 : 0, 8, dt);
    const c = cross.to(sitting && motion.pose === "floor" ? 1 : 0, 8, dt);
    const squat = clamp(crouch.to(0, 15, dt), -0.04, 0.22);
    const fall = fallPose.to(clamp(-vy / 9, -0.7, 1), 9, dt);
    const still = clamp(1 - w - a - s - g, 0, 1);

    // One stride covers more ground the faster you go, so planted feet stay where they were put.
    const stride = speed <= 3.2 ? 0.45 + 0.2 * speed : lerp(1.09, 2.35, clamp((speed - 3.2) / 3.3, 0, 1.3));
    const duty = lerp(0.55, 0.31, r);
    if (motion.grounded) phase = (phase + (speed / stride) * dt) % 1;
    const reach = (stride * duty) / 2;
    const span = THIGH + SHIN;
    const drop = span - Math.sqrt(Math.max(span * span - reach * reach, 0.2));
    const walkDrop = drop * (0.5 + 0.5 * Math.cos(phase * Math.PI * 4));
    const runDrop = drop * 0.85 + 0.055 * calm * Math.cos((phase - duty / 2) * Math.PI * 4);
    const breath = Math.sin(time * 1.9) * calm;

    if ((shiftIn -= dt) < 0) {
      shiftIn = 5 + random() * 6;
      shiftTarget = random() * 2 - 1;
    }
    const weight = shift.to(shiftTarget * still, 2.5, dt) * calm;
    if ((lookIn -= dt) < 0) {
      // Mostly looking ahead, now and then a slow glance to one side.
      const glance = lookTarget === 0;
      lookIn = glance ? 1.2 + random() * 1.4 : 5 + random() * 7;
      lookTarget = glance ? (random() < 0.5 ? -1 : 1) * (0.35 + random() * 0.4) : 0;
    }
    const glance = gazeSpring.to(lookTarget * still, 5, dt) * calm;

    const hipY = lerp(HIP - lerp(walkDrop, runDrop, r) * w - squat, 0.48, s);
    hips.position.set(weight * 0.028, lerp(hipY, CROSSED_HIP, c), s * 0.04);

    for (const leg of legs) {
      const p = (phase + leg.offset) % 1;
      let forward: number;
      let lift = 0;
      let pitch = 0;
      if (p < duty) {
        forward = reach * (1 - (2 * p) / duty);
      } else {
        const t = (p - duty) / (1 - duty);
        forward = -reach * Math.cos(Math.PI * t);
        lift = Math.sin(Math.PI * t) * lerp(0.13, 0.3, r);
        pitch = -Math.sin(Math.PI * 2 * t) * lerp(0.45, 0.8, r);
      }
      forward *= w;
      lift *= w;
      pitch *= w;
      const floor = ANKLE * Math.cos(pitch) + 0.19 * Math.abs(Math.sin(pitch));
      const down = hipY - Math.max(ANKLE + lift, floor);
      const dist = clamp(Math.hypot(forward, down), 0.15, span - 0.00001);
      let hip = Math.atan2(forward, down) + Math.acos(clamp((THIGH * THIGH + dist * dist - SHIN * SHIN) / (2 * THIGH * dist), -1, 1));
      let knee = -(Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - dist * dist) / (2 * THIGH * SHIN), -1, 1)));
      let foot = pitch - hip - knee;

      const front = leg.side < 0 ? 1 : 0;
      const rise = clamp(-fall, 0, 1);
      const down01 = clamp(fall, 0, 1);
      const apex = 1 - rise - down01;
      // For a blink after take-off the legs still push, which reads as the wind-up of the jump.
      const windUp = clamp(1 - airTime / 0.12, 0, 1);
      const airHip = lerp(rise * (front ? 0.85 : -0.15) + apex * (front ? 0.95 : 0.45) + down01 * (front ? 0.35 : 0.05), 0.5, windUp);
      const airKnee = lerp(rise * (front ? -1.2 : -0.45) + apex * (front ? -1.45 : -1.1) + down01 * (front ? -0.5 : -0.25), -1.05, windUp);
      hip = lerp(hip, airHip, a);
      knee = lerp(knee, airKnee, a);
      foot = lerp(foot, -0.15 - 0.2 * rise, a);

      const trail = Math.sin(time * 2.6 + leg.side) * 0.07 * calm;
      hip = lerp(hip, -0.22 + trail, g);
      knee = lerp(knee, -0.35 - trail, g);
      foot = lerp(foot, -0.3, g);

      hip = lerp(hip, 1.42, s);
      knee = lerp(knee, -1.42, s);
      foot = lerp(foot, 0, s);

      // Cross legged: knees out to the sides, shins folded back in across each other.
      leg.thigh.rotation.set(lerp(hip, 1.45, c), 0, -weight * 0.045 + leg.side * lerp(0.07 * s, 1.2, c));
      leg.shin.rotation.set(lerp(knee, -0.1, c), 0, -leg.side * 2.55 * c);
      leg.foot.rotation.set(foot, 0, weight * 0.045 * (1 - a));
    }

    const surge = lean.to(clamp(finite(motion.accel), -20, 20) * 0.012, 7, dt);
    const forward = (0.05 * w + 0.16 * r * w + surge * (1 - s)) * calm + squat * 1.3 + 0.06 * g - 0.03 * s;
    const twist = Math.sin(phase * Math.PI * 2) * lerp(0.07, 0.13, r) * w * calm;
    torso.rotation.set(-forward, twist, -weight * 0.02);
    torso.position.y = breath * 0.004 * (still + s);

    if (motion.gesture && motion.gesture !== lastGesture) {
      if (motion.gesture === "wave") waveLeft = 1.8;
      else placeLeft = 0.4;
    }
    lastGesture = motion.gesture;
    waveLeft = Math.max(0, waveLeft - dt);
    placeLeft = Math.max(0, placeLeft - dt);
    const wave = waveWeight.to(waveLeft > 0.25 ? 1 : 0, 13, dt);
    const place = placeWeight.to(placeLeft > 0.14 ? 1 : 0, 22, dt);

    const swingSize = lerp(0.6, 1.05, r) * w;
    for (const arm of arms) {
      // Arms swing against the legs: the right arm leads with the left foot.
      const swing = Math.cos((phase + (arm.side > 0 ? 0 : 0.5)) * Math.PI * 2) * swingSize;
      let x = swing + 0.02 * still * breath;
      let z = arm.side * (0.045 + 0.012 * breath * still + 0.1 * r * w + squat * 2);
      let elbow = 0.1 + lerp(0.2, 1.35, r) * w + Math.max(0, swing) * 0.35;

      const rise = clamp(-fall, 0, 1);
      const down = clamp(fall, 0, 1);
      const flutter = Math.sin(time * 11 + arm.side) * 0.12 * down * calm;
      x = lerp(x, lerp(0.35, 1.0, rise) * (1 - down * 0.7), a);
      z = lerp(z, arm.side * (0.5 + down * 0.95 + flutter), a);
      elbow = lerp(elbow, 0.55, a);

      x = lerp(x, 0.55, g);
      z = lerp(z, arm.side * 2.66, g);
      elbow = lerp(elbow, 0.05, g);

      x = lerp(x, 0.55, s);
      z = lerp(z, arm.side * 0.05, s);
      elbow = lerp(elbow, 0.75, s);

      let elbowSide = 0;
      if (arm.side > 0) {
        x = lerp(x, 0.15, wave);
        z = lerp(z, 2.35, wave);
        elbow = lerp(elbow, 0.1, wave);
        elbowSide = (0.35 + Math.sin(time * 12) * 0.45 * calm) * wave;
        x = lerp(x, 1.25, place);
        z = lerp(z, 0.1, place);
        elbow = lerp(elbow, 0.35, place);
      }
      arm.upper.rotation.set(x, 0, z);
      arm.fore.rotation.set(elbow, 0, elbowSide);
    }

    const tilt = nod.to(clamp(finite(motion.turnRate), -6, 6) * 0.07, 6, dt);
    head.rotation.set(forward * 0.6 - 0.05 * fall * a + 0.12 * place + Math.sin(phase * Math.PI * 4) * 0.02 * w * calm, glance - twist * 0.85 + tilt * calm * (1 - s), -weight * 0.03 + 0.08 * wave);

    body.rotation.z = bank.to(clamp(finite(motion.turnRate) * speed * 0.013, -0.1, 0.1) * calm * (motion.grounded ? 1 : 1.6), 9, dt);
    body.scale.set(1 + squat * 0.22, 1 - squat * 0.26, 1 + squat * 0.22);

    const flutter = (Math.sin(time * 9.5) * 0.05 + Math.sin(time * 5.3) * 0.03) * (0.3 * w + g) * calm;
    const windward = clamp((0.16 * w + 0.3 * r * w) * calm + 0.45 * a + 0.95 * g + flutter - s, 0, 1);
    worn.get("back")?.pose(windward, s);

    glider.update(dt, gliding);

    if ((blinkIn -= dt) < 0) {
      blinkIn = 2 + random() * 3.5;
      blink = 0.13;
    }
    blink = Math.max(0, blink - dt);
    eyes.scale.y = blink > 0 ? 0.15 : 1;
  };

  return {
    group,
    setLook,
    setWear,
    update,
    dispose() {
      for (const mesh of meshes) mesh.geometry.dispose();
      for (const piece of worn.values()) shed(piece);
      worn.clear();
      cloth.dispose();
      glider.dispose();
      material.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}
