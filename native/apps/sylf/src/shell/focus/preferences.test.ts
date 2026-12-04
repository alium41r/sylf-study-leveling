import { describe, expect, it } from "vitest";
import {
  BUILTIN_FOCUS_PRESETS,
  FOCUS_PREFERENCES_STORAGE_KEY,
  createFocusPreferencesStore,
  focusStorageKey,
  parseFocusPreferences,
} from "./preferences";

function memStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe("FocusPreferencesStore", () => {
  it("loads Alpine dawn dial defaults safely when storage is empty or corrupted", () => {
    const empty = createFocusPreferencesStore(memStorage());
    expect(empty.state().activePresetId).toBe("alpine-dial");
    expect(empty.state().backdrop).toMatchObject({ source: "scene", id: "lake" });
    expect(empty.state().timer.style).toBe("dial");
    expect(empty.allPresets().map((p) => p.id)).toEqual(BUILTIN_FOCUS_PRESETS.map((p) => p.id));

    const corrupt = memStorage();
    corrupt.setItem(FOCUS_PREFERENCES_STORAGE_KEY, "{not-valid-json");
    const recovered = createFocusPreferencesStore(corrupt);
    expect(recovered.state().backdrop.source).toBe("scene");
    expect(recovered.state().backdrop.id).toBe("lake");
  });

  it("saves custom presets, applies presets, isolates per account, and restores defaults cleanly", () => {
    const storage = memStorage();
    const store = createFocusPreferencesStore(storage);
    store.setAccountId(42);

    store.setBackdrop({ source: "scene", id: "rain-glass", scrimOpacity: 0.62 });
    store.setTimer({ style: "digital", font: "voice", scale: 1.2 });
    const created = store.saveCustomPreset({
      name: "Midnight Essay",
      mode: "custom",
      lengthMinutes: null,
      customIntervals: { focusMinutes: 45, shortBreakMinutes: 10, longBreakMinutes: 20, cyclesBeforeLongBreak: 3, autoStartBreak: true, autoStartFocus: false },
      audioMix: { masterVolume: 0.75, muted: false, layers: [{ id: "rain", volume: 0.6 }] },
      openToolsDefault: ["scratchpad"],
    });

    expect(created).not.toBeNull();
    expect(store.state().activePresetId).toBe(created!.id);

    const applied = store.applyPreset("minimal-digital");
    expect(applied?.mode).toBe("countdown");
    expect(store.state().timer.style).toBe("digital");

    store.restoreDefaults();
    expect(store.state().activePresetId).toBe("alpine-dial");
    expect(store.state().timer.style).toBe("dial");
    expect(store.state().customPresets).toHaveLength(1);

    // Switching account keeps preferences isolated per user.
    store.setAccountId(99);
    expect(store.state().customPresets).toHaveLength(0);
    expect(focusStorageKey(42)).toBe(`${FOCUS_PREFERENCES_STORAGE_KEY}.u42`);

    store.setAccountId(42);
    expect(store.deleteCustomPreset(created!.id)).toBe(true);
    expect(store.state().customPresets).toHaveLength(0);
  });

  it("clamps invalid scrim, scale, legacy aliases, and sharing flags cleanly", () => {
    const parsed = parseFocusPreferences({
      version: 1,
      backdrop: { source: "official", id: -1, scrimOpacity: 5, dimAmount: -3 },
      timer: { style: "ring", scale: "hero" as unknown as number, zenDelaySec: 999 },
      sylvieSharing: { includeScratchpad: true },
    });
    expect(parsed.backdrop.source).toBe("classic");
    expect(parsed.backdrop.scrimOpacity).toBe(0.85);
    expect(parsed.backdrop.dimAmount).toBe(0);
    expect(parsed.timer.style).toBe("dial");
    expect(parsed.timer.scale).toBe(1.2);
    expect(parsed.timer.zenDelaySec).toBe(30);
    expect(parsed.sylvieSharing.includeScratchpad).toBe(true);
  });

  it("keeps the dock position, window behavior and screen dimming, clamped, across presets and restore", () => {
    const store = createFocusPreferencesStore(memStorage());
    expect(store.state().toolbar).toEqual({ x: null, y: null, orientation: "horizontal", multiWindow: true });
    expect(store.state().comfort).toEqual({ dimScreen: false, dimLevel: 0.45, warmth: 0, lowPower: true });

    store.setToolbar({ x: 1.6, y: 0.25, orientation: "vertical", multiWindow: false });
    store.setComfort({ dimScreen: true, dimLevel: 2, warmth: -1 });
    expect(store.state().toolbar).toEqual({ x: 1, y: 0.25, orientation: "vertical", multiWindow: false });
    expect(store.state().comfort).toEqual({ dimScreen: true, dimLevel: 0.85, warmth: 0, lowPower: true });
    store.setComfort({ lowPower: false });
    expect(store.state().comfort.lowPower).toBe(false);

    store.applyPreset("minimal-digital");
    store.restoreDefaults();
    expect(store.state().toolbar.orientation).toBe("vertical");
    expect(store.state().comfort.dimScreen).toBe(true);
    expect(store.state().comfort.lowPower).toBe(false);

    // Half a position is no position: the dock goes back to its corner.
    const parsed = parseFocusPreferences({ version: 1, toolbar: { x: 0.5, y: "top" }, comfort: { dimScreen: "yes" } });
    expect(parsed.toolbar).toMatchObject({ x: null, y: null });
    expect(parsed.comfort.dimScreen).toBe(false);
    expect(parsed.comfort.lowPower).toBe(true);
  });
});
