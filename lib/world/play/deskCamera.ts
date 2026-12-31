/** The view from a desk: through the sitter's own eyes, over the table. It eases in from the follow camera and back out to it. */
import { Euler, Quaternion, Vector3, type PerspectiveCamera } from "three";
import type { SeatSpot } from "../contracts";
import type { InputState } from "./input";

const EYE = { chair: 1.34, floor: 0.94 };
/** Looking a little down puts whoever sits opposite in the upper half, above the hologram. */
const DOWN = 0.2;
/** Wider than walking, so that a friend across a table fits, name and all. */
const FOV = 68;
const TURN = 1.9;
const UP = 0.55;
const RATE = 0.0035;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export function createDeskCamera(camera: PerspectiveCamera) {
  const eye = new Vector3();
  const look = new Quaternion();
  const angles = new Euler(0, 0, 0, "YXZ");
  let seat: SeatSpot | null = null;
  let yaw = 0;
  let pitch = 0;
  let blend = 0;
  /** The follow camera's own angle, while this one is borrowing the lens. */
  let fov: number | null = null;

  return {
    /** 0 is the follow camera, 1 the sitter's eyes. */
    get blend(): number {
      return blend;
    },
    /** Call after the follow camera has placed the lens. `at` is null once they are leaving the desk. */
    update(dt: number, at: SeatSpot | null, input: InputState, options: { sensitivity: number; invertY: boolean; reducedMotion: boolean }): void {
      if (at && at !== seat) {
        seat = at;
        yaw = pitch = 0;
      }
      if (at) {
        const rate = RATE * options.sensitivity;
        yaw = clamp(yaw - (input.left.x + input.right.x + input.lock.x) * rate, -TURN, TURN);
        pitch = clamp(pitch - (input.left.y + input.right.y + input.lock.y) * rate * (options.invertY ? -1 : 1), -UP, UP);
      }
      const goal = at ? 1 : 0;
      blend = options.reducedMotion ? goal : clamp(blend + Math.sign(goal - blend) * dt * 1.5, 0, 1);
      if (fov !== null && camera.fov !== fov) camera.fov = fov;
      if (!seat || blend === 0) {
        if (fov !== null) camera.updateProjectionMatrix();
        fov = null;
        return;
      }
      const k = blend * blend * (3 - 2 * blend);
      // A touch forward of the seat, so the back of a chair or booth is never in the lens.
      eye.set(seat.x - Math.sin(seat.yaw) * 0.12, seat.y + EYE[seat.pose ?? "chair"], seat.z - Math.cos(seat.yaw) * 0.12);
      look.setFromEuler(angles.set(pitch - DOWN, seat.yaw + yaw, 0));
      camera.position.lerp(eye, k);
      camera.quaternion.slerp(look, k);
      fov ??= camera.fov;
      camera.fov = fov + (Math.max(fov, FOV) - fov) * k;
      camera.updateProjectionMatrix();
    },
  };
}
