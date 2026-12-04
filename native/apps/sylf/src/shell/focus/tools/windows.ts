// The Focus Space's tool windows: which tools are open, where each floats, which is in front, and which are tucked into
// the dock. Pure and React-free, so placement and limits are unit-tested; FocusToolsLayer renders it. The arrangement
// lasts for the app session (leaving and re-entering Focus finds the windows where they were) but is not persisted.
import { useSyncExternalStore } from "react";
import type { FocusToolId } from "../preferences";

export interface ToolWindowRect { x: number; y: number; width: number; height: number }

export interface ToolWindow extends ToolWindowRect {
  id: FocusToolId;
  z: number;
  minimized: boolean;
  maximized: boolean;
}

export interface ToolWindowsState {
  windows: readonly ToolWindow[];
  /** The window in front that keys and Escape act on: never a minimized one. */
  focused: FocusToolId | null;
  /** The next stacking value handed out. */
  z: number;
}

/** The room windows may use, in the Focus Space's own coordinates. */
export interface ToolBounds { left: number; top: number; right: number; bottom: number }

interface ToolSize { width: number; height: number; minWidth: number; minHeight: number }

export const TOOL_SIZES: Record<FocusToolId, ToolSize> = {
  audio: { width: 412, height: 600, minWidth: 340, minHeight: 360 },
  checklist: { width: 360, height: 440, minWidth: 300, minHeight: 280 },
  scratchpad: { width: 420, height: 480, minWidth: 300, minHeight: 280 },
  calculator: { width: 340, height: 520, minWidth: 300, minHeight: 420 },
  sylvie: { width: 420, height: 580, minWidth: 320, minHeight: 360 },
  quest: { width: 380, height: 460, minWidth: 300, minHeight: 280 },
};

export const WINDOW_GAP = 12;
const CASCADE = 28;

export const EMPTY_TOOL_WINDOWS: ToolWindowsState = { windows: [], focused: null, z: 1 };

/** How many windows may be open at once: one without multi-window, then as many as sit side by side. */
export function maxOpenWindows(viewportWidth: number, multiWindow: boolean): number {
  if (!multiWindow) return 1;
  return viewportWidth >= 1440 ? 3 : 2;
}

const roomOf = (bounds: ToolBounds) => ({ width: Math.max(0, bounds.right - bounds.left), height: Math.max(0, bounds.bottom - bounds.top) });

/** Keeps a rect inside the bounds, shrinking it to fit first, but never below the tool's minimum. */
export function clampRect(rect: ToolWindowRect, bounds: ToolBounds, id?: FocusToolId): ToolWindowRect {
  const room = roomOf(bounds);
  const min = id ? TOOL_SIZES[id] : { minWidth: 200, minHeight: 160 };
  const width = Math.round(Math.max(Math.min(min.minWidth, room.width), Math.min(rect.width, room.width)));
  const height = Math.round(Math.max(Math.min(min.minHeight, room.height), Math.min(rect.height, room.height)));
  const x = Math.round(Math.min(Math.max(rect.x, bounds.left), Math.max(bounds.left, bounds.right - width)));
  const y = Math.round(Math.min(Math.max(rect.y, bounds.top), Math.max(bounds.top, bounds.bottom - height)));
  return { x, y, width, height };
}

/** The rect a maximized window fills. */
export function maximizedRect(bounds: ToolBounds): ToolWindowRect {
  const room = roomOf(bounds);
  return { x: bounds.left, y: bounds.top, width: room.width, height: room.height };
}

/** The rect a window is drawn at: the whole room when maximized. */
export function displayRect(window: ToolWindow, bounds: ToolBounds): ToolWindowRect {
  return window.maximized ? maximizedRect(bounds) : clampRect(window, bounds, window.id);
}

function overlap(a: ToolWindowRect, b: ToolWindowRect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.width * a.height, b.width * b.height) : 0;
}

/**
 * Where a newly opened tool lands: the bottom-right column first, then columns leftward beside the windows already
 * open, so two or three tools sit side by side. With no clear column it cascades off the front window.
 */
export function placeWindow(state: ToolWindowsState, id: FocusToolId, bounds: ToolBounds): ToolWindowRect {
  const size = TOOL_SIZES[id];
  const room = roomOf(bounds);
  const width = Math.min(size.width, room.width);
  const height = Math.min(size.height, room.height);
  const others = state.windows.filter((w) => w.id !== id && !w.minimized).map((w) => displayRect(w, bounds));
  // Step left past whatever the candidate meets, so the next column starts beside the windows really there, whatever
  // their widths.
  for (let x = bounds.right - width; x >= bounds.left; ) {
    const candidate = { x, y: bounds.bottom - height, width, height };
    const met = others.filter((other) => overlap(candidate, other) > 0);
    if (!met.length) return clampRect(candidate, bounds, id);
    x = Math.min(...met.map((other) => other.x)) - WINDOW_GAP - width;
  }
  const front = [...state.windows].filter((w) => !w.minimized).sort((a, b) => b.z - a.z)[0];
  const anchor = front ? displayRect(front, bounds) : { x: bounds.right - width, y: bounds.bottom - height };
  return clampRect({ x: anchor.x - CASCADE, y: anchor.y - CASCADE, width, height }, bounds, id);
}

const frontVisible = (windows: readonly ToolWindow[]) => [...windows].filter((w) => !w.minimized).sort((a, b) => b.z - a.z)[0]?.id ?? null;

/** Opens a tool, or brings it back and to the front if it is already open. Past the limit, the windows furthest back close. */
export function openWindow(state: ToolWindowsState, id: FocusToolId, bounds: ToolBounds, limit: number): ToolWindowsState {
  const existing = state.windows.find((w) => w.id === id);
  if (existing) return focusWindow(state, id);
  let kept = [...state.windows];
  const max = Math.max(1, limit);
  if (kept.length >= max) {
    const byAge = [...kept].sort((a, b) => a.z - b.z);
    const drop = new Set(byAge.slice(0, kept.length - max + 1).map((w) => w.id));
    kept = kept.filter((w) => !drop.has(w.id));
  }
  const base = { ...state, windows: kept };
  const rect = placeWindow(base, id, bounds);
  const window: ToolWindow = { id, ...rect, z: state.z, minimized: false, maximized: false };
  return { windows: [...kept, window], focused: id, z: state.z + 1 };
}

export function closeWindow(state: ToolWindowsState, id: FocusToolId): ToolWindowsState {
  if (!state.windows.some((w) => w.id === id)) return state;
  const windows = state.windows.filter((w) => w.id !== id);
  return { ...state, windows, focused: state.focused === id ? frontVisible(windows) : state.focused };
}

/** Opens a closed tool; closes an open one that is in front; brings forward one that is behind or minimized. */
export function toggleWindow(state: ToolWindowsState, id: FocusToolId, bounds: ToolBounds, limit: number): ToolWindowsState {
  const existing = state.windows.find((w) => w.id === id);
  if (!existing) return openWindow(state, id, bounds, limit);
  if (existing.minimized || state.focused !== id) return focusWindow(state, id);
  return closeWindow(state, id);
}

export function focusWindow(state: ToolWindowsState, id: FocusToolId): ToolWindowsState {
  const existing = state.windows.find((w) => w.id === id);
  if (!existing) return state;
  if (state.focused === id && !existing.minimized && existing.z === state.z - 1) return state;
  return {
    windows: state.windows.map((w) => (w.id === id ? { ...w, minimized: false, z: state.z } : w)),
    focused: id,
    z: state.z + 1,
  };
}

export function minimizeWindow(state: ToolWindowsState, id: FocusToolId): ToolWindowsState {
  if (!state.windows.some((w) => w.id === id && !w.minimized)) return state;
  const windows = state.windows.map((w) => (w.id === id ? { ...w, minimized: true } : w));
  return { ...state, windows, focused: state.focused === id ? frontVisible(windows) : state.focused };
}

export function toggleMaximized(state: ToolWindowsState, id: FocusToolId): ToolWindowsState {
  const focused = focusWindow(state, id);
  return { ...focused, windows: focused.windows.map((w) => (w.id === id ? { ...w, maximized: !w.maximized } : w)) };
}

export function moveWindow(state: ToolWindowsState, id: FocusToolId, x: number, y: number, bounds: ToolBounds): ToolWindowsState {
  return {
    ...state,
    windows: state.windows.map((w) => (w.id === id ? { ...w, ...clampRect({ ...w, x, y }, bounds, id), maximized: false } : w)),
  };
}

export function resizeWindow(state: ToolWindowsState, id: FocusToolId, width: number, height: number, bounds: ToolBounds): ToolWindowsState {
  return {
    ...state,
    windows: state.windows.map((w) => {
      if (w.id !== id) return w;
      const room = roomOf(bounds);
      const size = TOOL_SIZES[id];
      // Resizing keeps the top-left corner and stops at the room's edge.
      const nextWidth = Math.max(Math.min(size.minWidth, room.width), Math.min(width, bounds.right - w.x));
      const nextHeight = Math.max(Math.min(size.minHeight, room.height), Math.min(height, bounds.bottom - w.y));
      return { ...w, ...clampRect({ x: w.x, y: w.y, width: nextWidth, height: nextHeight }, bounds, id), maximized: false };
    }),
  };
}

/** Lays the open windows out side by side from the right, each at its natural size and the same height where it fits. */
export function tidyWindows(state: ToolWindowsState, bounds: ToolBounds): ToolWindowsState {
  const visible = [...state.windows].filter((w) => !w.minimized).sort((a, b) => a.z - b.z);
  if (!visible.length) return state;
  const room = roomOf(bounds);
  const natural = visible.map((w) => TOOL_SIZES[w.id].width);
  const total = natural.reduce((sum, w) => sum + w, 0) + WINDOW_GAP * (visible.length - 1);
  const scale = total > room.width ? (room.width - WINDOW_GAP * (visible.length - 1)) / (total - WINDOW_GAP * (visible.length - 1)) : 1;
  const height = Math.min(room.height, Math.max(...visible.map((w) => TOOL_SIZES[w.id].height)));
  let right = bounds.right;
  const placed = new Map<FocusToolId, ToolWindowRect>();
  // The front window takes the right-most slot, nearest the dock.
  for (const w of [...visible].reverse()) {
    const width = Math.max(Math.min(TOOL_SIZES[w.id].minWidth, room.width), Math.floor(TOOL_SIZES[w.id].width * scale));
    placed.set(w.id, clampRect({ x: right - width, y: bounds.bottom - height, width, height }, bounds, w.id));
    right -= width + WINDOW_GAP;
  }
  return {
    ...state,
    windows: state.windows.map((w) => {
      const rect = placed.get(w.id);
      return rect ? { ...w, ...rect, maximized: false } : w;
    }),
  };
}

/** Closes all but the front window, for turning multi-window off. */
export function keepFront(state: ToolWindowsState): ToolWindowsState {
  const front = state.focused ?? frontVisible(state.windows) ?? [...state.windows].sort((a, b) => b.z - a.z)[0]?.id ?? null;
  return { ...state, windows: state.windows.filter((w) => w.id === front), focused: front };
}

/** Pulls every window back inside new bounds, after the window or the studio panel changes the room. */
export function clampWindows(state: ToolWindowsState, bounds: ToolBounds): ToolWindowsState {
  let changed = false;
  const windows = state.windows.map((w) => {
    const rect = clampRect(w, bounds, w.id);
    if (rect.x === w.x && rect.y === w.y && rect.width === w.width && rect.height === w.height) return w;
    changed = true;
    return { ...w, ...rect };
  });
  return changed ? { ...state, windows } : state;
}

export function createToolWindowsStore(initial: ToolWindowsState = EMPTY_TOOL_WINDOWS) {
  let state = initial;
  const listeners = new Set<() => void>();
  const apply = (next: ToolWindowsState) => {
    if (next === state) return;
    state = next;
    listeners.forEach((listener) => listener());
  };
  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    open: (id: FocusToolId, bounds: ToolBounds, limit: number) => apply(openWindow(state, id, bounds, limit)),
    toggle: (id: FocusToolId, bounds: ToolBounds, limit: number) => apply(toggleWindow(state, id, bounds, limit)),
    close: (id: FocusToolId) => apply(closeWindow(state, id)),
    closeAll: () => apply({ ...state, windows: [], focused: null }),
    focus: (id: FocusToolId) => apply(focusWindow(state, id)),
    minimize: (id: FocusToolId) => apply(minimizeWindow(state, id)),
    toggleMaximized: (id: FocusToolId) => apply(toggleMaximized(state, id)),
    move: (id: FocusToolId, x: number, y: number, bounds: ToolBounds) => apply(moveWindow(state, id, x, y, bounds)),
    resize: (id: FocusToolId, width: number, height: number, bounds: ToolBounds) => apply(resizeWindow(state, id, width, height, bounds)),
    tidy: (bounds: ToolBounds) => apply(tidyWindows(state, bounds)),
    keepFront: () => apply(keepFront(state)),
    clamp: (bounds: ToolBounds) => apply(clampWindows(state, bounds)),
    reset: () => apply(EMPTY_TOOL_WINDOWS),
  };
}

export type ToolWindowsStore = ReturnType<typeof createToolWindowsStore>;

export const focusToolWindows = createToolWindowsStore();
export const useToolWindows = () => useSyncExternalStore(focusToolWindows.subscribe, focusToolWindows.state, focusToolWindows.state);
