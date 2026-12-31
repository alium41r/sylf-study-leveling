/** A stand-in for the running world: the state the interface reads, and every call it can make. */
import { act } from "@testing-library/react";
import { vi } from "vitest";
import type { ActionResult, WorldEngine, WorldProgress, WorldUiState } from "@/lib/world/contracts";
import { DEFAULT_LOOK } from "@/lib/world/actors/looks";
import { DEFAULT_SETTINGS } from "@/lib/world/ui/settings";

export const progress = (patch: Partial<WorldProgress> = {}): WorldProgress => ({
  chapter: 1, startedAt: "2026-12-01T00:00:00.000Z", tasks: [], levelMet: true, ready: false,
  sylph: 1000, level: 4, rank: "E", currentXp: 0, xpToNextLevel: 100,
  owned: [], quests: [], questsDone: [], job: null, jobsDone: 0,
  stock: { "good:streak-shield": 0, "good:warm-tea": 0, "good:day-off": 0, "good:candle": 0 }, candle: null, ...patch,
});

export function fake(patch: Record<string, unknown> = {}) {
  let state = {
    phase: "ready", progress: 1, progressLabel: "", error: null, mode: "explore", paused: false, island: "dawnreach",
    prompt: null, dialog: null, toast: null, save: "saved", bag: { earth: 1200, timber: 30, stone: 20, lumen: 4 }, echoes: [], guide: [], seated: false, desk: null, friends: [], waves: 0,
    name: "Aurelia", avatar: { ...DEFAULT_LOOK }, wear: { head: null, neck: null, back: null }, promise: "", letter: "",
    pet: { kind: "dragon", name: "Ember", mode: "home", at: null, wear: [] }, petCard: false, story: progress(), scene: null,
    busy: false, panelRequest: null, savedBlueprints: [], settings: { ...DEFAULT_SETTINGS }, build: { pending: null, draft: false },
    ...patch,
  } as unknown as WorldUiState;
  const listeners = new Set<() => void>();
  const ok = () => vi.fn(async (..._args: unknown[]): Promise<ActionResult> => ({ ok: true }));
  const engine = {
    getState: () => state,
    subscribe: (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener)),
    start: vi.fn(async () => {}), dispose: vi.fn(), setPaused: vi.fn(), interact: vi.fn(), closeDialog: vi.fn(), travel: vi.fn(),
    setSettings: vi.fn(), setAvatar: vi.fn(), rename: vi.fn(), unstick: vi.fn(), setInsets: vi.fn(), anchor: vi.fn(() => null), mapOf: vi.fn(() => null), whereabouts: vi.fn(() => null), setBuild: vi.fn(),
    enterBuild: vi.fn(), saveNow: vi.fn(async () => {}), resolveConflict: vi.fn(async () => {}), deleteBlueprint: vi.fn(),
    setWear: vi.fn(), setPetWear: vi.fn(), tellPet: vi.fn(), closePetCard: vi.fn(), setPromise: vi.fn(), setLetter: vi.fn(),
    beginStory: vi.fn(), advanceScene: vi.fn(), skipScene: vi.fn(), clearPanelRequest: vi.fn(),
    standUp: vi.fn(), takeDesk: vi.fn(), setStudy: vi.fn(), setCompany: vi.fn(), moveCompanion: vi.fn(), waveCompanion: vi.fn(), wave: vi.fn(), visit: vi.fn(), presence: vi.fn(() => null),
    buy: ok(), finishChapter: ok(), finishQuest: ok(), takeJob: ok(), finishJob: ok(), leaveJob: ok(), lightCandle: ok(), takePhoto: vi.fn(async (): Promise<Blob | null> => new Blob(["x"], { type: "image/jpeg" })),
  };
  const set = (next: Record<string, unknown>) => act(() => {
    state = { ...state, ...next } as WorldUiState;
    listeners.forEach((listener) => listener());
  });
  return { engine, set, typed: engine as unknown as WorldEngine };
}
