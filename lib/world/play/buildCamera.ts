/** The construction camera: orbit around a focus, or fly freely. The left button is never its business. */
import { Quaternion, Vector3, type PerspectiveCamera } from "three";
import type { Vec3 } from "../contracts";
import type { CameraOptions } from "./camera";
import type { InputState } from "./input";

export interface BuildBounds { min: Vec3; max: Vec3; home: Vec3 }
export interface BuildCamera {
  setMode(mode: "orbit" | "fly"): void;
  update(dt: number, input: InputState, options: CameraOptions): void;
  /** Frames a point with everything within `radius` of it in view. */
  focus(point: Vec3, radius: number): void;
  reset(): void;
  /** Takes over from whatever the camera shows now, looking at `point`. */
  enterFrom(camera: PerspectiveCamera, point: Vec3): void;
  /** Remembers this view so the next one can blend in from it through `blendOut`. */
  leaveTo(camera: PerspectiveCamera): void;
  /** Call after the next camera has placed itself. False once the blend is over. */
  blendOut(dt: number, camera: PerspectiveCamera, reducedMotion: boolean): boolean;
}

const BLEND = 0.6;
const MIN_DISTANCE = 3;
const MAX_DISTANCE = 60;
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
    const k = options.reducedMotion ? 1 : ease(18, dt);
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
      camera.rotation.set(-pitch, yaw, 0, "YXZ");
      applyBlend(step, camera, options.reducedMotion);
    },
    focus(point, radius) {
      mode = "orbit";
      goal.set(point.x, point.y, point.z);
      limit(goal, 0);
      distanceGoal = clamp((radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.1, MIN_DISTANCE, MAX_DISTANCE);
    },
    reset() {
      mode = "orbit";
      goal.set(bounds.home.x, bounds.home.y, bounds.home.z);
      yaw = 0.6;
      pitch = 0.7;
      distanceGoal = 22;
    },
    enterFrom(source, point) {
      beginBlend(source);
      mode = "orbit";
      forward.set(0, 0, -1).applyQuaternion(source.quaternion);
      yaw = Math.atan2(-forward.x, -forward.z);
      pitch = 0.65;
      distanceGoal = 14;
      goal.set(point.x, point.y, point.z);
      limit(goal, 0);
      snapOrbit();
    },
    leaveTo: beginBlend,
    blendOut(dt, target, reducedMotion) {
      return applyBlend(clamp(dt, 0, 0.1), target, reducedMotion);
    },
  };
}
