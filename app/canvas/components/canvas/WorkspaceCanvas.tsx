"use client";
// The Workspace canvas: a stage, the dot grid, one world layer whose transform follows the live camera, and an overlay.
// Gestures write to the LiveCamera; subscribers write styles straight to the DOM, so nothing renders while moving.
import { useEffect, useLayoutEffect, useRef } from "react";
import { clampCamera, clampZoom, screenToWorld, type Camera, type Size } from "@/lib/workspace/canvas";
import type { LiveCamera, WorkspaceCanvasProps } from "../shell-contracts";
import { DotGrid } from "./DotGrid";
import {
  applyWheel, COAST_THRESHOLD, motionAmount, PAN_SLOP, pinchOwned, pointInRegions, startCoast, toolTakes, WHEEL_REST_MS, type Coast,
} from "./canvas-input";
import styles from "./WorkspaceCanvas.module.css";

/** The world layer's transform for a camera: screen = (world - camera) * zoom + viewport / 2. */
export function worldTransform(camera: Camera, viewport: Size): string {
  return `translate3d(${viewport.width / 2 - camera.x * camera.zoom}px, ${viewport.height / 2 - camera.y * camera.zoom}px, 0) scale(${camera.zoom})`;
}

type Sample = { t: number; x: number; y: number };
interface Pointer { x: number; y: number; type: string; inside: boolean }

export function WorkspaceCanvas(props: WorkspaceCanvasProps) {
  const { camera, stacked, hand, overlay, children, onViewport } = props;
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; });

  // Keep the viewport current, and tell the dots and world when it changes.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    let last = { width: -1, height: -1 };
    const measure = (width: number, height: number) => {
      if (width === last.width && height === last.height) return; // only a real resize is news
      last = { width, height };
      const size = { width, height };
      (camera as LiveCamera & { setViewport?(size: Size): void }).setViewport?.(size);
      onViewport(size);
      camera.set(camera.get());
    };
    measure(el.clientWidth, el.clientHeight);
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) measure(box.width, box.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [camera, onViewport]);

  // The world layer follows the camera by transform alone.
  useLayoutEffect(() => {
    const el = world.current;
    if (!el) return;
    // One element serves both layers, so the windows (and their tools) are never remounted by a layout switch. The camera's
    // transform is written outside React, so a stacked layout must clear it, or its screen-space panes ride the old camera.
    if (stacked) {
      el.style.transform = "";
      el.classList.remove(styles.moving);
      return;
    }
    let rest = 0;
    const apply = (cam: Camera, moving = true) => {
      const viewport = camera.viewport();
      if (viewport.width <= 0) return;
      el.style.transform = worldTransform(cam, viewport);
      if (!moving) return;
      el.classList.add(styles.moving);
      window.clearTimeout(rest);
      rest = window.setTimeout(() => el.classList.remove(styles.moving), 200);
    };
    apply(camera.get(), false);
    const off = camera.subscribe((cam) => apply(cam));
    return () => { off(); window.clearTimeout(rest); };
  }, [camera, stacked]);

  useEffect(() => {
    const el = stage.current;
    if (!el || stacked) return;
    const pointers = new Map<number, Pointer>();
    let pan: { id: number; sx: number; sy: number; cam: Camera; active: boolean; samples: Sample[] } | null = null;
    let pinch: { cam: Camera; dist: number; world: { x: number; y: number } } | null = null;
    let coast: Coast | null = null;
    let wheelTimer = 0;
    let wheelPending = false;
    let gesture: Camera | null = null;

    const local = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      return { x: cx - r.left - el.clientLeft, y: cy - r.top - el.clientTop };
    };
    const vp = () => camera.viewport();
    const settle = () => { coast?.cancel(); coast = null; };
    const halt = () => { settle(); latest.current.stop(); };
    const commit = () => { wheelPending = false; latest.current.commit(camera.get()); };
    const setClass = (name: string, on: boolean) => el.classList.toggle(name, on);

    const onWheel = (e: WheelEvent) => {
      const zoom = e.ctrlKey || e.metaKey;
      const p = local(e.clientX, e.clientY);
      const size = vp();
      const isCanvas = !(e.target instanceof HTMLElement) || e.target === el || !el.contains(e.target) || e.target === world.current;
      if (!isCanvas && !latest.current.hand && toolTakes(e.target, el, zoom, e.deltaX, e.deltaY)) return;
      e.preventDefault();
      halt();
      latest.current.onUserMove();
      camera.set(applyWheel(camera.get(), { dx: e.deltaX, dy: e.deltaY, mode: e.deltaMode, zoom, x: p.x, y: p.y }, size));
      window.clearTimeout(wheelTimer);
      wheelPending = true;
      wheelTimer = window.setTimeout(commit, WHEEL_REST_MS);
    };

    // Safari trackpad pinch.
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { clientX: number; clientY: number };
      if (pointInRegions(local(g.clientX, g.clientY), latest.current.regions, camera.get(), vp())) return;
      halt();
      gesture = camera.get();
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (!gesture) return;
      const g = e as Event & { clientX: number; clientY: number; scale: number };
      const p = local(g.clientX, g.clientY);
      const size = vp();
      const z = clampZoom(gesture.zoom * g.scale);
      const w = screenToWorld(p, gesture, size);
      latest.current.onUserMove();
      camera.set(clampCamera({ x: w.x - (p.x - size.width / 2) / z, y: w.y - (p.y - size.height / 2) / z, zoom: z }, size));
    };
    const onGestureEnd = (e: Event) => {
      e.preventDefault();
      if (gesture) { gesture = null; commit(); }
    };

    const endPan = (cancelled: boolean) => {
      const p = pan;
      pan = null;
      setClass(styles.panning, false);
      setClass(styles.dragging, false);
      if (!p) return;
      if (!p.active) return commit(); // a click that only halted a glide still has to settle the camera
      const s = p.samples;
      const now = performance.now();
      const first = s[0];
      const last = s[s.length - 1];
      let vx = 0;
      let vy = 0;
      if (!cancelled && first && last && last !== first && now - last.t < 80) {
        const dt = last.t - first.t;
        if (dt > 0) { vx = (last.x - first.x) / dt; vy = (last.y - first.y) / dt; }
      }
      if (!cancelled && motionAmount() > 0 && Math.hypot(vx, vy) * 1000 >= COAST_THRESHOLD) {
        coast = startCoast({ camera, vx, vy, commit: (c) => { coast = null; latest.current.commit(c); } });
      } else commit();
    };

    const beginPinch = () => {
      const [a, b] = [...pointers.values()].filter((p) => p.type === "touch" && !p.inside);
      if (!a || !b) return;
      const pa = local(a.x, a.y);
      const pb = local(b.x, b.y);
      const cam = camera.get();
      if (pinchOwned(pa, pb, latest.current.regions, cam, vp())) return;
      if (pan) { const was = pan.active; pan = null; if (was) commit(); }
      halt();
      const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
      pinch = { cam, dist: Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y)), world: screenToWorld(mid, cam, vp()) };
      setClass(styles.dragging, true);
    };
    const movePinch = () => {
      const [a, b] = [...pointers.values()].filter((p) => p.type === "touch" && !p.inside);
      if (!pinch || !a || !b) return;
      const pa = local(a.x, a.y);
      const pb = local(b.x, b.y);
      const size = vp();
      const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
      const z = clampZoom(pinch.cam.zoom * (Math.hypot(pa.x - pb.x, pa.y - pb.y) / pinch.dist));
      latest.current.onUserMove();
      camera.set(clampCamera({ x: pinch.world.x - (mid.x - size.width / 2) / z, y: pinch.world.y - (mid.y - size.height / 2) / z, zoom: z }, size));
    };

    const onDown = (e: PointerEvent) => {
      const t = e.target;
      const empty = t === el || t === world.current || !(t instanceof HTMLElement) || !el.contains(t);
      if (e.pointerType === "touch") {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: "touch", inside: !empty });
        if (pointers.size === 2) { beginPinch(); return; }
        if (pointers.size > 2 || pinch) return;
      }
      const wantsPan = e.button === 1 || (e.button === 0 && (empty || latest.current.hand));
      if (!wantsPan || pan) return;
      if (e.button === 1) e.preventDefault();
      if (latest.current.hand) e.stopPropagation();
      halt();
      pan = { id: e.pointerId, sx: e.clientX, sy: e.clientY, cam: camera.get(), active: false, samples: [{ t: performance.now(), x: e.clientX, y: e.clientY }] };
      try { el.setPointerCapture(e.pointerId); } catch { /* the pointer may already be gone */ }
    };
    const onMove = (e: PointerEvent) => {
      const known = pointers.get(e.pointerId);
      if (known) { known.x = e.clientX; known.y = e.clientY; if (pinch) return movePinch(); }
      if (!pan || pan.id !== e.pointerId) return;
      const dx = e.clientX - pan.sx;
      const dy = e.clientY - pan.sy;
      if (!pan.active) {
        if (Math.hypot(dx, dy) < PAN_SLOP) return;
        pan.active = true;
        setClass(styles.panning, true);
        setClass(styles.dragging, true);
      }
      latest.current.onUserMove();
      const t = performance.now();
      pan.samples.push({ t, x: e.clientX, y: e.clientY });
      while (pan.samples.length > 2 && t - pan.samples[0].t > 100) pan.samples.shift();
      camera.set(clampCamera({ x: pan.cam.x - dx / pan.cam.zoom, y: pan.cam.y - dy / pan.cam.zoom, zoom: pan.cam.zoom }, vp()));
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pinch) {
        if (pointers.size < 2) { pinch = null; setClass(styles.dragging, false); commit(); }
        return;
      }
      if (pan && pan.id === e.pointerId) {
        try { el.releasePointerCapture(e.pointerId); } catch { /* already released */ }
        endPan(e.type === "pointercancel");
      }
    };
    const onContext = (e: MouseEvent) => { if (pan?.active) e.preventDefault(); };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart, { passive: false });
    el.addEventListener("gesturechange", onGestureChange, { passive: false });
    el.addEventListener("gestureend", onGestureEnd, { passive: false });
    el.addEventListener("pointerdown", onDown, { capture: true });
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("contextmenu", onContext);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
      el.removeEventListener("gestureend", onGestureEnd);
      el.removeEventListener("pointerdown", onDown, { capture: true });
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("contextmenu", onContext);
      window.clearTimeout(wheelTimer);
      // Settle whatever was in flight so the model never keeps a stale camera.
      if (wheelPending || gesture || pinch || pan?.active) commit();
      coast?.cancel();
      el.classList.remove(styles.panning, styles.dragging);
    };
  }, [camera, stacked]);

  return (
    <div ref={stage} className={`${styles.stage}${hand && !stacked ? ` ${styles.hand}` : ""}`} role="group" aria-label="Canvas workspace" tabIndex={0} data-testid="workspace-root">
      {stacked ? null : <DotGrid camera={camera} />}
      <div ref={world} className={stacked ? styles.stacked : styles.world}>{children}</div>
      {overlay ? <div className={styles.overlay}>{overlay}</div> : null}
    </div>
  );
}
