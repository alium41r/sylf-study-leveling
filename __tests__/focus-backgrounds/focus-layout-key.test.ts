import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYOUT_KEY,
  LAYOUT_KEY_REGISTRY,
  VALID_LAYOUT_KEYS,
  isValidLayoutKey,
  normalizeLayoutKey,
} from "@/lib/focus-background-types";
import {
  applyPresetOverride,
  defaultTimerHeight,
  normalizeFocusTimerCustomization,
  resolveTimerPlacement,
} from "@/lib/focus-timer-customization";

describe("the timer has one framing: Classic", () => {
  it("offers a single layout key, labelled Classic", () => {
    expect(VALID_LAYOUT_KEYS).toEqual(["classic"]);
    expect(DEFAULT_LAYOUT_KEY).toBe("classic");
    expect(LAYOUT_KEY_REGISTRY.classic.label).toBe("Classic");
    expect(isValidLayoutKey("classic")).toBe(true);
    for (const retired of ["anime", "landscape", "fantasy"]) {
      expect(isValidLayoutKey(retired)).toBe(false);
    }
  });

  it.each(["classic", "anime", "landscape", "fantasy", "Landscape", "future-key", "", null, undefined])(
    "normalises the stored value %j to classic",
    (stored) => {
      expect(normalizeLayoutKey(stored as string | null | undefined)).toBe("classic");
    }
  );

  it("renders every stored value at the position Landscape always used (low in the frame)", () => {
    expect(defaultTimerHeight()).toBe("bottom");
    for (const stored of ["classic", "anime", "landscape", "fantasy"]) {
      const placement = resolveTimerPlacement(
        normalizeFocusTimerCustomization(null).solo,
        { layoutKey: stored, position: "auto", focalX: 0.5 }
      );
      expect(placement).toMatchObject({ layoutKey: "classic", height: "bottom" });
      expect(applyPresetOverride({ layoutKey: stored }, undefined).layoutKey).toBe("classic");
    }
  });

  it("drops the retired style from saved device preferences and keeps the rest", () => {
    const saved = {
      version: 1,
      solo: { style: "anime", align: "right", height: "top", size: 1.1 },
      room: { style: "fantasy", align: "left" },
      presets: {
        classic: { style: "landscape" },
        "official:4": { style: "fantasy", position: "left", focalX: 0.2 },
      },
    };
    const normalized = normalizeFocusTimerCustomization(saved);
    expect(normalized.solo).toMatchObject({ align: "right", height: "top", size: 1.1 });
    expect(normalized.solo).not.toHaveProperty("style");
    expect(normalized.room).not.toHaveProperty("style");
    expect(normalized.room.align).toBe("left");
    // A preset that only changed the style has nothing left to override.
    expect(normalized.presets).toEqual({ "official:4": { position: "left", focalX: 0.2 } });
  });
});
