import { STUDY_MODES } from "@/lib/timer-modes";
import type { FitRound } from "./time-fit";

export interface ModeSetting {
  key: string;
  label: string;
  type: "toggle" | "range" | "select";
  value: boolean | number | string;
  options?: string[];
  min?: number;
  max?: number;
  unit?: string;
}

export interface StudyMode {
  id: string;
  name: string;
  description: string;
  settings: ModeSetting[];
  isActive?: boolean;
}

export const STORAGE_KEY = "study_mode_config";

// Definitions live in lib/timer-modes.ts, shared with Sylf Native.
export const DEFAULT_MODES: StudyMode[] = STUDY_MODES.map((mode) => ({
  id: mode.id,
  name: mode.name,
  description: mode.description,
  isActive: mode.id === "pomodoro",
  settings: mode.settings.map((setting) => ({ ...setting })),
}));

export function restoreModes(raw: string | null): StudyMode[] {
  if (!raw) return DEFAULT_MODES;
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed?.modes)) return DEFAULT_MODES;
  const activeId =
    DEFAULT_MODES.find((mode) => parsed.modes.some((saved: { id?: string; isActive?: boolean }) => saved?.id === mode.id && saved.isActive))?.id ?? "pomodoro";
  return DEFAULT_MODES.map((mode) => {
    const saved = parsed.modes.find((item: { id?: string }) => item?.id === mode.id);
    return {
      ...mode,
      isActive: mode.id === activeId,
      settings: mode.settings.map((setting) => {
        const value = Array.isArray(saved?.settings) ? saved.settings.find((item: { key?: string }) => item?.key === setting.key)?.value : undefined;
        if (setting.type === "range" && typeof value === "number" && Number.isFinite(value))
          return { ...setting, value: Math.max(setting.min ?? 0, Math.min(setting.max ?? 100, Math.round(value))) };
        if (setting.type === "toggle" && typeof value === "boolean") return { ...setting, value };
        if (setting.type === "select" && typeof value === "string" && setting.options?.includes(value)) return { ...setting, value };
        return setting;
      }),
    };
  });
}

/** The exact persisted shape, unchanged. */
export function serializeModes(modes: StudyMode[]): string {
  return JSON.stringify({
    modes: modes.map((mode) => ({
      id: mode.id,
      name: mode.name,
      isActive: Boolean(mode.isActive),
      settings: mode.settings.map((setting) => ({ key: setting.key, value: setting.value })),
    })),
  });
}

const find = (mode: StudyMode, keys: string[]) => mode.settings.find((setting) => keys.includes(setting.key))?.value as number | undefined;

export type ModePlan =
  | { kind: "fixed"; rounds: FitRound[]; total: number }
  | { kind: "open"; adaptiveBreak: boolean; breakMinutes: number };

/** The session shape drawn on the dial, from the mode's live settings only. */
export function modePlan(mode: StudyMode): ModePlan {
  const focus = find(mode, ["focusDuration", "workDuration", "sessionLength", "sprintDuration"]);
  if (!focus) {
    const auto = mode.settings.find((setting) => setting.key === "autoScaleBreak")?.value === true;
    return { kind: "open", adaptiveBreak: auto, breakMinutes: find(mode, ["defaultBreak"]) ?? 0 };
  }
  const rest = find(mode, ["shortBreak", "breakDuration", "rewardBreak", "breakLength", "restDuration"]) ?? 1;
  const count = Math.max(1, Math.min(find(mode, ["sessionsBeforeLong", "cycles", "totalSprints"]) ?? 1, 12));
  const longBreak = mode.id === "pomodoro" ? find(mode, ["longBreak"]) : undefined;
  const rounds = Array.from({ length: count }, (_, index) => ({ focus, rest: longBreak !== undefined && index === count - 1 ? longBreak : rest }));
  return { kind: "fixed", rounds, total: rounds.reduce((sum, round) => sum + round.focus + round.rest, 0) };
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}
