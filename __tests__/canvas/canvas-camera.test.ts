import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clampCamera, screenToWorld, type Camera } from "@/lib/workspace/canvas";
import { applyWheel, pointInRegions, startCoast } from "@/app/canvas/components/canvas/canvas-input";
import { dotPlate } from "@/app/canvas/components/canvas/DotGrid";
import { createLiveCamera } from "@/app/canvas/components/canvas/useCamera";

const viewport = { width: 1200, height: 800 };
const cam: Camera = { x: 5000, y: 3000, zoom: 1 };

let queue: Array<(t: number) => void> = [];
beforeEach(() => {
  queue = [];
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => queue.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
});
afterEach(() => vi.unstubAllGlobals());
const frame = (t: number) => { const run = queue; queue = []; run.forEach((cb) => cb(t)); };

describe("LiveCamera", () => {
  it("batches many sets into one flush per frame with the latest camera", () => {
    const live = createLiveCamera(cam, viewport);
    const seen: Camera[] = [];
    live.subscribe((c) => seen.push(c));
    live.set({ ...cam, x: 1 });
    live.set({ ...cam, x: 2 });
    live.set({ ...cam, x: 3 });
    expect(live.get().x).toBe(3);
    expect(queue.length).toBe(1);
    frame(16);
    expect(seen).toEqual([{ ...cam, x: 3 }]);
  });
});

describe("wheel", () => {
  it("keeps the world point under the cursor fixed when zooming", () => {
    const focal = { x: 300, y: 200 };
    const before = screenToWorld(focal, cam, viewport);
    const next = applyWheel(cam, { dx: 0, dy: -100, mode: 0, zoom: true, x: focal.x, y: focal.y }, viewport);
    expect(next.zoom).toBeGreaterThan(1);
    const after = screenToWorld(focal, next, viewport);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });
  it("pans by delta over zoom", () => {
    const next = applyWheel({ ...cam, zoom: 2 }, { dx: 20, dy: 40, mode: 0, zoom: false, x: 0, y: 0 }, viewport);
    expect(next).toMatchObject({ x: 5010, y: 3020 });
  });
  it("leaves zoom to a tool whose region holds the point", () => {
    const regions = [{ x: 4900, y: 2900, width: 400, height: 300 }];
    expect(pointInRegions({ x: 600, y: 400 }, regions, cam, viewport)).toBe(true);
    expect(pointInRegions({ x: 10, y: 10 }, regions, cam, viewport)).toBe(false);
  });
});

describe("momentum", () => {
  it("decays, stays clamped and commits once", () => {
    const live = createLiveCamera(cam, viewport);
    const commit = vi.fn();
    startCoast({ camera: live, vx: -2, vy: 0, commit });
    let t = 0;
    let guard = 0;
    frame(t);
    while (queue.length && guard++ < 2000) frame((t += 16));
    expect(commit).toHaveBeenCalledTimes(1);
    const end = commit.mock.calls[0][0] as Camera;
    expect(end.x).toBeGreaterThan(cam.x);
    expect(end).toEqual(clampCamera(end, viewport));
  });
  it("cancel commits once", () => {
    const live = createLiveCamera(cam, viewport);
    const commit = vi.fn();
    const coast = startCoast({ camera: live, vx: 1, vy: 1, commit });
    coast.cancel();
    coast.cancel();
    expect(commit).toHaveBeenCalledTimes(1);
  });
});

describe("DotGrid", () => {
  it("sizes the tile from the zoom, doubling below 8px", () => {
    expect(dotPlate({ ...cam, zoom: 1 }, viewport).backgroundSize).toBe("28px 28px");
    expect(dotPlate({ ...cam, zoom: 0.25 }, viewport).backgroundSize).toBe("14px 14px");
    expect(dotPlate({ ...cam, zoom: 0.2 }, viewport).backgroundSize).toBe("11.2px 11.2px");
    expect(dotPlate(cam, viewport).width).toBe(1256);
  });
});
