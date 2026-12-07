import { describe, expect, it } from "vitest";
import { getContrastRatio } from "@/lib/color-utils";
import {
  ACCENT_SWATCHES_DARK,
  ACCENT_SWATCHES_LIGHT,
  AVATAR_DECORATION_OPTIONS,
  BACKGROUND_EFFECT_OPTIONS,
  BANNER_ANIMATED_OPTIONS,
  BANNER_GRADIENT_PRESETS,
  BANNER_MODE_OPTIONS,
  BANNER_PATTERN_OPTIONS,
  CARD_RADIUS_OPTIONS,
  CUSTOM_TAG_ICONS,
  DEFAULT_PROFILE_STYLE,
  NAME_EFFECT_OPTIONS,
  NAME_FONT_OPTIONS,
  PROFILE_AVATAR_SHAPE_OPTIONS,
  PROFILE_BORDER_STYLE_OPTIONS,
  PROFILE_CARD_STYLE_OPTIONS,
  PROFILE_EFFECT_OPTIONS,
  PROFILE_PRESET_COLLECTIONS,
  PROFILE_STYLE_PRESETS,
  PROFILE_TWO_TONE_PAIRS,
  applyProfilePreset,
  compileProfileStyleVars,
  extractProfileStyle,
  mergeProfileStyleIntoCharacterConfig,
  randomizeProfileStyle,
  sanitizeProfileStyle,
} from "@/lib/profile-style";

describe("lib/profile-style", () => {
  it("exports the expanded option catalogs and 40 curated presets", () => {
    expect(PROFILE_TWO_TONE_PAIRS).toHaveLength(47);
    expect(PROFILE_CARD_STYLE_OPTIONS).toHaveLength(14);
    expect(PROFILE_BORDER_STYLE_OPTIONS).toHaveLength(17);
    expect(PROFILE_AVATAR_SHAPE_OPTIONS).toHaveLength(9);
    expect(AVATAR_DECORATION_OPTIONS).toHaveLength(52);
    expect(PROFILE_EFFECT_OPTIONS).toHaveLength(46);
    expect(BANNER_MODE_OPTIONS).toHaveLength(3);
    expect(BANNER_ANIMATED_OPTIONS).toHaveLength(38);
    expect(BANNER_GRADIENT_PRESETS).toHaveLength(24);
    expect(BANNER_PATTERN_OPTIONS).toHaveLength(27);
    expect(BACKGROUND_EFFECT_OPTIONS).toHaveLength(36);
    expect(NAME_EFFECT_OPTIONS).toHaveLength(42);
    expect(NAME_FONT_OPTIONS).toHaveLength(18);
    expect(CARD_RADIUS_OPTIONS).toHaveLength(4);
    expect(CUSTOM_TAG_ICONS).toHaveLength(36);
    expect(ACCENT_SWATCHES_DARK).toHaveLength(24);
    expect(ACCENT_SWATCHES_LIGHT).toHaveLength(24);
    expect(PROFILE_STYLE_PRESETS).toHaveLength(40);

    expect(DEFAULT_PROFILE_STYLE.primaryColor).toBe("#201b38");
    expect(DEFAULT_PROFILE_STYLE.secondaryColor).toBe("#141122");
    expect(DEFAULT_PROFILE_STYLE.surfaceOpacity).toBe(94);
  });

  it("keeps catalog ids unique and every categorised option in a declared category", () => {
    const catalogs = [
      PROFILE_TWO_TONE_PAIRS,
      PROFILE_CARD_STYLE_OPTIONS,
      PROFILE_BORDER_STYLE_OPTIONS,
      PROFILE_AVATAR_SHAPE_OPTIONS,
      AVATAR_DECORATION_OPTIONS,
      PROFILE_EFFECT_OPTIONS,
      BANNER_ANIMATED_OPTIONS,
      BANNER_GRADIENT_PRESETS,
      BANNER_PATTERN_OPTIONS,
      BACKGROUND_EFFECT_OPTIONS,
      NAME_EFFECT_OPTIONS,
      NAME_FONT_OPTIONS,
      PROFILE_STYLE_PRESETS,
    ] as const;
    for (const catalog of catalogs) {
      const ids = catalog.map((item: { id: string }) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
    }

    const collectionIds = new Set(PROFILE_PRESET_COLLECTIONS.map((c) => c.id));
    for (const preset of PROFILE_STYLE_PRESETS) {
      expect(collectionIds.has(preset.collection)).toBe(true);
      expect(preset.style.presetId).toBe(preset.id);
      expect(sanitizeProfileStyle(preset.style)).toEqual(preset.style);
    }
  });

  it("sanitizes invalid enums, hexes, numbers, XSS text, and unsafe URLs", () => {
    const sanitized = sanitizeProfileStyle({
      presetId: "non-existent",
      primaryColor: "red; background: url(javascript:alert(1))",
      secondaryColor: "#123", // must be strict 6-digit hex
      cardStyle: "bogus",
      borderStyle: "bogus",
      surfaceOpacity: 25,
      avatarShape: "triangle",
      avatarDecoration: "hack",
      profileEffect: "xss",
      bannerMode: "iframe",
      bannerAnimated: "none",
      bannerGradient: {
        from: "javascript:evil()",
        via: "#ABCDEF",
        to: "#010203",
        angle: 999,
      },
      bannerPattern: "bad",
      bannerPosition: "left",
      backgroundEffect: "bad",
      backgroundImageUrl: "javascript:alert(1)",
      backgroundBlur: 999,
      backgroundDim: 5,
      nameEffect: "bad",
      nameFont: "comic-sans",
      nameColor: "not-hex",
      nameColorEnd: "#ff00aa",
      pronouns: "<script>they/them</script> extra long pronouns value over limit",
      customTag: {
        icon: "invalid-icon",
        text: "STUDYINGHARD",
      },
      statusEmoji: "<🔥>",
      statusText: "  <b>Focusing</b> " + "a".repeat(120),
      featuredBadges: ["badge_1", "badge_1", "<bad>", "b2", "b3", "b4", "b5", "b6", "b7"],
      layoutDensity: "wide",
      accentColor: "url(evil)",
      cardRadius: "huge",
      effectDensity: "max",
      motionSpeed: "ludicrous",
      bannerPatternOpacity: 500,
      bannerPatternMotion: "yes",
    });

    expect(sanitized.presetId).toBeNull();
    expect(sanitized.primaryColor).toBe(DEFAULT_PROFILE_STYLE.primaryColor);
    expect(sanitized.secondaryColor).toBe(DEFAULT_PROFILE_STYLE.secondaryColor);
    expect(sanitized.cardStyle).toBe(DEFAULT_PROFILE_STYLE.cardStyle);
    expect(sanitized.borderStyle).toBe(DEFAULT_PROFILE_STYLE.borderStyle);
    expect(sanitized.surfaceOpacity).toBe(75);
    expect(sanitized.avatarShape).toBe("circle");
    expect(sanitized.avatarDecoration).toBe("none");
    expect(sanitized.profileEffect).toBe("none");
    expect(sanitized.bannerMode).toBe(DEFAULT_PROFILE_STYLE.bannerMode);
    expect(sanitized.bannerGradient).toEqual({
      from: DEFAULT_PROFILE_STYLE.bannerGradient.from,
      via: "#abcdef",
      to: "#010203",
      angle: 360,
    });
    expect(sanitized.backgroundImageUrl).toBeNull();
    expect(sanitized.backgroundBlur).toBe(20);
    expect(sanitized.backgroundDim).toBe(30);
    expect(sanitized.nameColor).toBeNull();
    expect(sanitized.nameColorEnd).toBe("#ff00aa");
    expect(sanitized.pronouns).not.toContain("<");
    expect(sanitized.pronouns.length).toBeLessThanOrEqual(32);
    expect(sanitized.customTag).toEqual({ icon: "sparkles", text: "STUDYING" });
    expect(sanitized.statusEmoji).toBe("🔥");
    expect(sanitized.statusText.length).toBeLessThanOrEqual(80);
    expect(sanitized.statusText).not.toContain("<");
    expect(sanitized.featuredBadges).toHaveLength(6);
    expect(sanitized.layoutDensity).toBe("spacious");
    expect(sanitized.accentColor).toBeNull();
    expect(sanitized.cardRadius).toBe(DEFAULT_PROFILE_STYLE.cardRadius);
    expect(sanitized.effectDensity).toBe("balanced");
    expect(sanitized.motionSpeed).toBe("normal");
    expect(sanitized.bannerPatternOpacity).toBe(80);
    expect(sanitized.bannerPatternMotion).toBe(false);
  });

  it("fills new fields with defaults for styles saved before the redesign", () => {
    const legacy = sanitizeProfileStyle({
      primaryColor: "#0f2a2e",
      secondaryColor: "#081719",
      cardStyle: "glass",
      borderStyle: "glow",
    });
    expect(legacy.primaryColor).toBe("#0f2a2e");
    expect(legacy.accentColor).toBeNull();
    expect(legacy.cardRadius).toBe("round");
    expect(legacy.effectDensity).toBe("balanced");
    expect(legacy.motionSpeed).toBe("normal");
    expect(legacy.bannerPatternOpacity).toBe(DEFAULT_PROFILE_STYLE.bannerPatternOpacity);
    expect(legacy.bannerPatternMotion).toBe(false);
  });

  it("keeps accent and name inks at >= 4.5:1 on mid-tone custom card colours", () => {
    for (const primary of ["#7a7a7a", "#808080", "#6b7280", "#c2410c", "#0e7490", "#a21caf", "#ca8a04"]) {
      for (const accentColor of [null, "#c4b5fd", "#5b21b6", "#ffffff"]) {
        const vars = compileProfileStyleVars({
          ...DEFAULT_PROFILE_STYLE,
          primaryColor: primary,
          accentColor,
          nameColor: accentColor,
        });
        expect(getContrastRatio(vars["--ps-ink"], primary)).toBeGreaterThanOrEqual(4.5);
        expect(getContrastRatio(vars["--ps-accent"], primary)).toBeGreaterThanOrEqual(4.5);
        expect(getContrastRatio(vars["--ps-name-color"], primary)).toBeGreaterThanOrEqual(4.5);
        expect(getContrastRatio(vars["--ps-name-color-end"], primary)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("compiles radius, speed and pattern-strength vars", () => {
    const vars = compileProfileStyleVars({
      ...DEFAULT_PROFILE_STYLE,
      cardRadius: "plush",
      motionSpeed: "calm",
      bannerPatternOpacity: 40,
    });
    expect(vars["--ps-radius"]).toBe("30px");
    expect(vars["--ps-speed"]).toBe("1.6");
    expect(vars["--ps-pattern-opacity"]).toBe("0.40");
  });

  it("applies a preset's look while keeping the user's identity fields", () => {
    const current = {
      ...DEFAULT_PROFILE_STYLE,
      pronouns: "they/them",
      statusEmoji: "📚",
      statusText: "Revising",
      customTag: { icon: "sparkles" as const, text: "MATHS" },
      featuredBadges: ["b1"],
      layoutDensity: "compact" as const,
    };
    const preset = PROFILE_STYLE_PRESETS.find((p) => p.id === "midnight-sakura");
    expect(preset).toBeDefined();
    const applied = applyProfilePreset(preset!.style, current);
    expect(applied.primaryColor).toBe(preset!.style.primaryColor);
    expect(applied.cardStyle).toBe(preset!.style.cardStyle);
    expect(applied.pronouns).toBe("they/them");
    expect(applied.statusText).toBe("Revising");
    expect(applied.customTag).toEqual({ icon: "sparkles", text: "MATHS" });
    expect(applied.featuredBadges).toEqual(["b1"]);
    expect(applied.layoutDensity).toBe("compact");
    expect(applied.bannerGradient).not.toBe(preset!.style.bannerGradient);
  });

  it("accepts safe https and data:image URLs for backgroundImageUrl", () => {
    const httpsStyle = sanitizeProfileStyle({
      backgroundImageUrl: "https://cdn.example.com/bg.webp",
    });
    expect(httpsStyle.backgroundImageUrl).toBe("https://cdn.example.com/bg.webp");

    const httpRejected = sanitizeProfileStyle({
      backgroundImageUrl: "http://insecure.example.com/bg.png",
    });
    expect(httpRejected.backgroundImageUrl).toBeNull();
  });

  it("strictly preserves companion keys when merging profileStyle into characterConfig", () => {
    const existingCompanion = {
      skinColor: "fair",
      hairStyle: "messy",
      outfit: "user:dragon-crest",
      density: "detailed",
      displayBorder: "#5ac9d1",
      pixelGap: 0.12,
      customExtraKey: { nested: true },
    };

    const merged = mergeProfileStyleIntoCharacterConfig(existingCompanion, {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "midnight-sakura",
      primaryColor: "#431c39",
      secondaryColor: "#1a0d19",
      pronouns: "she/her",
    });

    expect(merged.skinColor).toBe("fair");
    expect(merged.hairStyle).toBe("messy");
    expect(merged.outfit).toBe("user:dragon-crest");
    expect(merged.density).toBe("detailed");
    expect(merged.displayBorder).toBe("#5ac9d1");
    expect(merged.pixelGap).toBe(0.12);
    expect(merged.customExtraKey).toEqual({ nested: true });

    const extracted = extractProfileStyle(merged);
    expect(extracted.presetId).toBe("midnight-sakura");
    expect(extracted.primaryColor).toBe("#431c39");
    expect(extracted.pronouns).toBe("she/her");
  });

  it("produces valid randomized styles and WCAG >= 4.5:1 contrast vars across presets", () => {
    for (let i = 0; i < 25; i += 1) {
      const random = randomizeProfileStyle();
      expect(sanitizeProfileStyle(random)).toEqual(random);
      const vars = compileProfileStyleVars(random);
      expect(getContrastRatio(vars["--ps-ink"], vars["--ps-primary"])).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(vars["--ps-accent"], vars["--ps-primary"])).toBeGreaterThanOrEqual(4.5);
    }

    for (const preset of PROFILE_STYLE_PRESETS) {
      const vars = compileProfileStyleVars(preset.style);
      expect(getContrastRatio(vars["--ps-ink"], vars["--ps-primary"])).toBeGreaterThanOrEqual(
        4.5
      );
      expect(getContrastRatio(vars["--ps-ink-soft"], vars["--ps-primary"])).toBeGreaterThanOrEqual(
        4.5
      );
      expect(getContrastRatio(vars["--ps-accent"], vars["--ps-primary"])).toBeGreaterThanOrEqual(
        4.5
      );
      expect(
        getContrastRatio(vars["--ps-name-color"], vars["--ps-primary"])
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
