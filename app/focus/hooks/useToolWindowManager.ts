"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { ToolType, DockAnchor, getMaxOpenTools } from "../components/FocusToolsContext";
import {
  TOOL_WINDOW_EDGE_MARGIN,
  clampWindowSize,
  loadToolWindowPreferences,
  saveToolWindowPreference,
  type ResizeArea,
  type WindowBox,
  type WindowSize,
} from "@/lib/focus-tool-window-preference";


/** Keep z-order aligned with displayed tools: prune closed, append newly opened. */
function reconcileZOrder(
  prev: NonNullable<ToolType>[],
  displayed: NonNullable<ToolType>[]
): NonNullable<ToolType>[] {
  const currentSet = new Set<string>(displayed);
  const next = prev.filter((t) => currentSet.has(t));
  for (const tool of displayed) {
    if (!next.includes(tool)) {
      next.push(tool);
    }
  }
  if (next.length === prev.length && next.every((t, i) => prev[i] === t)) {
    return prev;
  }
  return next;
}

/** The Resources tool holds a PDF page, so it opens wider and taller than the other tools. */
const resourcesWidth = (viewportWidth: number) => Math.max(320, Math.min(780, Math.round(viewportWidth * 0.55), viewportWidth - 32));
const resourcesHeight = (viewportHeight: number) => Math.max(300, Math.min(920, viewportHeight - 160));

export type WindowState = "open" | "minimized" | "maximized";

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export interface ManagedToolWindow {
  toolId: NonNullable<ToolType>;
  slotIndex: number;
  rect: WindowRect;
  state: WindowState;
  isFocused: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  /** True when the user has resized this window (height is then fixed, even for the calculator). */
  hasCustomSize: boolean;
  prevRect?: WindowRect;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface SafeBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface UseToolWindowManagerProps {
  openTools: NonNullable<ToolType>[];
  activeTool: ToolType;
  isMultiToolMode: boolean;
  dockAnchor: DockAnchor;
  minimizedTools: Record<string, boolean>;
  maximizedTools?: Record<string, boolean>;
}

export function useToolWindowManager({
  openTools,
  activeTool,
  isMultiToolMode,
  dockAnchor,
  minimizedTools,
  maximizedTools = {},
}: UseToolWindowManagerProps) {
  // Synchronous initial viewport measurement with safe SSR fallback
  const [viewport, setViewport] = useState<ViewportSize>(() => {
    if (typeof window !== "undefined") {
      return { width: window.innerWidth, height: window.innerHeight };
    }
    return { width: 1440, height: 900 };
  });

  const isMobile = viewport.width < 768;
  const isTablet = viewport.width >= 768 && viewport.width < 1024;
  const maxAllowed = getMaxOpenTools();

  // Determine which tools to display
  const rawDisplayedTools: NonNullable<ToolType>[] = useMemo(() => {
    if (isMultiToolMode) {
      if (openTools.length > 0) return openTools.slice(-maxAllowed);
      if (activeTool) return [activeTool];
      return [];
    }
    // Single mode: only the active tool (or the last open tool)
    if (activeTool) return [activeTool];
    if (openTools.length > 0) return [openTools[openTools.length - 1]];
    return [];
  }, [isMultiToolMode, openTools, activeTool, maxAllowed]);

  const [slotMapState, setSlotMapState] = useState<Record<string, number>>({});
  const [customPositions, setCustomPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});

  // User-chosen window sizes (drag-resize or keyboard), persisted per tool.
  // Read lazily: windows only render once a tool is opened on the client, so
  // the server markup never depends on these (loader returns {} on the server).
  const [customSizes, setCustomSizes] = useState<Record<string, WindowSize>>(() => {
    const sizes: Record<string, WindowSize> = {};
    for (const [toolId, pref] of Object.entries(loadToolWindowPreferences())) {
      if (pref.width !== undefined && pref.height !== undefined) {
        sizes[toolId] = { width: pref.width, height: pref.height };
      }
    }
    return sizes;
  });

  // Z-Order Stack: frontmost tool is at the end of the array
  const [zOrder, setZOrder] = useState<NonNullable<ToolType>[]>(() => [...rawDisplayedTools]);

  // Track resize with immediate update and boundary clamping
  useEffect(() => {
    const handleResize = () => {
      const newWidth = window.innerWidth;
      const newHeight = window.innerHeight;
      setViewport({ width: newWidth, height: newHeight });

      // Reflow and clamp custom positions within new viewport bounds
      const isMob = newWidth < 768;
      setCustomPositions((prev) => {
        const entries = Object.entries(prev);
        if (entries.length === 0) return prev;

        const next: Record<string, { x: number; y: number }> = {};
        let changed = false;
        for (const [toolId, pos] of entries) {
          if (isMob) {
            const newPos = { x: 0, y: Math.max(0, newHeight - 480) };
            if (newPos.x !== pos.x || newPos.y !== pos.y) changed = true;
            next[toolId] = newPos;
          } else {
            const defaultWidth = Math.min(420, Math.round(newWidth * 0.45));
            const minX = 16;
            const maxX = Math.max(minX, newWidth - defaultWidth - 16);
            const minY = 16;
            const maxY = Math.max(minY, newHeight - 48 - 80);
            const newPos = {
              x: Math.max(minX, Math.min(maxX, pos.x)),
              y: Math.max(minY, Math.min(maxY, pos.y)),
            };
            if (newPos.x !== pos.x || newPos.y !== pos.y) changed = true;
            next[toolId] = newPos;
          }
        }
        return changed ? next : prev;
      });
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Purely reconcile slot allocations and z-order when displayed tools or layout mode change
  const displayKey = `${isMultiToolMode ? "m" : "s"}:${maxAllowed}:${rawDisplayedTools.join(",")}`;
  const [prevDisplayKey, setPrevDisplayKey] = useState(displayKey);
  if (displayKey !== prevDisplayKey) {
    setPrevDisplayKey(displayKey);
    const currentToolSet = new Set<string>(rawDisplayedTools);
    setZOrder((prev) => reconcileZOrder(prev, rawDisplayedTools));
    setSlotMapState((prev) => {
      const next: Record<string, number> = {};
      if (!isMultiToolMode) {
        if (rawDisplayedTools.length > 0) {
          next[rawDisplayedTools[0]] = 0;
        }
      } else {
        for (const [tool, slot] of Object.entries(prev)) {
          if (currentToolSet.has(tool)) next[tool] = slot;
        }
        const usedSlots = new Set(Object.values(next));
        for (const tool of rawDisplayedTools) {
          if (!(tool in next)) {
            let slot = 0;
            while (usedSlots.has(slot) && slot < maxAllowed) slot++;
            next[tool] = slot;
            usedSlots.add(slot);
          }
        }
      }
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every((k) => prev[k] === next[k])
      ) {
        return prev;
      }
      return next;
    });

    if (isMultiToolMode) {
      setCustomPositions((prev) => {
        let changed = false;
        const next: Record<string, { x: number; y: number }> = {};
        for (const [tool, pos] of Object.entries(prev)) {
          if (currentToolSet.has(tool)) {
            next[tool] = pos;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }

  const slotAssignments = useMemo(() => {
    const next = new Map<string, number>();

    if (!isMultiToolMode) {
      if (rawDisplayedTools.length > 0) {
        next.set(rawDisplayedTools[0], 0);
      }
      return next;
    }

    const currentToolSet = new Set<string>(rawDisplayedTools);
    for (const [tool, slot] of Object.entries(slotMapState)) {
      if (currentToolSet.has(tool)) {
        next.set(tool, slot);
      }
    }

    const usedSlots = new Set(Array.from(next.values()));
    for (const tool of rawDisplayedTools) {
      if (!next.has(tool)) {
        let slot = 0;
        while (usedSlots.has(slot) && slot < maxAllowed) {
          slot++;
        }
        next.set(tool, slot);
        usedSlots.add(slot);
      }
    }

    return next;
  }, [slotMapState, rawDisplayedTools, isMultiToolMode, maxAllowed]);

  // Compute Z-stack purely in render
  const zStack = useMemo(() => {
    const currentSet = new Set(rawDisplayedTools);
    let currentStack = zOrder.filter((t) => currentSet.has(t));

    for (const tool of rawDisplayedTools) {
      if (!currentStack.includes(tool)) {
        currentStack.push(tool);
      }
    }

    if (activeTool && currentStack.includes(activeTool) && currentStack[currentStack.length - 1] !== activeTool) {
      currentStack = [...currentStack.filter((t) => t !== activeTool), activeTool];
    }
    return currentStack;
  }, [zOrder, rawDisplayedTools, activeTool]);

  // Safe boundary calculation relative to the Focus workspace
  const getSafeBounds = useCallback(
    (toolId: NonNullable<ToolType>, width: number, height: number): SafeBounds => {
      let wsLeft = 0;
      let wsTop = 0;
      let wsWidth = viewport.width;
      let wsHeight = viewport.height;

      if (typeof document !== "undefined") {
        const wsEl = document.querySelector('[data-focus-workspace="true"]');
        if (wsEl) {
          const r = wsEl.getBoundingClientRect();
          wsLeft = r.left;
          wsTop = r.top;
          wsWidth = r.width;
          wsHeight = r.height;
        }
      }

      if (isMobile) {
        return {
          minX: wsLeft,
          maxX: wsLeft,
          minY: wsTop,
          maxY: Math.max(wsTop, wsTop + wsHeight - height),
        };
      }

      const margin = 16;
      const topSafeInset = 70; // safe clearance below top controls
      const bottomSafeInset = 88; // safe clearance above bottom Focus dock / controls

      const minX = wsLeft + margin;
      const maxX = Math.max(minX, wsLeft + wsWidth - width - margin);
      const minY = wsTop + topSafeInset;
      const maxY = Math.max(minY, wsTop + wsHeight - 44 - bottomSafeInset);

      return { minX, maxX, minY, maxY };
    },
    [isMobile, viewport]
  );

  // Area a resized window must stay inside: the Focus workspace minus the
  // top controls, with a small margin on the other sides.
  const getResizeArea = useCallback((): ResizeArea => {
    let wsLeft = 0;
    let wsTop = 0;
    let wsWidth = viewport.width;
    let wsHeight = viewport.height;
    if (typeof document !== "undefined") {
      const wsEl = document.querySelector('[data-focus-workspace="true"]');
      if (wsEl) {
        const r = wsEl.getBoundingClientRect();
        wsLeft = r.left;
        wsTop = r.top;
        wsWidth = r.width;
        wsHeight = r.height;
      }
    }
    return {
      left: wsLeft + TOOL_WINDOW_EDGE_MARGIN,
      top: wsTop + 70,
      right: wsLeft + wsWidth - TOOL_WINDOW_EDGE_MARGIN,
      bottom: wsTop + wsHeight - TOOL_WINDOW_EDGE_MARGIN,
    };
  }, [viewport]);

  // Bring tool to front of z-stack
  const bringToFront = useCallback((toolId: NonNullable<ToolType>) => {
    setZOrder((prev) => {
      if (prev[prev.length - 1] === toolId) return prev;
      return [...prev.filter((t) => t !== toolId), toolId];
    });
  }, []);

  // Update window position on drag end — commits to STATE (not just ref)
  const updateWindowPosition = useCallback(
    (toolId: NonNullable<ToolType>, x: number, y: number) => {
      const defaultWidth = isMobile
        ? viewport.width
        : toolId === "resources"
        ? resourcesWidth(viewport.width)
        : isTablet
        ? Math.min(380, viewport.width - 32)
        : Math.min(toolId === "ai" ? 460 : 420, Math.round(viewport.width * 0.45));
      const defaultHeight = toolId === "calculator" ? 460 : toolId === "resources" ? resourcesHeight(viewport.height) : Math.min(600, Math.round(viewport.height * 0.82));
      const size = !isMobile ? customSizes[toolId] : undefined;

      const bounds = getSafeBounds(toolId, size?.width ?? defaultWidth, size?.height ?? defaultHeight);
      const clampedX = Math.round(Math.max(bounds.minX, Math.min(bounds.maxX, x)));
      const clampedY = Math.round(Math.max(bounds.minY, Math.min(bounds.maxY, y)));

      // Commit to render state — this triggers a synchronous React render
      // that updates rect.x/rect.y BEFORE the drag transform is cleared
      setCustomPositions((prev) => {
        const existing = prev[toolId];
        if (existing && existing.x === clampedX && existing.y === clampedY) {
          return prev;
        }
        return { ...prev, [toolId]: { x: clampedX, y: clampedY } };
      });

      bringToFront(toolId);
    },
    [isMobile, isTablet, viewport, getSafeBounds, bringToFront, customSizes]
  );

  // Commit a drag-resize: the new size and (for west-edge drags) position.
  const updateWindowBox = useCallback(
    (toolId: NonNullable<ToolType>, box: WindowBox) => {
      const size = { width: Math.round(box.width), height: Math.round(box.height) };
      setCustomSizes((prev) => ({ ...prev, [toolId]: size }));
      setCustomPositions((prev) => ({ ...prev, [toolId]: { x: Math.round(box.x), y: Math.round(box.y) } }));
      saveToolWindowPreference(toolId, size);
      bringToFront(toolId);
    },
    [bringToFront]
  );

  // Return a window to its default size (its position is kept).
  const resetWindowSize = useCallback((toolId: NonNullable<ToolType>) => {
    setCustomSizes((prev) => {
      if (!(toolId in prev)) return prev;
      const next = { ...prev };
      delete next[toolId];
      return next;
    });
    saveToolWindowPreference(toolId, { width: undefined, height: undefined });
  }, []);

  // Calculate target rectangle for any given tool
  const calculateWindowRect = useCallback(
    (
      toolId: NonNullable<ToolType>,
      slotIndex: number,
      isFocused: boolean
    ): WindowRect => {
      const isMinimized = !!minimizedTools[toolId];
      const isMaximized = !!maximizedTools[toolId];

      if (isMobile) {
        // Mobile bottom sheet layout
        const mobileHeight = isMinimized
          ? 48
          : toolId === "calculator"
          ? 420
          : toolId === "resources"
          ? Math.round(viewport.height * 0.9)
          : Math.min(600, Math.round(viewport.height * 0.82));
        return {
          x: 0,
          y: Math.max(0, viewport.height - mobileHeight),
          width: viewport.width,
          height: mobileHeight,
          zIndex: isFocused ? 50 : 45,
        };
      }

      // Maximized Desktop layout
      if (isMaximized) {
        return {
          x: 16,
          y: 72,
          width: Math.max(320, viewport.width - 32),
          height: Math.max(300, viewport.height - 150),
          zIndex: isFocused ? 55 : 50,
        };
      }

      // Default Desktop layout dimensions
      let windowWidth = toolId === "resources"
        ? resourcesWidth(viewport.width)
        : isTablet
        ? Math.min(380, viewport.width - 32)
        : Math.min(toolId === "ai" ? 460 : 420, Math.round(viewport.width * 0.45));

      let windowHeight = isMinimized
        ? 48
        : toolId === "calculator"
        ? 460
        : toolId === "resources"
        ? resourcesHeight(viewport.height)
        : Math.min(600, Math.round(viewport.height * 0.82));

      // A user-resized window keeps its size, shrunk to fit the viewport.
      const customSize = customSizes[toolId];
      if (customSize) {
        const area = getResizeArea();
        const fitted = clampWindowSize(customSize, {
          width: area.right - area.left,
          height: area.bottom - area.top,
        });
        windowWidth = fitted.width;
        if (!isMinimized) windowHeight = fitted.height;
      }

      // Check if user has dragged this window to a custom position
      const customPos = customPositions[toolId];
      if (customPos) {
        const bounds = getSafeBounds(toolId, windowWidth, windowHeight);
        const clampedX = Math.max(bounds.minX, Math.min(bounds.maxX, customPos.x));
        let clampedY = Math.max(bounds.minY, Math.min(bounds.maxY, customPos.y));
        if (customSize && !isMinimized) {
          // Keep a resized window's bottom edge on screen when the viewport shrinks.
          const area = getResizeArea();
          clampedY = Math.max(area.top, Math.min(clampedY, area.bottom - windowHeight));
        }

        const stackIdx = zStack.indexOf(toolId);
        const zIndex = isFocused ? 50 + zStack.length * 2 : 40 + (stackIdx >= 0 ? stackIdx * 2 : slotIndex);

        return {
          x: Math.round(clampedX),
          y: Math.round(clampedY),
          width: Math.round(windowWidth),
          height: Math.round(windowHeight),
          zIndex,
        };
      }

      // Slot-based initial coordinate calculation
      const isLeftAnchored =
        dockAnchor === "bottom-left" || dockAnchor === "left" || dockAnchor === "top-left";
      const isTopAnchored = dockAnchor === "top-left" || dockAnchor === "top-right";

      const margin = isTablet ? 16 : 28;
      const gap = 16;
      const bottomOffset = 88; // safe distance above the bottom dock / island
      const topOffset = 72;

      // Base Y coordinate
      const targetY = isTopAnchored
        ? topOffset
        : Math.max(customSize ? topOffset : margin, viewport.height - bottomOffset - windowHeight);

      // Base X coordinate calculation per slot
      let targetX: number;
      if (isLeftAnchored) {
        targetX = margin + slotIndex * (windowWidth + gap);
        if (targetX + windowWidth > viewport.width - margin) {
          targetX = Math.max(margin, viewport.width - margin - windowWidth);
        }
      } else {
        targetX = viewport.width - margin - windowWidth - slotIndex * (windowWidth + gap);
        if (targetX < margin) {
          targetX = margin;
        }
      }

      const stackIdx = zStack.indexOf(toolId);
      const zIndex = isFocused ? 50 + zStack.length * 2 : 40 + (stackIdx >= 0 ? stackIdx * 2 : slotIndex);

      return {
        x: Math.round(targetX),
        y: Math.round(targetY),
        width: Math.round(windowWidth),
        height: Math.round(windowHeight),
        zIndex,
      };
    },
    [viewport, isMobile, isTablet, dockAnchor, minimizedTools, maximizedTools, getSafeBounds, getResizeArea, customPositions, customSizes, zStack]
  );

  // Generate the managed window objects with deterministic rects
  const managedWindows: ManagedToolWindow[] = useMemo(() => {
    const toolsToRender =
      isMobile && rawDisplayedTools.length > 1
        ? rawDisplayedTools.filter((t) => t === activeTool).length > 0
          ? [activeTool as NonNullable<ToolType>]
          : [rawDisplayedTools[rawDisplayedTools.length - 1]]
        : rawDisplayedTools;

    const topTool = zStack.length > 0 ? zStack[zStack.length - 1] : activeTool;

    return toolsToRender.map((toolId) => {
      const isFocused = topTool === toolId || (toolsToRender.length === 1 && (activeTool === toolId || !activeTool));
      const slotIndex = isMultiToolMode ? slotAssignments.get(toolId) ?? 0 : 0;
      const isMinimized = !!minimizedTools[toolId];
      const isMaximized = !!maximizedTools[toolId];
      const rect = calculateWindowRect(toolId, slotIndex, isFocused);

      const state: WindowState = isMinimized
        ? "minimized"
        : isMaximized
        ? "maximized"
        : "open";

      return {
        toolId,
        slotIndex,
        rect,
        state,
        isFocused,
        isMinimized,
        isMaximized,
        hasCustomSize: !isMobile && !isMaximized && Boolean(customSizes[toolId]),
        prevRect: undefined,
      };
    });
  }, [
    rawDisplayedTools,
    isMobile,
    activeTool,
    isMultiToolMode,
    slotAssignments,
    minimizedTools,
    maximizedTools,
    calculateWindowRect,
    customSizes,
    zStack,
  ]);

  return {
    managedWindows,
    displayedTools: rawDisplayedTools,
    isMobile,
    viewport,
    bringToFront,
    updateWindowPosition,
    updateWindowBox,
    resetWindowSize,
    getSafeBounds,
    getResizeArea,
  };
}
