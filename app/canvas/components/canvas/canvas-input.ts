// Pure input maths and helpers for the Workspace canvas, ported from native's canvas-input(.web).ts. DOM-free where it can be,
// so the camera behaviour is testable without a browser.
import { clampCamera, clampZoom, screenToWorld, zoomAt, type Camera, type Point, type Rect, type Size } from "@/lib/workspace/canvas";
import type { LiveCamera } from "../shell-contracts";

export const LINE_HEIGHT = 16;
export const WHEEL_REST_MS = 140;
export const ZOOM_EXPONENT = 0.01;
export const COAST_THRESHOLD = 240; // px/s
export const COAST_DECAY = 0.996; // per ms
export const COAST_STOP = 0.05; // px/ms
export const PAN_SLOP = 3; // px before a drag becomes a pan

export interface WheelInput { dx: number; dy: number; mode: number; zoom: boolean; x: number; y: number }

/** The camera after one wheel event: ctrl/cmd (or a pinch) zooms about the cursor, otherwise it pans. */
export function applyWheel(camera: Camera, wheel: WheelInput, viewport: Size): Camera {
  const scale = wheel.mode === 1 ? LINE_HEIGHT : wheel.mode === 2 ? viewport.height : 1;
  if (wheel.zoom) return zoomAt(camera, camera.zoom * Math.exp(-wheel.dy * scale * ZOOM_EXPONENT), { x: wheel.x, y: wheel.y }, viewport);
  return clampCamera({ x: camera.x + (wheel.dx * scale) / camera.zoom, y: camera.y + (wheel.dy * scale) / camera.zoom, zoom: camera.zoom }, viewport);
}

/** Whether a screen point (relative to the canvas) falls inside one of the tool regions, which own pinch/zoom there. */
export function pointInRegions(point: Point, regions: readonly Rect[], camera: Camera, viewport: Size): boolean {
  if (!regions.length) return false;
  const w = screenToWorld(point, camera, viewport);
  return regions.some((r) => w.x >= r.x && w.y >= r.y && w.x <= r.x + r.width && w.y <= r.y + r.height);
}

/** Whether two touch points sit inside one tool region (that tool owns the pinch). */
export function pinchOwned(a: Point, b: Point, regions: readonly Rect[], camera: Camera, viewport: Size): boolean {
  const wa = screenToWorld(a, camera, viewport);
  const wb = screenToWorld(b, camera, viewport);
  return regions.some((r) => [wa, wb].every((w) => w.x >= r.x && w.y >= r.y && w.x <= r.x + r.width && w.y <= r.y + r.height));
}

function scrollsFurther(node: HTMLElement, dx: number, dy: number): boolean {
  const style = getComputedStyle(node);
  const scrollable = (value: string) => value === "auto" || value === "scroll" || value === "overlay";
  if (dy !== 0 && scrollable(style.overflowY) && node.scrollHeight > node.clientHeight) {
    if (dy < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true;
  }
  if (dx !== 0 && scrollable(style.overflowX) && node.scrollWidth > node.clientWidth) {
    if (dx < 0 ? node.scrollLeft > 0 : node.scrollLeft + node.clientWidth < node.scrollWidth - 1) return true;
  }
  return false;
}

/** Whether a tool under the pointer keeps this wheel event (data-owns-wheel markers, or a scrollable that can still scroll). */
export function toolTakes(target: EventTarget | null, stage: HTMLElement, zooming: boolean, dx: number, dy: number): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== stage) {
    const owns = node.dataset?.ownsWheel;
    if (owns === "all" || (owns === "zoom" && zooming) || (owns === "scroll" && !zooming)) return true;
    if (!zooming && scrollsFurther(node, dx, dy)) return true;
    node = node.parentElement;
  }
  return false;
}

export function motionAmount(): number {
  if (typeof window === "undefined") return 1;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return 0;
  const raw = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--aloft-motion-amount"));
  return Number.isFinite(raw) ? raw : 1;
}

export function glideDuration(): number {
  if (typeof window === "undefined") return 320;
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--aloft-duration-glide").trim();
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return 320;
  return raw.endsWith("ms") ? n : raw.endsWith("s") ? n * 1000 : n;
}

type Raf = (cb: (time: number) => void) => number;
type Caf = (id: number) => void;
const defaultRaf: Raf = (cb) => requestAnimationFrame(cb);
const defaultCaf: Caf = (id) => cancelAnimationFrame(id);

export interface Coast { cancel(): void }

/**
 * Lets the canvas glide on after a drag: velocity in screen px/ms (as the pointer moved), decaying 0.996 per ms, clamped to the
 * world. Commits exactly once, when it comes to rest or is cancelled.
 */
export function startCoast(options: { camera: LiveCamera; vx: number; vy: number; commit(camera: Camera): void; raf?: Raf; caf?: Caf }): Coast {
  const { camera, commit } = options;
  const raf = options.raf ?? defaultRaf;
  const caf = options.caf ?? defaultCaf;
  let vx = options.vx;
  let vy = options.vy;
  let last: number | null = null;
  let id = 0;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    caf(id);
    commit(camera.get());
  };
  const step = (time: number) => {
    if (done) return;
    if (last === null) last = time;
    const dt = Math.min(64, Math.max(0, time - last));
    last = time;
    const cam = camera.get();
    const next = clampCamera({ x: cam.x - (vx * dt) / cam.zoom, y: cam.y - (vy * dt) / cam.zoom, zoom: cam.zoom }, camera.viewport());
    if (dt > 0 && next.x === cam.x) vx = 0;
    if (dt > 0 && next.y === cam.y) vy = 0;
    const decay = Math.pow(COAST_DECAY, dt);
    vx *= decay;
    vy *= decay;
    camera.set(next);
    if (Math.hypot(vx, vy) < COAST_STOP) return finish();
    id = raf(step);
  };
  id = raf(step);
  return { cancel: finish };
}

export { clampZoom };
