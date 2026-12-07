/** @vitest-environment jsdom */
import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  ProfileEffectLayer,
  StyledDisplayName,
  profileSurfaceTone,
} from "@/app/components/profile/ProfileVisuals";
import { DEFAULT_PROFILE_STYLE, PROFILE_STYLE_PRESETS } from "@/lib/profile-style";
import { EFFECT_SPECS, deepenParticleColor } from "@/app/components/profile/visuals/ProfileEffects";
import { getContrastRatio } from "@/lib/color-utils";

const lightPreset = PROFILE_STYLE_PRESETS.find((p) => p.id === "strawberry-milk")!.style;

describe("profile visuals adapt to the card's surface", () => {
  it("classifies card colours as light or dark", () => {
    expect(profileSurfaceTone(DEFAULT_PROFILE_STYLE)).toBe("dark");
    expect(profileSurfaceTone(lightPreset)).toBe("light");
  });

  it("marks names with the card surface so fixed-palette effects swap to readable inks", () => {
    const { container, rerender } = render(
      <StyledDisplayName name="Ali" style={{ ...DEFAULT_PROFILE_STYLE, nameEffect: "aurora" }} />
    );
    expect(container.querySelector("[data-name-effect='aurora']")?.getAttribute("data-surface")).toBe("dark");

    rerender(<StyledDisplayName name="Ali" style={{ ...lightPreset, nameEffect: "aurora" }} />);
    expect(container.querySelector("[data-name-effect='aurora']")?.getAttribute("data-surface")).toBe("light");
  });

  it("deepens effect particles only on light cards", () => {
    const dark = render(<ProfileEffectLayer effect="snowfall" />);
    const darkClass = dark.container.firstElementChild?.getAttribute("class") ?? "";
    dark.unmount();

    const light = render(<ProfileEffectLayer effect="snowfall" surface="light" />);
    const lightClass = light.container.firstElementChild?.getAttribute("class") ?? "";

    expect(lightClass).not.toBe(darkClass);
    expect(lightClass).toMatch(/onLight/);
    expect(darkClass).not.toMatch(/onLight/);
  });

  it("deepens every effect's particle colours enough to show on a white card", () => {
    for (const [id, spec] of Object.entries(EFFECT_SPECS)) {
      for (const group of spec.groups) {
        for (const color of group.colors) {
          const deep = deepenParticleColor(color, "#f9a8d4");
          expect(getContrastRatio(deep, "#ffffff"), `${id} ${color} -> ${deep}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
    // Colourless whites borrow the accent's hue instead of turning grey.
    const fromWhite = deepenParticleColor("#ffffff", "#f472b6");
    expect(fromWhite).not.toBe("#ffffff");
    expect(fromWhite.toLowerCase()).not.toMatch(/^#([0-9a-f]{2})\1\1$/);
  });
});
