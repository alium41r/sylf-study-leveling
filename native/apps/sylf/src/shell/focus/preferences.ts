import { useSyncExternalStore } from "react";
import { modes } from "@sylf/shared";
import type { CustomIntervalSettings, SessionLength, SessionMode, StudySessionStorage } from "@sylf/spaces";
import { normalizeMixLayers, clampAudioVolume, type AmbientMixLayer } from "../audio/mixer";
import { isBuiltinSceneId, type BuiltinSceneId } from "./scenes/catalog";

export type TimerStyleId = "dial" | "digital" | "numerals" | "compact";
export type TimerFontFamily = "system" | "instrument" | "voice";
export type TimerPosition =
  | "auto"
  | "upper"
  | "center"
  | "lower"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export type BackdropSource = "classic" | "scene" | "official" | "custom" | "local";
export type FocusToolId = "audio" | "checklist" | "scratchpad" | "calculator" | "sylvie" | "quest";
export type FocusThemeOverride = "app" | "dark" | "light";

export interface FocusBackdropPreference {
  source: BackdropSource;
  id: BuiltinSceneId | number | null;
  localUri?: string | null;
  localName?: string | null;
  scrimOpacity: number;
  dimAmount: number;
  focalX: number;
  focalY: number;
}

export interface FocusTimerAppearance {
  style: TimerStyleId;
  font: TimerFontFamily;
  /** Numeric scale between 0.75 and 1.4 (default 1). */
  scale: number;
  position: TimerPosition;
  hideTime: boolean;
  showSeconds: boolean;
  showPhaseBar: boolean;
  showSubjectContext: boolean;
  showStudiedToday: boolean;
  showChecklistProgress: boolean;
  zenAutoHide: boolean;
  zenDelaySec: number;
  showToolRail: boolean;
}

export interface FocusDistractionPreferences {
  quietModeDefault: boolean;
  breakChime: boolean;
  returnReminder: boolean;
  keepAwake: boolean;
  awayThresholdSec: number;
}

export type ToolbarOrientation = "horizontal" | "vertical";

/** Where the tool dock floats and how its windows behave. Device furniture, so presets and Restore defaults keep it. */
export interface FocusToolbarPreferences {
  /** The dock's position as a fraction of the room it can move in: 0 is the left or top edge, 1 the right or bottom. Null is the default corner. */
  x: number | null;
  y: number | null;
  orientation: ToolbarOrientation;
  /** Several tools open side by side as windows; off, opening one tool closes the others. */
  multiWindow: boolean;
}

/** Eye and device comfort: a dimmer laid over the whole Focus Space, every backdrop and both modes alike, and how much
 *  energy the space may spend. */
export interface FocusComfortPreferences {
  dimScreen: boolean;
  /** How dark the dimmer is, 0.15 to 0.85. */
  dimLevel: number;
  /** A warm amber cast over the dimmer, 0 (none) to 1. */
  warmth: number;
  /** Low power: nothing in the Focus Space animates without end (scene drift, level meters), so between the clock's
   *  ticks the screen holds still and the device can idle. On by default. */
  lowPower: boolean;
}

export interface FocusVibePreferences {
  themeOverride: FocusThemeOverride;
}

export interface FocusSylvieSharingPreferences {
  includeQuest: boolean;
  includeGoal: boolean;
  includeTimer: boolean;
  includeObjectives: boolean;
  includeScratchpad: boolean;
}

export interface FocusPreset {
  id: string;
  name: string;
  description?: string;
  builtin?: boolean;
  mode?: SessionMode;
  lengthMinutes?: SessionLength;
  customIntervals?: CustomIntervalSettings;
  backdrop: FocusBackdropPreference;
  timer: FocusTimerAppearance;
  distraction: FocusDistractionPreferences;
  vibe: FocusVibePreferences;
  audioMix?: {
    masterVolume: number;
    muted: boolean;
    layers: AmbientMixLayer[];
  };
  openToolsDefault?: FocusToolId[];
}

export interface FocusPreferences {
  version: 1;
  activePresetId: string | null;
  backdrop: FocusBackdropPreference;
  timer: FocusTimerAppearance;
  distraction: FocusDistractionPreferences;
  vibe: FocusVibePreferences;
  sylvieSharing: FocusSylvieSharingPreferences;
  toolbar: FocusToolbarPreferences;
  comfort: FocusComfortPreferences;
  customPresets: FocusPreset[];
}

export const FOCUS_PREFERENCES_STORAGE_KEY = "sylf.native.focus-preferences.v1";
const LEGACY_SCALE_MAP: Record<string, number> = { compact: 0.85, balanced: 1, hero: 1.2 };

export const DEFAULT_BACKDROP: FocusBackdropPreference = {
  source: "scene",
  id: "lake",
  localUri: null,
  localName: null,
  scrimOpacity: 0.34,
  dimAmount: 0,
  focalX: 50,
  focalY: 50,
};

export const DEFAULT_TIMER_APPEARANCE: FocusTimerAppearance = {
  style: "dial",
  font: "instrument",
  scale: 1,
  position: "center",
  hideTime: false,
  showSeconds: true,
  showPhaseBar: true,
  showSubjectContext: true,
  showStudiedToday: true,
  showChecklistProgress: true,
  zenAutoHide: false,
  zenDelaySec: 5,
  showToolRail: true,
};

export const DEFAULT_DISTRACTION_PREFS: FocusDistractionPreferences = {
  quietModeDefault: false,
  breakChime: true,
  returnReminder: true,
  keepAwake: false,
  awayThresholdSec: 10,
};

export const DEFAULT_VIBE_PREFS: FocusVibePreferences = {
  themeOverride: "app",
};

export const DEFAULT_SYLVIE_SHARING: FocusSylvieSharingPreferences = {
  includeQuest: true,
  includeGoal: true,
  includeTimer: true,
  includeObjectives: true,
  includeScratchpad: false,
};

export const DEFAULT_TOOLBAR_PREFS: FocusToolbarPreferences = {
  x: null,
  y: null,
  orientation: "horizontal",
  multiWindow: true,
};

export const DEFAULT_COMFORT_PREFS: FocusComfortPreferences = {
  dimScreen: false,
  dimLevel: 0.45,
  warmth: 0,
  lowPower: true,
};

export const DEFAULT_FOCUS_PREFERENCES: FocusPreferences = {
  version: 1,
  activePresetId: "alpine-dial",
  backdrop: DEFAULT_BACKDROP,
  timer: DEFAULT_TIMER_APPEARANCE,
  distraction: DEFAULT_DISTRACTION_PREFS,
  vibe: DEFAULT_VIBE_PREFS,
  sylvieSharing: DEFAULT_SYLVIE_SHARING,
  toolbar: DEFAULT_TOOLBAR_PREFS,
  comfort: DEFAULT_COMFORT_PREFS,
  customPresets: [],
};

export const BUILTIN_FOCUS_PRESETS: readonly FocusPreset[] = [
  {
    id: "alpine-dial",
    name: "Alpine Dawn Dial",
    description: "Classic scenic mountain lake with precision dial",
    builtin: true,
    mode: "countdown",
    lengthMinutes: 25,
    backdrop: { ...DEFAULT_BACKDROP },
    timer: { ...DEFAULT_TIMER_APPEARANCE },
    distraction: { ...DEFAULT_DISTRACTION_PREFS },
    vibe: { themeOverride: "app" },
    audioMix: { masterVolume: 0.75, muted: false, layers: [] },
  },
  {
    id: "minimal-digital",
    name: "Minimal Digital",
    description: "Containerless floating readout over a hushed canvas",
    builtin: true,
    mode: "countdown",
    lengthMinutes: 25,
    backdrop: { source: "scene", id: "deep-night", scrimOpacity: 0.25, dimAmount: 0, focalX: 50, focalY: 50 },
    timer: { ...DEFAULT_TIMER_APPEARANCE, style: "digital", font: "system", scale: 1.1 },
    distraction: { ...DEFAULT_DISTRACTION_PREFS, quietModeDefault: true },
    vibe: { themeOverride: "dark" },
    audioMix: { masterVolume: 0.7, muted: false, layers: [] },
  },
  {
    id: "deep-stem-pomodoro",
    name: "Deep STEM Pomodoro",
    description: "Structured 25/5 dial over Cedar mist + warm library acoustics",
    builtin: true,
    mode: "pomodoro",
    backdrop: { source: "scene", id: "cedars", scrimOpacity: 0.4, dimAmount: 0.1, focalX: 50, focalY: 50 },
    timer: { ...DEFAULT_TIMER_APPEARANCE, style: "dial", font: "instrument", scale: 1.0 },
    distraction: { ...DEFAULT_DISTRACTION_PREFS, quietModeDefault: true },
    vibe: { themeOverride: "dark" },
    audioMix: {
      masterVolume: 0.75,
      muted: false,
      layers: [
        { id: "rain", volume: 0.55 },
        { id: "brown-noise", volume: 0.35 },
      ],
    },
  },
  {
    id: "editorial-aurora",
    name: "Quiet Aurora",
    description: "Warm editorial serif numerals over boreal glow",
    builtin: true,
    mode: "deepwork",
    backdrop: { source: "scene", id: "aurora-drift", scrimOpacity: 0.35, dimAmount: 0.05, focalX: 50, focalY: 50 },
    timer: { ...DEFAULT_TIMER_APPEARANCE, style: "numerals", font: "voice", scale: 1.05, zenAutoHide: true, zenDelaySec: 6 },
    distraction: { ...DEFAULT_DISTRACTION_PREFS },
    vibe: { themeOverride: "dark" },
    audioMix: {
      masterVolume: 0.65,
      muted: false,
      layers: [{ id: "fireplace", volume: 0.45 }],
    },
  },
];

const VALID_STYLES = new Set<TimerStyleId>(["dial", "digital", "numerals", "compact"]);
const LEGACY_STYLE_ALIASES: Record<string, TimerStyleId> = {
  ring: "dial",
  editorial: "numerals",
  horizon: "compact",
};
const VALID_FONTS = new Set<TimerFontFamily>(["system", "instrument", "voice"]);
const VALID_POSITIONS = new Set<TimerPosition>([
  "auto",
  "upper",
  "center",
  "lower",
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
]);
const VALID_TOOLS = new Set<FocusToolId>(["audio", "checklist", "scratchpad", "calculator", "sylvie", "quest"]);

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function parseBackdrop(raw: unknown): FocusBackdropPreference {
  if (!raw || typeof raw !== "object") return DEFAULT_BACKDROP;
  const candidate = raw as Partial<FocusBackdropPreference>;
  let source: BackdropSource =
    candidate.source === "classic" ||
    candidate.source === "scene" ||
    candidate.source === "official" ||
    candidate.source === "custom" ||
    candidate.source === "local"
      ? candidate.source
      : "scene";
  let id: BuiltinSceneId | number | null = candidate.id ?? null;
  const localUri = typeof candidate.localUri === "string" && (candidate.localUri.startsWith("data:image/") || candidate.localUri.startsWith("blob:"))
    ? candidate.localUri
    : null;
  const localName = typeof candidate.localName === "string" ? candidate.localName.slice(0, 80) : null;

  if (source === "scene") {
    if (!isBuiltinSceneId(id)) {
      id = DEFAULT_BACKDROP.id;
    }
  } else if (source === "official" || source === "custom") {
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
      source = "classic";
      id = null;
    }
  } else if (source === "local") {
    if (!localUri) {
      source = "scene";
      id = DEFAULT_BACKDROP.id;
    } else {
      id = null;
    }
  } else {
    id = null;
  }

  return {
    source,
    id,
    ...(localUri ? { localUri } : {}),
    ...(localName ? { localName } : {}),
    scrimOpacity: clamp(candidate.scrimOpacity, 0.05, 0.85, DEFAULT_BACKDROP.scrimOpacity),
    dimAmount: clamp(candidate.dimAmount, 0, 0.75, DEFAULT_BACKDROP.dimAmount),
    focalX: clamp(candidate.focalX, 0, 100, DEFAULT_BACKDROP.focalX),
    focalY: clamp(candidate.focalY, 0, 100, DEFAULT_BACKDROP.focalY),
  };
}

function parseTimerStyle(raw: unknown): TimerStyleId {
  if (typeof raw !== "string") return DEFAULT_TIMER_APPEARANCE.style;
  if (VALID_STYLES.has(raw as TimerStyleId)) return raw as TimerStyleId;
  return LEGACY_STYLE_ALIASES[raw] ?? DEFAULT_TIMER_APPEARANCE.style;
}

function parseScale(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return clamp(raw, 0.75, 1.4, DEFAULT_TIMER_APPEARANCE.scale);
  if (typeof raw === "string" && raw in LEGACY_SCALE_MAP) return LEGACY_SCALE_MAP[raw]!;
  return DEFAULT_TIMER_APPEARANCE.scale;
}

function parseTimer(raw: unknown): FocusTimerAppearance {
  if (!raw || typeof raw !== "object") return DEFAULT_TIMER_APPEARANCE;
  const candidate = raw as Partial<FocusTimerAppearance>;
  return {
    style: parseTimerStyle(candidate.style),
    font: VALID_FONTS.has(candidate.font as TimerFontFamily) ? (candidate.font as TimerFontFamily) : DEFAULT_TIMER_APPEARANCE.font,
    scale: parseScale(candidate.scale),
    position: VALID_POSITIONS.has(candidate.position as TimerPosition) ? (candidate.position as TimerPosition) : DEFAULT_TIMER_APPEARANCE.position,
    hideTime: typeof candidate.hideTime === "boolean" ? candidate.hideTime : DEFAULT_TIMER_APPEARANCE.hideTime,
    showSeconds: typeof candidate.showSeconds === "boolean" ? candidate.showSeconds : DEFAULT_TIMER_APPEARANCE.showSeconds,
    showPhaseBar: typeof candidate.showPhaseBar === "boolean" ? candidate.showPhaseBar : DEFAULT_TIMER_APPEARANCE.showPhaseBar,
    showSubjectContext: typeof candidate.showSubjectContext === "boolean" ? candidate.showSubjectContext : DEFAULT_TIMER_APPEARANCE.showSubjectContext,
    showStudiedToday: typeof candidate.showStudiedToday === "boolean" ? candidate.showStudiedToday : DEFAULT_TIMER_APPEARANCE.showStudiedToday,
    showChecklistProgress: typeof candidate.showChecklistProgress === "boolean" ? candidate.showChecklistProgress : DEFAULT_TIMER_APPEARANCE.showChecklistProgress,
    zenAutoHide: typeof candidate.zenAutoHide === "boolean" ? candidate.zenAutoHide : DEFAULT_TIMER_APPEARANCE.zenAutoHide,
    zenDelaySec: Math.round(clamp(candidate.zenDelaySec, 3, 30, DEFAULT_TIMER_APPEARANCE.zenDelaySec)),
    showToolRail: typeof candidate.showToolRail === "boolean" ? candidate.showToolRail : DEFAULT_TIMER_APPEARANCE.showToolRail,
  };
}

function parseDistraction(raw: unknown): FocusDistractionPreferences {
  if (!raw || typeof raw !== "object") return DEFAULT_DISTRACTION_PREFS;
  const candidate = raw as Partial<FocusDistractionPreferences>;
  return {
    quietModeDefault: typeof candidate.quietModeDefault === "boolean" ? candidate.quietModeDefault : DEFAULT_DISTRACTION_PREFS.quietModeDefault,
    breakChime: typeof candidate.breakChime === "boolean" ? candidate.breakChime : DEFAULT_DISTRACTION_PREFS.breakChime,
    returnReminder: typeof candidate.returnReminder === "boolean" ? candidate.returnReminder : DEFAULT_DISTRACTION_PREFS.returnReminder,
    keepAwake: typeof candidate.keepAwake === "boolean" ? candidate.keepAwake : DEFAULT_DISTRACTION_PREFS.keepAwake,
    awayThresholdSec: Math.round(clamp(candidate.awayThresholdSec, 5, 60, DEFAULT_DISTRACTION_PREFS.awayThresholdSec)),
  };
}

function parseVibe(raw: unknown): FocusVibePreferences {
  if (!raw || typeof raw !== "object") return DEFAULT_VIBE_PREFS;
  const candidate = raw as Partial<FocusVibePreferences>;
  const themeOverride: FocusThemeOverride =
    candidate.themeOverride === "dark" || candidate.themeOverride === "light" || candidate.themeOverride === "app"
      ? candidate.themeOverride
      : "app";
  return { themeOverride };
}

function parseSharing(raw: unknown): FocusSylvieSharingPreferences {
  if (!raw || typeof raw !== "object") return DEFAULT_SYLVIE_SHARING;
  const candidate = raw as Partial<FocusSylvieSharingPreferences>;
  return {
    includeQuest: typeof candidate.includeQuest === "boolean" ? candidate.includeQuest : DEFAULT_SYLVIE_SHARING.includeQuest,
    includeGoal: typeof candidate.includeGoal === "boolean" ? candidate.includeGoal : DEFAULT_SYLVIE_SHARING.includeGoal,
    includeTimer: typeof candidate.includeTimer === "boolean" ? candidate.includeTimer : DEFAULT_SYLVIE_SHARING.includeTimer,
    includeObjectives: typeof candidate.includeObjectives === "boolean" ? candidate.includeObjectives : DEFAULT_SYLVIE_SHARING.includeObjectives,
    includeScratchpad: typeof candidate.includeScratchpad === "boolean" ? candidate.includeScratchpad : DEFAULT_SYLVIE_SHARING.includeScratchpad,
  };
}

function parseFraction(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : null;
}

export function parseToolbar(raw: unknown): FocusToolbarPreferences {
  if (!raw || typeof raw !== "object") return DEFAULT_TOOLBAR_PREFS;
  const candidate = raw as Partial<FocusToolbarPreferences>;
  const x = parseFraction(candidate.x);
  const y = parseFraction(candidate.y);
  return {
    // A position is a pair: half of one means the default corner.
    x: x !== null && y !== null ? x : null,
    y: x !== null && y !== null ? y : null,
    orientation: candidate.orientation === "vertical" ? "vertical" : "horizontal",
    multiWindow: typeof candidate.multiWindow === "boolean" ? candidate.multiWindow : DEFAULT_TOOLBAR_PREFS.multiWindow,
  };
}

export function parseComfort(raw: unknown): FocusComfortPreferences {
  if (!raw || typeof raw !== "object") return DEFAULT_COMFORT_PREFS;
  const candidate = raw as Partial<FocusComfortPreferences>;
  return {
    dimScreen: typeof candidate.dimScreen === "boolean" ? candidate.dimScreen : DEFAULT_COMFORT_PREFS.dimScreen,
    dimLevel: clamp(candidate.dimLevel, 0.15, 0.85, DEFAULT_COMFORT_PREFS.dimLevel),
    warmth: clamp(candidate.warmth, 0, 1, DEFAULT_COMFORT_PREFS.warmth),
    lowPower: typeof candidate.lowPower === "boolean" ? candidate.lowPower : DEFAULT_COMFORT_PREFS.lowPower,
  };
}

function parsePreset(raw: unknown): FocusPreset | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<FocusPreset>;
  if (typeof p.id !== "string" || !p.id.trim() || typeof p.name !== "string" || !p.name.trim()) return null;
  const mode: SessionMode | undefined =
    p.mode === "countdown" || p.mode === "custom" || modes.isStudyModeId(p.mode) ? p.mode : undefined;
  const lengthMinutes: SessionLength | undefined =
    p.lengthMinutes === null || (typeof p.lengthMinutes === "number" && p.lengthMinutes > 0 && Number.isFinite(p.lengthMinutes))
      ? p.lengthMinutes
      : undefined;
  const openToolsDefault = Array.isArray(p.openToolsDefault)
    ? p.openToolsDefault.filter((item): item is FocusToolId => VALID_TOOLS.has(item as FocusToolId))
    : undefined;
  return {
    id: p.id.trim().slice(0, 64),
    name: p.name.trim().slice(0, 48),
    ...(typeof p.description === "string" && p.description.trim() ? { description: p.description.trim().slice(0, 100) } : {}),
    ...(mode ? { mode } : {}),
    ...(lengthMinutes !== undefined ? { lengthMinutes } : {}),
    ...(p.customIntervals ? { customIntervals: modes.normalizeCustomIntervals(p.customIntervals) } : {}),
    backdrop: parseBackdrop(p.backdrop),
    timer: parseTimer(p.timer),
    distraction: parseDistraction(p.distraction),
    vibe: parseVibe(p.vibe),
    ...(p.audioMix
      ? {
          audioMix: {
            masterVolume: clampAudioVolume(p.audioMix.masterVolume, 0.8),
            muted: Boolean(p.audioMix.muted),
            layers: normalizeMixLayers(p.audioMix.layers),
          },
        }
      : {}),
    ...(openToolsDefault?.length ? { openToolsDefault } : {}),
  };
}

export function parseFocusPreferences(raw: unknown): FocusPreferences {
  if (!raw || typeof raw !== "object") return DEFAULT_FOCUS_PREFERENCES;
  const candidate = raw as Partial<FocusPreferences>;
  if (candidate.version !== 1) return DEFAULT_FOCUS_PREFERENCES;
  const customPresets = Array.isArray(candidate.customPresets)
    ? candidate.customPresets.map(parsePreset).filter((item): item is FocusPreset => item !== null).slice(0, 12)
    : [];
  const activePresetId =
    typeof candidate.activePresetId === "string" &&
    (BUILTIN_FOCUS_PRESETS.some((p) => p.id === candidate.activePresetId) || customPresets.some((p) => p.id === candidate.activePresetId))
      ? candidate.activePresetId
      : null;

  return {
    version: 1,
    activePresetId,
    backdrop: parseBackdrop(candidate.backdrop),
    timer: parseTimer(candidate.timer),
    distraction: parseDistraction(candidate.distraction),
    vibe: parseVibe(candidate.vibe),
    sylvieSharing: parseSharing(candidate.sylvieSharing),
    toolbar: parseToolbar(candidate.toolbar),
    comfort: parseComfort(candidate.comfort),
    customPresets,
  };
}

export function focusStorageKey(accountId: number | null): string {
  return accountId && accountId > 0 ? `${FOCUS_PREFERENCES_STORAGE_KEY}.u${accountId}` : FOCUS_PREFERENCES_STORAGE_KEY;
}

export function createFocusPreferencesStore(initialStorage?: StudySessionStorage) {
  let storage = initialStorage;
  let accountId: number | null = null;
  let presetSeq = 0;

  const readKey = (acct: number | null): FocusPreferences => {
    try {
      const raw = storage?.getItem(focusStorageKey(acct));
      return raw ? parseFocusPreferences(JSON.parse(raw)) : DEFAULT_FOCUS_PREFERENCES;
    } catch {
      return DEFAULT_FOCUS_PREFERENCES;
    }
  };

  let state: FocusPreferences = readKey(accountId);
  const listeners = new Set<() => void>();

  const persist = () => {
    try {
      storage?.setItem(focusStorageKey(accountId), JSON.stringify(state));
    } catch {
      // Non-fatal if storage quota is full.
    }
  };

  const commit = (next: FocusPreferences) => {
    state = next;
    persist();
    listeners.forEach((listener) => listener());
  };

  const allPresets = () => [...BUILTIN_FOCUS_PRESETS, ...state.customPresets];

  return {
    attachStorage(nextStorage: StudySessionStorage) {
      storage = nextStorage;
      state = readKey(accountId);
      listeners.forEach((listener) => listener());
    },
    setAccountId(nextAccountId: number | null) {
      const normalized = nextAccountId && nextAccountId > 0 ? nextAccountId : null;
      if (normalized === accountId) return;
      accountId = normalized;
      state = readKey(accountId);
      listeners.forEach((listener) => listener());
    },
    remindersFor(ownerId: number | null): boolean {
      const normalized = ownerId && ownerId > 0 ? ownerId : null;
      if (normalized === accountId) return state.distraction.returnReminder;
      return readKey(normalized).distraction.returnReminder;
    },
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    allPresets,
    setBackdrop(patch: Partial<FocusBackdropPreference>) {
      const backdrop = parseBackdrop({ ...state.backdrop, ...patch });
      commit({ ...state, activePresetId: null, backdrop });
    },
    setTimer(patch: Partial<FocusTimerAppearance>) {
      const timer = parseTimer({ ...state.timer, ...patch });
      commit({ ...state, activePresetId: null, timer });
    },
    setDistraction(patch: Partial<FocusDistractionPreferences>) {
      const distraction = parseDistraction({ ...state.distraction, ...patch });
      commit({ ...state, distraction });
    },
    setVibe(patch: Partial<FocusVibePreferences>) {
      const vibe = parseVibe({ ...state.vibe, ...patch });
      commit({ ...state, activePresetId: null, vibe });
    },
    setSylvieSharing(patch: Partial<FocusSylvieSharingPreferences>) {
      const sylvieSharing = parseSharing({ ...state.sylvieSharing, ...patch });
      commit({ ...state, sylvieSharing });
    },
    setToolbar(patch: Partial<FocusToolbarPreferences>) {
      const toolbar = parseToolbar({ ...state.toolbar, ...patch });
      commit({ ...state, toolbar });
    },
    setComfort(patch: Partial<FocusComfortPreferences>) {
      const comfort = parseComfort({ ...state.comfort, ...patch });
      commit({ ...state, comfort });
    },
    applyPreset(id: string): FocusPreset | null {
      const preset = allPresets().find((item) => item.id === id) ?? null;
      if (!preset) return null;
      commit({
        ...state,
        activePresetId: preset.id,
        backdrop: parseBackdrop(preset.backdrop),
        timer: parseTimer(preset.timer),
        distraction: parseDistraction(preset.distraction),
        vibe: parseVibe(preset.vibe),
      });
      return preset;
    },
    saveCustomPreset(input: {
      name: string;
      mode?: SessionMode;
      lengthMinutes?: SessionLength;
      customIntervals?: CustomIntervalSettings;
      audioMix?: { masterVolume: number; muted: boolean; layers: AmbientMixLayer[] };
      openToolsDefault?: FocusToolId[];
    }): FocusPreset | null {
      const trimmed = input.name.trim().slice(0, 48);
      if (!trimmed) return null;
      const preset = parsePreset({
        id: `custom-${(++presetSeq).toString(36)}-${state.customPresets.length}`,
        name: trimmed,
        mode: input.mode,
        lengthMinutes: input.lengthMinutes,
        customIntervals: input.customIntervals,
        backdrop: state.backdrop,
        timer: state.timer,
        distraction: state.distraction,
        vibe: state.vibe,
        audioMix: input.audioMix,
        openToolsDefault: input.openToolsDefault,
      });
      if (!preset) return null;
      const nextCustom = [preset, ...state.customPresets.filter((item) => item.name.toLowerCase() !== trimmed.toLowerCase())].slice(0, 12);
      commit({ ...state, activePresetId: preset.id, customPresets: nextCustom });
      return preset;
    },
    deleteCustomPreset(id: string): boolean {
      const nextCustom = state.customPresets.filter((item) => item.id !== id);
      if (nextCustom.length === state.customPresets.length) return false;
      commit({
        ...state,
        activePresetId: state.activePresetId === id ? null : state.activePresetId,
        customPresets: nextCustom,
      });
      return true;
    },
    restoreDefaults() {
      commit({
        ...DEFAULT_FOCUS_PREFERENCES,
        customPresets: state.customPresets,
        sylvieSharing: state.sylvieSharing,
        toolbar: state.toolbar,
        comfort: state.comfort,
      });
    },
  };
}

export const focusPreferencesStore = createFocusPreferencesStore();
export const useFocusPreferences = () =>
  useSyncExternalStore(focusPreferencesStore.subscribe, focusPreferencesStore.state, focusPreferencesStore.state);
