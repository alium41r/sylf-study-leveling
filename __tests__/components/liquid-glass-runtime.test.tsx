import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AloftProvider } from "@/app/components/aloft/AloftProvider";
import { ALOFT_STORAGE_KEY } from "@/lib/aloft/boot";
import { resetAloftStoreForTests } from "@/app/components/aloft/runtime";
import { DEFAULT_PREFERENCE } from "@/lib/aloft";

type Frame = { scale: string };
let animations: { frames: Frame[]; options: KeyframeAnimationOptions; cancelled: boolean }[];

function wear(themeId: string, access: Record<string, unknown> = {}) {
  localStorage.setItem(ALOFT_STORAGE_KEY, JSON.stringify({ ...DEFAULT_PREFERENCE, themeId, mode: "dark", access: { ...DEFAULT_PREFERENCE.access, ...access } }));
  resetAloftStoreForTests();
}

function renderButton() {
  render(<AloftProvider><button type="button">Press me</button></AloftProvider>);
  return screen.getByRole("button", { name: "Press me" });
}

describe("Liquid Glass runtime", () => {
  beforeEach(() => {
    localStorage.clear();
    animations = [];
    Element.prototype.animate = vi.fn(function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
      const record = { frames: frames as unknown as Frame[], options, cancelled: false };
      animations.push(record);
      return { cancel: () => { record.cancelled = true; } } as unknown as Animation;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 120, bottom: 40, width: 120, height: 40, toJSON: () => ({}) } as DOMRect);
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); document.documentElement.removeAttribute("style"); });

  it("keeps pressed controls static on pointerdown and plays a non-shrinking release swell on pointerup", () => {
    wear("liquid");
    const button = renderButton();
    fireEvent.pointerDown(button, { button: 0 });
    expect(animations).toHaveLength(0);

    fireEvent.pointerUp(button);
    expect(animations).toHaveLength(1);
    const ring = animations[0].frames.map((f) => f.scale.split(" ").map(Number));
    expect(ring.some(([x, y]) => x > 1 && y > 1)).toBe(true);
    expect(ring.every(([x, y]) => x >= 1 && y >= 1)).toBe(true);
    const [lastX, lastY] = ring.at(-1)!;
    expect(lastX).toBeCloseTo(1, 3);
    expect(lastY).toBeCloseTo(1, 3);

    fireEvent.pointerDown(button, { button: 0 });
    fireEvent.pointerUp(button);
    expect(animations[0].cancelled).toBe(true);
    expect(animations).toHaveLength(2);
  });

  it("swells a large card far less than a small button", () => {
    wear("liquid");
    const button = renderButton();
    fireEvent.pointerDown(button, { button: 0 });
    fireEvent.pointerUp(button);
    const small = Math.max(...animations[0].frames.map((f) => Number(f.scale.split(" ")[1]) - 1));
    animations = [];
    (Element.prototype.getBoundingClientRect as unknown as ReturnType<typeof vi.fn>).mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 600, bottom: 400, width: 600, height: 400, toJSON: () => ({}) } as DOMRect);
    fireEvent.pointerDown(button, { button: 0 });
    fireEvent.pointerUp(button);
    const large = Math.max(...animations[0].frames.map((f) => Number(f.scale.split(" ")[1]) - 1));
    expect(large).toBeLessThan(small / 3);
  });

  it("does not move a pressed control under reduced motion", () => {
    wear("liquid", { motion: "reduced" });
    const button = renderButton();
    fireEvent.pointerDown(button, { button: 0 });
    expect(animations).toHaveLength(0);
  });

  it("leaves themes with rigid motion alone", () => {
    wear("studio");
    const button = renderButton();
    fireEvent.pointerDown(button, { button: 0 });
    expect(animations).toHaveLength(0);
  });

  it("marks the document as live glass for the ambient water and edge light", () => {
    wear("liquid");
    renderButton();
    expect(document.documentElement.getAttribute("data-aloft-glass")).toBe("live");
    expect(document.documentElement.getAttribute("data-aloft-motion")).toBe("fluid");
  });
});
