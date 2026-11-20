import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AMBIENT_BY_ID,
  AMBIENT_CATALOG,
  AMBIENT_MIX_PRESETS,
  MAX_AMBIENT_LAYERS,
  clampAudioVolume,
  normalizeMixLayers,
} from "./mixer";

describe("ambient audio catalog and mixer presets", () => {
  it("points every catalog track to an existing audio file under public/", () => {
    const publicRoot = resolve(__dirname, "../../../../../../public");
    for (const track of AMBIENT_CATALOG) {
      const diskPath = resolve(publicRoot, track.audioPath.replace(/^\//, ""));
      expect(existsSync(diskPath), `Missing audio asset on disk: ${track.audioPath}`).toBe(true);
    }
  });

  it("validates every preset against known catalog entries and layer limit", () => {
    for (const preset of AMBIENT_MIX_PRESETS) {
      expect(preset.layers.length).toBeLessThanOrEqual(MAX_AMBIENT_LAYERS);
      for (const layer of preset.layers) {
        expect(AMBIENT_BY_ID.has(layer.id)).toBe(true);
        expect(layer.volume).toBeGreaterThanOrEqual(0);
        expect(layer.volume).toBeLessThanOrEqual(1);
      }
    }
  });

  it("normalizes and caps custom mixes cleanly", () => {
    expect(clampAudioVolume(1.5)).toBe(1);
    expect(clampAudioVolume(-0.2)).toBe(0);
    expect(clampAudioVolume(Number.NaN, 0.4)).toBe(0.4);

    const normalized = normalizeMixLayers([
      { id: "rain", volume: 0.7 },
      { id: "rain", volume: 0.2 },
      { id: "non-existent", volume: 0.5 },
      { id: "wind", volume: 0.3 },
      { id: "waves", volume: 0.4 },
      { id: "fireplace", volume: 0.5 },
      { id: "brown-noise", volume: 0.6 },
      { id: "cafe", volume: 0.7 },
    ]);

    expect(normalized).toEqual([
      { id: "rain", volume: 0.7 },
      { id: "wind", volume: 0.3 },
      { id: "waves", volume: 0.4 },
      { id: "fireplace", volume: 0.5 },
      { id: "brown-noise", volume: 0.6 },
    ]);
  });
});
