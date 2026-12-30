"use client";

// ============================================================================
// useDraggableTimer — Freeform, Non-Overlapping Timer Container Drag Hook
// ============================================================================
// Lets the user drag the timer container anywhere inside its workspace
// (Solo Focus, Simple Mode, Study Room, Focus Party Room — desktop & mobile)
// while automatically gliding around every visible HUD / chrome obstacle
// (`[data-timer-obstacle]`) so overlapping never occurs.
// ============================================================================

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { FocusBackgroundViewport } from "@/lib/focus-background-types";
import type { TimerDragPoint, TimerDragSurface } from "@/lib/focus-timer-customization";
import {
  fromNormalizedPoint,
  makeRect,
  resolveNonOverlappingPosition,
  toNormalizedPoint,
  type DragPoint,
  type DragRect,
} from "@/lib/focus-timer-drag";

const DRAG_THRESHOLD_PX = 6;
const INTERACTIVE_SELECTOR =
  "button, a, input, select, textarea, [role='button'], [role='slider'], [contenteditable='true']";

export interface UseDraggableTimerOptions {
  surface: TimerDragSurface;
  viewport: FocusBackgroundViewport;
  enabled: boolean;
  savedPosition: TimerDragPoint | null;
  onSavePosition: (point: TimerDragPoint | null) => void;
}

export interface UseDraggableTimerReturn {
  containerRef: React.RefObject<HTMLDivElement | null>;
  isDragging: boolean;
  isBlocked: boolean;
  hasCustomPosition: boolean;
  transformStyle: CSSProperties;
  handlePointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  handleHandleKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
  resetPosition: () => void;
}

function getWorkspaceElement(dockEl: HTMLElement): HTMLElement {
  return (
    dockEl.closest<HTMLElement>("[data-focus-workspace], [data-focus-party-room]") ??
    document.documentElement
  );
}

function computeWorkspaceBounds(
  workspaceEl: HTMLElement,
  viewport: FocusBackgroundViewport
): DragRect {
  const rect = workspaceEl.getBoundingClientRect();
  const isMobile = viewport === "mobile";
  const edgePad = isMobile ? 8 : 12;

  let bottomNavPx = 0;
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    const raw = window.getComputedStyle(document.documentElement).getPropertyValue("--mobile-bottom-nav-height");
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0 && isMobile) {
      // Only reserve bottom nav if the workspace actually reaches the bottom of the viewport
      // and a mobile bottom nav is rendered on the page.
      const navEl = document.querySelector<HTMLElement>('[data-testid="mobile-bottom-nav"]');
      if (navEl) {
        const navRect = navEl.getBoundingClientRect();
        if (navRect.height > 0) {
          bottomNavPx = Math.max(0, rect.bottom - navRect.top);
        }
      }
    }
  }

  const left = rect.left + edgePad;
  const top = rect.top + edgePad;
  const right = Math.max(left + 40, rect.right - edgePad);
  const bottom = Math.max(top + 40, rect.bottom - edgePad - bottomNavPx);
  return makeRect(left, top, right - left, bottom - top);
}

function collectObstacleRects(workspaceEl: HTMLElement, dockEl: HTMLElement): DragRect[] {
  const rects: DragRect[] = [];
  const seen = new Set<Element>();

  const consider = (el: Element) => {
    if (seen.has(el)) return;
    seen.add(el);
    if (dockEl.contains(el) || el.contains(dockEl)) return;
    if (!(el instanceof HTMLElement)) return;
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      parseFloat(style.opacity || "1") < 0.05
    ) {
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    rects.push(makeRect(r.left, r.top, r.width, r.height));
  };

  workspaceEl.querySelectorAll("[data-timer-obstacle]").forEach(consider);
  // Global obstacles outside the workspace (e.g., MobileBottomNav, MobileTopBar)
  document
    .querySelectorAll('[data-timer-obstacle="mobile-bottom-nav"], [data-timer-obstacle="mobile-top-bar"]')
    .forEach(consider);

  return rects;
}

function measureEffectiveZoom(el: HTMLElement, currentRect: DOMRect): number {
  if (el.offsetWidth > 0 && currentRect.width > 0) {
    const ratio = currentRect.width / el.offsetWidth;
    if (Number.isFinite(ratio) && ratio > 0.25 && ratio < 4) {
      return ratio;
    }
  }
  return 1;
}

export function useDraggableTimer({
  surface,
  viewport,
  enabled,
  savedPosition,
  onSavePosition,
}: UseDraggableTimerOptions): UseDraggableTimerReturn {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState<DragPoint>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);

  const offsetRef = useRef<DragPoint>({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const lastValidRef = useRef<DragPoint | null>(null);
  const savedPositionRef = useRef<TimerDragPoint | null>(savedPosition);
  const viewportRef = useRef<FocusBackgroundViewport>(viewport);

  useEffect(() => {
    savedPositionRef.current = savedPosition;
  }, [savedPosition]);

  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);

  const applyOffset = useCallback((nextOffset: DragPoint, nextZoom: number) => {
    offsetRef.current = nextOffset;
    setOffset((prev) =>
      Math.abs(prev.x - nextOffset.x) < 0.5 && Math.abs(prev.y - nextOffset.y) < 0.5
        ? prev
        : nextOffset
    );
    setZoom((prev) => (Math.abs(prev - nextZoom) < 0.005 ? prev : nextZoom));
  }, []);

  // Reconcile the rendered transform whenever savedPosition, viewport, size, or obstacles change.
  const reconcilePosition = useCallback(() => {
    if (!enabled || isDraggingRef.current) return;
    const dockEl = containerRef.current;
    if (!dockEl) return;

    const targetNorm = savedPositionRef.current;
    if (!targetNorm) {
      lastValidRef.current = null;
      applyOffset({ x: 0, y: 0 }, 1);
      return;
    }

    const rect = dockEl.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;

    const workspaceEl = getWorkspaceElement(dockEl);
    const bounds = computeWorkspaceBounds(workspaceEl, viewportRef.current);
    const obstacles = collectObstacleRects(workspaceEl, dockEl);
    const timerSize = { width: rect.width, height: rect.height };
    const effectiveZoom = measureEffectiveZoom(dockEl, rect);

    const naturalLeft = rect.left - offsetRef.current.x;
    const naturalTop = rect.top - offsetRef.current.y;

    const desired = fromNormalizedPoint(targetNorm, timerSize, bounds);
    const resolved = resolveNonOverlappingPosition({
      desired,
      timerSize,
      bounds,
      obstacles,
      gap: viewportRef.current === "mobile" ? 8 : 10,
      fallback: lastValidRef.current,
    });

    lastValidRef.current = { x: resolved.x, y: resolved.y };
    applyOffset(
      {
        x: resolved.x - naturalLeft,
        y: resolved.y - naturalTop,
      },
      effectiveZoom
    );
  }, [enabled, applyOffset]);

  useLayoutEffect(() => {
    reconcilePosition();
  }, [reconcilePosition, savedPosition, viewport, surface]);

  // Observe layout/obstacle changes (Simple Mode toggle, chat open/close, Sylvie, resize).
  useEffect(() => {
    if (!enabled) return;
    const dockEl = containerRef.current;
    if (!dockEl) return;
    const workspaceEl = getWorkspaceElement(dockEl);

    let rafId: number | null = null;
    const schedule = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        reconcilePosition();
      });
    };

    window.addEventListener("resize", schedule);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(schedule);
      ro.observe(dockEl);
      ro.observe(workspaceEl);
      workspaceEl.querySelectorAll("[data-timer-obstacle]").forEach((el) => ro?.observe(el));
    }

    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined") {
      mo = new MutationObserver(() => {
        if (ro) {
          workspaceEl.querySelectorAll("[data-timer-obstacle]").forEach((el) => ro?.observe(el));
        }
        schedule();
      });
      mo.observe(workspaceEl, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-timer-obstacle", "data-room-chat", "data-sylvie-side", "data-hud-hidden", "style", "class"],
      });
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-simple"],
      });
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", schedule);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [enabled, reconcilePosition]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!enabled) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      const target = event.target as HTMLElement | null;
      const isExplicitHandle = Boolean(target?.closest("[data-timer-drag-handle='true']"));
      if (!isExplicitHandle && target?.closest(INTERACTIVE_SELECTOR)) {
        return;
      }

      const dockEl = containerRef.current;
      if (!dockEl) return;

      const startRect = dockEl.getBoundingClientRect();
      if (startRect.width < 2 || startRect.height < 2) return;

      const workspaceEl = getWorkspaceElement(dockEl);
      const effectiveZoom = measureEffectiveZoom(dockEl, startRect);
      const naturalLeft = startRect.left - offsetRef.current.x;
      const naturalTop = startRect.top - offsetRef.current.y;
      const startTopLeft = { x: startRect.left, y: startRect.top };
      const pointerId = event.pointerId;
      const startClientX = event.clientX;
      const startClientY = event.clientY;

      let moved = false;
      let latestResolved: DragPoint | null = null;
      let latestBounds = computeWorkspaceBounds(workspaceEl, viewportRef.current);
      const timerSize = { width: startRect.width, height: startRect.height };

      const onPointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        const dx = moveEvent.clientX - startClientX;
        const dy = moveEvent.clientY - startClientY;

        if (!moved) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          moved = true;
          isDraggingRef.current = true;
          setIsDragging(true);
          if (typeof dockEl.setPointerCapture === "function") {
            try {
              dockEl.setPointerCapture(pointerId);
            } catch {
              /* ignore pointer capture errors in synthetic events */
            }
          }
        }

        latestBounds = computeWorkspaceBounds(workspaceEl, viewportRef.current);
        const obstacles = collectObstacleRects(workspaceEl, dockEl);
        const desired = {
          x: startTopLeft.x + dx,
          y: startTopLeft.y + dy,
        };
        const resolved = resolveNonOverlappingPosition({
          desired,
          timerSize,
          bounds: latestBounds,
          obstacles,
          gap: viewportRef.current === "mobile" ? 8 : 10,
          fallback: latestResolved ?? startTopLeft,
        });

        latestResolved = { x: resolved.x, y: resolved.y };
        lastValidRef.current = latestResolved;
        setIsBlocked(resolved.blocked);
        applyOffset(
          {
            x: resolved.x - naturalLeft,
            y: resolved.y - naturalTop,
          },
          effectiveZoom
        );
      };

      const finish = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== pointerId) return;
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);

        if (typeof dockEl.hasPointerCapture === "function" && dockEl.hasPointerCapture(pointerId)) {
          try {
            dockEl.releasePointerCapture(pointerId);
          } catch {
            /* ignore */
          }
        }

        if (moved && latestResolved) {
          const normalized = toNormalizedPoint(latestResolved, timerSize, latestBounds);
          onSavePosition(normalized);
        }

        isDraggingRef.current = false;
        setIsDragging(false);
        setIsBlocked(false);
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
    },
    [enabled, applyOffset, onSavePosition]
  );

  const resetPosition = useCallback(() => {
    lastValidRef.current = null;
    applyOffset({ x: 0, y: 0 }, 1);
    onSavePosition(null);
  }, [applyOffset, onSavePosition]);

  const handleHandleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      if (!enabled) return;
      if (event.key === "0") {
        event.preventDefault();
        resetPosition();
        return;
      }
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();

      const dockEl = containerRef.current;
      if (!dockEl) return;
      const rect = dockEl.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;

      const workspaceEl = getWorkspaceElement(dockEl);
      const bounds = computeWorkspaceBounds(workspaceEl, viewportRef.current);
      const obstacles = collectObstacleRects(workspaceEl, dockEl);
      const timerSize = { width: rect.width, height: rect.height };
      const effectiveZoom = measureEffectiveZoom(dockEl, rect);
      const naturalLeft = rect.left - offsetRef.current.x;
      const naturalTop = rect.top - offsetRef.current.y;

      const step = event.shiftKey ? 48 : 24;
      const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
      const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;

      const resolved = resolveNonOverlappingPosition({
        desired: { x: rect.left + dx, y: rect.top + dy },
        timerSize,
        bounds,
        obstacles,
        gap: viewportRef.current === "mobile" ? 8 : 10,
        fallback: { x: rect.left, y: rect.top },
      });

      lastValidRef.current = { x: resolved.x, y: resolved.y };
      applyOffset(
        {
          x: resolved.x - naturalLeft,
          y: resolved.y - naturalTop,
        },
        effectiveZoom
      );
      onSavePosition(toNormalizedPoint(resolved, timerSize, bounds));
    },
    [enabled, applyOffset, onSavePosition, resetPosition]
  );

  const hasTransform = Math.abs(offset.x) >= 0.5 || Math.abs(offset.y) >= 0.5;
  const cssDx = offset.x / (zoom || 1);
  const cssDy = offset.y / (zoom || 1);

  const transformStyle: CSSProperties = {
    ...(hasTransform ? { transform: `translate3d(${cssDx}px, ${cssDy}px, 0)` } : {}),
    ...(enabled ? { touchAction: "none" } : {}),
    ...(isDragging ? { transition: "none" } : {}),
  };

  return {
    containerRef,
    isDragging,
    isBlocked,
    hasCustomPosition: Boolean(savedPosition),
    transformStyle,
    handlePointerDown,
    handleHandleKeyDown,
    resetPosition,
  };
}
