// @vitest-environment node
// What a person actually reads: every pairing the web kit draws, in every preset, mode and contrast setting, and on colours
// chosen to be awkward. Text needs 4.5:1; marks, rings and control edges need 3:1. Disabled controls are exempt.
import { describe, expect, it } from "vitest";
import { PRESET_ORDER, THEME_PRESETS, compileTheme, contrast, mixColors, type ThemeAxes } from "@/lib/aloft";

type Pair = [string, string, string, number];

function pairs(axes: ThemeAxes, mode: "light" | "dark", moreContrast: boolean): Pair[] {
  const { palette, vars } = compileTheme(axes, { mode, moreContrast });
  const c = palette.color;
  const surfaces = { ground: c.ground, sunken: c.sunken, plane: c.plane, raised: c.raised, float: c.float };
  const out: Pair[] = [];
  const add = (name: string, fg: string, bg: string, min: number) => out.push([name, fg, bg, min]);
  for (const [s, bg] of Object.entries(surfaces)) {
    for (const [n, fg] of Object.entries({ ink: c.ink, inkSoft: c.inkSoft, inkFaint: c.inkFaint, accentInk: c.accent.ink, positive: c.positive.ink, caution: c.caution.ink, critical: c.critical.ink, accentLight: vars["--accent-primary-light"] })) add(`${n} on ${s}`, fg, bg, 4.5);
    for (const [n, fg] of Object.entries({ focus: c.focus, mote: c.accent.mote, lineStrong: c.lineStrong, positiveMark: c.positive.mark, cautionMark: c.caution.mark, criticalMark: c.critical.mark })) add(`${n} on ${s}`, fg, bg, 3);
  }
  // The accent keeps the person's exact colour wherever it shows on the ground and on cards; elsewhere the kit edges it with the mote.
  for (const bg of [c.ground, c.plane]) add("accentFill", c.accent.fill, bg, 3);
  for (const [n, wash] of Object.entries({ accent: c.accent.wash, positive: c.positive.wash, caution: c.caution.wash, critical: c.critical.wash })) {
    add(`ink on ${n} wash`, c.ink, wash, 4.5);
    add(`inkSoft on ${n} wash`, c.inkSoft, wash, 4.5);
  }
  add("accentInk on accent wash", c.accent.ink, c.accent.wash, 4.5);
  for (const tone of ["positive", "caution", "critical"] as const) add(`${tone} on its wash`, c[tone].ink, c[tone].wash, 4.5);
  add("label on accent", c.accent.on, c.accent.fill, 4.5);
  add("label on accent hover", c.accent.on, vars["--accent-hover"], 4.5);
  add("label on emphasis", c.emphasis.on, c.emphasis.fill, 4.5);
  add("label on emphasis hover", c.emphasis.on, vars["--aloft-emphasis-hover"], 4.5);
  add("label on inverse", c.inverse.on, c.inverse.fill, 4.5);
  add("label on inverse hover", c.inverse.on, vars["--aloft-inverse-hover"], 4.5);
  add("danger label", c.ground, c.critical.ink, 4.5);
  add("danger label hover", c.ground, vars["--aloft-critical-hover"], 4.5);
  add("toggle knob off", c.inkSoft, c.sunken, 3);
  add("ink on hovered plane", c.ink, mixColors(c.plane, c.ink, 0.07), 4.5);
  return out;
}

/** The pairs under their floor, and the lowest text ratio, for one combination. */
function audit(axes: ThemeAxes, mode: "light" | "dark", moreContrast: boolean) {
  const all = pairs(axes, mode, moreContrast).map(([name, fg, bg, min]) => ({ name, ratio: contrast(fg, bg), min }));
  return {
    low: all.filter((p) => p.ratio < p.min).map((p) => `${p.name} ${p.ratio.toFixed(2)} < ${p.min}`),
    text: Math.min(...all.filter((p) => p.min === 4.5).map((p) => p.ratio)),
    mark: Math.min(...all.filter((p) => p.min === 3).map((p) => p.ratio)),
  };
}

const modes = ["light", "dark"] as const;

describe("Aloft contrast", () => {
  it.each(PRESET_ORDER)("%s keeps text at 4.5:1 and marks at 3:1", (id) => {
    for (const mode of modes) for (const more of [false, true]) {
      const result = audit(THEME_PRESETS[id].axes, mode, more);
      if (process.env.ALOFT_REPORT) process.stdout.write(`${id} ${mode}${more ? " more" : ""}: text ${result.text.toFixed(2)} mark ${result.mark.toFixed(2)}\n`);
      expect(result.low, `${id} ${mode} more=${more}`).toEqual([]);
    }
  });

  it("holds on hostile custom colours", () => {
    const failures = new Map<string, string>();
    const accents = ["#ffff00", "#e5ff00", "#7ccf1f", "#ffffff", "#000000", "#808080", "#ff0055", "#1a237e"];
    const grounds = ["#000000", "#ffffff", "#808080", "#7f8088", "#f3f2f8", "#12141d"];
    for (const id of PRESET_ORDER) for (const accentHex of accents) for (const ground of grounds) for (const more of [false, true]) {
      const axes = { ...THEME_PRESETS[id].axes, accentHex, groundDay: ground, groundNight: ground };
      for (const line of audit(axes, "dark", more).low) {
        const key = line.replace(/ [\d.]+ </, " <");
        if (!failures.has(key)) failures.set(key, `${line} (${id} accent ${accentHex} ground ${ground}${more ? " more" : ""})`);
      }
    }
    expect([...failures.values()]).toEqual([]);
  }, 60_000);
});
