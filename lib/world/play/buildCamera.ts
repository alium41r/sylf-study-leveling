/** The construction camera: orbit around a focus, or fly freely. The left button is never its business. */
import { Quaternion, Vector3, type PerspectiveCamera } from "three";
import type { Vec3 } from "../contracts";
import type { CameraOptions } from "./camera";
import type { InputState } from "./input";

export interface BuildBounds { min: Vec3; max: Vec3; home: Vec3 }
/** Points on the outline of what should be in view. */
export type Subject = readonly Vec3[];
/** The share of each side of the screen the interface leaves uncovered. */
export interface Open { x: number; y: number }
export interface BuildCamera {
  setMode(mode: "orbit" | "fly"): void;
  update(dt: number, input: InputState, options: CameraOptions): void;
  /** Frames a point with everything within `radius` of it in view. */
  focus(point: Vec3, radius: number): void;
  /** A three quarter view of the whole subject, from the side `from` is on. */
  frame(subject: Subject, from: Vec3, open: Open): void;
  /** Keeps the framed subject whole when the uncovered area changes, unless the person has moved the camera since. */
  refit(open: Open): void;
  /** Eases back until all of the subject and a card above it are in view, unless the person has just moved the camera. */
  reveal(subject: Subject, open: Open): void;
  /** Takes over from whatever the camera shows now, framing `subject`. */
  enterFrom(camera: PerspectiveCamera, subject: Subject, from: Vec3, open: Open): void;
  /** Remembers this view so the next one can blend in from it through `blendOut`. */
  leaveTo(camera: PerspectiveCamera): void;
  /** Call after the next camera has placed itself. False once the blend is over. */
  blendOut(dt: number, camera: PerspectiveCamera, reducedMotion: boolean): boolean;
}

const BLEND = 0.6;
const MIN_DISTANCE = 3;
const MAX_DISTANCE = 90;
const FRAME_PITCH = 0.66;
/** Turned this far from square on, so two sides of the subject show. */
const QUARTER = 0.5;
const FILL = 0.92;
/** A framed view never shows less than this across, in metres, so there is room to set something down. */
const NARROWEST = 22;
/** How much of the uncovered height, as a share of its half, is kept free above a revealed plan for its card. */
const CARD = 0.18;
/** A person who moved the camera this recently, in seconds, is left where they are. */
const HANDS_OFF = 1;
const DRAG_RATE = 0.006;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

export function createBuildCamera(camera: PerspectiveCamera, bounds: BuildBounds): BuildCamera {
  const goal = new Vector3(bounds.home.x, bounds.home.y, bounds.home.z);
  const at = goal.clone();
  const eye = new Vector3();
  const fromPosition = new Vector3();
  const fromRotation = new Quaternion();
  const toPosition = new Vector3();
  const toRotation = new Quaternion();
  const cursor = new Vector3();
  const forward = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  let mode: "orbit" | "fly" = "orbit";
  let yaw = 0.6;
  let pitch = 0.7;
  let distanceGoal = 22;
  let distance = distanceGoal;
  let blend = BLEND;
  /** Set while the view is still the one `frame` chose. */
  let framed: Subject | null = null;
  let untouched = HANDS_OFF;
  /** True while the camera is drawing back of its own accord, which it does gently. */
  let gently = false;

  const limit = (point: Vector3, margin: number): void => {
    point.x = clamp(point.x, bounds.min.x - margin, bounds.max.x + margin);
    point.y = clamp(point.y, bounds.min.y - margin, bounds.max.y + margin);
    point.z = clamp(point.z, bounds.min.z - margin, bounds.max.z + margin);
  };
  /** The view's own axes, from yaw and pitch. */
  const axes = (): void => {
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    forward.set(-Math.sin(yaw) * cp, -sp, -Math.cos(yaw) * cp);
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    up.crossVectors(right, forward);
  };
  const beginBlend = (source: PerspectiveCamera): void => {
    fromPosition.copy(source.position);
    fromRotation.copy(source.quaternion);
    blend = 0;
  };
  const applyBlend = (dt: number, target: PerspectiveCamera, instant: boolean): boolean => {
    if (blend >= BLEND) return false;
    blend = instant ? BLEND : Math.min(BLEND, blend + dt);
    const t = blend / BLEND;
    const k = t * t * (3 - 2 * t);
    toPosition.copy(target.position);
    toRotation.copy(target.quaternion);
    target.position.lerpVectors(fromPosition, toPosition, k);
    target.quaternion.slerpQuaternions(fromRotation, toRotation, k);
    return blend < BLEND;
  };

  /**
   * Aims at the middle of the subject as it appears from these angles, and returns how far back all of it fits. Judged point
   * by point, since a box round an island is much bigger than the island. `head` is the share of the uncovered height, of
   * its half, left empty above the subject, and `floor` a distance not to come closer than.
   */
  const fit = (subject: Subject, open: Open, head = 0, floor = 0): number => {
    axes();
    const tanV = Math.tan((camera.fov * Math.PI) / 360) * open.y * FILL;
    const tanH = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * open.x * FILL;
    const nearest = Math.max(floor, NARROWEST / (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * open.x));
    const above = tanV * (1 - 2 * head);
    let needed = nearest;
    // Each pass backs off far enough, then slides the aim so both margins match.
    for (let pass = 0; pass < 3; pass++) {
      needed = nearest;
      for (const point of subject) {
        cursor.set(point.x, point.y, point.z).sub(goal);
        const depth = cursor.dot(forward);
        const y = cursor.dot(up);
        needed = Math.max(needed, Math.abs(cursor.dot(right)) / tanH - depth, y / above - depth, -y / tanV - depth);
      }
      let left = Infinity, rightmost = -Infinity, low = Infinity, high = -Infinity;
      for (const point of subject) {
        cursor.set(point.x, point.y, point.z).sub(goal);
        const depth = needed + cursor.dot(forward);
        const x = cursor.dot(right) / depth;
        const y = cursor.dot(up) / depth;
        left = Math.min(left, x);
        rightmost = Math.max(rightmost, x);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
      goal.addScaledVector(right, ((left + rightmost) / 2) * needed).addScaledVector(up, ((low + high) / 2 + head * tanV) * needed);
    }
    return Math.min(MAX_DISTANCE, needed);
  };
  const frame = (subject: Subject, from: Vec3, open: Open): void => {
    mode = "orbit";
    framed = subject;
    goal.set(0, 0, 0);
    for (const point of subject) goal.add(cursor.set(point.x, point.y, point.z));
    goal.divideScalar(subject.length || 1);
    const x = from.x - goal.x;
    const z = from.z - goal.z;
    if (x || z) yaw = Math.atan2(x, z) + QUARTER;
    pitch = FRAME_PITCH;
    distanceGoal = fit(subject, open);
    limit(goal, 0);
  };

  /** Whether the subject already sits inside the view, with room above it for its card. */
  const shows = (subject: Subject, open: Open): boolean => {
    axes();
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const wide = tanV * camera.aspect * open.x;
    const tall = tanV * open.y;
    return subject.every((point) => {
      cursor.set(point.x, point.y, point.z).sub(goal);
      const depth = distanceGoal + cursor.dot(forward);
      const y = cursor.dot(up) / depth;
      return depth > 0 && Math.abs(cursor.dot(right) / depth) <= wide && y >= -tall && y <= tall * (1 - 2 * CARD);
    });
  };

  const orbit = (dt: number, input: InputState, options: CameraOptions): void => {
    // Right drag turns; with Shift, or the middle button, it slides.
    const panX = input.middle.x + (input.run ? input.right.x : 0);
    const panY = input.middle.y + (input.run ? input.right.y : 0);
    if (!input.run) {
      yaw -= input.right.x * DRAG_RATE * options.sensitivity;
      pitch = clamp(pitch + input.right.y * DRAG_RATE * options.sensitivity * (options.invertY ? -1 : 1), -0.2, 1.5);
    }
    axes();
    const perPixel = distance * 0.0016;
    goal.addScaledVector(right, -panX * perPixel).addScaledVector(up, panY * perPixel);
    const speed = distance * 0.9 * (input.run ? 2 : 1) * dt;
    goal.x += (Math.cos(yaw) * input.moveX - Math.sin(yaw) * input.moveY) * speed;
    goal.z += (-Math.sin(yaw) * input.moveX - Math.cos(yaw) * input.moveY) * speed;

    if (input.zoom) {
      const next = clamp(distanceGoal * Math.exp(input.zoom * 0.14), MIN_DISTANCE, MAX_DISTANCE);
      if (input.pointer.inside) {
        // Keep what is under the cursor under the cursor.
        const half = Math.tan((camera.fov * Math.PI) / 360) * distanceGoal;
        cursor.copy(goal).addScaledVector(right, input.pointer.nx * half * camera.aspect).addScaledVector(up, input.pointer.ny * half);
        goal.sub(cursor).multiplyScalar(next / distanceGoal).add(cursor);
      }
      distanceGoal = next;
    }
    limit(goal, 0);
    const k = options.reducedMotion ? 1 : ease(gently ? 4 : 18, dt);
    at.lerp(goal, k);
    distance += (distanceGoal - distance) * k;
    camera.position.copy(at).addScaledVector(forward, -distance);
  };

  const fly = (dt: number, input: InputState, options: CameraOptions): void => {
    yaw -= input.right.x * DRAG_RATE * options.sensitivity;
    pitch = clamp(pitch + input.right.y * DRAG_RATE * options.sensitivity * (options.invertY ? -1 : 1), -1.5, 1.5);
    axes();
    const speed = (input.run ? 24 : 9) * dt;
    eye.addScaledVector(forward, input.moveY * speed - input.zoom * 1.5).addScaledVector(right, input.moveX * speed);
    eye.y += input.rise * speed;
    limit(eye, 20);
    camera.position.copy(eye);
  };

  const snapOrbit = (): void => {
    at.copy(goal);
    distance = distanceGoal;
  };

  return {
    setMode(next) {
      if (next === mode) return;
      axes();
      if (next === "fly") eye.copy(at).addScaledVector(forward, -distance);
      else {
        goal.copy(eye).addScaledVector(forward, distance);
        limit(goal, 0);
        pitch = clamp(pitch, -0.2, 1.5);
        snapOrbit();
      }
      mode = next;
    },
    update(dt, input, options) {
      const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      if (mode === "fly") fly(step, input, options);
      else orbit(step, input, options);
      const steered = input.moveX || input.moveY || input.zoom || input.middle.x || input.middle.y || input.right.x || input.right.y;
      untouched = steered ? 0 : untouched + step;
      if (steered) {
        framed = null;
        gently = false;
      }
      camera.rotation.set(-pitch, yaw, 0, "YXZ");
      applyBlend(step, camera, options.reducedMotion);
    },
    focus(point, radius) {
      gently = false;
      mode = "orbit";
      framed = null;
      goal.set(point.x, point.y, point.z);
      limit(goal, 0);
      distanceGoal = clamp((radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.1, MIN_DISTANCE, MAX_DISTANCE);
    },
    frame,
    refit(open) {
      if (framed && mode === "orbit") distanceGoal = fit(framed, open);
    },
    reveal(subject, open) {
      if (mode !== "orbit" || untouched < HANDS_OFF || shows(subject, open)) return;
      distanceGoal = fit(subject, open, CARD, distanceGoal);
      limit(goal, 0);
      framed = null;
      gently = true;
    },
    enterFrom(source, subject, from, open) {
      untouched = HANDS_OFF;
      gently = false;
      beginBlend(source);
      frame(subject, from, open);
      snapOrbit();
    },
    leaveTo: beginBlend,
    blendOut(dt, target, reducedMotion) {
      return applyBlend(clamp(dt, 0, 0.1), target, reducedMotion);
    },
  };
}
