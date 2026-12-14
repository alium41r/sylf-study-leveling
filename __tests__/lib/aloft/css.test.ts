import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PRESET_ORDER, THEME_PRESETS, aloftFontFaceCss, aloftFontFiles, compileTheme, contrast, springDuration, FONT_FAMILIES } from "@/lib/aloft";

const HEX = /^#[0-9a-f]{6}$/;

describe("Aloft CSS compiler", () => {
  for (const id of PRESET_ORDER) {
    for (const mode of ["light", "dark"] as const) {
      it(`compiles ${id} in ${mode} with readable text and complete tokens`, () => {
        const theme = compileTheme(THEME_PRESETS[id].axes, { mode });
        const v = theme.vars;
        for (const key of ["--app-canvas", "--surface-1", "--surface-2", "--surface-raised", "--text-primary", "--text-secondary", "--text-muted", "--accent-primary", "--accent-text"]) {
          expect(v[key], key).toMatch(HEX);
        }
        for (const [key, value] of Object.entries(v)) expect(value, key).not.toMatch(/undefined|NaN|\[object/);
        // The bridge must keep the legacy contracts: text clears AA on every legacy surface, labels clear AA on the accent.
        for (const surface of ["--app-canvas", "--surface-1", "--surface-2", "--surface-raised"]) {
          expect(contrast(v["--text-primary"], v[surface])).toBeGreaterThanOrEqual(4.5);
          expect(contrast(v["--text-secondary"], v[surface])).toBeGreaterThanOrEqual(4.5);
          expect(contrast(v["--text-muted"], v[surface])).toBeGreaterThanOrEqual(3);
          expect(contrast(v["--accent-text"], v[surface])).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(v["--accent-foreground"], v["--accent-primary"])).toBeGreaterThanOrEqual(4.5);
        expect(theme.attributes["data-surface-polarity"]).toBe(theme.polarity);
        expect(v["--aloft-font-interface"]).toContain("Aloft ");
      });
    }
  }

  it("makes shape, density and material reach Aloft tokens without hijacking Tailwind --spacing", () => {
    const voxel = compileTheme(THEME_PRESETS.voxel.axes, { mode: "dark" }).vars;
    expect(voxel["--radius-xl"]).toBe("0px");
    expect(voxel["--aloft-radius-full"]).toBe("0px");
    expect(voxel["--shadow-lg"]).toContain("4px");
    expect(parseFloat(voxel["--aloft-marker-half"])).toBeGreaterThan(0);
    const studio = compileTheme(THEME_PRESETS.studio.axes, { mode: "light" }).vars;
    expect(studio["--shadow-md"]).toBe("0 0 #0000");
    expect(studio["--spacing"]).toBeUndefined();
    expect(parseFloat(studio["--aloft-space"])).toBeLessThan(0.25);
    expect(studio["--aloft-density-scale"]).toBe("0.78");
    const cozy = compileTheme(THEME_PRESETS.cozy.axes, { mode: "light" }).vars;
    expect(cozy["--spacing"]).toBeUndefined();
    expect(parseFloat(cozy["--aloft-space"])).toBeGreaterThan(0.25);
    expect(cozy["--aloft-density-scale"]).toBe("1.2");
  });

  it("only paints glass for the glass material, and makes it solid when transparency is reduced", () => {
    expect(compileTheme(THEME_PRESETS.signature.axes, { mode: "dark" }).vars["--aloft-glass-filter"]).toBe("none");
    expect(compileTheme(THEME_PRESETS.liquid.axes, { mode: "dark" }).vars["--aloft-glass-filter"]).toContain("blur(");
    const solid = compileTheme(THEME_PRESETS.liquid.axes, { mode: "dark", reducedTransparency: true });
    expect(solid.vars["--aloft-glass-filter"]).toBe("none");
    expect(solid.attributes["data-aloft-glass"]).toBe("solid");
  });

  it("collapses motion to short fades for Still and for reduced motion", () => {
    const still = compileTheme({ ...THEME_PRESETS.cozy.axes, intensity: "still" }, { mode: "light" });
    expect(still.reducedMotion).toBe(true);
    expect(still.vars["--aloft-press-scale"]).toBe("1");
    expect(compileTheme(THEME_PRESETS.cozy.axes, { mode: "light", reducedMotion: true }).vars["--aloft-enter-travel"]).toBe("0px");
    expect(springDuration({ damping: 15, stiffness: 340, mass: 1 })).toBeGreaterThan(springDuration({ damping: 60, stiffness: 900, mass: 1 }));
  });

  it("raises contrast targets for More contrast", () => {
    const base = compileTheme(THEME_PRESETS.signature.axes, { mode: "light" }).vars;
    const more = compileTheme(THEME_PRESETS.signature.axes, { mode: "light", moreContrast: true }).vars;
    expect(contrast(more["--text-secondary"], more["--surface-1"])).toBeGreaterThan(contrast(base["--text-secondary"], base["--surface-1"]));
  });

  it("serves every catalog face from public/fonts/aloft, with a real face for every weight", () => {
    const css = aloftFontFaceCss();
    for (const file of aloftFontFiles()) {
      expect(fs.existsSync(path.join(process.cwd(), "public/fonts/aloft", `${file}.ttf`)), file).toBe(true);
      expect(css).toContain(`/fonts/aloft/${file}.ttf`);
    }
    // A family whose only face is regular must still cover bold, so the browser never synthesizes one.
    expect(css).toMatch(/Aloft Newsreader"[^}]*font-weight:400 900/);
    expect(Object.keys(FONT_FAMILIES).length).toBe(13);
  });

  it("keeps the web font copy identical to Native's", () => {
    const native = path.join(process.cwd(), "native/packages/design-system/assets/fonts");
    for (const file of fs.readdirSync(native).filter((name) => name.endsWith(".ttf"))) {
      const web = path.join(process.cwd(), "public/fonts/aloft", file);
      expect(fs.existsSync(web), file).toBe(true);
      expect(fs.statSync(web).size).toBe(fs.statSync(path.join(native, file)).size);
    }
  });
});
