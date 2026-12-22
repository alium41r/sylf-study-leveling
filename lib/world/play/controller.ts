/**
 * The person's movement: fixed small steps through the voxel world, drawn in between. No three.js, so it can be tested.
 * Yaw follows three.js rotation.y: 0 faces -z (north) and grows turning left.
 */
import type { AvatarMotion } from "../actors/avatar";
import type { AirColumn, Vec3, WaterBody } from "../contracts";
import { groundBelow, isClear, moveBody, type Body, type Solids } from "../voxel/physics";

export interface MoveIntent {
  moveX: number;
  moveY: number;
  run: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  /** The camera's yaw: movement is relative to what the person sees. */
  cameraYaw: number;
}
export interface Stance { x: number; y: number; z: number; yaw: number }
export interface ControllerEnv {
  water: readonly WaterBody[];
  columns: readonly AirColumn[];
  arrival: Stance;
  reducedMotion: boolean;
  /** Ground the player built is a poorer place to be returned to. */
  isPlayerMade?: (x: number, y: number, z: number) => boolean;
}

export const WALK_SPEED = 3.2;
export const RUN_SPEED = 6.5;
const SWIM_SPEED = 2.2;
const GLIDE_SPEED = 8;
const GLIDE_SINK = 1.4;
const HALF = 0.3;
const HEIGHT = 1.9;
const STEP = 1 / 120;
const RISE_GRAVITY = 20;
const FALL_GRAVITY = 28;
const CUT_GRAVITY = 55;
const JUMP_SPEED = Math.sqrt(2 * RISE_GRAVITY * 1.35);
const MAX_FALL = 30;
const COYOTE = 0.12;
const BUFFER = 0.15;
/** Feet this far under the surface is where swimming holds a person, head well clear. */
const FLOAT_DEPTH = 1.25;
const FALL_LIMIT = 25;
const VOID_Y = -45;

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export interface Controller {
  /** Where to draw the person: interpolated, with stair steps smoothed. */
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly yaw: number;
  readonly motion: AvatarMotion;
  readonly grounded: boolean;
  readonly inWater: boolean;
  readonly inColumn: boolean;
  /** True for the one update in which the person is lost to the sky. Fade out, then call respawn. */
  readonly fell: boolean;
  readonly lastSafe: Readonly<Vec3>;
  update(dt: number, intent: MoveIntent, env: ControllerEnv): void;
  teleport(x: number, y: number, z: number, yaw?: number): void;
  respawn(env: ControllerEnv): void;
  unstick(env: ControllerEnv): void;
  sit(seat: Stance): void;
  gesture(kind: "place" | "wave"): void;
}

/** Room to walk at least a couple of steps some way, so the inside of a small box does not count. */
function isOpen(solids: Solids, x: number, y: number, z: number): boolean {
  for (let side = 0; side < 4; side++) {
    const dx = side === 0 ? 1 : side === 1 ? -1 : 0;
    const dz = side === 2 ? 1 : side === 3 ? -1 : 0;
    let free = true;
    for (let d = 0.5; free && d <= 1.5; d += 0.5) free = isClear(solids, x + dx * d, y + 0.55, z + dz * d, HALF, HEIGHT - 0.55);
    if (free) return true;
  }
  return false;
}

/** The height a person would stand at here, or null if they cannot. */
function standAt(solids: Solids, x: number, y: number, z: number): number | null {
  if (!isClear(solids, x, y, z, HALF, HEIGHT)) return null;
  const ground = groundBelow(solids, x, y, z, 1.5);
  return ground !== null && isClear(solids, x, ground, z, HALF, HEIGHT) && isOpen(solids, x, ground, z) ? ground : null;
}

/** The nearest standing place, searching ever wider and higher. */
function findStand(solids: Solids, x: number, y: number, z: number): Vec3 | null {
  for (let shell = 0; shell <= 16; shell++) {
    for (let out = 0; out <= shell; out++) {
      const points = out === 0 ? 1 : out * 8;
      // Only the new surface of the shell: the widest ring at every height, narrower rings at the top.
      for (let up = out === shell ? 0 : shell; up <= shell; up++) {
        for (let i = 0; i < points; i++) {
          const a = (i / points) * Math.PI * 2;
          const px = x + Math.sin(a) * out * 0.5;
          const pz = z + Math.cos(a) * out * 0.5;
          const ground = standAt(solids, px, y + up * 0.5 + 0.01, pz);
          if (ground !== null) return { x: px, y: ground, z: pz };
        }
      }
    }
  }
  return null;
}

export function createController(solids: Solids, spawn: Stance): Controller {
  const body: Body = { x: spawn.x, y: spawn.y, z: spawn.z, vx: 0, vy: 0, vz: 0, half: HALF, height: HEIGHT, grounded: false };
  const position: Vec3 = { x: spawn.x, y: spawn.y, z: spawn.z };
  const velocity: Vec3 = { x: 0, y: 0, z: 0 };
  const previous: Vec3 = { ...position };
  const safe: Vec3 = { ...position };
  const natural: Vec3 = { ...position };
  const lastSafe: Vec3 = { ...position };
  let hasNatural = false;
  const motion: AvatarMotion = { speed: 0, vy: 0, grounded: true, turnRate: 0, accel: 0, gliding: false, sitting: false, landed: 0, gesture: null, reducedMotion: false };

  let yaw = spawn.yaw;
  let accumulator = 0;
  let smooth = 0;
  let coyote = 0;
  let buffer = 0;
  let pressed = false;
  let jumping = false;
  let gliding = false;
  let glideWanted = false;
  let sitting = false;
  let inWater = false;
  let swimming = false;
  let inColumn = false;
  let hop = 0;
  let airTime = 0;
  let groundTime = 0;
  let clock = 0;
  let lost = false;
  let fell = false;
  let landed = 0;
  let nextGesture: AvatarMotion["gesture"] = null;

  const waterSurface = (env: ControllerEnv): number | null => {
    for (let i = 0; i < env.water.length; i++) {
      const w = env.water[i];
      if (w.kind === "fall" || body.x < w.x0 || body.x > w.x1 || body.z < w.z0 || body.z > w.z1) continue;
      if (body.y < w.y - 0.1 && body.y > w.bottom - 0.5) return w.y;
    }
    return null;
  };
  const columnHere = (env: ControllerEnv): AirColumn | null => {
    for (let i = 0; i < env.columns.length; i++) {
      const c = env.columns[i];
      const dx = body.x - c.x;
      const dz = body.z - c.z;
      if (dx * dx + dz * dz < c.radius * c.radius && body.y >= c.bottom - 0.5 && body.y <= c.top + 1) return c;
    }
    return null;
  };

  /** Pressed against a bank while in water: hop high enough to stand on it. */
  const climbOut = (surface: number, dx: number, dz: number): void => {
    const limit = surface - body.y + 0.8;
    for (let rise = 0.25; rise <= limit; rise += 0.25) {
      if (!isClear(solids, body.x + dx * 0.45, body.y + rise, body.z + dz * 0.45, HALF, HEIGHT)) continue;
      body.vy = Math.sqrt(2 * RISE_GRAVITY * (rise + 0.3));
      body.grounded = false;
      hop = 0.8;
      return;
    }
  };

  const rememberSafe = (env: ControllerEnv): void => {
    const { x, y, z } = body;
    if (groundBelow(solids, x + 0.8, y + 0.5, z, 1.5) === null || groundBelow(solids, x - 0.8, y + 0.5, z, 1.5) === null) return;
    if (groundBelow(solids, x, y + 0.5, z + 0.8, 1.5) === null || groundBelow(solids, x, y + 0.5, z - 0.8, 1.5) === null) return;
    safe.x = x;
    safe.y = y;
    safe.z = z;
    if (!env.isPlayerMade?.(x, y - 0.05, z)) {
      natural.x = x;
      natural.y = y;
      natural.z = z;
      hasNatural = true;
    }
    Object.assign(lastSafe, hasNatural ? natural : safe);
  };

  const step = (h: number, intent: MoveIntent, env: ControllerEnv): void => {
    clock += h;
    const sin = Math.sin(intent.cameraYaw);
    const cos = Math.cos(intent.cameraYaw);
    let dx = intent.moveX * cos - intent.moveY * sin;
    let dz = -intent.moveX * sin - intent.moveY * cos;
    const length = Math.hypot(dx, dz);
    if (length > 1) {
      dx /= length;
      dz /= length;
    }
    const steering = length > 0.01;

    if (sitting) {
      if (!steering && !pressed) return;
      sitting = false;
    }

    const surface = waterSurface(env);
    inWater = surface !== null;
    swimming = surface !== null && surface - body.y > 0.9 && hop <= 0;
    hop = Math.max(0, hop - h);
    const column = columnHere(env);

    coyote = body.grounded ? COYOTE : coyote - h;
    buffer -= h;
    if (pressed) {
      pressed = false;
      if (body.grounded || coyote > 0 || swimming) buffer = BUFFER;
      else if (column) buffer = 0;
      else if (gliding) gliding = false;
      else if (body.vy <= 0 && groundBelow(solids, body.x, body.y, body.z, 0.9) !== null) buffer = BUFFER;
      else glideWanted = true;
    }
    if (buffer > 0 && (body.grounded || coyote > 0 || swimming) && !column) {
      if (swimming) hop = 0.6;
      swimming = false;
      body.vy = JUMP_SPEED;
      body.grounded = false;
      jumping = true;
      buffer = 0;
      coyote = 0;
    }
    if (glideWanted && !body.grounded && body.vy <= 0 && !inWater) {
      glideWanted = false;
      gliding = true;
      jumping = false;
    }

    // Leaving a column high up carries straight on into a glide.
    inColumn = column !== null;
    if (column) {
      gliding = body.y > column.bottom + 1.5;
      jumping = false;
      glideWanted = false;
      body.grounded = false;
    }

    // Heading.
    const before = yaw;
    if (steering) {
      const turn = wrap(Math.atan2(-dx, -dz) - yaw);
      const limit = (gliding && !column ? 2.2 : 14) * h;
      yaw = wrap(yaw + clamp(turn * ease(gliding && !column ? 4 : 16, h), -limit, limit));
    }
    motion.turnRate += (wrap(yaw - before) / h - motion.turnRate) * ease(12, h);

    // Ground height under a glider softens the arrival.
    let flare = 1;
    if (gliding && !column) {
      const ground = groundBelow(solids, body.x, body.y, body.z, 2.5);
      if (ground !== null) flare = (body.y - ground) / 2.5;
    }

    // Horizontal velocity.
    let tx: number;
    let tz: number;
    let rate: number;
    let limit: number;
    if (column) {
      tx = steering ? dx * 4 : clamp(column.x - body.x, -1, 1) * 0.6;
      tz = steering ? dz * 4 : clamp(column.z - body.z, -1, 1) * 0.6;
      rate = 6;
      limit = 20;
    } else if (gliding) {
      const speed = 5 + (GLIDE_SPEED - 5) * flare;
      tx = -Math.sin(yaw) * speed;
      tz = -Math.cos(yaw) * speed;
      rate = 3;
      limit = 14;
    } else {
      const speed = inWater ? (intent.run ? SWIM_SPEED * 1.35 : SWIM_SPEED) : intent.run ? RUN_SPEED : WALK_SPEED;
      tx = dx * speed;
      tz = dz * speed;
      const grounded = body.grounded || swimming;
      rate = grounded ? (steering ? 16 : 20) : steering ? 6 : 1;
      limit = grounded ? (steering ? 30 : 36) : 14;
    }
    let ax = (tx - body.vx) * ease(rate, h);
    let az = (tz - body.vz) * ease(rate, h);
    const change = Math.hypot(ax, az);
    if (change > limit * h) {
      ax *= (limit * h) / change;
      az *= (limit * h) / change;
    }
    body.vx += ax;
    body.vz += az;
    if (!steering && !gliding && !column && Math.hypot(body.vx, body.vz) < 0.08) body.vx = body.vz = 0;

    // Vertical velocity. Gravity is split around the move so jump height does not depend on the step size.
    let gravity = 0;
    if (column) {
      const bob = Math.sin(clock * 2.2) * (env.reducedMotion ? 0 : 0.25);
      body.vy += (clamp((column.top + bob - body.y) * 1.6, -3, 9) - body.vy) * ease(5, h);
    } else if (swimming && surface !== null) {
      const bob = Math.sin(clock * 2.6) * (env.reducedMotion ? 0 : 0.05);
      body.vy += (clamp((surface - FLOAT_DEPTH + bob - body.y) * 5, -3, 2.5) - body.vy) * ease(8, h);
      jumping = false;
    } else if (gliding) {
      body.vy += (-(0.5 + (GLIDE_SINK - 0.5) * flare) - body.vy) * ease(6, h);
    } else {
      if (body.vy <= 0) jumping = false;
      gravity = body.vy > 0 ? (jumping && !intent.jumpHeld ? CUT_GRAVITY : RISE_GRAVITY) : FALL_GRAVITY;
      body.vy -= (gravity * h) / 2;
    }

    const move = moveBody(solids, body, h);
    if (!body.grounded && gravity) body.vy = Math.max(-MAX_FALL, body.vy - (gravity * h) / 2);
    // A step is taken out of the interpolation and eased back in by `smooth`, so it is not counted twice.
    previous.y += move.stepped;
    smooth = clamp(smooth + move.stepped, -0.6, 0.6);
    landed = Math.max(landed, move.landed);
    if (surface !== null && move.hitWall && steering && hop <= 0) climbOut(surface, dx, dz);

    if (body.grounded) {
      gliding = false;
      glideWanted = false;
      jumping = false;
      lost = false;
      airTime = 0;
      groundTime += h;
      if (groundTime >= 0.5 && !inWater) {
        groundTime = 0.25;
        rememberSafe(env);
      }
    } else {
      airTime += h;
      groundTime = 0;
      if (inWater) gliding = false;
      if (!lost && !column && (body.y < lastSafe.y - FALL_LIMIT || body.y < VOID_Y)) {
        lost = true;
        fell = true;
      }
    }
  };

  const teleport = (x: number, y: number, z: number, facing = yaw): void => {
    body.x = x;
    body.y = y;
    body.z = z;
    body.vx = body.vy = body.vz = 0;
    body.grounded = groundBelow(solids, x, y, z, 0.01) !== null;
    yaw = facing;
    Object.assign(position, { x, y, z });
    Object.assign(previous, position);
    Object.assign(velocity, { x: 0, y: 0, z: 0 });
    accumulator = smooth = coyote = buffer = hop = airTime = groundTime = 0;
    pressed = jumping = gliding = glideWanted = sitting = lost = fell = inWater = swimming = inColumn = false;
    motion.speed = motion.vy = motion.turnRate = motion.accel = motion.landed = 0;
    motion.grounded = true;
    motion.gliding = motion.sitting = false;
  };

  return {
    position,
    velocity,
    motion,
    lastSafe,
    get yaw() {
      return yaw;
    },
    get grounded() {
      return body.grounded;
    },
    get inWater() {
      return inWater;
    },
    get inColumn() {
      return inColumn;
    },
    get fell() {
      return fell;
    },
    update(dt, intent, env) {
      const frame = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      fell = false;
      landed = 0;
      if (intent.jumpPressed) pressed = true;
      const speedBefore = Math.hypot(velocity.x, velocity.z);
      accumulator += frame;
      while (accumulator >= STEP) {
        previous.x = body.x;
        previous.y = body.y;
        previous.z = body.z;
        step(STEP, intent, env);
        accumulator -= STEP;
      }
      const alpha = accumulator / STEP;
      smooth *= Math.exp(-14 * frame);
      position.x = previous.x + (body.x - previous.x) * alpha;
      position.y = previous.y + (body.y - previous.y) * alpha - smooth;
      position.z = previous.z + (body.z - previous.z) * alpha;
      velocity.x = body.vx;
      velocity.y = body.vy;
      velocity.z = body.vz;
      const speed = Math.hypot(body.vx, body.vz);
      motion.speed = speed;
      motion.vy = body.grounded || swimming ? 0 : body.vy;
      // A moment off the ground (a kerb, a ledge in water) should not flicker the pose.
      motion.grounded = body.grounded || swimming || (airTime < 0.08 && !jumping && !gliding && !inColumn);
      if (frame > 0) motion.accel += ((speed - speedBefore) / frame - motion.accel) * ease(10, frame);
      motion.gliding = gliding;
      motion.sitting = sitting;
      motion.landed = landed;
      motion.gesture = nextGesture;
      motion.reducedMotion = env.reducedMotion;
      nextGesture = null;
    },
    teleport,
    respawn(env) {
      for (const spot of [lastSafe, safe]) {
        const ground = standAt(solids, spot.x, spot.y + 0.01, spot.z);
        if (ground !== null) return teleport(spot.x, ground, spot.z);
      }
      const { x, y, z, yaw: facing } = env.arrival;
      const spot = findStand(solids, x, y + 0.01, z);
      teleport(spot?.x ?? x, spot?.y ?? y, spot?.z ?? z, facing);
      Object.assign(safe, position);
      Object.assign(lastSafe, position);
      hasNatural = false;
    },
    unstick(env) {
      // Over open sky there is nothing nearby to find, so go back to where they last stood.
      if (lost) return this.respawn(env);
      const spot = findStand(solids, body.x, body.y + 0.01, body.z);
      if (spot) return teleport(spot.x, spot.y, spot.z);
      const { x, y, z, yaw: facing } = env.arrival;
      teleport(x, y, z, facing);
    },
    sit(seat) {
      teleport(seat.x, seat.y, seat.z, seat.yaw);
      body.grounded = true;
      sitting = true;
      motion.sitting = true;
    },
    gesture(kind) {
      nextGesture = kind;
    },
  };
}
