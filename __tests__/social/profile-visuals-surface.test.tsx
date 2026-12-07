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
});
