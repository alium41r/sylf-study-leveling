import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const ROOT = join(__dirname, "../..");

async function freshModule() {
  vi.resetModules();
  return import("@/lib/focus-low-power");
}

describe("Focus low power", () => {
  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-focus-low-power");
  });

  it("is on by default and remembers being turned off", async () => {
    const lowPower = await freshModule();
    expect(lowPower.isFocusLowPower()).toBe(true);
    lowPower.setFocusLowPower(false);
    expect(window.localStorage.getItem(lowPower.FOCUS_LOW_POWER_KEY)).toBe("off");

    const reloaded = await freshModule();
    expect(reloaded.isFocusLowPower()).toBe(false);
  });

  it("applies only on the Focus page, and hooks follow changes", async () => {
    const lowPower = await freshModule();
    const onFocus = renderHook(() => lowPower.useFocusLowPower(true));
    const elsewhere = renderHook(() => lowPower.useFocusLowPower(false));
    expect(onFocus.result.current).toBe(true);
    expect(elsewhere.result.current).toBe(false);
    act(() => lowPower.setFocusLowPower(false));
    expect(onFocus.result.current).toBe(false);
  });

  it("marks <html> while active and clears it on leave", async () => {
    const lowPower = await freshModule();
    const clear = lowPower.applyFocusLowPowerAttribute(true);
    expect(document.documentElement.getAttribute("data-focus-low-power")).toBe("true");
    clear();
    expect(document.documentElement.hasAttribute("data-focus-low-power")).toBe(false);
  });

  it("stops the Focus page's looping decorations, never the loading spinners", () => {
    const css = readFileSync(join(ROOT, "app/globals.css"), "utf8");
    const block = css.slice(css.indexOf('[data-focus-low-power="true"] .animate-pulse'));
    const rule = block.slice(0, block.indexOf("}") + 1);
    for (const name of [".animate-pulse", ".animate-ping", ".classic-orbiting-bar", ".fantasy-glow-breathe"]) {
      expect(rule).toContain(`[data-focus-low-power="true"] ${name}`);
    }
    expect(rule).toContain("animation: none !important");
    expect(rule).not.toContain("animate-spin");
  });

  it("stops the visualizers sampling every frame on the Focus page", () => {
    for (const file of ["app/focus/components/tools/AudioMixerTool.tsx", "app/components/AcousticsDynamicIsland.tsx"]) {
      const source = readFileSync(join(ROOT, file), "utf8");
      expect(source).toContain("useAcoustics({ subscribeFrequency: !lowPower })");
    }
  });
});
