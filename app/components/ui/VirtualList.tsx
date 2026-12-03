"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

export interface VirtualListProps<T> {
  items: readonly T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  getKey: (item: T, index: number) => React.Key;
  /** Render all items normally without windowing when items.length <= threshold. */
  threshold?: number;
  /** Estimated height (px) per row for window calculation and off-screen spacers. */
  estimateItemHeight?: number;
  /** Vertical gap (px) between items. */
  gap?: number;
  /** Extra items rendered above and below the visible viewport. */
  overscan?: number;
  /** Optional external scroll container ref; when omitted, uses self-scroll unless windowScroll is true. */
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  /** Use window scroll (with getBoundingClientRect offset) when items live in normal page flow. */
  windowScroll?: boolean;
  /** Max height CSS value when VirtualList owns its own scroll container. */
  maxHeight?: number | string;
  /** Fallback viewport height (px) when measured container height is 0 (e.g. SSR/jsdom). */
  fallbackViewportHeight?: number;
  className?: string;
  role?: string;
  "aria-label"?: string;
  "data-testid"?: string;
}

interface WindowRange {
  start: number;
  end: number;
}

export function VirtualList<T>({
  items,
  renderItem,
  getKey,
  threshold = 40,
  estimateItemHeight = 96,
  gap = 12,
  overscan = 5,
  scrollContainerRef,
  windowScroll = false,
  maxHeight = 640,
  fallbackViewportHeight = 720,
  className = "",
  role,
  "aria-label": ariaLabel,
  "data-testid": dataTestId,
}: VirtualListProps<T>) {
  const isVirtualized = items.length > threshold;
  const listRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const rowStride = Math.max(1, estimateItemHeight + gap);

  const computeRange = useCallback((): WindowRange => {
    if (!isVirtualized) {
      return { start: 0, end: items.length };
    }

    const listEl = listRef.current;
    const extContainer = scrollContainerRef?.current;
    let scrollOffset = 0;
    let viewportHeight = fallbackViewportHeight;

    if (typeof window !== "undefined") {
      if (extContainer) {
        const containerScrolls = extContainer.scrollHeight > extContainer.clientHeight + 1;
        if (containerScrolls && extContainer.clientHeight > 0) {
          viewportHeight = extContainer.clientHeight;
          if (listEl) {
            const cRect = extContainer.getBoundingClientRect();
            const lRect = listEl.getBoundingClientRect();
            scrollOffset = Math.max(0, cRect.top - lRect.top);
          } else {
            scrollOffset = extContainer.scrollTop;
          }
        } else {
          viewportHeight = window.innerHeight > 0 ? window.innerHeight : fallbackViewportHeight;
          if (listEl) {
            scrollOffset = Math.max(0, -listEl.getBoundingClientRect().top);
          }
        }
      } else if (windowScroll) {
        viewportHeight = window.innerHeight > 0 ? window.innerHeight : fallbackViewportHeight;
        if (listEl) {
          scrollOffset = Math.max(0, -listEl.getBoundingClientRect().top);
        }
      } else if (listEl) {
        viewportHeight =
          listEl.clientHeight > 0 ? listEl.clientHeight : fallbackViewportHeight;
        scrollOffset = Math.max(0, listEl.scrollTop);
      }
    }

    const visibleCount = Math.max(1, Math.ceil(viewportHeight / rowStride));
    const start = Math.max(0, Math.floor(scrollOffset / rowStride) - overscan);
    const end = Math.min(items.length, start + visibleCount + overscan * 2);
    return { start, end };
  }, [
    isVirtualized,
    items.length,
    scrollContainerRef,
    windowScroll,
    fallbackViewportHeight,
    rowStride,
    overscan,
  ]);

  const initialEnd = Math.min(
    items.length,
    Math.max(1, Math.ceil(fallbackViewportHeight / rowStride)) + overscan * 2
  );
  const [range, setRange] = useState<WindowRange>(() => ({
    start: 0,
    end: isVirtualized ? initialEnd : items.length,
  }));

  useEffect(() => {
    if (!isVirtualized) return;

    const update = () => {
      const next = computeRange();
      setRange((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next
      );
    };

    const scheduleUpdate = () => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        update();
      });
    };

    update();

    const extEl = scrollContainerRef?.current;
    const listEl = listRef.current;
    const scrollTarget: HTMLElement | Window | null = extEl
      ? extEl
      : windowScroll
      ? window
      : listEl;

    if (scrollTarget) {
      scrollTarget.addEventListener("scroll", scheduleUpdate, { passive: true });
    }
    if (extEl) {
      window.addEventListener("scroll", scheduleUpdate, { passive: true });
    }
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      const observed = extEl || listEl;
      if (observed) {
        ro = new ResizeObserver(scheduleUpdate);
        ro.observe(observed);
      }
    }

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (scrollTarget) {
        scrollTarget.removeEventListener("scroll", scheduleUpdate);
      }
      if (extEl) {
        window.removeEventListener("scroll", scheduleUpdate);
      }
      window.removeEventListener("resize", scheduleUpdate);
      ro?.disconnect();
    };
  }, [isVirtualized, computeRange, scrollContainerRef, windowScroll]);

  if (!isVirtualized) {
    return (
      <div
        ref={listRef}
        className={className}
        role={role}
        aria-label={ariaLabel}
        data-testid={dataTestId}
      >
        {items.map((item, index) => (
          <React.Fragment key={getKey(item, index)}>
            {renderItem(item, index)}
          </React.Fragment>
        ))}
      </div>
    );
  }

  const safeStart = Math.min(range.start, items.length);
  const safeEnd = Math.min(Math.max(range.end, safeStart), items.length);
  const topSpacerPx = safeStart * rowStride;
  const bottomSpacerPx = Math.max(0, (items.length - safeEnd) * rowStride);
  const visibleSlice = items.slice(safeStart, safeEnd);
  const selfScroll = !scrollContainerRef && !windowScroll;

  return (
    <div
      ref={listRef}
      className={className}
      role={role}
      aria-label={ariaLabel}
      data-testid={dataTestId}
      data-virtualized="true"
      style={
        selfScroll
          ? {
              maxHeight: typeof maxHeight === "number" ? `${maxHeight}px` : maxHeight,
              overflowY: "auto",
              overflowAnchor: "none",
            }
          : { overflowAnchor: "none" }
      }
    >
      {topSpacerPx > 0 && (
        <div aria-hidden="true" style={{ height: `${topSpacerPx}px`, flexShrink: 0 }} />
      )}
      {visibleSlice.map((item, offset) => {
        const index = safeStart + offset;
        return (
          <React.Fragment key={getKey(item, index)}>
            {renderItem(item, index)}
          </React.Fragment>
        );
      })}
      {bottomSpacerPx > 0 && (
        <div aria-hidden="true" style={{ height: `${bottomSpacerPx}px`, flexShrink: 0 }} />
      )}
    </div>
  );
}
