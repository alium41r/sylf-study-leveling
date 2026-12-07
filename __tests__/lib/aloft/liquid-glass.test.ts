import { describe, expect, it } from "vitest";
import { MATERIALS, MOTION_CHARACTERS, THEME_PRESETS, compileTheme, displacementMap, lensFilterMarkup, lensTintLayers, simulateSpring } from "@/lib/aloft";
import { contrast } from "@/lib/aloft/palette";

describe("simulateSpring", () => {
  it("rings around the target and settles on it when underdamped", () => {
    const run = simulateSpring({ damping: 6, stiffness: 260, mass: 1.1 }, -0.06, 0);
    const values = run.values;
    expect(values[0]).toBeCloseTo(-0.06, 5);
    expect(Math.max(...values)).toBeGreaterThan(0.01); // overshoots past rest
    expect(Math.min(...values.slice(8))).toBeLessThan(0); // and comes back through it
    expect(values.at(-1)).toBe(0);
    expect(run.duration).toBeGreaterThan(200);
  });

  it("glides in without overshoot when overdamped", () => {
    const { values } = simulateSpring({ damping: 80, stiffness: 200, mass: 1 }, 1, 0);
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeLessThanOrEqual(values[i - 1] + 1e-9);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(-1e-9);
  });

  it("carries velocity into the motion", () => {
    const still = simulateSpring({ damping: 10, stiffness: 200, mass: 1 }, 0, 0, 0);
    const flicked = simulateSpring({ damping: 10, stiffness: 200, mass: 1 }, 0, 0, 3);
    expect(Math.max(...flicked.values.map(Math.abs))).toBeGreaterThan(Math.max(...still.values.map(Math.abs)));
  });

  it("matches the closed form: a critically damped spring from rest has no overshoot and reaches 1/e-ish of the gap early", () => {
    const { values, step } = simulateSpring({ damping: 2 * Math.sqrt(100), stiffness: 100, mass: 1 }, 1, 0);
    // x(t) = (1 + w t) e^{-w t}, w = 10
    const t = 0.1;
    const index = Math.round((t * 1000) / step);
    const exact = (1 + 10 * (index * step) / 1000) * Math.exp(-10 * (index * step) / 1000);
    expect(values[index]).toBeCloseTo(exact, 3);
  });
});

describe("the glass lens", () => {
  const dark = compileTheme(THEME_PRESETS.liquid.axes, { mode: "dark", backdrop: "live" });
  const glass = dark.glass!;

  it("pushes the rim outward and leaves the body untouched", () => {
    const map = displacementMap(320, 160, 24, 18);
    const at = (x: number, y: number) => {
      const px = Math.min(map.width - 1, Math.floor((x / 320) * map.width));
      const py = Math.min(map.height - 1, Math.floor((y / 160) * map.height));
      const i = (py * map.width + px) * 4;
      return { r: map.data[i], g: map.data[i + 1], b: map.data[i + 2] };
    };
    const centre = at(160, 80);
    expect(centre.r).toBe(128);
    expect(centre.g).toBe(128);
    expect(centre.b).toBe(0);
    expect(at(2, 80).r).toBeGreaterThan(200); // left edge samples from further left
    expect(at(318, 80).r).toBeLessThan(60); // right edge from further right
    expect(at(160, 2).g).toBeGreaterThan(200);
    expect(at(160, 158).g).toBeLessThan(60);
    expect(at(2, 80).b).toBeGreaterThan(200); // the sharp rim shows here
  });

  it("writes one filter that bends, blurs, saturates and compresses, in that order", () => {
    const markup = lensFilterMarkup("data:image/png;base64,AAAA", 300, 200, glass);
    expect(markup.indexOf("feDisplacementMap")).toBeLessThan(markup.indexOf("feGaussianBlur"));
    expect(markup).toContain(`scale="${glass.lens!.refraction * 2}"`);
    expect(markup).toContain(`stdDeviation="${glass.blur}"`);
    expect(markup).toContain("feComponentTransfer");
  });

  it("fades the tint across the rim so the bend reads", () => {
    const layers = lensTintLayers(300, 200, glass);
    expect(layers).toContain("linear-gradient(90deg");
    expect(layers).toContain("linear-gradient(180deg");
  });
});

describe("the Liquid Glass preset", () => {
  const modes = ["dark", "light"] as const;

  it("is clear water: the solved tint stays light and the optics live at the rim", () => {
    const dark = compileTheme(THEME_PRESETS.liquid.axes, { mode: "dark", backdrop: "live" }).glass!;
    const light = compileTheme(THEME_PRESETS.liquid.axes, { mode: "light", backdrop: "live" }).glass!;
    expect(dark.floatOpacity).toBeLessThan(0.25);
    expect(light.floatOpacity).toBeLessThan(0.35);
    expect(dark.blur).toBeLessThanOrEqual(10);
    expect(dark.lens!.refraction).toBeGreaterThanOrEqual(30);
    expect(dark.lens!.rimWidth).toBeLessThanOrEqual(20);
  });

  it("keeps every text role legible over the brightest and darkest thing behind the glass", () => {
    for (const mode of modes) {
      const theme = compileTheme(THEME_PRESETS.liquid.axes, { mode, backdrop: "live" });
      const glass = theme.glass!;
      const ink = theme.palette.color.ink;
      for (const v of glass.range) {
        const channel = Math.round(v * 255).toString(16).padStart(2, "0");
        const behind = `#${channel}${channel}${channel}`;
        // Composite the tint over the backdrop the same way the engine does.
        const tint = glass.tint;
        const hex = tint.color.replace("#", "");
        const mix = [0, 2, 4].map((o, i) => Math.round(parseInt(hex.slice(o, o + 2), 16) * tint.opacity + parseInt(behind.slice(1 + i * 2, 3 + i * 2), 16) * (1 - tint.opacity)));
        const surface = `#${mix.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
        expect(contrast(ink, surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("moves like water: the motion is liquid and rings when it is pressed", () => {
    expect(THEME_PRESETS.liquid.axes.motion).toBe("fluid");
    expect(MOTION_CHARACTERS.fluid.liquid).toBe(1);
    const lift = MOTION_CHARACTERS.fluid.lift;
    const ringing = { damping: lift.damping * 0.38, stiffness: lift.stiffness * 1.25, mass: lift.mass };
    const { values } = simulateSpring(ringing, -0.06, 0);
    expect(Math.max(...values)).toBeGreaterThan(0.015);
  });

  it("is the only glass material, and other themes carry no lens", () => {
    expect(MATERIALS.glass.glass).not.toBeNull();
    expect(compileTheme(THEME_PRESETS.signature.axes, { mode: "dark", backdrop: "live" }).glass).toBeNull();
  });

  it("falls back to opaque, lens-free glass when transparency is reduced", () => {
    const solid = compileTheme(THEME_PRESETS.liquid.axes, { mode: "dark", backdrop: "live", reducedTransparency: true }).glass!;
    expect(solid.floatOpacity).toBe(1);
    expect(solid.lens).toBeNull();
  });
});
