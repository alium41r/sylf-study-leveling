// ============================================================================
// Focus tool window preferences
// ============================================================================
// Pure helpers for the Focus page's floating tool windows and timer card:
// content text scale steps, window size clamping, edge-drag resize geometry,
// and sanitised localStorage persistence. The window manager
// (app/focus/hooks/useToolWindowManager.ts) and window chrome
// (app/focus/components/FocusToolWindow.tsx) own the runtime state; this
// module owns the maths and the stored shape so both stay testable.
// ============================================================================

export const FOCUS_TOOL_WINDOW_PREFS_STORAGE_KEY = "focus_tool_window_prefs";
export const FOCUS_TIMER_SCALE_STORAGE_KEY = "focus_timer_scale";

/** Text-size steps for tool window content (85%–160%). */
export const TOOL_TEXT_SCALE_STEPS = [0.85, 0.9, 1, 1.1, 1.2, 1.3, 1.45, 1.6] as const;
/** Size steps for the main timer card (80%–135%). */
export const TIMER_SCALE_STEPS = [0.8, 0.9, 1, 1.1, 1.2, 1.35] as const;

export const DEFAULT_SCALE = 1;

/** Smallest a tool window may be resized to (header controls stay usable). */
export const TOOL_WINDOW_MIN_WIDTH = 320;
export const TOOL_WINDOW_MIN_HEIGHT = 240;
/** Distance kept between a resized window and the workspace edge. */
export const TOOL_WINDOW_EDGE_MARGIN = 16;
/** Amount the keyboard "smaller / larger" window buttons change each side. */
export const TOOL_WINDOW_SIZE_STEP = 48;

export type ResizeEdge = "e" | "w" | "s" | "se" | "sw";
export type DockEdge = "left" | "right" | "bottom";

/** Distance (px) from a workspace edge where dragging a window snaps to dock. */
export const EDGE_SNAP_THRESHOLD = 48;
/** Inward drag distance (px) from a docked edge strip to detach into a floating window. */
export const EDGE_PULL_THRESHOLD = 28;

export interface WorkspaceBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface WindowSize {
  width: number;
  height: number;
}

export interface WindowBox extends WindowSize {
  x: number;
  y: number;
}

/** The area a window must stay inside, in viewport coordinates. */
export interface ResizeArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ToolWindowPreference {
  textScale?: number;
  width?: number;
  height?: number;
  headerCollapsed?: boolean;
}

export type ToolWindowPreferences = Record<string, ToolWindowPreference>;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Clamp a scale into the range covered by `steps`; non-numbers fall back to 1. */
export function clampScale(value: unknown, steps: readonly number[] = TOOL_TEXT_SCALE_STEPS): number {
  if (!isFiniteNumber(value)) return DEFAULT_SCALE;
  const min = steps[0];
  const max = steps[steps.length - 1];
  return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
}

/**
 * Move one step up or down from `current`. A value between steps moves to the
 * nearest step in that direction, so stored values from older step lists
 * still behave.
 */
export function stepScale(
  current: number,
  direction: 1 | -1,
  steps: readonly number[] = TOOL_TEXT_SCALE_STEPS
): number {
  const value = clampScale(current, steps);
  const epsilon = 0.001;
  if (direction > 0) {
    const next = steps.find((step) => step > value + epsilon);
    return next ?? steps[steps.length - 1];
  }
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i] < value - epsilon) return steps[i];
  }
  return steps[0];
}

export function canStepScale(
  current: number,
  direction: 1 | -1,
  steps: readonly number[] = TOOL_TEXT_SCALE_STEPS
): boolean {
  return stepScale(current, direction, steps) !== clampScale(current, steps);
}

export function formatScalePercent(scale: number): string {
  return `${Math.round(scale * 100)}%`;
}

/** Clamp a size between the window minimum and `max`. */
export function clampWindowSize(size: WindowSize, max: WindowSize): WindowSize {
  const maxWidth = Math.max(TOOL_WINDOW_MIN_WIDTH, max.width);
  const maxHeight = Math.max(TOOL_WINDOW_MIN_HEIGHT, max.height);
  return {
    width: Math.round(Math.min(maxWidth, Math.max(TOOL_WINDOW_MIN_WIDTH, size.width))),
    height: Math.round(Math.min(maxHeight, Math.max(TOOL_WINDOW_MIN_HEIGHT, size.height))),
  };
}

/**
 * Geometry for a pointer drag on one of a window's resize handles.
 * East/south edges grow right/down; west edges move the left side and keep
 * the right side fixed. The result never leaves `area` and never drops below
 * the minimum size.
 */
export function computeResizedBox(
  start: WindowBox,
  edge: ResizeEdge,
  dx: number,
  dy: number,
  area: ResizeArea
): WindowBox {
  let { x, width, height } = start;
  const { y } = start;
  const right = start.x + start.width;

  if (edge === "e" || edge === "se") {
    const maxWidth = area.right - start.x;
    width = Math.min(maxWidth, Math.max(TOOL_WINDOW_MIN_WIDTH, start.width + dx));
  }

  if (edge === "w" || edge === "sw") {
    const minLeft = area.left;
    const maxLeft = right - TOOL_WINDOW_MIN_WIDTH;
    x = Math.min(maxLeft, Math.max(minLeft, start.x + dx));
    width = right - x;
  }

  if (edge === "s" || edge === "se" || edge === "sw") {
    const maxHeight = area.bottom - start.y;
    height = Math.min(maxHeight, Math.max(TOOL_WINDOW_MIN_HEIGHT, start.height + dy));
  }

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(Math.max(TOOL_WINDOW_MIN_WIDTH, width)),
    height: Math.round(Math.max(TOOL_WINDOW_MIN_HEIGHT, height)),
  };
}

/**
 * Grow or shrink a window by one keyboard step. Growth that would cross the
 * right or bottom edge moves the window left/up first, so a window docked
 * against an edge can still get larger; the result always fits in `area`.
 */
export function stepWindowBox(box: WindowBox, direction: 1 | -1, area: ResizeArea): WindowBox {
  const size = clampWindowSize(
    {
      width: box.width + direction * TOOL_WINDOW_SIZE_STEP,
      height: box.height + direction * TOOL_WINDOW_SIZE_STEP,
    },
    { width: area.right - area.left, height: area.bottom - area.top }
  );
  const x = Math.max(area.left, Math.min(box.x, area.right - size.width));
  const y = Math.max(area.top, Math.min(box.y, area.bottom - size.height));
  return { x: Math.round(x), y: Math.round(y), ...size };
}

// ─── Edge Docking Geometry ──────────────────────────────────────────────────

/**
 * Returns the nearest dockable workspace edge (`left`, `right`, or `bottom`)
 * when a pointer enters within `threshold` px of that edge (or slightly past it),
 * or `null` otherwise.
 */
export function detectDockEdge(
  pointerX: number,
  pointerY: number,
  workspace: WorkspaceBounds,
  threshold: number = EDGE_SNAP_THRESHOLD
): DockEdge | null {
  const distLeft = pointerX - workspace.left;
  const distRight = workspace.left + workspace.width - pointerX;
  const distBottom = workspace.top + workspace.height - pointerY;

  const candidates: { edge: DockEdge; dist: number }[] = [
    { edge: "left", dist: distLeft },
    { edge: "right", dist: distRight },
    { edge: "bottom", dist: distBottom },
  ];

  let best: { edge: DockEdge; dist: number } | null = null;
  for (const candidate of candidates) {
    if (candidate.dist >= -64 && candidate.dist <= threshold) {
      if (!best || candidate.dist < best.dist) {
        best = candidate;
      }
    }
  }
  return best ? best.edge : null;
}

/** Picks the closest dock edge (`left`, `right`, or `bottom`) from a window's center. */
export function getNearestDockEdge(box: WindowBox, workspace: WorkspaceBounds): DockEdge {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const distLeft = Math.abs(centerX - workspace.left);
  const distRight = Math.abs(workspace.left + workspace.width - centerX);
  const distBottom = Math.abs(workspace.top + workspace.height - centerY);

  if (distBottom <= distLeft && distBottom <= distRight) return "bottom";
  if (distLeft <= distRight) return "left";
  return "right";
}

/**
 * Computes a clamped floating window position when pulling a tool out from a
 * docked edge strip, anchoring the window naturally under the pointer.
 */
export function computePullOutPosition(
  edge: DockEdge,
  pointerX: number,
  pointerY: number,
  size: WindowSize,
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
): { x: number; y: number } {
  const rawX =
    edge === "left"
      ? Math.max(bounds.minX, pointerX - 40)
      : edge === "right"
      ? pointerX - size.width + 40
      : pointerX - size.width / 2;
  const rawY =
    edge === "bottom"
      ? pointerY - size.height + 24
      : pointerY - 22;

  return {
    x: Math.round(Math.max(bounds.minX, Math.min(bounds.maxX, rawX))),
    y: Math.round(Math.max(bounds.minY, Math.min(bounds.maxY, rawY))),
  };
}

// ─── Persistence ────────────────────────────────────────────────────────────

/** Drop anything malformed from a stored preferences object. */
export function sanitizeToolWindowPreferences(raw: unknown): ToolWindowPreferences {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: ToolWindowPreferences = {};
  for (const [toolId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const entry = value as Record<string, unknown>;
    const pref: ToolWindowPreference = {};
    if (isFiniteNumber(entry.textScale)) pref.textScale = clampScale(entry.textScale);
    if (isFiniteNumber(entry.width) && isFiniteNumber(entry.height)) {
      pref.width = Math.round(Math.max(TOOL_WINDOW_MIN_WIDTH, entry.width));
      pref.height = Math.round(Math.max(TOOL_WINDOW_MIN_HEIGHT, entry.height));
    }
    if (entry.headerCollapsed === true) {
      pref.headerCollapsed = true;
    }
    if (Object.keys(pref).length > 0) result[toolId] = pref;
  }
  return result;
}

export function loadToolWindowPreferences(): ToolWindowPreferences {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(FOCUS_TOOL_WINDOW_PREFS_STORAGE_KEY);
    return raw ? sanitizeToolWindowPreferences(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

/** Merge `patch` into one tool's stored entry; `undefined` fields are removed. */
export function saveToolWindowPreference(toolId: string, patch: ToolWindowPreference): void {
  if (typeof window === "undefined") return;
  try {
    const all = loadToolWindowPreferences();
    const merged: ToolWindowPreference = { ...all[toolId], ...patch };
    for (const key of Object.keys(merged) as (keyof ToolWindowPreference)[]) {
      if (merged[key] === undefined) delete merged[key];
    }
    if (merged.textScale === DEFAULT_SCALE) delete merged.textScale;
    if (merged.headerCollapsed === false) delete merged.headerCollapsed;
    if (Object.keys(merged).length === 0) delete all[toolId];
    else all[toolId] = merged;
    window.localStorage.setItem(FOCUS_TOOL_WINDOW_PREFS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable or full — the preference stays in memory only */
  }
}

export function loadTimerScale(): number {
  if (typeof window === "undefined") return DEFAULT_SCALE;
  try {
    const raw = window.localStorage.getItem(FOCUS_TIMER_SCALE_STORAGE_KEY);
    return raw === null ? DEFAULT_SCALE : clampScale(Number(raw), TIMER_SCALE_STEPS);
  } catch {
    return DEFAULT_SCALE;
  }
}

export function saveTimerScale(scale: number): void {
  if (typeof window === "undefined") return;
  try {
    const value = clampScale(scale, TIMER_SCALE_STEPS);
    if (value === DEFAULT_SCALE) window.localStorage.removeItem(FOCUS_TIMER_SCALE_STORAGE_KEY);
    else window.localStorage.setItem(FOCUS_TIMER_SCALE_STORAGE_KEY, String(value));
  } catch {
    /* storage unavailable */
  }
}
