"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import { animate, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { MOTION_SPRING } from "@/lib/motion";

export type RoomPage = 0 | 1;

export const SWIPE_START_PX = 24;
export const SWIPE_AXIS_RATIO = 1.5;
export const SWIPE_COMMIT_FRACTION = 0.2;
export const SWIPE_COMMIT_MAX_PX = 96;
export const SWIPE_FLICK_VELOCITY = 0.5; // px per ms
export const WHEEL_THRESHOLD = 40;
export const WHEEL_COOLDOWN_MS = 600;
export const PEOPLE_HASH = "#people";

export type GestureAxis = "pending" | "horizontal" | "vertical";

/** Which axis a drag belongs to. Horizontal needs 24px and 1.5x more x than y. */
export function classifyGesture(dx: number, dy: number): GestureAxis {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > SWIPE_START_PX && ax > SWIPE_AXIS_RATIO * ay) return "horizontal";
  if (ay > SWIPE_START_PX && ay >= ax / SWIPE_AXIS_RATIO) return "vertical";
  return "pending";
}

/** Page after a finished drag (dx < 0 moves right to page 1). */
export function resolveSwipePage(current: RoomPage, dx: number, width: number, velocityX = 0): RoomPage {
  const commit = Math.min(Math.max(width, 1) * SWIPE_COMMIT_FRACTION, SWIPE_COMMIT_MAX_PX);
  const flick = Math.abs(velocityX) >= SWIPE_FLICK_VELOCITY && Math.abs(dx) > SWIPE_START_PX;
  const goNext = dx < 0 && (Math.abs(dx) >= commit || (flick && velocityX < 0));
  const goPrev = dx > 0 && (Math.abs(dx) >= commit || (flick && velocityX > 0));
  if (current === 0 && goNext) return 1;
  if (current === 1 && goPrev) return 0;
  return current;
}

/** Trackpad horizontal wheel: returns the next page or null (below threshold / cooling down). */
export function decideWheelPage(
  current: RoomPage,
  deltaX: number,
  deltaY: number,
  now: number,
  lastChangeAt: number,
): RoomPage | null {
  if (Math.abs(deltaX) < WHEEL_THRESHOLD || Math.abs(deltaX) < Math.abs(deltaY) * SWIPE_AXIS_RATIO) return null;
  if (now - lastChangeAt < WHEEL_COOLDOWN_MS) return null;
  if (deltaX > 0 && current === 0) return 1;
  if (deltaX < 0 && current === 1) return 0;
  return null;
}

export function pageFromHash(hash: string): RoomPage {
  return hash === PEOPLE_HASH ? 1 : 0;
}

/** Offset (in pane widths) while dragging; rubber-bands past the ends. */
export function dragProgress(current: RoomPage, dx: number, width: number): number {
  const raw = current - dx / Math.max(width, 1);
  if (raw < 0) return raw * 0.25;
  if (raw > 1) return 1 + (raw - 1) * 0.25;
  return raw;
}

const NO_SWIPE_SELECTOR =
  "input, textarea, select, button, a, [role='slider'], [contenteditable='true'], [data-no-pager-swipe]";

function startsOnInteractive(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(NO_SWIPE_SELECTOR) !== null;
}

interface DragState {
  id: number;
  x: number;
  y: number;
  t: number;
  axis: GestureAxis;
  width: number;
  lastX: number;
  lastT: number;
  velocity: number;
}

export function useRoomPager() {
  const reduceMotion = useReducedMotion();
  const [page, setPageState] = useState<RoomPage>(0);
  const [visitedPeople, setVisitedPeople] = useState(false);
  const progress = useMotionValue(0);
  const trackTransform = useTransform(progress, (p) => `translate3d(${-p * 50}%,0,0)`);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const lastChangeRef = useRef(0);
  const pageRef = useRef<RoomPage>(0);

  const settle = useCallback(
    (to: RoomPage) => {
      if (reduceMotion) progress.set(to);
      else animate(progress, to, MOTION_SPRING.drawer);
    },
    [progress, reduceMotion],
  );

  const setPage = useCallback(
    (next: RoomPage) => {
      lastChangeRef.current = Date.now();
      pageRef.current = next;
      setPageState(next);
      if (next === 1) setVisitedPeople(true);
      settle(next);
      if (typeof window !== "undefined") {
        const url = `${window.location.pathname}${window.location.search}${next === 1 ? PEOPLE_HASH : ""}`;
        window.history.replaceState(window.history.state, "", url);
      }
    },
    [settle],
  );

  // Restore from the URL hash on mount and when it changes.
  useEffect(() => {
    const apply = () => {
      const next = pageFromHash(window.location.hash);
      if (next === pageRef.current) return;
      pageRef.current = next;
      setPageState(next);
      if (next === 1) setVisitedPeople(true);
      settle(next);
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, [settle]);

  // Keyboard ←/→ (ignored while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.getAttribute("role") === "slider")
      ) {
        return;
      }
      if (e.key === "ArrowRight" && pageRef.current === 0) setPage(1);
      else if (e.key === "ArrowLeft" && pageRef.current === 1) setPage(0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPage]);

  const endDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== e.pointerId) return;
      dragRef.current = null;
      if (drag.axis !== "horizontal") return;
      if (trackRef.current?.hasPointerCapture(e.pointerId)) trackRef.current.releasePointerCapture(e.pointerId);
      const dx = e.clientX - drag.x;
      const next = cancelled ? pageRef.current : resolveSwipePage(pageRef.current, dx, drag.width, drag.velocity);
      if (next !== pageRef.current) setPage(next);
      else settle(pageRef.current);
    },
    [setPage, settle],
  );

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (startsOnInteractive(e.target)) return;
    const width = trackRef.current ? trackRef.current.offsetWidth / 2 : 0;
    const now = performance.now();
    dragRef.current = {
      id: e.pointerId, x: e.clientX, y: e.clientY, t: now, axis: "pending",
      width, lastX: e.clientX, lastT: now, velocity: 0,
    };
  }, []);

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (drag.axis === "pending") {
        drag.axis = classifyGesture(dx, dy);
        if (drag.axis === "horizontal") trackRef.current?.setPointerCapture(e.pointerId);
      }
      if (drag.axis !== "horizontal") return;
      const now = performance.now();
      const dt = now - drag.lastT;
      if (dt > 0) drag.velocity = (e.clientX - drag.lastX) / dt;
      drag.lastX = e.clientX;
      drag.lastT = now;
      progress.set(dragProgress(pageRef.current, dx, drag.width));
    },
    [progress],
  );

  const onWheel = useCallback(
    (e: ReactWheelEvent<HTMLDivElement>) => {
      if (startsOnInteractive(e.target)) return;
      const next = decideWheelPage(pageRef.current, e.deltaX, e.deltaY, Date.now(), lastChangeRef.current);
      if (next !== null) setPage(next);
    },
    [setPage],
  );

  return {
    page,
    setPage,
    visitedPeople,
    trackRef,
    trackTransform,
    reduceMotion: Boolean(reduceMotion),
    trackHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => endDrag(e, false),
      onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>) => endDrag(e, true),
      onWheel,
    },
  };
}
