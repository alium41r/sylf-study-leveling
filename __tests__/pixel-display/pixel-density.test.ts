import { describe, expect, it } from "vitest";
import { createPixDisplay } from "@/lib/pixel-display/engine";
import {
  REFERENCE_ASSETS,
  createAssetLookup,
  paintComposition,
} from "@/lib/pixel-display/content/asset";
import { resolveEquippedCharacter } from "@/app/dashboard/pixel-modular-character";
import { DENSITY_PRESETS, densityIdForResolution, resolutionForDensity } from "@/app/components/companion/pixel-density";

/** Density is a bounded, validated preference, and every configuration a scholar has saved still resolves. */

const LOOKUP = createAssetLookup(REFERENCE_ASSETS);

// ─── Density ─────────────────────────────────────────────────────────────────

describe("pixel density is a bounded, validated preference", () => {
  it("offers exactly four presets", () => {
    expect(DENSITY_PRESETS).toHaveLength(4);
  });

  it("maps every preset to a resolution the engine has been tested at", () => {
    // 32/40/48/64 are the resolutions every phase since Phase 0 measured and
    // tested with. A preset pointing anywhere else would be untested content.
    const tested = [32, 40, 48, 64];
    for (const preset of DENSITY_PRESETS) {
      expect(tested, preset.id).toContain(preset.resolution);
    }
  });

  it("uses ids that are not numbers, so a scholar never sees a matrix size", () => {
    for (const preset of DENSITY_PRESETS) {
      expect(preset.id).not.toMatch(/^\d+$/);
      expect(preset.label).not.toMatch(/\d/);
    }
  });

  it("resolves a stored id, and falls back for a missing or unknown one", () => {
    expect(resolutionForDensity("chunky")).toBe(32);
    expect(resolutionForDensity("finest")).toBe(64);
    // Every configuration written before this phase has no density at all.
    expect(resolutionForDensity(undefined)).toBe(48);
    expect(resolutionForDensity(null)).toBe(48);
    expect(resolutionForDensity("from-a-future-build")).toBe(48);
  });

  it("converts an older resolution back to a preset id", () => {
    expect(densityIdForResolution(32)).toBe("chunky");
    expect(densityIdForResolution(64)).toBe("finest");
    // An untested value degrades to the default rather than inventing a preset.
    expect(densityIdForResolution(37)).toBe("detailed");
  });

  it("every preset keeps an unselected display empty", () => {
    for (const preset of DENSITY_PRESETS) {
      const display = createPixDisplay(preset.resolution, preset.resolution);
      const composition = resolveEquippedCharacter(
        {
          outfit: "form_tanjiro",
          pedestal: "pedestal_cyber",
          density: preset.id,
        },
        { lookup: LOOKUP, state: "IDLE" },
      ).composition;
      const result = paintComposition(display, composition);
      expect(result.totalCells, preset.id).toBe(0);
      expect(result.parts.flatMap((p) => p.problems), preset.id).toEqual([]);
    }
  });

  it("keeps attachment offsets identical across every preset", () => {
    // The requirement in one assertion: density changes pixel size and nothing
    // else, so a held item cannot move relative to its character.
    const offsets = DENSITY_PRESETS.map((preset) => {
      const display = createPixDisplay(preset.resolution, preset.resolution);
      const result = paintComposition(
        display,
        resolveEquippedCharacter(
          { outfit: "form_tanjiro", pedestal: "pedestal_cyber" },
          { lookup: LOOKUP, state: "IDLE" },
        ).composition,
      );
      return result.parts
        .filter((part) => part.slot !== "character")
        .map((part) => `${part.offsetX},${part.offsetY}`)
        .join("|");
    });
    expect(new Set(offsets).size).toBe(1);
  });
});

// ─── Legacy and unknown content ──────────────────────────────────────────────

describe("an unknown or legacy configuration cannot break the companion", () => {
  const legacy: Array<[string, Record<string, unknown>]> = [
    ["a key from a future build", { outfit: "form_from_the_future" }],
    ["a key nothing defines", { aura: "aura_obsidian" }],
    ["the live configuration", {
      aura: "aura_obsidian",
      outfit: "form_deadpool",
      accessory: "circlet_heroic",
      skin: "olive",
      hairStyle: "3",
    }],
    ["every slot unknown", {
      outfit: "a",
      pedestal: "b",
      aura: "c",
      relic: "d",
    }],
  ];

  it("does not substitute artwork for any legacy configuration", () => {
    for (const [label, config] of legacy) {
      const display = createPixDisplay(48, 48);
      const composition = resolveEquippedCharacter(
        config as never,
        { lookup: LOOKUP, state: "IDLE" },
      ).composition;
      const result = paintComposition(display, composition);
      expect(result.totalCells, label).toBe(0);
      expect(display.litCount(), label).toBe(0);
    }
  });
});
