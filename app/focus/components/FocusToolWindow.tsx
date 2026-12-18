"use client";

import React, { useRef, useCallback, useEffect, useState, useMemo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useFocusTools, TOOL_CONFIG, ToolType, type DockEdge } from "./FocusToolsContext";
import { useToolWindowManager, ManagedToolWindow, SafeBounds } from "../hooks/useToolWindowManager";
import FocusEdgeToolStrip from "./FocusEdgeToolStrip";
import FocusToolSheet from "./FocusToolSheet";
import CalculatorTool from "./tools/CalculatorTool";
import AiAssistantTool from "./tools/AiAssistantTool";
import AudioMixerTool from "./tools/AudioMixerTool";
import ScratchpadTool from "./tools/ScratchpadTool";
import FormulasTool from "./tools/FormulasTool";
import ResourcesTool from "./tools/ResourcesTool";
import { ToolHeaderSlotContext } from "./ToolHeaderSlot";
import { useOptionalUser } from "@/app/components/AuthProvider";
import { SylvieIcon } from "@/app/components/icons";
import { FocusScalePopover, ScaleStepperRow, focusScaleStepButtonClass } from "./FocusScalePopover";
import {
  DEFAULT_SCALE,
  EDGE_PULL_THRESHOLD,
  TOOL_TEXT_SCALE_STEPS,
  clampScale,
  computePullOutPosition,
  computeResizedBox,
  detectDockEdge,
  loadToolWindowPreferences,
  saveToolWindowPreference,
  stepWindowBox,
  type ResizeArea,
  type ResizeEdge,
  type WindowBox,
  type WorkspaceBounds,
} from "@/lib/focus-tool-window-preference";
import {
  X,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  GripHorizontal,
  ALargeSmall,
  PanelLeft,
  PanelRight,
  PanelBottom,
  PanelRightClose,
  PanelTopClose,
  PanelTopOpen,
} from "lucide-react";

export { TOOL_CONFIG };

// ──────────────────────────────────────────────────────────────────
// Ephemeral drag runtime state — lives in refs, never in React state.
// Written at pointermove frequency, read by a single RAF callback.
// ──────────────────────────────────────────────────────────────────
interface DragRuntime {
  pointerId: number;
  startPointerX: number;
  startPointerY: number;
  startRectX: number;
  startRectY: number;
  latestX: number;
  latestY: number;
  isDragging: boolean;
  bounds: SafeBounds;
  workspace: WorkspaceBounds;
  snapEdge: DockEdge | null;
  rafId: number | null;
}

interface ResizeRuntime {
  pointerId: number;
  edge: ResizeEdge;
  startPointerX: number;
  startPointerY: number;
  start: WindowBox;
  latest: WindowBox;
  area: ResizeArea;
  rafId: number | null;
}

const RESIZE_HANDLES: { edge: ResizeEdge; className: string; cursor: string }[] = [
  { edge: "e", className: "top-3 bottom-4 -right-1 w-2.5", cursor: "ew-resize" },
  { edge: "w", className: "top-3 bottom-4 -left-1 w-2.5", cursor: "ew-resize" },
  { edge: "s", className: "left-4 right-4 -bottom-1 h-2.5", cursor: "ns-resize" },
  { edge: "se", className: "-right-1 -bottom-1 w-4 h-4", cursor: "nwse-resize" },
  { edge: "sw", className: "-left-1 -bottom-1 w-4 h-4", cursor: "nesw-resize" },
];

interface FloatingWindowItemProps {
  windowData: ManagedToolWindow;
  isMobile: boolean;
  displayedTools: NonNullable<ToolType>[];
  dockedTools: Partial<Record<NonNullable<ToolType>, DockEdge>>;
  activeTool: ToolType;
  isMultiToolMode: boolean;
  onFocus: (toolId: NonNullable<ToolType>) => void;
  onBringToFront: (toolId: NonNullable<ToolType>) => void;
  onClose: (toolId: NonNullable<ToolType>) => void;
  onToggleMinimized: (toolId: NonNullable<ToolType>) => void;
  onToggleMaximize: (toolId: NonNullable<ToolType>) => void;
  onOpenTool: (toolId: NonNullable<ToolType>) => void;
  onDragEnd: (toolId: NonNullable<ToolType>, x: number, y: number) => void;
  onDockToEdge: (toolId: NonNullable<ToolType>, edge: DockEdge) => void;
  onSnapEdgeChange: (edge: DockEdge | null) => void;
  getSafeBounds: (toolId: NonNullable<ToolType>, width: number, height: number) => SafeBounds;
  getWorkspaceRect: () => WorkspaceBounds;
  textScale: number;
  onTextScaleChange: (toolId: NonNullable<ToolType>, scale: number) => void;
  isHeaderCollapsed: boolean;
  onToggleHeaderCollapsed: (toolId: NonNullable<ToolType>) => void;
  onResizeEnd: (toolId: NonNullable<ToolType>, box: WindowBox) => void;
  onResetSize: (toolId: NonNullable<ToolType>) => void;
  getResizeArea: () => ResizeArea;
}

function FloatingWindowItem({
  windowData,
  isMobile,
  displayedTools,
  dockedTools,
  activeTool,
  isMultiToolMode,
  onFocus,
  onBringToFront,
  onClose,
  onToggleMinimized,
  onToggleMaximize,
  onOpenTool,
  onDragEnd,
  onDockToEdge,
  onSnapEdgeChange,
  getSafeBounds,
  getWorkspaceRect,
  textScale,
  onTextScaleChange,
  isHeaderCollapsed,
  onToggleHeaderCollapsed,
  onResizeEnd,
  onResetSize,
  getResizeArea,
}: FloatingWindowItemProps) {
  const { toolId, rect, isFocused, isMinimized, isMaximized, isDocked, hasCustomSize } = windowData;
  const canResize = !isMobile && !isMaximized && !isMinimized && !isDocked;
  const currentConfig = TOOL_CONFIG[toolId];
  const Icon = currentConfig?.icon || SylvieIcon;
  // The tool's own controls (Sylvie's new chat and history) live in this window's title bar; see ToolHeaderSlot.
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  // A tool with its own title-bar controls gives up the grip and the spelled-out title (its icon names it) to make room.
  const toolHasActions = toolId === "ai";
  const user = useOptionalUser();
  const switcherTools = (["calculator", "ai", "audio", "notes", "formulas", "resources"] as const).filter(
    (tId) => tId !== "resources" || user?.resources === "approved" || toolId === "resources"
  );

  const [isDockMenuOpen, setIsDockMenuOpen] = useState(false);
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const dockMenuRef = useRef<HTMLDivElement>(null);
  const quickMenuContainerRef = useRef<HTMLDivElement>(null);
  const lastStripPointerDownAtRef = useRef<number>(0);

  // Close dock popover & collapsed quick menu on outside pointerdown or Escape
  useEffect(() => {
    if (!isDockMenuOpen && !isQuickMenuOpen) return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (isDockMenuOpen && dockMenuRef.current && !dockMenuRef.current.contains(target)) {
        setIsDockMenuOpen(false);
      }
      if (
        isQuickMenuOpen &&
        quickMenuContainerRef.current &&
        !quickMenuContainerRef.current.contains(target)
      ) {
        setIsQuickMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isDockMenuOpen) {
          e.stopPropagation();
          setIsDockMenuOpen(false);
        }
        if (isQuickMenuOpen) {
          e.stopPropagation();
          setIsQuickMenuOpen(false);
        }
      }
    };
    document.addEventListener("pointerdown", handlePointerDownOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isDockMenuOpen, isQuickMenuOpen]);

  // (No effect needed: isQuickMenuOpen is closed directly in the toggle/show handlers)

  // ── Refs ──────────────────────────────────────────────────────
  // positionerRef: the outer <div> that owns translate3d(x,y,0).
  //   During drag, we write directly to its style.transform.
  //   At rest, React renders its transform from rect.x/rect.y.
  const positionerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragRuntime | null>(null);
  const resizeRef = useRef<ResizeRuntime | null>(null);

  const isTest = process.env.NODE_ENV === "test";
  const shouldReduceMotion = useReducedMotion();

  // ── Entrance/exit animation (opacity + scale ONLY) ───────────
  // Position is NOT animated by Framer Motion. The outer positioner div
  // handles translate3d imperatively during drag and via React style
  // at rest. Framer Motion only handles fade/scale entrance.
  const motionTransition =
    isTest || shouldReduceMotion
      ? { duration: 0 }
      : { duration: 0.18, ease: [0.2, 0, 0, 1] as const };

  // ── Sync positioner transform from React state ─────────────
  // Always writes the canonical rect position. During active drag,
  // the RAF loop will overwrite this on the next frame — writing
  // the same translate3d is idempotent and invisible to the user.
  // No guard needed since we don't use Framer Motion for positioning.
  useEffect(() => {
    if (!positionerRef.current) return;
    positionerRef.current.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
  }, [rect.x, rect.y]);

  // ── Pointer capture drag: high-performance, zero React rerenders ──

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isMaximized || isMobile) return;

    onFocus(toolId);
    onBringToFront(toolId);

    const bounds = getSafeBounds(toolId, rect.width, rect.height);
    const workspace = getWorkspaceRect();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch { /* ignore */ }

    // Read the current rendered position from the positioner element.
    // This is the authoritative starting position for the drag.
    let startX = rect.x;
    let startY = rect.y;
    if (positionerRef.current) {
      // Parse current transform to get the rendered position.
      // We avoid DOMMatrix here because jsdom doesn't support it.
      const cs = getComputedStyle(positionerRef.current);
      const transformVal = cs.transform;
      if (transformVal && transformVal !== "none") {
        // Handle both matrix() and translate3d() forms
        const matrixMatch = transformVal.match(/matrix\(([^)]+)\)/);
        if (matrixMatch) {
          const parts = matrixMatch[1].split(",").map(Number);
          if (parts.length >= 6) {
            startX = parts[4];
            startY = parts[5];
          }
        } else {
          const t3dMatch = transformVal.match(/translate3d\(([^,]+),\s*([^,]+)/);
          if (t3dMatch) {
            startX = parseFloat(t3dMatch[1]);
            startY = parseFloat(t3dMatch[2]);
          }
        }
      } else {
        // Fallback: read from inline style if getComputedStyle doesn't resolve transform
        const inlineTransform = positionerRef.current.style.transform;
        if (inlineTransform) {
          const t3dMatch = inlineTransform.match(/translate3d\(([^,]+)px,\s*([^,]+)px/);
          if (t3dMatch) {
            startX = parseFloat(t3dMatch[1]);
            startY = parseFloat(t3dMatch[2]);
          }
        }
      }
    }

    dragRef.current = {
      pointerId: e.pointerId,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      startRectX: startX,
      startRectY: startY,
      latestX: startX,
      latestY: startY,
      isDragging: false,
      bounds,
      workspace,
      snapEdge: null,
      rafId: null,
    };
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startPointerX;
    const dy = e.clientY - drag.startPointerY;

    if (!drag.isDragging) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.isDragging = true;

      // Apply will-change for GPU compositing during drag
      if (positionerRef.current) {
        positionerRef.current.style.willChange = "transform";
      }
    }

    const rawX = drag.startRectX + dx;
    const rawY = drag.startRectY + dy;
    const clampedX = Math.round(Math.max(drag.bounds.minX, Math.min(drag.bounds.maxX, rawX)));
    const clampedY = Math.round(Math.max(drag.bounds.minY, Math.min(drag.bounds.maxY, rawY)));

    drag.latestX = clampedX;
    drag.latestY = clampedY;

    const snapEdge = detectDockEdge(e.clientX, e.clientY, drag.workspace);
    if (snapEdge !== drag.snapEdge) {
      drag.snapEdge = snapEdge;
      onSnapEdgeChange(snapEdge);
    }

    // Schedule at most ONE RAF — the RAF reads latest coordinates
    if (drag.rafId === null) {
      drag.rafId = requestAnimationFrame(() => {
        const d = dragRef.current;
        if (!d || !positionerRef.current) return;
        d.rafId = null;
        positionerRef.current.style.transform = `translate3d(${d.latestX}px, ${d.latestY}px, 0)`;
      });
    }
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    // Cancel any pending RAF
    if (drag.rafId !== null) {
      cancelAnimationFrame(drag.rafId);
    }

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch { /* ignore */ }

    onSnapEdgeChange(null);

    if (drag.isDragging) {
      if (drag.snapEdge) {
        if (positionerRef.current) {
          positionerRef.current.style.willChange = "";
        }
        onDockToEdge(toolId, drag.snapEdge);
      } else {
        const finalX = drag.latestX;
        const finalY = drag.latestY;

        // Apply the final visual position immediately to prevent any flicker
        if (positionerRef.current) {
          positionerRef.current.style.transform = `translate3d(${finalX}px, ${finalY}px, 0)`;
          positionerRef.current.style.willChange = "";
        }

        // Commit to React state — this causes a render where rect.x/rect.y
        // equal finalX/finalY. The useEffect writes the same transform value,
        // which is idempotent and invisible.
        onDragEnd(toolId, finalX, finalY);
      }
    }

    dragRef.current = null;
  };

  // Handle lostpointercapture as a safety net
  const handleLostPointerCapture = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.rafId !== null) {
      cancelAnimationFrame(drag.rafId);
    }

    onSnapEdgeChange(null);

    if (drag.isDragging) {
      if (drag.snapEdge) {
        if (positionerRef.current) {
          positionerRef.current.style.willChange = "";
        }
        onDockToEdge(toolId, drag.snapEdge);
      } else {
        const finalX = drag.latestX;
        const finalY = drag.latestY;

        if (positionerRef.current) {
          positionerRef.current.style.transform = `translate3d(${finalX}px, ${finalY}px, 0)`;
          positionerRef.current.style.willChange = "";
        }

        onDragEnd(toolId, finalX, finalY);
      }
    }

    dragRef.current = null;
  }, [toolId, onDragEnd, onDockToEdge, onSnapEdgeChange]);

  // ── Edge / corner resize: same pattern as drag (refs + one RAF) ──

  // At rest the committed rect is the rendered position and width; height is
  // measured because the calculator sizes to its content until resized.
  const readRenderedBox = (): WindowBox => {
    const measured = positionerRef.current?.getBoundingClientRect().height ?? 0;
    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: Math.round(measured) || rect.height,
    };
  };

  const handleResizePointerDown = (edge: ResizeEdge) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !canResize) return;
    e.stopPropagation();
    e.preventDefault();
    onFocus(toolId);
    onBringToFront(toolId);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch { /* ignore */ }
    const start = readRenderedBox();
    resizeRef.current = {
      pointerId: e.pointerId,
      edge,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      start,
      latest: start,
      area: getResizeArea(),
      rafId: null,
    };
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== e.pointerId) return;
    resize.latest = computeResizedBox(
      resize.start,
      resize.edge,
      e.clientX - resize.startPointerX,
      e.clientY - resize.startPointerY,
      resize.area
    );
    if (resize.rafId === null) {
      resize.rafId = requestAnimationFrame(() => {
        const r = resizeRef.current;
        const el = positionerRef.current;
        if (!r || !el) return;
        r.rafId = null;
        el.style.transform = `translate3d(${r.latest.x}px, ${r.latest.y}px, 0)`;
        el.style.width = `${r.latest.width}px`;
        el.style.height = `${r.latest.height}px`;
      });
    }
  };

  const finishResize = (e?: React.PointerEvent<HTMLDivElement>) => {
    const resize = resizeRef.current;
    if (!resize || (e && resize.pointerId !== e.pointerId)) return;
    if (resize.rafId !== null) cancelAnimationFrame(resize.rafId);
    if (e) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch { /* ignore */ }
    }
    resizeRef.current = null;
    const { latest, start } = resize;
    if (
      latest.width !== start.width ||
      latest.height !== start.height ||
      latest.x !== start.x
    ) {
      onResizeEnd(toolId, latest);
    }
  };

  const handleStepSize = (direction: 1 | -1) => {
    onResizeEnd(toolId, stepWindowBox(readRenderedBox(), direction, getResizeArea()));
  };

  // ── Render ────────────────────────────────────────────────────
  //
  // Architecture:
  //
  //   <div ref={positionerRef}>              ← owns translate3d(x,y,0)
  //     <motion.div>                          ← owns opacity + scale (entrance/exit only)
  //       <header (drag handle)>
  //       <content>
  //     </motion.div>
  //   </div>
  //
  // This separation ensures drag never fights entrance animations.

  return (
    <div
      ref={positionerRef}
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
        width: `${rect.width}px`,
        height: isMinimized
          ? "48px"
          : toolId === "calculator" && !hasCustomSize && !isMaximized
          ? "auto"
          : `${rect.height}px`,
        maxHeight: isMaximized ? "100dvh" : isMobile ? "100dvh" : "calc(100vh - 80px)",
        zIndex: rect.zIndex,
        paddingTop: isMobile && isMaximized ? "env(safe-area-inset-top, 0px)" : undefined,
        paddingBottom: isMobile && isMaximized ? "env(safe-area-inset-bottom, 0px)" : undefined,
        pointerEvents: "auto",
        display: isMinimized || isDocked ? "none" : "flex",
      }}
      onPointerDown={() => {
        onFocus(toolId);
        onBringToFront(toolId);
      }}
      role="dialog"
      aria-label={currentConfig.title}
    >
      <motion.div
        initial={isTest ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={
          isTest
            ? undefined
            : {
                opacity: 0,
                scale: 0.96,
                transition: { duration: 0.16, ease: "easeOut" },
              }
        }
        transition={motionTransition}
        className={`relative flex flex-col overflow-hidden select-text w-full h-full ${
          isMaximized
            ? "rounded-none border-0 ring-0 shadow-none bg-bg-abyss"
            : `rounded-t-2xl md:rounded-2xl border bg-bg-abyss/95 backdrop-blur-2xl ${
                isFocused
                  ? "border-accent-primary ring-1 ring-accent-primary/40 shadow-[0_16px_48px_rgba(0,0,0,0.55)]"
                  : "border-border-subtle opacity-95 hover:opacity-100 shadow-[0_8px_24px_rgba(0,0,0,0.3)]"
              }`
        }`}
        style={{ display: "flex", flexDirection: "column" }}
      >
        {/* Mobile Multi-Tool Tab Bar (visible on small screens when > 1 tool open and header not collapsed) */}
        {isMobile && !isHeaderCollapsed && displayedTools.length > 1 && (
          <div
            className="flex items-center gap-1.5 p-2 bg-bg-abyss/95 border-b border-border-subtle overflow-x-auto select-none"
            style={{ pointerEvents: "auto" }}
          >
            {displayedTools.map((tId) => {
              const cfg = TOOL_CONFIG[tId];
              const TabIcon = cfg.icon;
              const isSelected = activeTool === tId;
              return (
                <div
                  key={tId}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-semibold uppercase font-sans tracking-wider shrink-0 transition-all ${
                    isSelected
                      ? "bg-accent-primary text-white border-accent-primary/60 shadow-md"
                      : "bg-bg-panel/70 text-text-muted border-border-subtle"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onFocus(tId);
                      onBringToFront(tId);
                    }}
                    className="flex items-center gap-1.5 cursor-pointer"
                  >
                    <TabIcon className="w-3 h-3" />
                    <span>{tId}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onClose(tId)}
                    className="p-0.5 hover:text-red-400 cursor-pointer ml-1"
                    title={`Close ${cfg.title} Tab`}
                    aria-label={`Close ${cfg.title} Tab`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Header Bar — Acts as the Dedicated Grab & Drag Handle.
            Kept mounted (hidden via CSS when collapsed) so ToolHeaderSlot stays alive. */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerUp}
          onLostPointerCapture={handleLostPointerCapture}
          onDoubleClick={() => onToggleMaximize(toolId)}
          style={{ touchAction: "none" }}
          className={`${
            isHeaderCollapsed ? "hidden" : "flex"
          } items-center justify-between px-3.5 py-2.5 bg-bg-panel/85 border-b border-border-subtle select-none gap-2 cursor-grab active:cursor-grabbing group`}
          title="Drag to reposition window"
          aria-label={`Drag ${currentConfig.title} window`}
        >
          {/* Left: Drag Grip + Icon + Title (the title gives way first in a narrow window) */}
          <div className="flex items-center gap-2 min-w-[28px] shrink-[4]">
            <GripHorizontal className={`w-3.5 h-3.5 opacity-40 group-hover:opacity-80 transition-opacity shrink-0 hidden ${toolHasActions ? "" : "sm:block"}`} />
            <div
              className={`p-1.5 rounded-lg bg-bg-abyss border border-border-subtle shrink-0 ${currentConfig.color}`}
            >
              <Icon className="w-3.5 h-3.5" />
            </div>
            <span
              className={`text-xs font-bold tracking-widest uppercase text-accent-text-light truncate ${toolHasActions ? "sr-only" : ""}`}
              style={{ fontFamily: "var(--aloft-font-interface)" }}
            >
              {currentConfig.title}
            </span>
          </div>

          {/* Right: Tool Switcher & Window Controls */}
          <div
            className="flex items-center gap-1.5 min-w-0 text-text-muted"
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {/* The tool's own controls, when it has any */}
            <div ref={setHeaderSlot} className="flex items-center gap-0.5 shrink-0 empty:hidden" data-testid={`tool-header-slot-${toolId}`} />

            {/* Quick Switch / Open Icons: scrolls sideways when the window is too narrow for every icon */}
            <div className="flex items-center gap-0.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden bg-bg-abyss/90 border border-border-subtle/80 p-0.5 rounded-lg">
              {switcherTools.map((tId) => {
                const cfg = TOOL_CONFIG[tId];
                const ToolIcon = cfg.icon;
                const isCurrentWindow = toolId === tId;
                const isOpenElsewhere = displayedTools.includes(tId) && !isCurrentWindow;

                return (
                  <button
                    key={tId}
                    type="button"
                    onClick={() => {
                      if (isCurrentWindow) return;
                      if (isMultiToolMode && isOpenElsewhere) {
                        onFocus(tId);
                        onBringToFront(tId);
                      } else {
                        onOpenTool(tId);
                      }
                    }}
                    className={`relative p-1.5 rounded-md transition-all cursor-pointer ${
                      isCurrentWindow
                        ? "bg-accent-primary text-white shadow-sm"
                        : isOpenElsewhere
                        ? "text-accent-text-light bg-accent-primary/15 border border-accent-primary/40"
                        : "text-text-muted hover:text-text-primary hover:bg-bg-panel"
                    }`}
                    title={
                      isCurrentWindow
                        ? `${cfg.title} (Active)`
                        : isOpenElsewhere
                        ? `Switch to ${cfg.title} (Open)`
                        : `Open ${cfg.title}`
                    }
                    aria-label={`Open or switch to ${cfg.title}`}
                  >
                    <ToolIcon className="w-3.5 h-3.5" />
                    {isOpenElsewhere && (
                      <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-accent-primary" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* View settings: content text size + keyboard window sizing */}
            <FocusScalePopover
              label={`${currentConfig.title} view settings`}
              triggerClassName={`p-1.5 rounded-lg transition-colors cursor-pointer ml-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary ${
                textScale !== DEFAULT_SCALE
                  ? "text-accent-text-light bg-accent-primary/15"
                  : "hover:bg-bg-abyss hover:text-text-primary"
              }`}
              triggerContent={<ALargeSmall className="w-3.5 h-3.5" aria-hidden="true" />}
              testId={`tool-view-${toolId}`}
            >
              <ScaleStepperRow
                label="Text size"
                value={textScale}
                steps={TOOL_TEXT_SCALE_STEPS}
                onChange={(value) => onTextScaleChange(toolId, value)}
                decreaseLabel="Smaller text"
                increaseLabel="Larger text"
                testId={`tool-text-${toolId}`}
              />
              {!isMobile && (
                <div className="flex flex-col gap-1.5" role="group" aria-label="Window size">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                    Window size
                  </span>
                  {isMaximized ? (
                    <span className="text-xs text-text-muted">Restore the window to resize it.</span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        className={focusScaleStepButtonClass}
                        onClick={() => handleStepSize(-1)}
                        aria-label="Smaller window"
                        title="Smaller window"
                      >
                        <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={focusScaleStepButtonClass}
                        onClick={() => handleStepSize(1)}
                        aria-label="Larger window"
                        title="Larger window"
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="h-8 flex-1 rounded-lg border border-border-subtle bg-bg-panel/60 text-xs font-semibold text-text-primary transition-colors hover:border-accent-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary disabled:cursor-default disabled:opacity-40"
                        onClick={() => onResetSize(toolId)}
                        disabled={!hasCustomSize}
                        data-testid={`tool-size-reset-${toolId}`}
                      >
                        Reset size
                      </button>
                    </div>
                  )}
                  {!isMaximized && (
                    <span className="text-[11px] leading-snug text-text-muted">
                      Or drag the window edges.
                    </span>
                  )}
                </div>
              )}
            </FocusScalePopover>

            {/* Dock-to-Side Picker */}
            <div ref={dockMenuRef} className="relative max-md:hidden">
              <button
                type="button"
                data-testid={`tool-dock-menu-${toolId}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsDockMenuOpen((v) => !v);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isDockMenuOpen
                    ? "bg-accent-primary/20 text-accent-text-light"
                    : "hover:bg-bg-abyss hover:text-text-primary"
                }`}
                title="Dock tool to side"
                aria-label={`Dock ${currentConfig.title} to side`}
                aria-expanded={isDockMenuOpen}
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
              {isDockMenuOpen && (
                <div
                  data-testid={`tool-dock-popover-${toolId}`}
                  role="menu"
                  aria-label="Dock side options"
                  className="absolute right-0 top-full mt-1.5 z-40 flex items-center gap-1 p-1 rounded-xl border border-border-subtle bg-bg-abyss/95 backdrop-blur-2xl shadow-2xl"
                >
                  {(
                    [
                      { edge: "left" as const, label: "Left", DockIcon: PanelLeft },
                      { edge: "bottom" as const, label: "Bottom", DockIcon: PanelBottom },
                      { edge: "right" as const, label: "Right", DockIcon: PanelRight },
                    ] as const
                  ).map(({ edge, label, DockIcon }) => (
                    <button
                      key={edge}
                      type="button"
                      data-testid={`tool-dock-${toolId}-${edge}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsDockMenuOpen(false);
                        onDockToEdge(toolId, edge);
                      }}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-text-muted hover:text-text-primary hover:bg-bg-panel transition-colors cursor-pointer whitespace-nowrap"
                      title={`Dock to ${label} edge`}
                      aria-label={`Dock ${currentConfig.title} to ${edge}`}
                    >
                      <DockIcon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Hide Top Toolbar Button */}
            <button
              type="button"
              data-testid={`tool-hide-header-${toolId}`}
              onClick={(e) => {
                e.stopPropagation();
                setIsDockMenuOpen(false);
                setIsQuickMenuOpen(false);
                onToggleHeaderCollapsed(toolId);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="p-1.5 rounded-lg hover:bg-bg-abyss hover:text-text-primary transition-colors cursor-pointer max-md:hidden"
              title="Hide top toolbar"
              aria-label={`Hide ${currentConfig.title} toolbar`}
            >
              <PanelTopClose className="w-3.5 h-3.5" />
            </button>

            {/* Minimize Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleMinimized(toolId);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="p-1.5 rounded-lg hover:bg-bg-abyss hover:text-text-primary transition-colors cursor-pointer max-md:hidden"
              title={isMinimized ? "Restore Window" : "Minimize Window"}
              aria-label={isMinimized ? `Restore ${currentConfig.title}` : `Minimize ${currentConfig.title}`}
            >
              {isMinimized ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {/* Fullscreen / Maximize Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleMaximize(toolId);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className={`p-1.5 max-md:p-3 rounded-lg transition-colors cursor-pointer ${
                isMaximized
                  ? "bg-accent-primary/20 text-accent-text-light"
                  : "hover:bg-bg-abyss hover:text-text-primary"
              }`}
              title={isMaximized ? "Exit Fullscreen (Container mode)" : "Fullscreen"}
              aria-label={isMaximized ? `Restore ${currentConfig.title} Size` : `Maximize ${currentConfig.title}`}
            >
              {isMaximized ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose(toolId);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="p-1.5 max-md:p-3 rounded-lg hover:bg-red-500/20 hover:text-red-400 transition-colors cursor-pointer"
              title={`Close ${currentConfig.title} Window`}
              aria-label={`Close ${currentConfig.title} Window`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Collapsed Topmost Header: Tiny Short Horizontal Strip + Quick Reveal Menu */}
        {isHeaderCollapsed && !isMinimized && (
          <div
            ref={quickMenuContainerRef}
            className="absolute top-0 inset-x-0 z-30 flex flex-col items-center pointer-events-none"
          >
            <button
              type="button"
              data-testid={`tool-collapsed-strip-${toolId}`}
              aria-label={`Show tool options for ${currentConfig.title}`}
              aria-expanded={isQuickMenuOpen}
              title="Click for tools & bar · Drag to move"
              style={{ touchAction: "none" }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                lastStripPointerDownAtRef.current = Date.now();
                if (!isMaximized && !isMobile) {
                  handleHeaderPointerDown(e as unknown as React.PointerEvent<HTMLDivElement>);
                }
              }}
              onPointerMove={(e) => {
                if (!isMaximized && !isMobile) {
                  handleHeaderPointerMove(e as unknown as React.PointerEvent<HTMLDivElement>);
                }
              }}
              onPointerUp={(e) => {
                const wasDragging = dragRef.current?.isDragging ?? false;
                if (!isMaximized && !isMobile) {
                  handleHeaderPointerUp(e as unknown as React.PointerEvent<HTMLDivElement>);
                }
                if (!wasDragging) {
                  setIsQuickMenuOpen((prev) => !prev);
                }
              }}
              onPointerCancel={(e) => {
                if (!isMaximized && !isMobile) {
                  handleHeaderPointerUp(e as unknown as React.PointerEvent<HTMLDivElement>);
                }
              }}
              onLostPointerCapture={handleLostPointerCapture}
              onClick={(e) => {
                if (e.detail > 0 && Date.now() - lastStripPointerDownAtRef.current < 400) {
                  return;
                }
                setIsQuickMenuOpen((prev) => !prev);
              }}
              className="pointer-events-auto group flex items-center justify-center px-5 py-1.5 cursor-pointer select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary"
            >
              <span className="block w-14 h-1.5 rounded-full bg-text-muted/50 group-hover:bg-accent-primary group-hover:w-20 transition-all shadow-sm" />
            </button>

            {isQuickMenuOpen && (
              <div
                data-testid={`tool-collapsed-menu-${toolId}`}
                role="toolbar"
                aria-label={`${currentConfig.title} quick controls`}
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto mt-1 flex flex-wrap items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-border-subtle bg-bg-abyss/95 backdrop-blur-2xl shadow-2xl max-w-[calc(100%-16px)]"
              >
                {/* Quick Tool Switcher */}
                <div className="flex items-center gap-0.5 bg-bg-panel/80 border border-border-subtle/80 p-0.5 rounded-lg">
                  {switcherTools.map((tId) => {
                    const cfg = TOOL_CONFIG[tId];
                    const ToolIcon = cfg.icon;
                    const isCurrentWindow = toolId === tId;
                    const isOpenElsewhere = displayedTools.includes(tId) && !isCurrentWindow;
                    const isDockedElsewhere = Boolean(dockedTools[tId]);

                    return (
                      <button
                        key={tId}
                        type="button"
                        onClick={() => {
                          setIsQuickMenuOpen(false);
                          if (isCurrentWindow) return;
                          if (isMultiToolMode && isOpenElsewhere) {
                            onFocus(tId);
                            onBringToFront(tId);
                          } else {
                            onOpenTool(tId);
                          }
                        }}
                        className={`relative p-1.5 rounded-md transition-all cursor-pointer ${
                          isCurrentWindow
                            ? "bg-accent-primary text-white shadow-sm"
                            : isOpenElsewhere || isDockedElsewhere
                            ? "text-accent-text-light bg-accent-primary/15 border border-accent-primary/40"
                            : "text-text-muted hover:text-text-primary hover:bg-bg-panel"
                        }`}
                        title={
                          isCurrentWindow
                            ? `${cfg.title} (Active)`
                            : isDockedElsewhere
                            ? `Pull out ${cfg.title}`
                            : isOpenElsewhere
                            ? `Switch to ${cfg.title} (Open)`
                            : `Open ${cfg.title}`
                        }
                        aria-label={`Open or switch to ${cfg.title}`}
                      >
                        <ToolIcon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>

                <span className="w-px h-4 bg-border-subtle mx-0.5" aria-hidden="true" />

                {/* Fullscreen <-> Container */}
                <button
                  type="button"
                  data-testid={`tool-collapsed-fullscreen-${toolId}`}
                  onClick={() => {
                    onToggleMaximize(toolId);
                    setIsQuickMenuOpen(false);
                  }}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    isMaximized
                      ? "bg-accent-primary/20 text-accent-text-light"
                      : "text-text-muted hover:bg-bg-panel hover:text-text-primary"
                  }`}
                  title={isMaximized ? "Switch to Container Mode" : "Switch to Fullscreen"}
                  aria-label={isMaximized ? "Switch to Container Mode" : "Switch to Fullscreen"}
                >
                  {isMaximized ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>

                {/* Dock to side quick buttons */}
                {(
                  [
                    { edge: "left" as const, DockIcon: PanelLeft },
                    { edge: "bottom" as const, DockIcon: PanelBottom },
                    { edge: "right" as const, DockIcon: PanelRight },
                  ] as const
                ).map(({ edge, DockIcon }) => (
                  <button
                    key={edge}
                    type="button"
                    data-testid={`tool-collapsed-dock-${toolId}-${edge}`}
                    onClick={() => {
                      setIsQuickMenuOpen(false);
                      onDockToEdge(toolId, edge);
                    }}
                    className="p-1.5 rounded-lg text-text-muted hover:bg-bg-panel hover:text-text-primary transition-colors cursor-pointer"
                    title={`Dock to ${edge}`}
                    aria-label={`Dock ${currentConfig.title} to ${edge}`}
                  >
                    <DockIcon className="w-3.5 h-3.5" />
                  </button>
                ))}

                {/* Show Normal Toolbar */}
                <button
                  type="button"
                  data-testid={`tool-show-header-${toolId}`}
                  onClick={() => {
                    onToggleHeaderCollapsed(toolId);
                    setIsQuickMenuOpen(false);
                  }}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-bg-panel/80 border border-border-subtle text-[11px] font-semibold text-text-primary hover:border-accent-primary/60 transition-colors cursor-pointer"
                  title="Show normal toolbar"
                  aria-label={`Show ${currentConfig.title} toolbar`}
                >
                  <PanelTopOpen className="w-3.5 h-3.5" />
                  <span>Bar</span>
                </button>

                {/* Close Window */}
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickMenuOpen(false);
                    onClose(toolId);
                  }}
                  className="p-1.5 rounded-lg text-text-muted hover:bg-red-500/20 hover:text-red-400 transition-colors cursor-pointer"
                  title={`Close ${currentConfig.title} Window`}
                  aria-label={`Close ${currentConfig.title} Window`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tool Content Container — Keeps state alive in memory even when presentation is minimized */}
        <div
          className="flex-1 overflow-hidden flex flex-col relative"
          style={{ display: isMinimized ? "none" : "flex" }}
          onPointerDown={() => {
            onFocus(toolId);
            onBringToFront(toolId);
          }}
        >
          {/* Text size: CSS zoom scales px- and rem-based content alike
              (incl. KaTeX); the window chrome above stays at 100%. */}
          <div
            className="h-full flex flex-col"
            data-testid={`tool-content-${toolId}`}
            data-text-scale={textScale}
            style={
              // The reader zooms its own pages; CSS zoom would also skew where ink lands under the pen.
              textScale !== DEFAULT_SCALE && toolId !== "resources"
                ? ({ zoom: textScale, "--focus-tool-text-scale": textScale } as React.CSSProperties)
                : undefined
            }
          >
            <ToolHeaderSlotContext.Provider value={headerSlot}>
              {toolId === "calculator" && <CalculatorTool />}
              {toolId === "ai" && <AiAssistantTool />}
              {toolId === "audio" && <AudioMixerTool />}
              {toolId === "notes" && <ScratchpadTool />}
              {toolId === "formulas" && <FormulasTool />}
              {toolId === "resources" && <ResourcesTool />}
            </ToolHeaderSlotContext.Provider>
          </div>
        </div>
      </motion.div>

      {/* Resize handles (pointer). Keyboard users size windows from the
          view settings menu instead. */}
      {canResize &&
        RESIZE_HANDLES.map(({ edge, className, cursor }) => (
          <div
            key={edge}
            aria-hidden="true"
            data-testid={`tool-resize-${toolId}-${edge}`}
            className={`absolute z-10 ${className} group/resize`}
            style={{ cursor, touchAction: "none" }}
            onPointerDown={handleResizePointerDown(edge)}
            onPointerMove={handleResizePointerMove}
            onPointerUp={finishResize}
            onPointerCancel={finishResize}
            onLostPointerCapture={() => finishResize()}
          >
            {edge === "se" && (
              <span className="pointer-events-none absolute right-1.5 bottom-1.5 h-2 w-2 border-r-2 border-b-2 border-text-muted/50 rounded-br-sm group-hover/resize:border-accent-primary" />
            )}
          </div>
        ))}
    </div>
  );
}

export default function FocusToolWindow() {
  const {
    activeTool,
    openTools,
    isMultiToolMode,
    openTool,
    closeTool,
    focusTool,
    dockAnchor,
    minimizedTools,
    maximizedTools,
    dockedTools,
    dockedOrder,
    toggleToolMinimized,
    toggleMaximizeTool,
    dockToolToEdge,
    undockTool,
    undockAllFromEdge,
    sylvieInvisible,
  } = useFocusTools();
  // Invisible Sylvie is drawn by the Focus screen itself, straight on the background, so her window steps aside.
  const windowTools = useMemo(
    () => (sylvieInvisible ? openTools.filter((t) => t !== "ai") : openTools),
    [openTools, sylvieInvisible]
  );
  const windowActiveTool = sylvieInvisible && activeTool === "ai" ? windowTools.at(-1) ?? null : activeTool;

  const [activeSnapEdge, setActiveSnapEdge] = useState<DockEdge | null>(null);
  const pullOutCleanupRef = useRef<(() => void) | null>(null);

  // Clean up any active pull-out window listeners on unmount
  useEffect(() => {
    return () => {
      pullOutCleanupRef.current?.();
    };
  }, []);

  // Canonical window manager with Focus workspace measurement & z-order stack
  const {
    managedWindows,
    displayedTools,
    isMobile,
    bringToFront,
    updateWindowPosition,
    updateWindowBox,
    resetWindowSize,
    getSafeBounds,
    getResizeArea,
    getWorkspaceRect,
  } = useToolWindowManager({
    openTools: windowTools,
    activeTool: windowActiveTool,
    isMultiToolMode,
    dockAnchor,
    minimizedTools,
    maximizedTools,
    dockedTools,
  });

  // Per-tool content text size, persisted in localStorage. Read lazily:
  // windows only render after a tool is opened on the client, so the server
  // markup never depends on it (the loader returns {} on the server).
  const [textScales, setTextScales] = useState<Record<string, number>>(() => {
    const scales: Record<string, number> = {};
    for (const [toolId, pref] of Object.entries(loadToolWindowPreferences())) {
      if (pref.textScale !== undefined) scales[toolId] = pref.textScale;
    }
    return scales;
  });

  const [collapsedHeaders, setCollapsedHeaders] = useState<Record<string, boolean>>(() => {
    const collapsed: Record<string, boolean> = {};
    for (const [toolId, pref] of Object.entries(loadToolWindowPreferences())) {
      if (pref.headerCollapsed === true) collapsed[toolId] = true;
    }
    return collapsed;
  });

  const handleTextScaleChange = useCallback((toolId: NonNullable<ToolType>, scale: number) => {
    const value = clampScale(scale, TOOL_TEXT_SCALE_STEPS);
    setTextScales((prev) => ({ ...prev, [toolId]: value }));
    saveToolWindowPreference(toolId, { textScale: value });
  }, []);

  const handleToggleHeaderCollapsed = useCallback((toolId: NonNullable<ToolType>) => {
    setCollapsedHeaders((prev) => {
      const next = !prev[toolId];
      saveToolWindowPreference(toolId, { headerCollapsed: next });
      return { ...prev, [toolId]: next };
    });
  }, []);

  const isTest = process.env.NODE_ENV === "test";
  const PresenceWrapper = isTest ? React.Fragment : AnimatePresence;

  const handleDragEnd = useCallback(
    (toolId: NonNullable<ToolType>, x: number, y: number) => {
      updateWindowPosition(toolId, x, y);
    },
    [updateWindowPosition]
  );

  // Live drag-to-pull-out from an edge dock strip onto the screen (uses window listeners
  // because the source strip tab unmounts as soon as the tool undocks).
  const handleStartPullOut = useCallback(
    (toolId: NonNullable<ToolType>, edge: DockEdge, startEvent: React.PointerEvent<HTMLElement>) => {
      pullOutCleanupRef.current?.();

      const startX = startEvent.clientX;
      const startY = startEvent.clientY;
      const win = managedWindows.find((w) => w.toolId === toolId);
      const size = { width: win?.rect.width ?? 420, height: win?.rect.height ?? 520 };
      const bounds = getSafeBounds(toolId, size.width, size.height);
      const workspace = getWorkspaceRect();

      let detached = false;
      let latestPos: { x: number; y: number } | null = null;
      let latestSnapEdge: DockEdge | null = null;
      let rafId: number | null = null;

      const handleMove = (e: PointerEvent) => {
        const inward =
          edge === "left"
            ? e.clientX - startX
            : edge === "right"
            ? startX - e.clientX
            : startY - e.clientY;

        if (!detached && inward >= EDGE_PULL_THRESHOLD) {
          detached = true;
          undockTool(toolId);
          latestPos = computePullOutPosition(edge, e.clientX, e.clientY, size, bounds);
          updateWindowPosition(toolId, latestPos.x, latestPos.y);
          return;
        }

        if (detached) {
          latestPos = computePullOutPosition(edge, e.clientX, e.clientY, size, bounds);
          const snap = detectDockEdge(e.clientX, e.clientY, workspace);
          if (snap !== latestSnapEdge) {
            latestSnapEdge = snap;
            setActiveSnapEdge(snap);
          }
          if (rafId === null) {
            rafId = requestAnimationFrame(() => {
              rafId = null;
              if (latestPos) {
                updateWindowPosition(toolId, latestPos.x, latestPos.y);
              }
            });
          }
        }
      };

      const cleanup = () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        pullOutCleanupRef.current = null;
      };

      const handleUp = () => {
        cleanup();
        setActiveSnapEdge(null);
        if (!detached) {
          undockTool(toolId);
          return;
        }
        if (latestSnapEdge) {
          dockToolToEdge(toolId, latestSnapEdge);
        } else if (latestPos) {
          updateWindowPosition(toolId, latestPos.x, latestPos.y);
        }
      };

      pullOutCleanupRef.current = cleanup;
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    },
    [managedWindows, getSafeBounds, getWorkspaceRect, undockTool, updateWindowPosition, dockToolToEdge]
  );

  // Phones show one tool at a time as a bottom sheet; a maximized tool keeps the full-screen window.
  const user = useOptionalUser();
  const mobileSwitcherTools = useMemo(
    () =>
      (["calculator", "ai", "audio", "notes", "formulas", "resources"] as const).filter(
        (t) => (t !== "resources" || user?.resources === "approved") && !(sylvieInvisible && t === "ai")
      ),
    [user?.resources, sylvieInvisible]
  );
  const mobileSheetTool = useMemo(() => {
    if (!isMobile) return null;
    const visible = windowTools.filter((t) => !minimizedTools[t] && !maximizedTools[t] && !dockedTools[t]);
    if (windowActiveTool && visible.includes(windowActiveTool)) return windowActiveTool;
    return visible.at(-1) ?? null;
  }, [isMobile, windowTools, windowActiveTool, minimizedTools, maximizedTools, dockedTools]);

  const hasFullscreenWindow = managedWindows.some(
    (w) => w.isMaximized && !w.isMinimized && !w.isDocked
  );

  return (
    <>
      <div
        className={`fixed inset-0 pointer-events-none ${
          hasFullscreenWindow ? "z-[60]" : "z-50"
        } overflow-hidden`}
        aria-live="polite"
      >
        {isMobile && (
          <PresenceWrapper>
            {mobileSheetTool && (
              <FocusToolSheet
                key="mobile-tool-sheet"
                toolId={mobileSheetTool}
                switcherTools={mobileSwitcherTools}
                openToolIds={windowTools}
                textScale={textScales[mobileSheetTool] ?? DEFAULT_SCALE}
                onTextScaleChange={handleTextScaleChange}
                onSwitch={openTool}
                onClose={closeTool}
                onMaximize={toggleMaximizeTool}
              />
            )}
          </PresenceWrapper>
        )}
        <PresenceWrapper>
          {managedWindows.filter((w) => !isMobile || w.isMaximized).map((windowData) => (
            <FloatingWindowItem
              key={windowData.toolId}
              windowData={windowData}
              isMobile={isMobile}
              displayedTools={displayedTools}
              dockedTools={dockedTools}
              activeTool={activeTool}
              isMultiToolMode={isMultiToolMode}
              onFocus={focusTool}
              onBringToFront={bringToFront}
              onClose={closeTool}
              onToggleMinimized={toggleToolMinimized}
              onToggleMaximize={toggleMaximizeTool}
              onOpenTool={openTool}
              onDragEnd={handleDragEnd}
              onDockToEdge={dockToolToEdge}
              onSnapEdgeChange={setActiveSnapEdge}
              getSafeBounds={getSafeBounds}
              getWorkspaceRect={getWorkspaceRect}
              textScale={textScales[windowData.toolId] ?? DEFAULT_SCALE}
              onTextScaleChange={handleTextScaleChange}
              isHeaderCollapsed={Boolean(collapsedHeaders[windowData.toolId])}
              onToggleHeaderCollapsed={handleToggleHeaderCollapsed}
              onResizeEnd={updateWindowBox}
              onResetSize={resetWindowSize}
              getResizeArea={getResizeArea}
            />
          ))}
        </PresenceWrapper>
      </div>

      <FocusEdgeToolStrip
        dockedOrder={dockedOrder}
        activeSnapEdge={activeSnapEdge}
        hidden={hasFullscreenWindow || isMobile}
        onClickTool={undockTool}
        onCloseTool={closeTool}
        onUndockAll={undockAllFromEdge}
        onStartPullOut={handleStartPullOut}
      />
    </>
  );
}
