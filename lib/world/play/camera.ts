/**
 * The third-person camera: it orbits where the person looks, follows on critically damped springs and never ends up
 * behind a wall. Yaw matches the controller (0 looks north); positive pitch looks down.
 */
import type { PerspectiveCamera } from "three";
import type { Vec3 } from "../contracts";
import type { Solids } from "../voxel/physics";
import type { InputState } from "./input";

export interface FollowTarget { position: Vec3; yaw: number; velocity: Vec3; grounded: boolean; gliding: boolean; turnRate: number }
export interface CameraOptions { sensitivity: number; invertY: boolean; reducedMotion: boolean }
export interface FollowCamera {
  readonly yaw: number;
  readonly pitch: number;
  /** 0 when the person should be fully drawn, rising to 1 as the camera reaches them. */
  readonly avatarFade: number;
  update(dt: number, target: FollowTarget, input: InputState, solids: Solids, options: CameraOptions): void;
  /** Puts the camera straight behind the person, after arriving or travelling. */
  snap(target: FollowTarget, solids: Solids): void;
}

const PULL_SPEED = 12;
const BASE_FOV = 55;
const MIN_DISTANCE = 2.2;
const MAX_DISTANCE = 12;
const DEFAULT_DISTANCE = 5.5;
const HEAD = 1.6;
const SHOULDER = 0.3;
const RADIUS = 0.22;
const CLEARANCE = 0.18;
const LOOK_RATE = 0.005;
const RECENTRE_AFTER = 2;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
/** Leaves and petals are soft: the camera passes through them. */
const isFoliage = (block: number): boolean => (block >= 64 && block <= 71) || (block >= 73 && block <= 75);

/** Distance along a unit direction to the first hard cell or box, at most `max`. Allocates nothing. */
function reach(solids: Solids, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number {
  let best = max;
  for (let g = 0; g < solids.grids.length; g++) {
    const { cell, nx, ny, nz, data, origin } = solids.grids[g];
    const x = (ox - origin.x) / cell;
    const y = (oy - origin.y) / cell;
    const z = (oz - origin.z) / cell;
    const limit = best / cell;
    // Skip grids the segment cannot touch.
    if (Math.max(x, x + dx * limit) < 0 || Math.min(x, x + dx * limit) >= nx) continue;
    if (Math.max(y, y + dy * limit) < 0 || Math.min(y, y + dy * limit) >= ny) continue;
    if (Math.max(z, z + dz * limit) < 0 || Math.min(z, z + dz * limit) >= nz) continue;
    let cx = Math.floor(x);
    let cy = Math.floor(y);
    let cz = Math.floor(z);
    const sx = dx > 0 ? 1 : -1;
    const sy = dy > 0 ? 1 : -1;
    const sz = dz > 0 ? 1 : -1;
    const ix = dx === 0 ? Infinity : Math.abs(1 / dx);
    const iy = dy === 0 ? Infinity : Math.abs(1 / dy);
    const iz = dz === 0 ? Infinity : Math.abs(1 / dz);
    let tx = dx === 0 ? Infinity : (dx > 0 ? cx + 1 - x : x - cx) * ix;
    let ty = dy === 0 ? Infinity : (dy > 0 ? cy + 1 - y : y - cy) * iy;
    let tz = dz === 0 ? Infinity : (dz > 0 ? cz + 1 - z : z - cz) * iz;
    let t = 0;
    while (t <= limit) {
      if (cx >= 0 && cy >= 0 && cz >= 0 && cx < nx && cy < ny && cz < nz) {
        const block = data[cx + nx * (cz + nz * cy)];
        if (block !== 0 && !isFoliage(block)) {
          best = Math.min(best, t * cell);
          break;
        }
      }
      if (tx <= ty && tx <= tz) {
        t = tx;
        tx += ix;
        cx += sx;
      } else if (ty <= tz) {
        t = ty;
        ty += iy;
        cy += sy;
      } else {
        t = tz;
        tz += iz;
        cz += sz;
      }
    }
  }
  for (let i = 0; i < solids.boxes.length; i++) {
    const b = solids.boxes[i];
    let enter = 0;
    let exit = best;
    if (dx !== 0) {
      const a = (b.x0 - ox) / dx;
      const c = (b.x1 - ox) / dx;
      enter = Math.max(enter, Math.min(a, c));
      exit = Math.min(exit, Math.max(a, c));
    } else if (ox <= b.x0 || ox >= b.x1) continue;
    if (dy !== 0) {
      const a = (b.y0 - oy) / dy;
      const c = (b.y1 - oy) / dy;
      enter = Math.max(enter, Math.min(a, c));
      exit = Math.min(exit, Math.max(a, c));
    } else if (oy <= b.y0 || oy >= b.y1) continue;
    if (dz !== 0) {
      const a = (b.z0 - oz) / dz;
      const c = (b.z1 - oz) / dz;
      enter = Math.max(enter, Math.min(a, c));
      exit = Math.min(exit, Math.max(a, c));
    } else if (oz <= b.z0 || oz >= b.z1) continue;
    if (enter < exit) best = enter;
  }
  return best;
}

/** A grazing line can leave the lens almost on a wall or corner: move it off so the near plane never cuts in. */
function keepOff(solids: Solids, p: Vec3): void {
  for (let g = 0; g < solids.grids.length; g++) {
    const { cell, nx, ny, nz, data, origin } = solids.grids[g];
    const x1 = Math.min(nx - 1, Math.floor((p.x + CLEARANCE - origin.x) / cell));
    const y1 = Math.min(ny - 1, Math.floor((p.y + CLEARANCE - origin.y) / cell));
    const z1 = Math.min(nz - 1, Math.floor((p.z + CLEARANCE - origin.z) / cell));
    for (let y = Math.max(0, Math.floor((p.y - CLEARANCE - origin.y) / cell)); y <= y1; y++)
      for (let z = Math.max(0, Math.floor((p.z - CLEARANCE - origin.z) / cell)); z <= z1; z++)
        for (let x = Math.max(0, Math.floor((p.x - CLEARANCE - origin.x) / cell)); x <= x1; x++) {
          const block = data[x + nx * (z + nz * y)];
          if (block === 0 || isFoliage(block)) continue;
          // Push away from the nearest point of the cell.
          const bx = origin.x + x * cell;
          const by = origin.y + y * cell;
          const bz = origin.z + z * cell;
          const dx = p.x - clamp(p.x, bx, bx + cell);
          const dy = p.y - clamp(p.y, by, by + cell);
          const dz = p.z - clamp(p.z, bz, bz + cell);
          const gap = Math.hypot(dx, dy, dz);
          if (gap === 0 || gap >= CLEARANCE) continue;
          const push = (CLEARANCE - gap) / gap;
          p.x += dx * push;
          p.y += dy * push;
          p.z += dz * push;
        }
  }
}

interface Spring { value: number; speed: number }
/** A critically damped step toward `goal`, exact for any frame length. */
function follow(spring: Spring, goal: number, stiffness: number, dt: number): void {
  const offset = spring.value - goal;
  const push = (spring.speed + stiffness * offset) * dt;
  const decay = Math.exp(-stiffness * dt);
  spring.value = goal + (offset + push) * decay;
  spring.speed = (spring.speed - stiffness * push) * decay;
}

export function createFollowCamera(camera: PerspectiveCamera): FollowCamera {
  const px: Spring = { value: 0, speed: 0 };
  const py: Spring = { value: 0, speed: 0 };
  const pz: Spring = { value: 0, speed: 0 };
  let yaw = 0;
  let pitch = 0.3;
  let wanted = DEFAULT_DISTANCE;
  let distance = DEFAULT_DISTANCE;
  let room = MAX_DISTANCE;
  let idle = 0;
  let fov = BASE_FOV;
  let roll = 0;
  let fade = 0;
  let started = false;

  const place = (dt: number, target: FollowTarget, solids: Solids): void => {
    const { x, y, z } = target.position;
    const headY = y + HEAD;
    // The pivot sits by the right shoulder, pulled back toward the head when a wall is in the way.
    let ox = px.value + Math.cos(yaw) * SHOULDER - x;
    let oy = py.value - headY;
    let oz = pz.value - Math.sin(yaw) * SHOULDER - z;
    const offset = Math.hypot(ox, oy, oz);
    if (offset > 1e-4) {
      ox /= offset;
      oy /= offset;
      oz /= offset;
    }
    const free = offset > 1e-4 ? Math.max(0, reach(solids, x, headY, z, ox, oy, oz, offset + RADIUS) - RADIUS) : 0;
    const along = Math.min(offset, free);
    const ax = x + ox * along;
    const ay = headY + oy * along;
    const az = z + oz * along;

    const cp = Math.cos(pitch);
    const dx = Math.sin(yaw) * cp;
    const dy = Math.sin(pitch);
    const dz = Math.cos(yaw) * cp;

    // Under a roof the camera comes closer.
    const ceiling = reach(solids, x, headY, z, 0, 1, 0, 4);
    room += ((ceiling < 4 ? 3.2 : MAX_DISTANCE) - room) * ease(2.5, dt);
    const goal = Math.min(wanted, room);

    const hard = Math.max(0, reach(solids, ax, ay, az, dx, dy, dz, goal + RADIUS) - RADIUS);
    let soft = hard;
    // Four whiskers around the line of sight see a corner before the middle does.
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? (i === 0 ? 0.3 : -0.3) : 0;
      const lift = i >= 2 ? (i === 2 ? 0.25 : -0.25) : 0;
      const sx = ax + rx * side;
      const sz = az + rz * side;
      const sy = ay + lift;
      const hit = reach(solids, sx, sy, sz, dx, dy, dz, goal + RADIUS);
      // A whisker that starts inside something tells us nothing.
      if (hit > 0) soft = Math.min(soft, Math.max(0, hit - RADIUS));
    }
    const best = Math.min(goal, soft);
    const move = (best - distance) * ease(best < distance ? 18 : 3.5, dt);
    // A whisker's warning is eased in; only the line of sight itself (the hard limit) may pull the camera in at once.
    distance += Math.max(move, -PULL_SPEED * dt);
    distance = Math.min(distance, hard);

    camera.position.set(ax + dx * distance, ay + dy * distance, az + dz * distance);
    keepOff(solids, camera.position);
    camera.rotation.set(-pitch, yaw, roll, "YXZ");
    fade = clamp((1.7 - distance) / 1, 0, 1);
  };

  const setFov = (value: number): void => {
    if (Math.abs(camera.fov - value) < 0.01) return;
    camera.fov = value;
    camera.updateProjectionMatrix();
  };

  const snap = (target: FollowTarget, solids: Solids): void => {
    px.value = target.position.x;
    py.value = target.position.y + HEAD;
    pz.value = target.position.z;
    px.speed = py.speed = pz.speed = 0;
    yaw = target.yaw;
    pitch = 0.3;
    distance = wanted;
    room = MAX_DISTANCE;
    idle = roll = 0;
    fov = BASE_FOV;
    started = true;
    setFov(fov);
    place(1, target, solids);
  };

  return {
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    get avatarFade() {
      return fade;
    },
    snap,
    update(dt, target, input, solids, options) {
      const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      if (!started) snap(target, solids);

      const lookX = input.left.x + input.right.x + input.lock.x;
      const lookY = input.left.y + input.right.y + input.lock.y;
      const rate = LOOK_RATE * options.sensitivity;
      yaw = wrap(yaw - lookX * rate);
      pitch = clamp(pitch + lookY * rate * (options.invertY ? -1 : 1), -0.9, 1.35);
      wanted = clamp(wanted * Math.exp(input.zoom * 0.12), MIN_DISTANCE, MAX_DISTANCE);
      idle = lookX || lookY ? 0 : idle + step;

      // Drift back behind a runner, but never swing round on someone running toward the camera.
      const speed = Math.hypot(target.velocity.x, target.velocity.z);
      const turn = wrap(target.yaw - yaw);
      if (idle > RECENTRE_AFTER && speed > 4.5 && Math.abs(turn) < 2.4) yaw = wrap(yaw + clamp(turn * 0.6, -0.8, 0.8) * step);

      const { x, y, z } = target.position;
      follow(px, x, 24, step);
      follow(pz, z, 24, step);
      follow(py, y + HEAD, target.grounded ? 11 : 16, step);
      // A long fall or a teleport must not leave the person out of frame.
      py.value = clamp(py.value, y + HEAD - 1.2, y + HEAD + 1.2);
      if (Math.abs(px.value - x) > 2 || Math.abs(pz.value - z) > 2) snap(target, solids);

      const calm = options.reducedMotion;
      fov += ((target.gliding && !calm ? BASE_FOV + 8 : BASE_FOV) - fov) * ease(3, step);
      if (calm) fov = BASE_FOV;
      setFov(fov);
      roll += ((target.gliding && !calm ? clamp(target.turnRate * 0.025, -0.05, 0.05) : 0) - roll) * ease(4, step);
      if (calm) roll = 0;
      place(step, target, solids);
    },
  };
}
