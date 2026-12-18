import { createElement } from "react";
import { act, fireEvent, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clampCamera, screenToWorld, type Camera } from "@/lib/workspace/canvas";
import { applyWheel, pointInRegions, startCoast } from "@/app/canvas/components/canvas/canvas-input";
import { dotPlate } from "@/app/canvas/components/canvas/DotGrid";
import { createLiveCamera, useCamera } from "@/app/canvas/components/canvas/useCamera";
import { WorkspaceCanvas } from "@/app/canvas/components/canvas/WorkspaceCanvas";
import type { WorkspaceModel } from "@/lib/workspace/model";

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

describe("canvas input (DOM)", () => {
  const size = (el: HTMLElement, props: Record<string, number>) => Object.entries(props).forEach(([k, v]) => Object.defineProperty(el, k, { configurable: true, value: v }));
  let restore: Array<() => void> = [];
  beforeEach(() => {
    class RO { observe() {} disconnect() {} unobserve() {} }
    vi.stubGlobal("ResizeObserver", RO);
    for (const [key, value] of [["clientWidth", viewport.width], ["clientHeight", viewport.height]] as const) {
      const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, key);
      Object.defineProperty(HTMLElement.prototype, key, { configurable: true, get: () => value });
      restore.push(() => (original ? Object.defineProperty(HTMLElement.prototype, key, original) : delete (HTMLElement.prototype as unknown as Record<string, unknown>)[key]));
    }
    if (typeof PointerEvent === "undefined") {
      vi.stubGlobal("PointerEvent", class extends MouseEvent {
        pointerId: number; pointerType: string;
        constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; this.pointerType = init.pointerType ?? "mouse"; }
      });
    }
  });
  afterEach(() => { restore.forEach((fn) => fn()); restore = []; });

  function mount(inner?: (host: HTMLElement) => void) {
    const live = createLiveCamera(cam, viewport);
    const commit = vi.fn();
    const stop = vi.fn();
    const ui = render(createElement(WorkspaceCanvas, {
      camera: live, viewport, regions: [{ x: 4000, y: 2000, width: 3000, height: 2000 }], stacked: false, hand: false, commit, stop,
      onViewport: () => {}, onUserMove: () => {},
    }, createElement("div", { "data-testid": "win" })));
    const stage = ui.getByTestId("workspace-root");
    const win = ui.getByTestId("win");
    inner?.(win);
    return { live, commit, stop, stage, win, ui };
  }
  const wheel = (el: Element, init: WheelEventInit) => {
    const e = new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: 600, clientY: 400, ...init });
    el.dispatchEvent(e);
    return e;
  };

  it("a stacked layout (Split, Tile) drops the camera transform and keeps the same windows mounted", () => {
    const { live, win, ui, commit, stop } = mount();
    const layer = win.parentElement!;
    expect(layer.style.transform).toContain("scale(1)");
    ui.rerender(createElement(WorkspaceCanvas, {
      camera: live, viewport, regions: [], stacked: true, hand: false, commit, stop, onViewport: () => {}, onUserMove: () => {},
    }, createElement("div", { "data-testid": "win" })));
    expect(ui.getByTestId("win")).toBe(win);
    expect(win.parentElement!.style.transform).toBe("");
    ui.rerender(createElement(WorkspaceCanvas, {
      camera: live, viewport, regions: [], stacked: false, hand: false, commit, stop, onViewport: () => {}, onUserMove: () => {},
    }, createElement("div", { "data-testid": "win" })));
    expect(win.parentElement!.style.transform).toContain("scale(1)");
  });

  it("ctrl+wheel over a window that does not own it zooms the canvas and is prevented", () => {
    const { live, win } = mount();
    const e = wheel(win, { ctrlKey: true, deltaY: -100 });
    expect(e.defaultPrevented).toBe(true);
    expect(live.get().zoom).toBeGreaterThan(1);
  });
  it("leaves ctrl+wheel alone over data-owns-wheel=zoom", () => {
    const { live, win } = mount((host) => host.setAttribute("data-owns-wheel", "zoom"));
    const e = wheel(win, { ctrlKey: true, deltaY: -100 });
    expect(e.defaultPrevented).toBe(false);
    expect(live.get()).toEqual(cam);
  });
  it("does not pan from a scrollable already at its limit", () => {
    const { live, win } = mount((host) => {
      host.style.overflowY = "auto";
      size(host, { scrollHeight: 500, clientHeight: 100, scrollTop: 400 });
    });
    const e = wheel(win, { deltaY: 50 });
    expect(e.defaultPrevented).toBe(false);
    expect(live.get()).toEqual(cam);
  });
  it("commits when a click on the empty canvas only halted a glide", () => {
    const { commit, stop, stage } = mount();
    fireEvent(stage, new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1, clientX: 10, clientY: 10 }));
    fireEvent(stage, new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 1, clientX: 10, clientY: 10 }));
    expect(stop).toHaveBeenCalled();
    expect(commit).toHaveBeenCalledTimes(1);
  });
  it("commits a pending wheel when it unmounts", () => {
    const { commit, win, ui } = mount();
    wheel(win, { deltaY: 30 });
    expect(commit).not.toHaveBeenCalled();
    ui.unmount();
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("does not glide to a model camera while a gesture is in flight", () => {
    const model = { commitCamera: vi.fn() } as unknown as WorkspaceModel;
    const { result, rerender } = renderHook(({ resting }) => useCamera(model, resting, viewport), { initialProps: { resting: cam } });
    act(() => result.current.stop());
    queue = [];
    rerender({ resting: { ...cam, x: cam.x + 400 } });
    expect(queue.length).toBe(0);
    expect(result.current.camera.get()).toEqual(cam);
    // After the gesture commits, the model's camera glides again.
    act(() => result.current.commit(result.current.camera.get()));
    rerender({ resting: { ...cam, x: cam.x + 900 } });
    expect(queue.length).toBeGreaterThan(0);
  });
});
