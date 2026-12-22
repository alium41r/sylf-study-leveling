// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { clearTheView } from "@/lib/world/engine/framing";
import { lookedAt } from "@/lib/world/engine/subject";
import { createBuildCamera } from "@/lib/world/play/buildCamera";
import { createGrid, fillBox } from "@/lib/world/voxel/grid";

const person = { x: 0, y: 0, z: 0 };
const eye = { x: 0, y: 2, z: 5 };

describe("companion clearance", () => {
  it("slides the companion out of the line of sight", () => {
    const companion = { x: 0.2, y: 0, z: 1 };
    for (let i = 0; i < 100; i++) clearTheView(companion, person, eye, 0.05);
    expect(companion.x).toBeCloseTo(1.8);
    expect(companion.z).toBeCloseTo(1);
  });

  it("leaves it alone when it is already to one side", () => {
    const companion = { x: -2.5, y: 0, z: 1 };
    clearTheView(companion, person, eye, 1);
    expect(companion).toEqual({ x: -2.5, y: 0, z: 1 });
  });
});

const open = { x: 1, y: 1 };
const still = { moveX: 0, moveY: 0, rise: 0, run: false, jumpHeld: false, jumpPressed: false, left: { x: 0, y: 0 }, middle: { x: 0, y: 0 }, right: { x: 0, y: 0 }, lock: { x: 0, y: 0 }, zoom: 0, pointer: { x: 0, y: 0, nx: 0, ny: 0, inside: false, leftDown: false } };
const options = { sensitivity: 1, invertY: false, reducedMotion: true };
const box = (size: number, height: number, x = 0) => Array.from({ length: 8 }, (_, n) => ({ x: x + (n & 1 ? size : -size) / 2, y: n & 2 ? height : 0, z: (n & 4 ? size : -size) / 2 }));

function view(subject: ReturnType<typeof box>) {
  const camera = new PerspectiveCamera(55, 1.6, 0.1, 900);
  const build = createBuildCamera(camera, { min: { x: -50, y: -20, z: -50 }, max: { x: 50, y: 30, z: 50 }, home: { x: 0, y: 0, z: 0 } });
  build.enterFrom(camera, subject, { x: 10, y: 0, z: 10 }, open);
  const settle = (input = still, seconds = 4) => {
    for (let i = 0; i < seconds * 30; i++) build.update(1 / 30, input, options);
    camera.updateMatrixWorld();
  };
  settle();
  const inView = (points: ReturnType<typeof box>) => points.every((p) => {
    const v = new Vector3(p.x, p.y, p.z).project(camera);
    return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1;
  });
  return { camera, build, settle, inView };
}

describe("build framing", () => {
  it("never comes closer than shows about 22 m across", () => {
    const { camera } = view(box(2, 3));
    const distance = camera.position.distanceTo(new Vector3(0, 1.5, 0));
    const across = 2 * distance * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    expect(across).toBeGreaterThan(21);
  });

  it("takes the whole island rather than closing in on something smaller than a cottage", () => {
    const grid = createGrid("home", 0.25, { x: -10, y: -1, z: -10 }, 80, 40, 80);
    const base = grid.data.slice();
    fillBox(grid, 36, 4, 40, 43, 15, 40, 1);
    const camera = new PerspectiveCamera(55, 1.6, 0.1, 900);
    camera.position.set(0, 1, 6);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld();
    expect(lookedAt(grid, base, camera)).toBeNull();
    fillBox(grid, 20, 4, 20, 60, 15, 60, 1);
    expect(lookedAt(grid, base, camera)).not.toBeNull();
  });

  it("eases back until a large plan is whole in view", () => {
    const { build, settle, inView, camera } = view(box(6, 3));
    const plan = box(30, 8, 6);
    camera.updateMatrixWorld();
    expect(inView(plan)).toBe(false);
    build.reveal(plan, open);
    settle();
    expect(inView(plan)).toBe(true);
  });

  it("stays put when the person has just moved the camera", () => {
    const { build, settle, camera } = view(box(6, 3));
    settle({ ...still, zoom: -1 }, 0.1);
    const before = camera.position.clone();
    build.reveal(box(30, 8), open);
    settle(still, 0.5);
    expect(camera.position.distanceTo(before)).toBeLessThan(3);
  });
});
