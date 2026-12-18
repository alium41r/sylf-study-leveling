"use client";
// The live camera: web's stand-in for native's shared values. A plain object, no React state; set() batches to one rAF flush.
import { useEffect, useMemo, useRef } from "react";
import { clampCamera, type Camera, type Size } from "@/lib/workspace/canvas";
import type { WorkspaceModel } from "@/lib/workspace/model";
import type { CameraControls, LiveCamera } from "../shell-contracts";
import { glideDuration, motionAmount } from "./canvas-input";

export interface LiveCameraImpl extends LiveCamera {
  setViewport(size: Size): void;
}

export function createLiveCamera(initial: Camera, initialViewport: Size = { width: 0, height: 0 }): LiveCameraImpl {
  let current = initial;
  let size = initialViewport;
  let frame = 0;
  const listeners = new Set<(camera: Camera) => void>();
  const flush = () => {
    frame = 0;
    const camera = current;
    for (const listener of [...listeners]) listener(camera);
  };
  return {
    get: () => current,
    set(camera) {
      current = camera;
      if (!frame && listeners.size) frame = requestAnimationFrame(flush);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    viewport: () => size,
    setViewport(next) { size = next; },
  };
}

const GESTURE_IDLE_MS = 1500;
const close = (a: Camera, b: Camera) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.zoom - b.zoom) < 1e-3;

export function useCamera(model: WorkspaceModel, resting: Camera, viewport: Size | null): CameraControls {
  const live = useMemo(() => createLiveCamera(resting, viewport ?? { width: 0, height: 0 }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const modelRef = useRef(model);
  const animation = useRef(0);
  const gesturing = useRef(false);
  const idle = useRef(0);
  useEffect(() => { modelRef.current = model; }, [model]);
  useEffect(() => { if (viewport) live.setViewport(viewport); }, [live, viewport]);

  const controls = useMemo<CameraControls & { cancel(): void; arm(): void }>(() => {
    const cancel = () => {
      if (animation.current) cancelAnimationFrame(animation.current);
      animation.current = 0;
    };
    // A person's gesture owns the camera until it commits; if something stops the camera and never commits, it lets go once idle.
    const arm = () => {
      window.clearTimeout(idle.current);
      idle.current = window.setTimeout(() => { gesturing.current = false; }, GESTURE_IDLE_MS);
    };
    const stop = () => {
      cancel();
      gesturing.current = true;
      arm();
    };
    return {
      camera: live,
      stop,
      cancel,
      arm,
      commit(camera) {
        gesturing.current = false;
        window.clearTimeout(idle.current);
        const size = live.viewport();
        const next = size.width > 0 && size.height > 0 ? clampCamera(camera, size) : camera;
        live.set(next);
        modelRef.current.commitCamera(next);
      },
    };
  }, [live]);

  // Camera writes during a gesture keep it alive.
  useEffect(() => live.subscribe(() => { if (gesturing.current) controls.arm(); }), [live, controls]);
  useEffect(() => () => window.clearTimeout(idle.current), []);

  // The model moved the camera (fit, frame, reset, zoom): glide the live camera there. Our own commits arrive here too, and are
  // already where they point, so they are skipped.
  useEffect(() => {
    const from = live.get();
    if (close(from, resting) || gesturing.current) return; // a gesture in flight wins; its commit makes the model follow it
    controls.cancel();
    const duration = glideDuration();
    if (motionAmount() <= 0 || duration <= 0 || typeof requestAnimationFrame === "undefined") {
      live.set(resting);
      return;
    }
    let start: number | null = null;
    const step = (time: number) => {
      if (start === null) start = time;
      const t = Math.min(1, (time - start) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      if (t >= 1) {
        animation.current = 0;
        live.set(resting);
        return;
      }
      live.set({ x: from.x + (resting.x - from.x) * e, y: from.y + (resting.y - from.y) * e, zoom: from.zoom * Math.pow(resting.zoom / from.zoom, e) });
      animation.current = requestAnimationFrame(step);
    };
    animation.current = requestAnimationFrame(step);
    return controls.cancel;
  }, [live, controls, resting.x, resting.y, resting.zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  return controls;
}
