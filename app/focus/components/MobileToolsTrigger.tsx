"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Wrench } from "lucide-react";
import type { DockAnchor } from "./FocusToolsContext";
import styles from "./FocusToolsMobile.module.css";

const MOBILE_TOOLS_POS_KEY = "focus_mobile_tools_pos_v1";
const ICON_SIZE = 40;
const EDGE_MARGIN = 10;
const DRAG_THRESHOLD_PX = 6;

interface NormalizedPos {
  nx: number;
  ny: number;
}

interface MobileToolsTriggerProps {
  anchor: DockAnchor;
  toolCount: number;
  isSheetOpen: boolean;
  hasActiveSignal: boolean;
  onToggleSheet: () => void;
}

function readStoredPosition(): NormalizedPos | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MOBILE_TOOLS_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NormalizedPos>;
    if (
      typeof parsed?.nx === "number" &&
      typeof parsed?.ny === "number" &&
      Number.isFinite(parsed.nx) &&
      Number.isFinite(parsed.ny)
    ) {
      return {
        nx: Math.min(1, Math.max(0, parsed.nx)),
        ny: Math.min(1, Math.max(0, parsed.ny)),
      };
    }
  } catch {
    /* ignore malformed storage */
  }
  return null;
}

function writeStoredPosition(pos: NormalizedPos) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MOBILE_TOOLS_POS_KEY, JSON.stringify(pos));
  } catch {
    /* ignore quota errors */
  }
}

function computeSafeBounds() {
  const vw = typeof window !== "undefined" ? window.innerWidth : 390;
  const vh = typeof window !== "undefined" ? window.innerHeight : 844;

  let topInset = EDGE_MARGIN;
  let bottomInset = EDGE_MARGIN;

  if (typeof document !== "undefined") {
    const topBar = document.querySelector<HTMLElement>('[data-testid="mobile-top-bar"]');
    if (topBar) {
      const r = topBar.getBoundingClientRect();
      if (r.height > 0 && r.bottom > topInset) {
        topInset = r.bottom + 8;
      }
    }
    const bottomNav = document.querySelector<HTMLElement>('[data-testid="mobile-bottom-nav"]');
    if (bottomNav) {
      const r = bottomNav.getBoundingClientRect();
      if (r.height > 0) {
        bottomInset = Math.max(bottomInset, vh - r.top + 8);
      }
    } else if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      const rawNav = window
        .getComputedStyle(document.documentElement)
        .getPropertyValue("--mobile-bottom-nav-height");
      const parsed = parseFloat(rawNav);
      if (Number.isFinite(parsed) && parsed > 0) {
        bottomInset = Math.max(bottomInset, parsed + 8);
      }
    }
  }

  const minX = EDGE_MARGIN;
  const maxX = Math.max(minX, vw - ICON_SIZE - EDGE_MARGIN);
  const minY = topInset;
  const maxY = Math.max(minY, vh - ICON_SIZE - bottomInset);
  return { minX, maxX, minY, maxY };
}

function clampToSafe(x: number, y: number) {
  const { minX, maxX, minY, maxY } = computeSafeBounds();
  return {
    x: Math.min(maxX, Math.max(minX, x)),
    y: Math.min(maxY, Math.max(minY, y)),
  };
}

function toPixels(norm: NormalizedPos): { x: number; y: number } {
  const { minX, maxX, minY, maxY } = computeSafeBounds();
  return {
    x: Math.round(minX + norm.nx * (maxX - minX)),
    y: Math.round(minY + norm.ny * (maxY - minY)),
  };
}

function toNormalized(x: number, y: number): NormalizedPos {
  const { minX, maxX, minY, maxY } = computeSafeBounds();
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  return {
    nx: spanX > 1 ? Math.min(1, Math.max(0, Math.round(((x - minX) / spanX) * 10000) / 10000)) : 1,
    ny: spanY > 1 ? Math.min(1, Math.max(0, Math.round(((y - minY) / spanY) * 10000) / 10000)) : 1,
  };
}

/**
 * Compact, single-icon draggable trigger for Study Utilities on mobile viewports (< 768px).
 * Tapping opens the FocusToolsLauncher sheet; dragging lets the user place the icon anywhere
 * within the safe viewport bounds (persisted independently from desktop dock coordinates).
 */
export function MobileToolsTrigger({
  anchor,
  toolCount,
  isSheetOpen,
  hasActiveSignal,
  onToggleSheet,
}: MobileToolsTriggerProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [storedNorm, setStoredNorm] = useState<NormalizedPos | null>(() => readStoredPosition());
  const [dragPx, setDragPx] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [, setResizeTick] = useState(0);
  const suppressNextClickRef = useRef(false);

  // Re-evaluate safe pixel coordinates when viewport size or orientation changes.
  useEffect(() => {
    if (!storedNorm) return;
    const onResize = () => setResizeTick((t) => t + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [storedNorm]);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const el = btnRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = rect.left;
    const originY = rect.top;

    let moved = false;
    let latestPos: { x: number; y: number } | null = null;

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;

      if (!moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        moved = true;
        setIsDragging(true);
        if (typeof el.setPointerCapture === "function") {
          try {
            el.setPointerCapture(pointerId);
          } catch {
            /* ignore synthetic pointer capture errors */
          }
        }
      }

      latestPos = clampToSafe(originX + dx, originY + dy);
      setDragPx(latestPos);
    };

    const onPointerEnd = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);

      if (typeof el.hasPointerCapture === "function" && el.hasPointerCapture(pointerId)) {
        try {
          el.releasePointerCapture(pointerId);
        } catch {
          /* ignore */
        }
      }

      if (moved && latestPos) {
        suppressNextClickRef.current = true;
        const norm = toNormalized(latestPos.x, latestPos.y);
        setStoredNorm(norm);
        writeStoredPosition(norm);
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 80);
      }

      setDragPx(null);
      setIsDragging(false);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
  }, []);

  const handleClick = useCallback(() => {
    if (suppressNextClickRef.current || isDragging) return;
    onToggleSheet();
  }, [isDragging, onToggleSheet]);

  const resolvedPx = dragPx ?? (storedNorm ? toPixels(storedNorm) : null);
  const edgeAnchor = anchor.endsWith("left") ? "left" : anchor.endsWith("center") ? "center" : "right";

  return (
    <button
      ref={btnRef}
      type="button"
      className={styles.trigger}
      data-focus-tools-trigger=""
      data-timer-obstacle="tools-dock"
      data-no-pager-swipe=""
      data-anchor={resolvedPx ? undefined : edgeAnchor}
      data-positioned={resolvedPx ? "true" : undefined}
      data-dragging={isDragging ? "true" : undefined}
      data-busy={isSheetOpen || toolCount > 0 || undefined}
      style={
        resolvedPx
          ? {
              left: `${resolvedPx.x}px`,
              top: `${resolvedPx.y}px`,
              right: "auto",
              bottom: "auto",
            }
          : undefined
      }
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      aria-expanded={isSheetOpen}
      aria-haspopup="dialog"
      aria-label="Toggle Study Utilities Dock"
      title="Toggle Study Utilities Dock"
    >
      <Wrench size={16} strokeWidth={2} aria-hidden="true" />
      {toolCount > 0 && <span className={styles.triggerCount}>{toolCount}</span>}
      {hasActiveSignal && <span className={styles.triggerDot} aria-hidden="true" />}
    </button>
  );
}
