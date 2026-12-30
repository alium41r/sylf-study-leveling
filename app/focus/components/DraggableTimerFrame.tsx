"use client";

// ============================================================================
// DraggableTimerFrame — Freeform, Non-Overlapping Timer Wrapper
// ============================================================================
// Wraps the timer dock in Solo Focus, Simple Mode, Study Room, and Focus Party
// Room so it can be dragged anywhere in the safe workspace without overlapping
// session bars, room headers, chat overlays, people panels, Sylvie, or tools.
// ============================================================================

import React, { memo, type ReactNode } from "react";
import { GripHorizontal, RotateCcw } from "lucide-react";
import type { FocusBackgroundViewport } from "@/lib/focus-background-types";
import type { TimerDragPoint, TimerDragSurface } from "@/lib/focus-timer-customization";
import { useDraggableTimer } from "../hooks/useDraggableTimer";

export interface TimerDragConfig {
  surface: TimerDragSurface;
  viewport: FocusBackgroundViewport;
  savedPosition: TimerDragPoint | null;
  onSavePosition: (point: TimerDragPoint | null) => void;
}

interface DraggableTimerFrameProps {
  drag?: TimerDragConfig;
  enabled?: boolean;
  className?: string;
  hasScenicBackdrop?: boolean;
  children: ReactNode;
}

export const DraggableTimerFrame = memo(function DraggableTimerFrame({
  drag,
  enabled = true,
  className = "",
  hasScenicBackdrop = true,
  children,
}: DraggableTimerFrameProps) {
  const active = Boolean(enabled && drag);
  const {
    containerRef,
    isDragging,
    isBlocked,
    hasCustomPosition,
    transformStyle,
    handlePointerDown,
    handleHandleKeyDown,
    resetPosition,
  } = useDraggableTimer({
    surface: drag?.surface ?? "solo",
    viewport: drag?.viewport ?? "desktop",
    enabled: active,
    savedPosition: drag?.savedPosition ?? null,
    onSavePosition: drag?.onSavePosition ?? (() => {}),
  });

  if (!active) {
    return <>{children}</>;
  }

  return (
    <div
      ref={containerRef}
      data-timer-draggable="true"
      data-timer-drag-surface={drag?.surface}
      data-timer-dragging={isDragging ? "true" : undefined}
      data-timer-blocked={isBlocked ? "true" : undefined}
      data-timer-moved={hasCustomPosition ? "true" : undefined}
      data-no-pager-swipe=""
      onPointerDown={handlePointerDown}
      style={transformStyle}
      className={`group/timer-drag relative inline-flex flex-col items-center max-w-full ${
        isDragging ? "cursor-grabbing z-30" : "cursor-grab"
      } ${className}`}
    >
      {/* Subtle top drag pill + reset action (visible on hover/focus/drag; always accessible on touch & Simple Mode) */}
      <div
        className={`flex items-center justify-center gap-1 mb-1 transition-opacity duration-150 ${
          isDragging || hasCustomPosition
            ? "opacity-90"
            : "opacity-35 sm:opacity-0 sm:group-hover/timer-drag:opacity-80 focus-within:opacity-100"
        }`}
      >
        <button
          type="button"
          data-timer-drag-handle="true"
          data-testid="timer-drag-handle"
          aria-label="Move timer. Drag or use arrow keys. Double-click or press 0 to reset position."
          title="Drag to move timer (double-click to reset)"
          onKeyDown={handleHandleKeyDown}
          onDoubleClick={resetPosition}
          className={`inline-flex items-center justify-center h-5 px-2.5 rounded-full border transition-colors cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${
            isBlocked
              ? "bg-amber-500/25 border-amber-400/60 text-amber-300"
              : hasScenicBackdrop
              ? "bg-black/35 border-white/15 text-white/75 hover:bg-black/50 hover:text-white"
              : "bg-[var(--surface-2)]/85 border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <GripHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        {hasCustomPosition && (
          <button
            type="button"
            data-testid="timer-reset-position-btn"
            aria-label="Reset timer position"
            title="Reset timer position"
            onClick={(e) => {
              e.stopPropagation();
              resetPosition();
            }}
            className={`inline-flex items-center justify-center w-5 h-5 rounded-full border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${
              hasScenicBackdrop
                ? "bg-black/35 border-white/15 text-white/75 hover:bg-black/55 hover:text-white"
                : "bg-[var(--surface-2)]/85 border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div
        className={`w-full flex justify-center rounded-2xl sm:rounded-3xl transition-shadow duration-150 ${
          isBlocked
            ? "ring-2 ring-amber-400/75"
            : isDragging
            ? "ring-2 ring-[var(--accent-primary)]/70 shadow-2xl"
            : ""
        }`}
      >
        {children}
      </div>
    </div>
  );
});
