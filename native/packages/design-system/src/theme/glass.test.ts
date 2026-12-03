import { describe, expect, it } from "vitest";
import { composite, contrast, groundPolarity, resolvePalette, type Presence } from "../color/palette";
import { displacementMap } from "../runtime/glass-lens.web";
import { MATERIALS } from "./axes";
import { compressedRange, fillSheenPeak, glassBackdrops, resolveGlass, type GlassBackdrop, type GlassLight } from "./glass";
import { DEFAULT_PREFERENCE, normalizePreference } from "./preference";
import { THEME_PRESETS } from "./presets";

const spec = MATERIALS.glass.glass!;
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const randomHex = (r: () => number) => `#${Math.floor(r() * 0xffffff).toString(16).padStart(6, "0")}`;
const PRESENCES: Presence[] = ["quiet", "balanced", "vivid"];

function glassFor(groundHex: string, accentHex: string, presence: Presence, backdrop: GlassBackdrop, moreContrast = false) {
  const polarity = groundPolarity(groundHex);
  const palette = resolvePalette({ groundHex, accentHex, presence, moreContrast, glass: { sheen: spec.sheen[polarity] } });
  return { palette, polarity, glass: resolveGlass(spec, { palette, accentHex, presence, backdrop }) };
}

/** Every role that sits on floating glass keeps its floor over the darkest and brightest backdrop, sheen included. */
function assertLegible(groundHex: string, accentHex: string, presence: Presence, backdrop: GlassBackdrop) {
  const { palette, glass } = glassFor(groundHex, accentHex, presence, backdrop);
  const c = palette.color;
  const label = `${groundHex} ${accentHex} ${presence} ${backdrop} @${glass.floatOpacity}`;
  // Floating glass over both ends of the backdrop, and content glass (opaque) with its light painted on.
  const behind = [
    ...glassBackdrops(glass.tint.color, glass.floatOpacity, glass.range, glass.light),
    ...[c.plane, c.raised, c.float].flatMap((surface) => glassBackdrops(surface, 1, [0, 0], glass.light)),
  ];
  for (const [name, role, floor] of roles(palette)) expect(Math.min(...behind.map((s) => contrast(role, s))), `${name} ${label}`).toBeGreaterThanOrEqual(floor);
  return glass;
}

function roles(palette: ReturnType<typeof resolvePalette>): [string, string, number][] {
  const c = palette.color;
  return [
    ["ink", c.ink, 4.5], ["inkSoft", c.inkSoft, 4.5], ["accent", c.accent.ink, 4.5], ["positive", c.positive.ink, 4.5], ["caution", c.caution.ink, 4.5], ["critical", c.critical.ink, 4.5],
    ["inkFaint", c.inkFaint, 3], ["mote", c.accent.mote, 3], ["focus", c.focus, 3], ["lineStrong", c.lineStrong, 3],
  ];
}

describe("liquid glass legibility", () => {
  it("keeps every text role at its floor on the preset's own grounds", () => {
    const { axes } = THEME_PRESETS.liquid;
    for (const ground of [axes.groundDay, axes.groundNight]) for (const presence of PRESENCES) for (const backdrop of ["live", "frosted"] as const) assertLegible(ground, axes.accentHex, presence, backdrop);
  });

  it("keeps every text role at its floor for any custom colors", () => {
    const r = seeded(20261204);
    for (let i = 0; i < 80; i++) assertLegible(randomHex(r), randomHex(r), PRESENCES[i % 3], i % 2 ? "live" : "frosted");
  });

  it("keeps its light at full strength on the preset, and dims it only where a mid-tone ground needs it", () => {
    const { axes } = THEME_PRESETS.liquid;
    for (const ground of [axes.groundDay, axes.groundNight]) {
      const { light } = glassFor(ground, axes.accentHex, "vivid", "live").glass;
      expect(light.sheen).toBe(spec.sheen[groundPolarity(ground)]);
      expect(light.glow?.[1]).toBeGreaterThan(0);
    }
    // A mid-tone violet leaves white ink barely above AA: the sheen yields rather than the text.
    const mid: GlassLight = glassFor("#723ded", "#ecc456", "vivid", "frosted").glass.light;
    expect(mid.sheen).toBeLessThan(spec.sheen.dark);
    assertLegible("#723ded", "#ecc456", "vivid", "frosted");
  });

  it("is clearer where the backdrop is blurred and compressed than where it cannot be sampled", () => {
    const { axes } = THEME_PRESETS.liquid;
    for (const ground of [axes.groundDay, axes.groundNight]) {
      const live = glassFor(ground, axes.accentHex, "balanced", "live").glass;
      const frosted = glassFor(ground, axes.accentHex, "balanced", "frosted").glass;
      expect(live.floatOpacity).toBeLessThan(frosted.floatOpacity);
      expect(live.floatOpacity).toBeLessThan(0.75);
    }
  });

  it("keeps the opaque surfaces' guarantees with the firmer glass inks", () => {
    const r = seeded(77);
    for (let i = 0; i < 40; i++) {
      const ground = randomHex(r);
      const palette = resolvePalette({ groundHex: ground, accentHex: randomHex(r), glass: { sheen: spec.sheen[groundPolarity(ground)] } });
      const c = palette.color;
      for (const surface of [c.ground, c.sunken, c.plane, c.raised, c.float]) {
        expect(contrast(c.ink, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.inkSoft, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.inkFaint, surface)).toBeGreaterThanOrEqual(3);
        expect(contrast(c.accent.ink, surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("lights filled controls only as far as their labels keep AA", () => {
    const r = seeded(5);
    for (let i = 0; i < 40; i++) {
      const ground = randomHex(r);
      const palette = resolvePalette({ groundHex: ground, accentHex: randomHex(r), presence: PRESENCES[i % 3], glass: { sheen: spec.sheen[groundPolarity(ground)] } });
      const c = palette.color;
      const peak = fillSheenPeak(palette, 0.24);
      for (const [on, fill] of [[c.accent.on, c.accent.fill], [c.emphasis.on, c.emphasis.fill], [c.inverse.on, c.inverse.fill]]) {
        expect(contrast(on, composite("#ffffff", peak * 1.25, fill))).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("liquid glass backdrops", () => {
  it("turns solid under Reduce Transparency or More Contrast", () => {
    const { axes } = THEME_PRESETS.liquid;
    for (const ground of [axes.groundDay, axes.groundNight]) {
      const { palette, glass } = glassFor(ground, axes.accentHex, "balanced", "solid", true);
      expect(glass.floatOpacity).toBe(1);
      expect(glass.fill.float).toBe(palette.color.float);
      expect(glass.backdropFilter).toBeUndefined();
      expect(glass.lens).toBeNull();
      expect(glass.emerge).toBeNull();
    }
  });

  it("blurs, bends and emerges only on a live backdrop", () => {
    const { axes } = THEME_PRESETS.liquid;
    const live = glassFor(axes.groundNight, axes.accentHex, "balanced", "live").glass;
    const frosted = glassFor(axes.groundNight, axes.accentHex, "balanced", "frosted").glass;
    expect(live.backdropFilter).toMatch(/^blur\(\d+px\) saturate\([\d.]+\)/);
    expect(live.lens).not.toBeNull();
    expect(live.emerge).toBe(spec.emerge);
    expect(frosted.backdropFilter).toBeUndefined();
    expect(frosted.lens).toBeNull();
    expect(frosted.emerge).toBeNull();
  });

  it("compresses light the way Chromium applies contrast() then brightness()", () => {
    for (const polarity of ["dark", "light"] as const) {
      const { contrast: c, brightness: b } = spec.compress[polarity];
      const [low, high] = compressedRange(spec, polarity);
      expect(low).toBeCloseTo(Math.max(0, ((0 - 0.5) * c + 0.5) * b));
      expect(high).toBeCloseTo(Math.min(1, ((1 - 0.5) * c + 0.5) * b));
    }
  });

  it("has a light hairline ring only on light grounds", () => {
    const { axes } = THEME_PRESETS.liquid;
    expect(glassFor(axes.groundDay, axes.accentHex, "balanced", "live").glass.ring).not.toBe("");
    expect(glassFor(axes.groundNight, axes.accentHex, "balanced", "live").glass.ring).toBe("");
  });
});

describe("glass lens displacement", () => {
  const at = (map: ReturnType<typeof displacementMap>, x: number, y: number) => {
    const i = (y * map.width + x) * 4;
    return { dx: map.data[i] - 128, dy: map.data[i + 1] - 128, rim: map.data[i + 2] };
  };

  it("leaves the body undisturbed and bends the rim inward", () => {
    const map = displacementMap(320, 160, 24, 10);
    const middle = at(map, map.width >> 1, map.height >> 1);
    expect(Math.abs(middle.dx)).toBeLessThanOrEqual(1);
    expect(Math.abs(middle.dy)).toBeLessThanOrEqual(1);
    expect(middle.rim).toBe(0);
    // Left edge samples from the right, right edge from the left, top from below.
    expect(at(map, 0, map.height >> 1).dx).toBeGreaterThan(60);
    expect(at(map, map.width - 1, map.height >> 1).dx).toBeLessThan(-60);
    expect(at(map, map.width >> 1, 0).dy).toBeGreaterThan(60);
    expect(at(map, 0, map.height >> 1).rim).toBeGreaterThan(200);
  });

  it("is mirror-symmetric", () => {
    const map = displacementMap(200, 120, 20, 10);
    for (const [x, y] of [[1, 3], [5, 10], [12, 2], [0, 15]]) {
      const a = at(map, x, y);
      const b = at(map, map.width - 1 - x, y);
      expect(Math.abs(a.dx + b.dx)).toBeLessThanOrEqual(1);
      expect(Math.abs(a.dy - b.dy)).toBeLessThanOrEqual(1);
    }
  });
});

describe("transparency preference", () => {
  it("defaults to following the system and survives normalization", () => {
    expect(DEFAULT_PREFERENCE.access.transparency).toBe("system");
    expect(normalizePreference({ ...DEFAULT_PREFERENCE, access: { ...DEFAULT_PREFERENCE.access, transparency: "reduced" } }).access.transparency).toBe("reduced");
    expect(normalizePreference({ ...DEFAULT_PREFERENCE, access: { ...DEFAULT_PREFERENCE.access, transparency: "bogus" as never } }).access.transparency).toBe("system");
    expect(normalizePreference({ access: { contrast: "more" } } as never).access.transparency).toBe("system");
  });
});
