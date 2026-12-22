/**
 * How a person first sees a place, and keeping their companion out of the way of that view. The follow camera is steered
 * through the same inputs a mouse would give it, then the lens is shifted so the person stands low in the frame.
 */
import type { PerspectiveCamera } from "three";
import type { IslandId, Vec3 } from "../contracts";
import type { FollowCamera, FollowTarget } from "../play/camera";
import type { InputState } from "../play/input";
import type { Solids } from "../voxel/physics";

/** Pitch is positive looking down. `lift` is how far the view is raised, as a share of the screen's height. */
const ARRIVALS: Record<IslandId, { pitch: number; lift: number }> = {
  dawnreach: { pitch: -0.1, lift: 0.14 },
  home: { pitch: 0.14, lift: 0.04 },
  library: { pitch: -0.04, lift: 0.1 },
  market: { pitch: 0, lift: 0.08 },
};
/** The follow camera's radians per pixel of mouse movement at sensitivity 1. */
const LOOK_RATE = 0.005;
const SETTLE_SECONDS = 1.2;
/** The companion keeps this far, in metres, to one side of the line between the lens and the person. */
const LANE = 1.8;

export function createArrivalFraming(camera: PerspectiveCamera, follow: FollowCamera) {
  const nudge: InputState = {
    moveX: 0, moveY: 0, rise: 0, run: false, jumpHeld: false, jumpPressed: false,
    left: { x: 0, y: 0 }, middle: { x: 0, y: 0 }, right: { x: 0, y: 0 }, lock: { x: 0, y: 0 },
    zoom: 0,
    pointer: { x: 0, y: 0, nx: 0, ny: 0, inside: false, leftDown: false },
  };
  const options = { sensitivity: 1, invertY: false, reducedMotion: true };
  let lift = 0;
  let settling = false;

  const shift = (): void => {
    if (lift > 0.001) camera.setViewOffset(1000, 1000, 0, -lift * 1000, 1000, 1000);
    else {
      lift = 0;
      camera.clearViewOffset();
    }
  };

  return {
    arrive(island: IslandId, target: FollowTarget, solids: Solids): void {
      const view = ARRIVALS[island];
      follow.snap(target, solids);
      nudge.lock.y = (view.pitch - follow.pitch) / LOOK_RATE;
      follow.update(0.001, target, nudge, solids, options);
      lift = view.lift;
      settling = false;
      shift();
    },
    /** Once the person moves or looks about, the view eases back to centre. */
    update(dt: number, active: boolean): void {
      if (lift === 0) return;
      settling ||= active;
      if (!settling) return;
      lift -= dt * (0.14 / SETTLE_SECONDS);
      shift();
    },
    /** Straight back to a centred lens, for other cameras. */
    drop(): void {
      lift = 0;
      shift();
    },
  };
}

/**
 * Slides the companion out of the lane between the lens and the person, in front of them or directly behind where their
 * body would hide it. A lane rather than an angle, because the companion is long and often close.
 */
export function clearTheView(companion: Vec3, person: Vec3, eye: Vec3, step: number): void {
  const ex = eye.x - person.x;
  const ez = eye.z - person.z;
  const length = Math.hypot(ex, ez);
  if (length === 0) return;
  // Sideways from the line, positive to the right of the view.
  const rx = ez / length;
  const rz = -ex / length;
  const side = (companion.x - person.x) * rx + (companion.z - person.z) * rz;
  if (Math.abs(side) >= LANE) return;
  const move = Math.min(step, LANE - Math.abs(side)) * (side < 0 ? -1 : 1);
  companion.x += rx * move;
  companion.z += rz * move;
}
