import { describe, expect, it } from "vitest";
import { getContrastRatio } from "@/lib/color-utils";
import {
  AVATAR_DECORATION_OPTIONS,
  BACKGROUND_EFFECT_OPTIONS,
  BANNER_ANIMATED_OPTIONS,
  BANNER_MODE_OPTIONS,
  BANNER_PATTERN_OPTIONS,
  CUSTOM_TAG_ICONS,
  DEFAULT_PROFILE_STYLE,
  NAME_EFFECT_OPTIONS,
  NAME_FONT_OPTIONS,
  PROFILE_AVATAR_SHAPE_OPTIONS,
  PROFILE_BORDER_STYLE_OPTIONS,
  PROFILE_CARD_STYLE_OPTIONS,
  PROFILE_EFFECT_OPTIONS,
  PROFILE_STYLE_PRESETS,
  PROFILE_TWO_TONE_PAIRS,
  compileProfileStyleVars,
  extractProfileStyle,
  mergeProfileStyleIntoCharacterConfig,
  randomizeProfileStyle,
  sanitizeProfileStyle,
} from "@/lib/profile-style";

describe("lib/profile-style", () => {
  it("exports complete option catalogs and 10 curated presets", () => {
    expect(PROFILE_TWO_TONE_PAIRS).toHaveLength(14);
    expect(PROFILE_CARD_STYLE_OPTIONS).toHaveLength(6);
    expect(PROFILE_BORDER_STYLE_OPTIONS).toHaveLength(6);
    expect(PROFILE_AVATAR_SHAPE_OPTIONS).toHaveLength(3);
    expect(AVATAR_DECORATION_OPTIONS).toHaveLength(16);
    expect(PROFILE_EFFECT_OPTIONS).toHaveLength(12);
    expect(BANNER_MODE_OPTIONS).toHaveLength(3);
    expect(BANNER_ANIMATED_OPTIONS).toHaveLength(10);
    expect(BANNER_PATTERN_OPTIONS).toHaveLength(8);
    expect(BACKGROUND_EFFECT_OPTIONS).toHaveLength(8);
    expect(NAME_EFFECT_OPTIONS).toHaveLength(8);
    expect(NAME_FONT_OPTIONS).toHaveLength(5);
    expect(PROFILE_STYLE_PRESETS).toHaveLength(10);
    expect(CUSTOM_TAG_ICONS.length).toBeGreaterThanOrEqual(8);

    expect(DEFAULT_PROFILE_STYLE.primaryColor).toBe("#201b38");
    expect(DEFAULT_PROFILE_STYLE.secondaryColor).toBe("#141122");
    expect(DEFAULT_PROFILE_STYLE.surfaceOpacity).toBe(94);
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
    const random = randomizeProfileStyle();
    expect(sanitizeProfileStyle(random)).toEqual(random);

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
