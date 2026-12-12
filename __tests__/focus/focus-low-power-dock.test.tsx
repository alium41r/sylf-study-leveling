/** @vitest-environment jsdom */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { FocusToolsProvider } from "@/app/focus/components/FocusToolsContext";
import FocusToolsDock from "@/app/focus/components/FocusToolsDock";
import { FOCUS_LOW_POWER_KEY, isFocusLowPower } from "@/lib/focus-low-power";

vi.mock("@/app/components/AcousticsContext", () => ({
  useAcoustics: () => ({ tracks: [], activeTrack: null, isPlaying: false, frequencyData: [] }),
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ token: "mock-token", user: { id: 1, name: "Test", email: "test@example.com" } }),
  useOptionalUser: () => ({ id: 1, name: "Test", email: "test@example.com", resources: "approved" }),
}));

describe("Focus dock low power toggle", () => {
  it("shows low power on by default and turns it off and on again", () => {
    render(
      <FocusToolsProvider>
        <FocusToolsDock defaultExpanded={true} />
      </FocusToolsProvider>
    );

    const toggle = screen.getByTestId("focus-low-power-toggle");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(toggle.textContent).toContain("SAVER: ON");

    fireEvent.click(toggle);
    expect(isFocusLowPower()).toBe(false);
    expect(window.localStorage.getItem(FOCUS_LOW_POWER_KEY)).toBe("off");
    expect(screen.getByTestId("focus-low-power-toggle").getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(screen.getByTestId("focus-low-power-toggle"));
    expect(isFocusLowPower()).toBe(true);
  });
});
