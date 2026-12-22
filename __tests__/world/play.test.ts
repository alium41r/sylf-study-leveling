import { PerspectiveCamera } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { B } from "@/lib/world/blocks";
import type { AirColumn, Interactable } from "@/lib/world/contracts";
import { createBuildCamera } from "@/lib/world/play/buildCamera";
import { createFollowCamera, type FollowTarget } from "@/lib/world/play/camera";
import { createController, type Controller, type ControllerEnv, type MoveIntent } from "@/lib/world/play/controller";
import { createInput, type Input, type InputState } from "@/lib/world/play/input";
import { pickInteractable } from "@/lib/world/play/interact";
import { createGrid, fillBox } from "@/lib/world/voxel/grid";
import { isClear, type Solids } from "@/lib/world/voxel/physics";

/** Cells of 0.25 m from x,z -20..20 and y -2..10, with a floor topped at y = 0 where `floor` says. */
function world(floor = { x0: -20, z0: -20, x1: 20, z1: 20 }): Solids {
  const g = createGrid("t", 0.25, { x: -20, y: -2, z: -20 }, 160, 48, 160);
  const s = { grids: [g], boxes: [] };
  solid(s, floor.x0, -1, floor.z0, floor.x1, 0, floor.z1);
  return s;
}
/** Fills (or clears) a box given in world metres. */
function solid(s: Solids, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: number = B.stone): void {
  const c = (v: number, o: number) => Math.round((v - o) / 0.25);
  fillBox(s.grids[0], c(x0, -20), c(y0, -2), c(z0, -20), c(x1, -20) - 1, c(y1, -2) - 1, c(z1, -20) - 1, block);
}

const env = (over: Partial<ControllerEnv> = {}): ControllerEnv => ({ water: [], columns: [], arrival: { x: 0, y: 0, z: 0, yaw: 0 }, reducedMotion: false, ...over });
const idle: MoveIntent = { moveX: 0, moveY: 0, run: false, jumpPressed: false, jumpHeld: false, cameraYaw: 0 };
const forward: MoveIntent = { ...idle, moveY: 1 };

function run(c: Controller, seconds: number, intent: MoveIntent, e = env(), each?: () => void): void {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
    c.update(1 / 60, intent, e);
    each?.();
  }
}
function settled(s: Solids, x = 0, y = 0, z = 0): Controller {
  const c = createController(s, { x, y, z, yaw: 0 });
  run(c, 1, idle);
  return c;
}
const press = (c: Controller, e = env(), intent = idle) => c.update(1 / 60, { ...intent, jumpPressed: true, jumpHeld: true }, e);

describe("controller", () => {
  it("reaches walking and running speed quickly and stops quickly", () => {
    const c = settled(world(), 0, 0, 15);
    run(c, 0.3, forward);
    expect(c.motion.speed).toBeGreaterThan(3.1);
    run(c, 0.4, { ...forward, run: true });
    expect(c.motion.speed).toBeGreaterThan(6.4);
    const from = c.position.z;
    run(c, 0.35, idle);
    expect(c.motion.speed).toBe(0);
    expect(from - c.position.z).toBeLessThan(0.8);
  });

  it("does not creep at rest", () => {
    const c = settled(world());
    const { x, y, z } = c.position;
    run(c, 5, idle);
    expect(c.position).toEqual({ x, y, z });
    expect(c.grounded).toBe(true);
  });

  it("stays grounded up and down stairs, with no jumps in the drawn height", () => {
    const s = world();
    for (let i = 1; i <= 8; i++) solid(s, -2, 0, -2 - i * 0.5, 2, i * 0.25, -2 - (i - 1) * 0.5);
    solid(s, -2, 0, -12, 2, 2, -6);
    const c = settled(s);
    let last = c.position.y;
    let worst = 0;
    const check = () => {
      expect(c.grounded).toBe(true);
      worst = Math.max(worst, Math.abs(c.position.y - last));
      last = c.position.y;
    };
    run(c, 2.4, forward, env(), check);
    expect(c.position.y).toBeCloseTo(2, 1);
    run(c, 2.4, { ...idle, moveY: -1 }, env(), check);
    expect(c.position.y).toBeCloseTo(0, 1);
    expect(worst).toBeLessThan(0.13);
  });

  it("jumps about 1.35 m held and much less when tapped", () => {
    const height = (held: boolean) => {
      const c = settled(world());
      let top = 0;
      press(c);
      run(c, 1, { ...idle, jumpHeld: held }, env(), () => (top = Math.max(top, c.position.y)));
      return top;
    };
    expect(height(true)).toBeGreaterThan(1.25);
    expect(height(true)).toBeLessThan(1.45);
    expect(height(false)).toBeLessThan(0.75);
  });

  it("allows a late jump off a ledge and an early one before landing", () => {
    const c = settled(world({ x0: -5, z0: -1, x1: 5, z1: 5 }));
    while (c.grounded) c.update(1 / 60, forward, env());
    run(c, 0.05, forward);
    press(c, env(), forward);
    expect(c.velocity.y).toBeGreaterThan(5);

    const d = createController(world(), { x: 0, y: 0.5, z: 0, yaw: 0 });
    run(d, 0.12, idle);
    press(d);
    expect(d.grounded).toBe(false);
    run(d, 0.1, { ...idle, jumpHeld: true });
    expect(d.position.y).toBeGreaterThan(0.2);
    expect(d.motion.gliding).toBe(false);
  });

  it("glides with a slow sink and covers ground", () => {
    const s = world({ x0: -2, z0: -1, x1: 2, z1: 2 });
    const c = settled(s);
    while (c.grounded) c.update(1 / 60, forward, env());
    run(c, 0.3, forward);
    press(c, env(), forward);
    run(c, 1, forward);
    const { y, z } = c.position;
    run(c, 2, idle);
    expect(c.motion.gliding).toBe(true);
    expect((y - c.position.y) / 2).toBeCloseTo(1.4, 1);
    expect((z - c.position.z) / 2).toBeGreaterThan(7.8);
  });

  it("rides a column to the top, hovers, and steers out into a glide", () => {
    const column: AirColumn = { id: "a", x: 0, z: 0, radius: 2, bottom: 0, top: 8, to: "dawnreach" };
    const e = env({ columns: [column] });
    const c = createController(world(), { x: 0, y: 0, z: 0, yaw: 0 });
    run(c, 4, idle, e);
    expect(c.position.y).toBeGreaterThan(7.4);
    expect(c.position.y).toBeLessThan(8.6);
    run(c, 1.2, forward, e);
    expect(c.inColumn).toBe(false);
    expect(c.motion.gliding).toBe(true);
  });

  it("reports a fall once and returns to safe ground", () => {
    const c = settled(world({ x0: -5, z0: -4, x1: 5, z1: 5 }));
    let falls = 0;
    run(c, 4, forward, env(), () => (falls += c.fell ? 1 : 0));
    expect(falls).toBe(1);
    expect(c.lastSafe.y).toBeCloseTo(0, 3);
    expect(c.lastSafe.z).toBeGreaterThanOrEqual(-3.21);
    c.respawn(env());
    run(c, 0.5, idle);
    expect(c.grounded).toBe(true);
    expect(c.position.y).toBeCloseTo(0, 3);
  });

  it("gets out of a solid block and out of a sealed box", () => {
    const s = world();
    const c = settled(s);
    solid(s, -1, 0, -1, 1, 3, 1);
    c.unstick(env());
    expect(isClear(s, c.position.x, c.position.y, c.position.z, 0.3, 1.9)).toBe(true);

    const t = world();
    const d = settled(t);
    solid(t, -1.25, 0, -1.25, 1.25, 3, 1.25);
    solid(t, -0.75, 0, -0.75, 0.75, 2.5, 0.75, 0);
    d.unstick(env());
    const outside = Math.max(Math.abs(d.position.x), Math.abs(d.position.z)) > 1.25 || d.position.y >= 3;
    expect(outside).toBe(true);
  });

  it("swims in a pool and climbs out over the bank", () => {
    const s = world();
    solid(s, -3, -1, -7, 3, 0, -2, 0);
    solid(s, -3, -2, -7, 3, -1.75, -2);
    const e = env({ water: [{ id: "p", kind: "pool", x0: -3, x1: 3, z0: -7, z1: -2, y: -0.25, bottom: -1.75 }] });
    const c = settled(s);
    run(c, 1.3, forward, e);
    expect(c.inWater).toBe(true);
    expect(c.position.y).toBeGreaterThan(-1.8);
    run(c, 4, forward, e);
    expect(c.position.z).toBeLessThan(-7.3);
    expect(c.position.y).toBeCloseTo(0, 2);
  });
});

const still = (over: Partial<InputState> = {}): InputState => ({
  moveX: 0, moveY: 0, rise: 0, run: false, jumpHeld: false, jumpPressed: false,
  left: { x: 0, y: 0 }, middle: { x: 0, y: 0 }, right: { x: 0, y: 0 }, lock: { x: 0, y: 0 },
  zoom: 0, pointer: { x: 0, y: 0, nx: 0, ny: 0, inside: false, leftDown: false }, ...over,
});
const options = { sensitivity: 1, invertY: false, reducedMotion: false };

describe("follow camera", () => {
  it("never ends up inside a wall on a seeded walk round a small room", () => {
    const s = world();
    solid(s, -3, 0, -3, 3, 3.5, 3);
    solid(s, -2.5, 0, -2.5, 2.5, 3.25, 2.5, 0);
    solid(s, 0.5, 0, 0.5, 1, 3.25, 1);
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const c = settled(s);
    const camera = new PerspectiveCamera(55, 1.6, 0.1, 100);
    const rig = createFollowCamera(camera);
    let intent = forward;
    let input = still();
    for (let i = 0; i < 1500; i++) {
      if (i % 30 === 0) {
        intent = { ...idle, moveX: random() * 2 - 1, moveY: random() * 2 - 1, run: random() > 0.5, cameraYaw: rig.yaw };
        input = still({ left: { x: (random() - 0.5) * 40, y: (random() - 0.5) * 20 }, zoom: random() - 0.5 });
      }
      c.update(1 / 60, intent, env());
      const target: FollowTarget = { position: c.position, yaw: c.yaw, velocity: c.velocity, grounded: c.grounded, gliding: false, turnRate: 0 };
      rig.update(1 / 60, target, input, s, options);
      const p = camera.position;
      expect(isClear(s, p.x, p.y - 0.08, p.z, 0.08, 0.16)).toBe(true);
    }
  });

  it("passes through leaves and keeps its distance in the open", () => {
    const s = world();
    solid(s, -2, 0, 1.5, 2, 4, 2, B.leaf);
    const camera = new PerspectiveCamera(55, 1.6, 0.1, 100);
    const rig = createFollowCamera(camera);
    rig.snap({ position: { x: 0, y: 0, z: 0 }, yaw: 0, velocity: { x: 0, y: 0, z: 0 }, grounded: true, gliding: false, turnRate: 0 }, s);
    expect(camera.position.z).toBeGreaterThan(5);
    expect(rig.avatarFade).toBe(0);
  });
});

describe("build camera", () => {
  it("cannot be panned out of bounds", () => {
    const camera = new PerspectiveCamera(55, 1.6, 0.1, 200);
    const build = createBuildCamera(camera, { min: { x: -5, y: 0, z: -5 }, max: { x: 5, y: 5, z: 5 }, home: { x: 0, y: 0, z: 0 } });
    for (let i = 0; i < 100; i++) build.update(1 / 60, still({ middle: { x: 500, y: 0 } }), options);
    expect(Math.hypot(camera.position.x, camera.position.y, camera.position.z)).toBeLessThan(35);
  });
});

describe("input", () => {
  let input: Input | null = null;
  const element = document.createElement("div");
  element.tabIndex = 0;
  document.body.appendChild(element);
  afterEach(() => input?.dispose());

  const key = (type: string, code: string) => window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));
  /** jsdom has no PointerEvent. */
  const pointer = (type: string, x: number, at: number, buttons: number) => {
    const event = new MouseEvent(type, { clientX: x, clientY: 0, button: 0, buttons, bubbles: true, cancelable: true });
    Object.defineProperty(event, "pointerId", { value: 1 });
    Object.defineProperty(event, "timeStamp", { value: at });
    element.dispatchEvent(event);
  };

  it("tells a click from a drag and from a long press", () => {
    const onClick = vi.fn();
    input = createInput(element, { onClick });
    pointer("pointerdown", 10, 0, 1);
    pointer("pointermove", 13, 50, 1);
    pointer("pointerup", 13, 100, 0);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(input.state.left.x).toBe(0);
    pointer("pointerdown", 10, 200, 1);
    pointer("pointermove", 40, 220, 1);
    pointer("pointerup", 10, 250, 0);
    pointer("pointerdown", 10, 300, 1);
    pointer("pointerup", 10, 700, 0);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(input.state.left.x).toBe(30);
  });

  it("drops held keys on blur and leaves typing alone", () => {
    input = createInput(element);
    key("keydown", "KeyW");
    key("keydown", "ShiftLeft");
    expect(input.state.moveY).toBe(1);
    window.dispatchEvent(new Event("blur"));
    expect(input.state.moveY).toBe(0);
    expect(input.state.run).toBe(false);
    const field = document.createElement("input");
    document.body.appendChild(field);
    field.focus();
    key("keydown", "KeyW");
    expect(input.state.moveY).toBe(0);
    field.remove();
  });
});

describe("interact", () => {
  it("prefers what is faced and holds on to the current prompt", () => {
    const item = (id: string, z: number): Interactable => ({ id, kind: "sign", x: 0, y: 0, z, radius: 2, prompt: id });
    const list = [item("ahead", -1), item("behind", 0.9)];
    expect(pickInteractable(list, { x: 0, y: 0, z: 0 }, 0, null)?.id).toBe("ahead");
    expect(pickInteractable(list, { x: 0, y: 0, z: -1.2 }, 0, "behind")?.id).toBe("ahead");
    expect(pickInteractable([item("a", -2.2)], { x: 0, y: 0, z: 0 }, 0, "a")?.id).toBe("a");
    expect(pickInteractable([item("a", -2.2)], { x: 0, y: 0, z: 0 }, 0, null)).toBeNull();
  });
});
