// ============================================================================
// Focus Background & Layout Key Registry (Phase 1)
// ============================================================================
// Defines authoritative layout keys, runtime guards, and normalized types
// for official Focus Timer background categories and assets.
// ============================================================================

/**
 * The timer has one framing, "Classic" (what was once called "Landscape").
 * Earlier versions let people and admins pick between four framings and stored
 * the choice as a string, so old preferences and database rows may still hold
 * "classic", "anime", "landscape" or "fantasy". Every one of them, and anything
 * unrecognised, renders as Classic: read stored values through
 * normalizeLayoutKey and never branch on the legacy names.
 */
export const VALID_LAYOUT_KEYS = ["classic"] as const;

export type FocusTimerLayoutKey = (typeof VALID_LAYOUT_KEYS)[number];

export const DEFAULT_LAYOUT_KEY: FocusTimerLayoutKey = "classic";

export interface LayoutKeyDefinition {
  key: FocusTimerLayoutKey;
  label: string;
  description: string;
}

export const LAYOUT_KEY_REGISTRY: Record<FocusTimerLayoutKey, LayoutKeyDefinition> = {
  classic: {
    key: "classic",
    label: "Classic",
    description: "Restrained wide-angle timer with minimal peripheral obstruction",
  },
};

/** Runtime guard for the current layout key (legacy values are not current). */
export function isValidLayoutKey(key: unknown): key is FocusTimerLayoutKey {
  return typeof key === "string" && (VALID_LAYOUT_KEYS as readonly string[]).includes(key);
}

/**
 * Collapses any stored layout value (including the retired "anime",
 * "landscape" and "fantasy", null and corrupted strings) to the one framing.
 */
export function normalizeLayoutKey(key?: string | null): FocusTimerLayoutKey {
  void key; // Every stored value, known or not, maps to the one framing.
  return DEFAULT_LAYOUT_KEY;
}

// ── Timer Position Registry ───────────────────────────────────

export const VALID_TIMER_POSITIONS = ["auto", "left", "right", "center"] as const;
export type FocusTimerPosition = (typeof VALID_TIMER_POSITIONS)[number];
export const DEFAULT_TIMER_POSITION: FocusTimerPosition = "auto";

export const TIMER_POSITION_REGISTRY: Record<FocusTimerPosition, { label: string; description: string }> = {
  auto: {
    label: "Auto (Focal-X Heuristic)",
    description: "Calculates negative space opposite to focalX (subject right -> timer left, subject left -> timer right)",
  },
  left: {
    label: "Dock Left",
    description: "Pinned to left margin (ideal when artwork subject is on the right)",
  },
  right: {
    label: "Dock Right",
    description: "Pinned to right margin (ideal when artwork subject is on the left)",
  },
  center: {
    label: "Dock Center",
    description: "Horizontally centered layout pod",
  },
};

export function isValidTimerPosition(pos: unknown): pos is FocusTimerPosition {
  return typeof pos === "string" && (VALID_TIMER_POSITIONS as readonly string[]).includes(pos as any);
}

export function normalizeTimerPosition(pos: string | null | undefined): FocusTimerPosition {
  if (pos && isValidTimerPosition(pos)) {
    return pos;
  }
  return DEFAULT_TIMER_POSITION;
}

/**
 * Resolves the concrete docking alignment ("left" | "right" | "center"):
 * 1. Explicit admin timerPosition ('left', 'right', 'center') ALWAYS wins.
 * 2. When 'auto', calculates placement based on focalX:
 *    - focalX >= 0.55 (subject on right) -> dock left
 *    - focalX <= 0.45 (subject on left) -> dock right
 *    - 0.45 < focalX < 0.55 -> dock center
 */
export function resolveEffectiveTimerPosition(
  position: FocusTimerPosition | string | null | undefined,
  focalX: number | null | undefined
): "left" | "right" | "center" {
  const norm = normalizeTimerPosition(position);
  if (norm === "left" || norm === "right" || norm === "center") {
    return norm;
  }
  const fx = typeof focalX === "number" && !isNaN(focalX) ? focalX : 0.5;
  if (fx >= 0.55) return "left";
  if (fx <= 0.45) return "right";
  return "center";
}

/**
 * Resolves standard outer docking container classes for timer layouts.
 * Docking controls screen placement ONLY (left, right, center margin/alignment).
 * It NEVER dictates internal typography alignment (text-left/text-right).
 *
 * @param position - The resolved position ("left" | "right" | "center")
 * @param isPreview - If true (editor preview), omits the `md:` responsive prefix
 *                    so that the 16:9 canvas always displays the intended desktop
 *                    composition regardless of host viewport width.
 */
export function getFocusTimerDockClasses(
  position: "left" | "right" | "center",
  isPreview: boolean = false
): {
  dockAlignment: string;
  margin: string;
} {
  // Class names are written out in full: Tailwind only generates classes it
  // finds literally in source, so `${prefix}items-start` would never exist.
  switch (position) {
    case "left":
      return isPreview
        ? { dockAlignment: "items-start self-start", margin: "ml-8 lg:ml-14" }
        : { dockAlignment: "md:items-start md:self-start", margin: "md:ml-8 lg:md:ml-14" };
    case "right":
      return isPreview
        ? { dockAlignment: "items-end self-end", margin: "mr-8 lg:mr-14" }
        : { dockAlignment: "md:items-end md:self-end", margin: "md:mr-8 lg:md:mr-14" };
    case "center":
    default:
      return isPreview
        ? { dockAlignment: "items-center self-center", margin: "" }
        : { dockAlignment: "md:items-center md:self-center", margin: "" };
  }
}

// ── Viewport Registry (Desktop vs Mobile Backdrops) ──────────

export const VALID_BACKDROP_VIEWPORTS = ["desktop", "mobile"] as const;
export type FocusBackgroundViewport = (typeof VALID_BACKDROP_VIEWPORTS)[number];
export const DEFAULT_BACKDROP_VIEWPORT: FocusBackgroundViewport = "desktop";

/** Canonical mobile breakpoint shared across Sylf focus & social UI (< 768px). */
export const MOBILE_VIEWPORT_MEDIA_QUERY = "(max-width: 767px)";

export function isValidBackdropViewport(value: unknown): value is FocusBackgroundViewport {
  return typeof value === "string" && (VALID_BACKDROP_VIEWPORTS as readonly string[]).includes(value);
}

export function normalizeBackdropViewport(value?: string | null): FocusBackgroundViewport {
  if (value && isValidBackdropViewport(value)) {
    return value;
  }
  return DEFAULT_BACKDROP_VIEWPORT;
}

/**
 * Returns the active browser viewport ("mobile" under 768px, "desktop" at 768px+).
 * Falls back to "desktop" in SSR or test environments without matchMedia.
 */
export function detectBackdropViewport(): FocusBackgroundViewport {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "desktop";
  }
  return window.matchMedia(MOBILE_VIEWPORT_MEDIA_QUERY).matches ? "mobile" : "desktop";
}

export function subscribeBackdropViewport(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const query = window.matchMedia(MOBILE_VIEWPORT_MEDIA_QUERY);
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }
  return () => {};
}

// ── Data Entities ─────────────────────────────────────────────

export interface FocusBackgroundEntity {
  id: number;
  categoryId: number;
  name: string;
  storagePath: string;
  viewport?: FocusBackgroundViewport;
  width: number;
  height: number;
  aspectRatio: number;
  focalX: number | null;
  focalY: number | null;
  timerPosition: FocusTimerPosition;
  sortOrder: number;
  isActive: boolean;
  createdAt: string | Date;
  updatedAt: string | Date;
  publicUrl: string;
}

export interface FocusBackgroundCategoryEntity {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  layoutKey: FocusTimerLayoutKey;
  sortOrder: number;
  isActive: boolean;
  createdAt: string | Date;
  updatedAt: string | Date;
  backgrounds?: FocusBackgroundEntity[];
  _count?: {
    backgrounds: number;
  };
}

// ── Focus Background Source Discriminator (Phase 5B) ──────────

export const VALID_FOCUS_BACKGROUND_SOURCES = ["classic", "official", "custom"] as const;
export type FocusBackgroundSource = (typeof VALID_FOCUS_BACKGROUND_SOURCES)[number];
export const DEFAULT_FOCUS_BACKGROUND_SOURCE: FocusBackgroundSource = "classic";

export function isValidFocusBackgroundSource(src: unknown): src is FocusBackgroundSource {
  return typeof src === "string" && (VALID_FOCUS_BACKGROUND_SOURCES as readonly string[]).includes(src as any);
}

export interface UserFocusBackgroundClient {
  id: number;
  userId: number;
  name: string;
  viewport?: FocusBackgroundViewport;
  width: number;
  height: number;
  aspectRatio: number;
  focalX: number | null;
  focalY: number | null;
  timerPosition: FocusTimerPosition;
  layoutKey?: FocusTimerLayoutKey | null;
  fileSize: number | null;
  mimeType: string | null;
  createdAt: string;
  signedUrl: string | null;
  signedUrlExpiresAt?: string | null;
}

export type FocusBackgroundSelection =
  | { source: "classic"; backgroundId: null; background: null }
  | { source: "official"; backgroundId: number; background: FocusBackgroundEntity }
  | { source: "custom"; backgroundId: number; background: UserFocusBackgroundClient };

export interface RefreshSignedUrlResponse {
  backgroundId: number;
  signedUrl: string;
  signedUrlExpiresAt: string;
}
