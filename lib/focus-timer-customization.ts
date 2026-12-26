// ============================================================================
// Focus timer customisation (System Hub → Backdrops)
// ============================================================================
// One device-local preference, read through useFocusBackground, that lets a
// person shape the Focus timer page ("solo") and the Focus Room ("room"):
//   - horizontal and vertical placement, size and detail density
//   - backdrop dim and blur, and (room only) a backdrop of its own
//   - per-preset overrides of a built-in backdrop's placement and
//     focal point (personal backdrops keep their server-side editor)
// Pure helpers: no React, no server imports, safe for web and mobile bundles.
// ============================================================================
import {
  FocusBackgroundViewport,
  FocusTimerLayoutKey,
  FocusTimerPosition,
  isValidTimerPosition,
  normalizeLayoutKey,
  resolveEffectiveTimerPosition,
} from "./focus-background-types";

export const FOCUS_TIMER_CUSTOMIZATION_STORAGE_KEY = "sylf_focus_timer_custom_v1";
export const FOCUS_TIMER_CUSTOMIZATION_EVENT = "sylf:focus-timer-customization";

export type TimerSurface = "solo" | "room";
export type TimerAlignChoice = "backdrop" | "left" | "center" | "right";
export type TimerHeightChoice = "backdrop" | "top" | "middle" | "bottom";
export type TimerDensity = "default" | "compact";
export type TimerAlign = "left" | "center" | "right";
export type TimerHeight = "top" | "middle" | "bottom";

/** "same" follows the Focus timer's backdrop; otherwise a backdrop key. */
export type RoomBackdropChoice = "same" | string;

export type TimerDragSurface = "solo" | "study-room" | "party-room";
export type TimerDragSlot = `${TimerDragSurface}:${FocusBackgroundViewport}`;

export interface TimerDragPoint {
  /** Normalized horizontal coordinate [0..1] within the safe draggable bounds. */
  x: number;
  /** Normalized vertical coordinate [0..1] within the safe draggable bounds. */
  y: number;
}

export interface TimerSurfaceSettings {
  align: TimerAlignChoice;
  height: TimerHeightChoice;
  /** Timer scale, 0.8–1.3. */
  size: number;
  density: TimerDensity;
  /** Extra darkening over image backdrops, 0–0.7. */
  dim: number;
  /** Image backdrop blur in CSS pixels, 0–16. */
  blur: number;
  /** Focus Room only (desktop viewport); the Focus timer always uses the selected backdrop. */
  backdrop: RoomBackdropChoice;
  /** Focus Room only (mobile viewport); defaults to "same". */
  mobileBackdrop?: RoomBackdropChoice;
}

export interface PresetOverride {
  position?: FocusTimerPosition;
  focalX?: number;
  focalY?: number;
}

export interface FocusTimerCustomization {
  version: 1;
  solo: TimerSurfaceSettings;
  room: TimerSurfaceSettings;
  /** Keyed by backdrop key: "classic" or "official:<id>". */
  presets: Record<string, PresetOverride>;
  /** Freeform dragged timer positions keyed by `<surface>:<viewport>`. */
  freePositions?: Partial<Record<TimerDragSlot, TimerDragPoint>>;
}

export const TIMER_SIZE_MIN = 0.8;
export const TIMER_SIZE_MAX = 1.3;
export const BACKDROP_DIM_MAX = 0.7;
export const BACKDROP_BLUR_MAX = 16;

const ALIGN_CHOICES: readonly TimerAlignChoice[] = ["backdrop", "left", "center", "right"];
const HEIGHT_CHOICES: readonly TimerHeightChoice[] = ["backdrop", "top", "middle", "bottom"];

/** The Focus timer follows each backdrop's own composition by default. */
export const DEFAULT_SOLO_SETTINGS: TimerSurfaceSettings = {
  align: "backdrop",
  height: "backdrop",
  size: 1,
  density: "default",
  dim: 0,
  blur: 0,
  backdrop: "same",
};

/** The Focus Room docks its timer at the bottom centre by default. */
export const DEFAULT_ROOM_SETTINGS: TimerSurfaceSettings = {
  ...DEFAULT_SOLO_SETTINGS,
  align: "center",
  height: "bottom",
};

export const DEFAULT_FOCUS_TIMER_CUSTOMIZATION: FocusTimerCustomization = {
  version: 1,
  solo: DEFAULT_SOLO_SETTINGS,
  room: DEFAULT_ROOM_SETTINGS,
  presets: {},
};

export function defaultSurfaceSettings(surface: TimerSurface): TimerSurfaceSettings {
  return surface === "room" ? DEFAULT_ROOM_SETTINGS : DEFAULT_SOLO_SETTINGS;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100));
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

const BACKDROP_KEY = /^(classic|official:\d+|custom:\d+)$/;
const PRESET_KEY = /^(classic|official:\d+)$/;
const DRAG_SLOT_KEY = /^(solo|study-room|party-room):(desktop|mobile)$/;

export function isPresetKey(key: string): boolean {
  return PRESET_KEY.test(key);
}

export function isTimerDragSlot(key: string): key is TimerDragSlot {
  return DRAG_SLOT_KEY.test(key);
}

export function normalizeSurfaceSettings(
  raw: unknown,
  surface: TimerSurface
): TimerSurfaceSettings {
  const fallback = defaultSurfaceSettings(surface);
  if (!raw || typeof raw !== "object") return fallback;
  const value = raw as Record<string, unknown>;
  const backdrop =
    surface === "room" && typeof value.backdrop === "string" && BACKDROP_KEY.test(value.backdrop)
      ? value.backdrop
      : "same";
  const mobileBackdrop =
    surface === "room" &&
    typeof value.mobileBackdrop === "string" &&
    BACKDROP_KEY.test(value.mobileBackdrop)
      ? value.mobileBackdrop
      : undefined;
  const result: TimerSurfaceSettings = {
    align: pick(value.align, ALIGN_CHOICES, fallback.align),
    height: pick(value.height, HEIGHT_CHOICES, fallback.height),
    size: clampNumber(value.size, TIMER_SIZE_MIN, TIMER_SIZE_MAX, fallback.size),
    density: value.density === "compact" ? "compact" : "default",
    dim: clampNumber(value.dim, 0, BACKDROP_DIM_MAX, fallback.dim),
    blur: clampNumber(value.blur, 0, BACKDROP_BLUR_MAX, fallback.blur),
    backdrop,
  };
  if (mobileBackdrop && mobileBackdrop !== "same") {
    result.mobileBackdrop = mobileBackdrop;
  }
  return result;
}

export function normalizeDragPoint(raw: unknown): TimerDragPoint | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.x !== "number" || !Number.isFinite(value.x)) return null;
  if (typeof value.y !== "number" || !Number.isFinite(value.y)) return null;
  return {
    x: Math.min(1, Math.max(0, Math.round(value.x * 10000) / 10000)),
    y: Math.min(1, Math.max(0, Math.round(value.y * 10000) / 10000)),
  };
}

export function normalizePresetOverride(raw: unknown): PresetOverride | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const next: PresetOverride = {};
  if (isValidTimerPosition(value.position)) next.position = value.position;
  if (typeof value.focalX === "number" && Number.isFinite(value.focalX))
    next.focalX = clampNumber(value.focalX, 0, 1, 0.5);
  if (typeof value.focalY === "number" && Number.isFinite(value.focalY))
    next.focalY = clampNumber(value.focalY, 0, 1, 0.5);
  return Object.keys(next).length > 0 ? next : null;
}

export function normalizeFocusTimerCustomization(raw: unknown): FocusTimerCustomization {
  if (!raw || typeof raw !== "object") return DEFAULT_FOCUS_TIMER_CUSTOMIZATION;
  const value = raw as Record<string, unknown>;
  const presets: Record<string, PresetOverride> = {};
  if (value.presets && typeof value.presets === "object") {
    for (const [key, override] of Object.entries(value.presets as Record<string, unknown>)) {
      if (!isPresetKey(key)) continue;
      const normalized = normalizePresetOverride(override);
      if (normalized) presets[key] = normalized;
    }
  }
  const freePositions: Partial<Record<TimerDragSlot, TimerDragPoint>> = {};
  if (value.freePositions && typeof value.freePositions === "object") {
    for (const [slot, rawPoint] of Object.entries(
      value.freePositions as Record<string, unknown>
    )) {
      if (!isTimerDragSlot(slot)) continue;
      const pt = normalizeDragPoint(rawPoint);
      if (pt) freePositions[slot] = pt;
    }
  }
  const normalized: FocusTimerCustomization = {
    version: 1,
    solo: normalizeSurfaceSettings(value.solo, "solo"),
    room: normalizeSurfaceSettings(value.room, "room"),
    presets,
  };
  if (Object.keys(freePositions).length > 0) {
    normalized.freePositions = freePositions;
  }
  return normalized;
}

// ─── Device storage (with same-tab and cross-tab change notification) ────────

let cachedRaw: string | null | undefined;
let cachedValue: FocusTimerCustomization = DEFAULT_FOCUS_TIMER_CUSTOMIZATION;

/** Stable snapshot for useSyncExternalStore: re-parses only when storage changes. */
export function loadFocusTimerCustomization(): FocusTimerCustomization {
  if (typeof window === "undefined") return DEFAULT_FOCUS_TIMER_CUSTOMIZATION;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(FOCUS_TIMER_CUSTOMIZATION_STORAGE_KEY);
  } catch {
    return cachedValue;
  }
  if (raw === cachedRaw) return cachedValue;
  cachedRaw = raw;
  try {
    cachedValue = raw
      ? normalizeFocusTimerCustomization(JSON.parse(raw))
      : DEFAULT_FOCUS_TIMER_CUSTOMIZATION;
  } catch {
    cachedValue = DEFAULT_FOCUS_TIMER_CUSTOMIZATION;
  }
  return cachedValue;
}

export function saveFocusTimerCustomization(next: FocusTimerCustomization): void {
  if (typeof window === "undefined") return;
  const normalized = normalizeFocusTimerCustomization(next);
  try {
    localStorage.setItem(FOCUS_TIMER_CUSTOMIZATION_STORAGE_KEY, JSON.stringify(normalized));
  } catch (err) {
    console.warn("[focus-timer-customization] Failed to save to localStorage:", err);
  }
  window.dispatchEvent(new Event(FOCUS_TIMER_CUSTOMIZATION_EVENT));
}

export function subscribeFocusTimerCustomization(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === FOCUS_TIMER_CUSTOMIZATION_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(FOCUS_TIMER_CUSTOMIZATION_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(FOCUS_TIMER_CUSTOMIZATION_EVENT, onChange);
  };
}

export function getServerFocusTimerCustomization(): FocusTimerCustomization {
  return DEFAULT_FOCUS_TIMER_CUSTOMIZATION;
}

// ─── Updates ────────────────────────────────────────────────────────────────

export function withSurfaceSettings(
  current: FocusTimerCustomization,
  surface: TimerSurface,
  patch: Partial<TimerSurfaceSettings>
): FocusTimerCustomization {
  return normalizeFocusTimerCustomization({
    ...current,
    [surface]: { ...current[surface], ...patch },
  });
}

export function withPresetOverride(
  current: FocusTimerCustomization,
  key: string,
  override: PresetOverride | null
): FocusTimerCustomization {
  const presets = { ...current.presets };
  const normalized = override ? normalizePresetOverride(override) : null;
  if (normalized && isPresetKey(key)) presets[key] = normalized;
  else delete presets[key];
  return { ...current, presets };
}

export function withFreePosition(
  current: FocusTimerCustomization,
  slot: TimerDragSlot,
  point: TimerDragPoint | null
): FocusTimerCustomization {
  const nextPositions: Partial<Record<TimerDragSlot, TimerDragPoint>> = {
    ...(current.freePositions ?? {}),
  };
  const normalized = point ? normalizeDragPoint(point) : null;
  if (normalized) nextPositions[slot] = normalized;
  else delete nextPositions[slot];
  return normalizeFocusTimerCustomization({
    ...current,
    freePositions: nextPositions,
  });
}

export function clearSurfaceFreePositions(
  current: FocusTimerCustomization,
  surface: TimerSurface,
  viewport?: FocusBackgroundViewport
): FocusTimerCustomization {
  if (!current.freePositions) return current;
  const nextPositions: Partial<Record<TimerDragSlot, TimerDragPoint>> = {
    ...current.freePositions,
  };
  const surfaces: TimerDragSurface[] =
    surface === "room" ? ["study-room", "party-room"] : ["solo"];
  const viewports: FocusBackgroundViewport[] = viewport ? [viewport] : ["desktop", "mobile"];
  for (const s of surfaces) {
    for (const vp of viewports) {
      delete nextPositions[`${s}:${vp}`];
    }
  }
  return normalizeFocusTimerCustomization({
    ...current,
    freePositions: nextPositions,
  });
}

export function getRoomBackdropForViewport(
  settings: TimerSurfaceSettings,
  viewport: FocusBackgroundViewport
): RoomBackdropChoice {
  return viewport === "mobile" ? (settings.mobileBackdrop ?? "same") : settings.backdrop;
}

// ─── Resolution ─────────────────────────────────────────────────────────────

export interface BackdropComposition {
  layoutKey: FocusTimerLayoutKey;
  position: FocusTimerPosition;
  focalX: number;
  focalY: number;
}

/** A built-in backdrop's composition with the person's preset override applied. */
export function applyPresetOverride(
  base: { layoutKey: string | null | undefined; position?: string | null; focalX?: number | null; focalY?: number | null },
  override: PresetOverride | null | undefined
): BackdropComposition {
  return {
    layoutKey: normalizeLayoutKey(base.layoutKey),
    position:
      override?.position ??
      (isValidTimerPosition(base.position) ? base.position : "auto"),
    focalX: override?.focalX ?? (typeof base.focalX === "number" ? base.focalX : 0.5),
    focalY: override?.focalY ?? (typeof base.focalY === "number" ? base.focalY : 0.5),
  };
}

/** Where the timer sits by default: low in the frame, clear of the artwork. */
export function defaultTimerHeight(): TimerHeight {
  return "bottom";
}

export interface ResolvedTimerPlacement {
  layoutKey: FocusTimerLayoutKey;
  align: TimerAlign;
  height: TimerHeight;
  size: number;
  density: TimerDensity;
  dim: number;
  blur: number;
}

/** Surface settings win over the backdrop; "backdrop" defers to it. */
export function resolveTimerPlacement(
  settings: TimerSurfaceSettings,
  composition: { layoutKey: string | null | undefined; position?: string | null; focalX?: number | null }
): ResolvedTimerPlacement {
  const layoutKey = normalizeLayoutKey(composition.layoutKey);
  return {
    layoutKey,
    align:
      settings.align === "backdrop"
        ? resolveEffectiveTimerPosition(composition.position, composition.focalX)
        : settings.align,
    height: settings.height === "backdrop" ? defaultTimerHeight() : settings.height,
    size: settings.size,
    density: settings.density,
    dim: settings.dim,
    blur: settings.blur,
  };
}

/** Outer vertical placement classes shared by the Solo layouts and the room dock. */
export function getTimerHeightClasses(height: TimerHeight): string {
  switch (height) {
    case "top":
      return "mb-auto mt-1 sm:mt-2";
    case "bottom":
      return "mt-auto mb-3 sm:mb-6 md:mb-8";
    case "middle":
    default:
      return "my-auto py-2";
  }
}

/** Scales the timer with its layout box so larger sizes push neighbours aside. */
export function getTimerScaleStyle(size: number | undefined): { zoom?: number } {
  return typeof size === "number" && size !== 1 ? { zoom: size } : {};
}

export const TIMER_ALIGN_LABELS: Record<TimerAlignChoice, string> = {
  backdrop: "Backdrop",
  left: "Left",
  center: "Centre",
  right: "Right",
};

export const TIMER_HEIGHT_LABELS: Record<TimerHeightChoice, string> = {
  backdrop: "Backdrop",
  top: "Top",
  middle: "Middle",
  bottom: "Bottom",
};
