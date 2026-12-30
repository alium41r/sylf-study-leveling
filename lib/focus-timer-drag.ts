// ============================================================================
// Focus Timer Freeform Drag & Non-Overlapping Placement Solver
// ============================================================================
// Pure 2D rectangle collision avoidance engine shared across Solo Focus,
// Simple Mode, Study Room (Study Together), and Focus Party Room on both
// desktop and mobile viewports.
// ============================================================================
import type { TimerDragPoint } from "./focus-timer-customization";

export interface DragRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface DragPoint {
  x: number;
  y: number;
}

export interface DragSize {
  width: number;
  height: number;
}

export interface ResolveDragOptions {
  desired: DragPoint;
  timerSize: DragSize;
  bounds: DragRect;
  obstacles: readonly DragRect[];
  /** Breathing space kept around obstacles in px. Defaults to 10. */
  gap?: number;
  /** Last known non-overlapping position, used when desired is completely blocked. */
  fallback?: DragPoint | null;
}

export interface ResolvedDragPosition {
  x: number;
  y: number;
  /** True when the desired spot collided with an obstacle and had to be projected or held. */
  blocked: boolean;
}

const EPSILON = 0.5;

export function makeRect(x: number, y: number, width: number, height: number): DragRect {
  return {
    left: x,
    top: y,
    right: x + width,
    bottom: y + height,
    width,
    height,
  };
}

export function inflateRect(rect: DragRect, gap: number): DragRect {
  if (gap <= 0) return rect;
  return {
    left: rect.left - gap,
    top: rect.top - gap,
    right: rect.right + gap,
    bottom: rect.bottom + gap,
    width: rect.width + gap * 2,
    height: rect.height + gap * 2,
  };
}

export function rectsOverlap(a: DragRect, b: DragRect): boolean {
  return (
    a.left < b.right - EPSILON &&
    a.right > b.left + EPSILON &&
    a.top < b.bottom - EPSILON &&
    a.bottom > b.top + EPSILON
  );
}

export function overlapArea(a: DragRect, b: DragRect): number {
  const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return ox * oy;
}

export function clampPointToBounds(
  point: DragPoint,
  timerSize: DragSize,
  bounds: DragRect
): DragPoint {
  const minX = bounds.left;
  const maxX = Math.max(bounds.left, bounds.right - timerSize.width);
  const minY = bounds.top;
  const maxY = Math.max(bounds.top, bounds.bottom - timerSize.height);
  return {
    x: Math.min(maxX, Math.max(minX, point.x)),
    y: Math.min(maxY, Math.max(minY, point.y)),
  };
}

/**
 * Drops degenerate or full-screen wrapper rects so they can never trap the timer,
 * then inflates each obstacle by the breathing gap.
 */
export function filterValidObstacles(
  obstacles: readonly DragRect[],
  bounds: DragRect,
  gap: number
): DragRect[] {
  const valid: DragRect[] = [];
  for (const raw of obstacles) {
    if (
      !Number.isFinite(raw.left) ||
      !Number.isFinite(raw.top) ||
      !Number.isFinite(raw.width) ||
      !Number.isFinite(raw.height)
    ) {
      continue;
    }
    if (raw.width < 2 || raw.height < 2) continue;
    // Ignore giant full-screen containers (e.g., backdrop/overlay wrappers).
    if (raw.width > bounds.width * 0.85 && raw.height > bounds.height * 0.85) continue;
    const inflated = inflateRect(raw, gap);
    // Ignore obstacles completely outside the workspace bounds.
    if (!rectsOverlap(inflated, bounds)) continue;
    valid.push(inflated);
  }
  return valid;
}

function distSq(a: DragPoint, b: DragPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function totalOverlap(candidate: DragPoint, size: DragSize, obstacles: readonly DragRect[]): number {
  const r = makeRect(candidate.x, candidate.y, size.width, size.height);
  let area = 0;
  for (const obs of obstacles) {
    area += overlapArea(r, obs);
  }
  return area;
}

function hasAnyOverlap(
  candidate: DragPoint,
  size: DragSize,
  obstacles: readonly DragRect[]
): boolean {
  const r = makeRect(candidate.x, candidate.y, size.width, size.height);
  for (const obs of obstacles) {
    if (rectsOverlap(r, obs)) return true;
  }
  return false;
}

function pushOutOfObstacle(point: DragPoint, size: DragSize, obs: DragRect): DragPoint[] {
  const left = obs.left - size.width;
  const right = obs.right;
  const up = obs.top - size.height;
  const down = obs.bottom;
  return [
    { x: left, y: point.y },
    { x: right, y: point.y },
    { x: point.x, y: up },
    { x: point.x, y: down },
    { x: left, y: up },
    { x: right, y: up },
    { x: left, y: down },
    { x: right, y: down },
  ];
}

/**
 * Resolves the closest valid top-left position for the timer container that stays
 * inside `bounds` and avoids every obstacle in `obstacles`.
 *
 * When dragging along an obstacle edge (e.g., top session bar, side people panel,
 * chat box, or tools pill), the timer glides smoothly along the obstacle's safe
 * perimeter instead of overlapping or snapping abruptly.
 */
export function resolveNonOverlappingPosition({
  desired,
  timerSize,
  bounds,
  obstacles,
  gap = 10,
  fallback,
}: ResolveDragOptions): ResolvedDragPosition {
  const clamped = clampPointToBounds(desired, timerSize, bounds);
  const activeObstacles = filterValidObstacles(obstacles, bounds, gap);

  if (activeObstacles.length === 0 || !hasAnyOverlap(clamped, timerSize, activeObstacles)) {
    return { x: clamped.x, y: clamped.y, blocked: false };
  }

  const minX = bounds.left;
  const maxX = Math.max(bounds.left, bounds.right - timerSize.width);
  const minY = bounds.top;
  const maxY = Math.max(bounds.top, bounds.bottom - timerSize.height);

  // Pass 1: push out of every obstacle colliding with `clamped`.
  const pass1: DragPoint[] = [];
  const clampedRect = makeRect(clamped.x, clamped.y, timerSize.width, timerSize.height);
  for (const obs of activeObstacles) {
    if (rectsOverlap(clampedRect, obs)) {
      for (const p of pushOutOfObstacle(clamped, timerSize, obs)) {
        pass1.push(clampPointToBounds(p, timerSize, bounds));
      }
    }
  }

  // Pass 2: if a Pass 1 candidate collides with another obstacle (e.g. corner between
  // top bar and side panel), project it out of that second obstacle too.
  const candidates: DragPoint[] = [...pass1];
  for (const p1 of pass1) {
    const r1 = makeRect(p1.x, p1.y, timerSize.width, timerSize.height);
    for (const obs of activeObstacles) {
      if (rectsOverlap(r1, obs)) {
        for (const p2 of pushOutOfObstacle(p1, timerSize, obs)) {
          candidates.push(clampPointToBounds(p2, timerSize, bounds));
        }
      }
    }
  }

  // Include boundary-edge slides at desired.x / desired.y for every obstacle.
  for (const obs of activeObstacles) {
    candidates.push(
      clampPointToBounds({ x: obs.left - timerSize.width, y: clamped.y }, timerSize, bounds),
      clampPointToBounds({ x: obs.right, y: clamped.y }, timerSize, bounds),
      clampPointToBounds({ x: clamped.x, y: obs.top - timerSize.height }, timerSize, bounds),
      clampPointToBounds({ x: clamped.x, y: obs.bottom }, timerSize, bounds)
    );
  }

  let bestValid: DragPoint | null = null;
  let bestDist = Infinity;

  for (const candidate of candidates) {
    if (!hasAnyOverlap(candidate, timerSize, activeObstacles)) {
      const d = distSq(candidate, clamped);
      if (d < bestDist) {
        bestDist = d;
        bestValid = candidate;
      }
    }
  }

  // Pass 3: coarse 9x9 free-space grid scan if edge projections were all blocked.
  if (!bestValid) {
    const steps = 8;
    for (let ix = 0; ix <= steps; ix++) {
      const x = minX + ((maxX - minX) * ix) / steps;
      for (let iy = 0; iy <= steps; iy++) {
        const y = minY + ((maxY - minY) * iy) / steps;
        const candidate = { x, y };
        if (!hasAnyOverlap(candidate, timerSize, activeObstacles)) {
          const d = distSq(candidate, clamped);
          if (d < bestDist) {
            bestDist = d;
            bestValid = candidate;
          }
        }
      }
    }
  }

  if (bestValid) {
    return { x: bestValid.x, y: bestValid.y, blocked: true };
  }

  // If the last valid position is still overlap-free, stay there.
  if (fallback) {
    const clampedFallback = clampPointToBounds(fallback, timerSize, bounds);
    if (!hasAnyOverlap(clampedFallback, timerSize, activeObstacles)) {
      return { x: clampedFallback.x, y: clampedFallback.y, blocked: true };
    }
  }

  // Extreme fallback (screen too tight for any zero-overlap spot): minimize overlap area.
  const allFallbackCandidates: DragPoint[] = [
    clamped,
    ...candidates,
    { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
  ];
  let bestMinOverlap = allFallbackCandidates[0];
  let minArea = totalOverlap(bestMinOverlap, timerSize, activeObstacles);
  let minAreaDist = distSq(bestMinOverlap, clamped);

  for (const candidate of allFallbackCandidates) {
    const area = totalOverlap(candidate, timerSize, activeObstacles);
    const d = distSq(candidate, clamped);
    if (area < minArea - 1 || (Math.abs(area - minArea) <= 1 && d < minAreaDist)) {
      minArea = area;
      minAreaDist = d;
      bestMinOverlap = candidate;
    }
  }

  return { x: bestMinOverlap.x, y: bestMinOverlap.y, blocked: true };
}

export function toNormalizedPoint(
  topLeft: DragPoint,
  timerSize: DragSize,
  bounds: DragRect
): TimerDragPoint {
  const minX = bounds.left;
  const maxX = Math.max(bounds.left, bounds.right - timerSize.width);
  const minY = bounds.top;
  const maxY = Math.max(bounds.top, bounds.bottom - timerSize.height);
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const nx = spanX > 1 ? (topLeft.x - minX) / spanX : 0.5;
  const ny = spanY > 1 ? (topLeft.y - minY) / spanY : 0.5;
  return {
    x: Math.min(1, Math.max(0, Math.round(nx * 10000) / 10000)),
    y: Math.min(1, Math.max(0, Math.round(ny * 10000) / 10000)),
  };
}

export function fromNormalizedPoint(
  normalized: TimerDragPoint,
  timerSize: DragSize,
  bounds: DragRect
): DragPoint {
  const minX = bounds.left;
  const maxX = Math.max(bounds.left, bounds.right - timerSize.width);
  const minY = bounds.top;
  const maxY = Math.max(bounds.top, bounds.bottom - timerSize.height);
  return {
    x: minX + Math.min(1, Math.max(0, normalized.x)) * (maxX - minX),
    y: minY + Math.min(1, Math.max(0, normalized.y)) * (maxY - minY),
  };
}
