// Sylvie's drawing colours in the student's theme (`lib/ai/sylvie/rich/svg-theme.ts`).
import { describe, expect, it } from "vitest";
import { MIN_LINE_CONTRAST, adaptPaint, contrastRatio, isDarkSurface, parsePaint } from "@/lib/ai/sylvie/rich/svg-theme";

const light = { ink: "#111111", surface: "#ffffff" };
const dark = { ink: "#f2f2f2", surface: "#1c1c1e" };
const rgb = (value: string) => parsePaint(value)!.slice(0, 3);
const lightness = (value: string) => { const [r, g, b] = rgb(value); return (Math.max(r!, g!, b!) + Math.min(r!, g!, b!)) / 2 / 255; };

describe("adaptPaint", () => {
  it("leaves none, references and unreadable values alone", () => {
    for (const value of ["none", "url(#arrow)", "transparent", "var(--x)", ""]) expect(adaptPaint(value, dark)).toBe(value);
  });

  it("sends greys and currentColor through the theme's ink and surface", () => {
    expect(adaptPaint("black", dark, "text")).toBe("#f2f2f2");
    expect(adaptPaint("#ffffff", dark)).toBe("#1c1c1e");
    expect(adaptPaint("currentColor", dark, "stroke")).toBe("#f2f2f2");
  });

  it("keeps real colours exactly as written on a light surface when they already read", () => {
    expect(adaptPaint("#dc2626", light, "stroke")).toBe("#dc2626");
    expect(adaptPaint("#fde68a", light, "fill")).toBe("#fde68a");
    expect(adaptPaint("navy", light, "text")).toBe("navy");
  });

  it("darkens a line or label too faint for a light surface, in its own hue", () => {
    const fixed = adaptPaint("yellow", light, "text");
    expect(contrastRatio(rgb(fixed), rgb("#ffffff"))).toBeGreaterThanOrEqual(MIN_LINE_CONTRAST);
    const [r, g, b] = rgb(fixed);
    expect(r).toBeCloseTo(g!, -1);
    expect(b).toBeLessThan(r!);
  });

  it("reflects a colour's lightness on a dark surface: pastel fills become deep tints, dark lines become light", () => {
    expect(lightness(adaptPaint("#fde68a", dark, "fill"))).toBeLessThan(0.25);
    const line = adaptPaint("navy", dark, "stroke");
    expect(lightness(line)).toBeGreaterThan(0.6);
    expect(contrastRatio(rgb(line), rgb(dark.surface))).toBeGreaterThanOrEqual(MIN_LINE_CONTRAST);
    for (const value of ["#2563eb", "darkgreen", "hsl(280, 70%, 35%)", "rgb(180, 30, 30)"]) {
      expect(contrastRatio(rgb(adaptPaint(value, dark, "text")), rgb(dark.surface)), value).toBeGreaterThanOrEqual(MIN_LINE_CONTRAST);
    }
  });

  it("keeps contrast between a label and the box it sits in when both are reflected", () => {
    // Black text on a pale yellow box, and white text on a navy box, as drawn for paper.
    for (const [text, box] of [["#000000", "#fde68a"], ["#ffffff", "#000080"]] as const) {
      const before = contrastRatio(rgb(text), rgb(box));
      const after = contrastRatio(rgb(adaptPaint(text, dark, "text")), rgb(adaptPaint(box, dark, "fill")));
      expect(after, `${text} on ${box}`).toBeGreaterThan(Math.min(before, 4.5) * 0.6);
    }
  });

  it("keeps alpha, and works on a custom mid-dark background", () => {
    expect(adaptPaint("rgba(37, 99, 235, 0.4)", dark, "fill")).toMatch(/^rgba\(\d+, \d+, \d+, 0\.4\)$/);
    const custom = { ink: "#ffffff", surface: "#2d3b55" };
    expect(isDarkSurface(rgb(custom.surface))).toBe(true);
    expect(contrastRatio(rgb(adaptPaint("#1e3a8a", custom, "stroke")), rgb(custom.surface))).toBeGreaterThanOrEqual(MIN_LINE_CONTRAST);
  });

  it("reads hex, rgb, hsl and the allowlisted names", () => {
    expect(parsePaint("#f00")).toEqual([255, 0, 0, 1]);
    expect(parsePaint("hsl(120, 100%, 25%)")!.slice(0, 3).map(Math.round)).toEqual([0, 128, 0]);
    expect(parsePaint("rebeccapurple")).toEqual([102, 51, 153, 1]);
    expect(parsePaint("nonsense")).toBeNull();
  });
});
