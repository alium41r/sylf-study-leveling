import {
  getBackgroundTokens,
  getContrastRatio,
  getSafeAccentText,
  hexToRgb,
  isDarkColor,
  isValidHex,
  normalizeHex,
} from "@/lib/color-utils";
import type {
  GradientId,
  SocialAppearanceState,
  SocialThemeId,
} from "./types";

export interface SocialThemeSpec {
  id: Exclude<SocialThemeId, "follow-aloft" | "match-system" | "custom">;
  label: string;
  polarity: "dark" | "light";
  ground: string;
  surface1: string;
  surface2: string;
  surfaceRaised: string;
}

export const SOCIAL_THEMES: Record<SocialThemeSpec["id"], SocialThemeSpec> = {
  dark: {
    id: "dark",
    label: "Dark",
    polarity: "dark",
    ground: "#0B0A10",
    surface1: "#12101A",
    surface2: "#1A1726",
    surfaceRaised: "#221F30",
  },
  light: {
    id: "light",
    label: "Light",
    polarity: "light",
    ground: "#F4F5F8",
    surface1: "#FFFFFF",
    surface2: "#EBEEF4",
    surfaceRaised: "#FFFFFF",
  },
  midnight: {
    id: "midnight",
    label: "Midnight",
    polarity: "dark",
    ground: "#050508",
    surface1: "#0B0B12",
    surface2: "#13131E",
    surfaceRaised: "#1B1B2A",
  },
  dim: {
    id: "dim",
    label: "Dim",
    polarity: "dark",
    ground: "#1D1F27",
    surface1: "#252833",
    surface2: "#2E3240",
    surfaceRaised: "#363B4B",
  },
  ocean: {
    id: "ocean",
    label: "Ocean",
    polarity: "dark",
    ground: "#091724",
    surface1: "#0E2133",
    surface2: "#152D44",
    surfaceRaised: "#1C3854",
  },
  forest: {
    id: "forest",
    label: "Forest",
    polarity: "dark",
    ground: "#091A14",
    surface1: "#0F261D",
    surface2: "#163428",
    surfaceRaised: "#1E4334",
  },
  rose: {
    id: "rose",
    label: "Rose",
    polarity: "dark",
    ground: "#1D0F18",
    surface1: "#281521",
    surface2: "#351C2C",
    surfaceRaised: "#422337",
  },
  paper: {
    id: "paper",
    label: "Paper",
    polarity: "light",
    ground: "#F7F3EA",
    surface1: "#FFFDF8",
    surface2: "#EFE9DC",
    surfaceRaised: "#FFFDF8",
  },
};

export interface SocialGradientSpec {
  id: GradientId;
  label: string;
  stops: readonly string[];
  cssGradient: string;
  panelGround: string;
}

export const SOCIAL_GRADIENTS: Record<GradientId, SocialGradientSpec> = {
  aurora: {
    id: "aurora",
    label: "Aurora",
    stops: ["#15655A", "#09434E", "#13365E", "#49269C"],
    cssGradient: "linear-gradient(135deg, #15655A 0%, #09434E 34%, #13365E 68%, #49269C 100%)",
    panelGround: "#0E121B",
  },
  sunset: {
    id: "sunset",
    label: "Sunset",
    stops: ["#6A1D2B", "#3A1324", "#7C1B5B"],
    cssGradient: "linear-gradient(135deg, #6A1D2B 0%, #3A1324 52%, #7C1B5B 100%)",
    panelGround: "#160D14",
  },
  lagoon: {
    id: "lagoon",
    label: "Lagoon",
    stops: ["#104B7A", "#0D5258", "#0C6453"],
    cssGradient: "linear-gradient(135deg, #104B7A 0%, #0D5258 50%, #0C6453 100%)",
    panelGround: "#0B161E",
  },
  grape: {
    id: "grape",
    label: "Grape",
    stops: ["#46148D", "#390B53", "#410A4D", "#770C6C"],
    cssGradient: "linear-gradient(135deg, #46148D 0%, #390B53 35%, #410A4D 68%, #770C6C 100%)",
    panelGround: "#140D1D",
  },
  ember: {
    id: "ember",
    label: "Ember",
    stops: ["#6B340E", "#3B1E0A", "#7A4F0B"],
    cssGradient: "linear-gradient(135deg, #6B340E 0%, #3B1E0A 52%, #7A4F0B 100%)",
    panelGround: "#18100B",
  },
  mint: {
    id: "mint",
    label: "Mint",
    stops: ["#115D47", "#0E3D35", "#136068"],
    cssGradient: "linear-gradient(135deg, #115D47 0%, #0E3D35 50%, #136068 100%)",
    panelGround: "#0B1715",
  },
};

export const SOCIAL_ACCENT_SWATCHES: readonly string[] = [
  "#7F68EC",
  "#5A51E8",
  "#587EEB",
  "#40BAFB",
  "#35E2B5",
  "#4DEF77",
  "#9FF635",
  "#F2CC1F",
  "#EA9310",
  "#EE823A",
  "#F0547B",
  "#E653AE",
  "#DB59F7",
  "#9795A0",
] as const;

export interface ProfileColorPair {
  id: string;
  label: string;
  top: string;
  bottom: string;
}

export const PROFILE_COLOR_PAIRS: readonly ProfileColorPair[] = [
  { id: "violet-pink", label: "Violet & Rose", top: "#7C3AED", bottom: "#DB2777" },
  { id: "sky-emerald", label: "Sky & Emerald", top: "#0EA5E9", bottom: "#22C55E" },
  { id: "orange-crimson", label: "Ember & Crimson", top: "#F97316", bottom: "#E11D48" },
  { id: "cobalt-violet", label: "Cobalt & Violet", top: "#2563EB", bottom: "#7C3AED" },
  { id: "teal-sky", label: "Teal & Sky", top: "#0F766E", bottom: "#0EA5E9" },
  { id: "amber-red", label: "Amber & Scarlet", top: "#A16207", bottom: "#DC2626" },
  { id: "magenta-gold", label: "Magenta & Gold", top: "#BE185D", bottom: "#F59E0B" },
] as const;

export interface StoryBackgroundSpec {
  id: string;
  hex: string;
  cssGradient: string;
}

export const STORY_BACKGROUNDS: readonly StoryBackgroundSpec[] = [
  { id: "indigo", hex: "#282979", cssGradient: "linear-gradient(160deg, #37399E 0%, #282979 60%, #1B1C54 100%)" },
  { id: "berry", hex: "#581632", cssGradient: "linear-gradient(160deg, #742044 0%, #581632 60%, #3A0E21 100%)" },
  { id: "deep-sea", hex: "#113D5A", cssGradient: "linear-gradient(160deg, #19547B 0%, #113D5A 60%, #0B283C 100%)" },
  { id: "plum", hex: "#3A0D6A", cssGradient: "linear-gradient(160deg, #521592 0%, #3A0D6A 60%, #260846 100%)" },
  { id: "chestnut", hex: "#5E2F11", cssGradient: "linear-gradient(160deg, #7D4019 0%, #5E2F11 60%, #3E1E0B 100%)" },
  { id: "pine", hex: "#104942", cssGradient: "linear-gradient(160deg, #17655B 0%, #104942 60%, #0A2F2B 100%)" },
] as const;

export const STORY_BACKGROUND_HEXES: readonly string[] = STORY_BACKGROUNDS.map((b) => b.hex);

export const DEFAULT_SOCIAL_APPEARANCE_STATE: SocialAppearanceState = {
  themeId: "follow-aloft",
  gradientId: null,
  accentHex: SOCIAL_ACCENT_SWATCHES[0],
  textScale: 1,
};

export function createDefaultAppearanceState(): SocialAppearanceState {
  return { ...DEFAULT_SOCIAL_APPEARANCE_STATE };
}

export function contrastRatio(hexA: string, hexB: string): number {
  return getContrastRatio(hexA, hexB);
}

export function isLightHex(hex: string): boolean {
  const norm = normalizeHex(hex, "#000000");
  return !isDarkColor(norm);
}

/**
 * Guarantees >= 4.5:1 WCAG AA contrast for foreground ink placed on `accentHex`.
 * Picks deep ink on bright accents (e.g. #35E2B5, #4DEF77, #9FF635, #F2CC1F, #EA9310)
 * and crisp white on deeper accents.
 */
export function solveOnAccentColor(accentHex: string): string {
  const norm = normalizeHex(accentHex, SOCIAL_ACCENT_SWATCHES[0]);
  const crWhite = contrastRatio(norm, "#ffffff");
  if (crWhite >= 4.5) return "#ffffff";

  const darkInk = "#0B0A10";
  const crDarkInk = contrastRatio(norm, darkInk);
  if (crDarkInk >= 4.5) return darkInk;

  const crBlack = contrastRatio(norm, "#000000");
  if (crBlack >= 4.5) return "#000000";

  return crWhite >= crBlack ? "#ffffff" : "#000000";
}

export function solveAccentTextColor(accentHex: string, surfaceHex: string): string {
  return getSafeAccentText(accentHex, surfaceHex);
}

export function clampTextScale(scale: number): number {
  if (typeof scale !== "number" || !Number.isFinite(scale)) return 1;
  return Math.round(Math.max(0.8, Math.min(1.35, scale)) * 100) / 100;
}

const VALID_THEME_IDS = new Set<SocialThemeId>([
  "follow-aloft",
  "dark",
  "light",
  "match-system",
  "midnight",
  "dim",
  "ocean",
  "forest",
  "rose",
  "paper",
  "custom",
]);

const VALID_GRADIENT_IDS = new Set<GradientId>([
  "aurora",
  "sunset",
  "lagoon",
  "grape",
  "ember",
  "mint",
]);

export function parseAppearanceState(raw: unknown): SocialAppearanceState {
  const fallback = createDefaultAppearanceState();
  if (raw === null || raw === undefined) return fallback;

  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return fallback;
  }

  const obj = data as Record<string, unknown>;
  const themeId: SocialThemeId =
    typeof obj.themeId === "string" && VALID_THEME_IDS.has(obj.themeId as SocialThemeId)
      ? (obj.themeId as SocialThemeId)
      : fallback.themeId;

  const gradientId: GradientId | null =
    typeof obj.gradientId === "string" && VALID_GRADIENT_IDS.has(obj.gradientId as GradientId)
      ? (obj.gradientId as GradientId)
      : null;

  const accentHex =
    typeof obj.accentHex === "string" && isValidHex(obj.accentHex)
      ? normalizeHex(obj.accentHex, fallback.accentHex)
      : fallback.accentHex;

  const textScale = clampTextScale(
    typeof obj.textScale === "number" ? obj.textScale : fallback.textScale
  );

  let customTheme: SocialAppearanceState["customTheme"];
  if (typeof obj.customTheme === "object" && obj.customTheme !== null && !Array.isArray(obj.customTheme)) {
    const ct = obj.customTheme as Record<string, unknown>;
    if (typeof ct.ground === "string" && isValidHex(ct.ground)) {
      customTheme = {
        ground: normalizeHex(ct.ground),
        ...(typeof ct.surface === "string" && isValidHex(ct.surface)
          ? { surface: normalizeHex(ct.surface) }
          : {}),
      };
    }
  }

  return {
    themeId,
    gradientId,
    accentHex,
    textScale,
    ...(customTheme ? { customTheme } : {}),
  };
}

function withHexAlpha(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(127, 104, 236, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function buildAccentVars(
  accent: string,
  sampleSurface: string
): Record<string, string> {
  const onAccent = solveOnAccentColor(accent);
  const accentText = solveAccentTextColor(accent, sampleSurface);
  const accentWash = withHexAlpha(accent, 0.16);
  const accentLine = withHexAlpha(accent, 0.5);
  const focusRing = withHexAlpha(accent, 0.55);

  return {
    "--border-active": accentLine,
    "--accent": accent,
    "--accent-primary": accent,
    "--accent-foreground": onAccent,
    "--accent-contrast": onAccent,
    "--accent-text": accentText,
    "--accent-text-light": accentText,
    "--accent-muted": accentWash,
    "--accent-primary-dim": accentWash,
    "--accent-primary-mid": withHexAlpha(accent, 0.36),
    "--focus-ring": focusRing,
    "--aloft-accent": accent,
    "--aloft-accent-on": onAccent,
    "--aloft-accent-ink": accentText,
    "--aloft-accent-mote": accent,
    "--aloft-accent-wash": accentWash,
    "--aloft-accent-line": accentLine,
    "--aloft-focus": focusRing,
  };
}

/**
 * Compiles scoped CSS custom properties for the Social Rooms root element.
 * When `themeId === "follow-aloft"` and no gradient is selected, emits only
 * `--social-text-scale` (if != 1) and accent overrides (if != default swatch)
 * so global Aloft / `globals.css` tokens win.
 */
export function compileSocialAppearanceVars(
  state: SocialAppearanceState,
  systemDark = true
): Record<string, string> {
  const scale = clampTextScale(state.textScale);
  const accent = normalizeHex(state.accentHex, SOCIAL_ACCENT_SWATCHES[0]);

  if (state.themeId === "follow-aloft" && !state.gradientId) {
    const hasCustomAccent =
      accent.toUpperCase() !== SOCIAL_ACCENT_SWATCHES[0].toUpperCase();
    if (!hasCustomAccent) {
      return scale !== 1 ? { "--social-text-scale": String(scale) } : {};
    }
    const baseSurface = systemDark
      ? SOCIAL_THEMES.dark.surface1
      : SOCIAL_THEMES.light.surface1;
    return {
      ...(scale !== 1 ? { "--social-text-scale": String(scale) } : {}),
      ...buildAccentVars(accent, baseSurface),
    };
  }

  let polarity: "dark" | "light" = "dark";
  let ground = SOCIAL_THEMES.dark.ground;
  let surface1 = SOCIAL_THEMES.dark.surface1;
  let surface2 = SOCIAL_THEMES.dark.surface2;
  let surfaceRaised = SOCIAL_THEMES.dark.surfaceRaised;
  let textPrimary = "#F2F4F8";
  let textSecondary = "#B8C0D2";
  let textMuted = "#8A94AA";
  let borderSubtle = "rgba(255, 255, 255, 0.09)";
  let borderStrong = "rgba(255, 255, 255, 0.18)";
  let shellBg = ground;

  if (state.gradientId) {
    const grad = SOCIAL_GRADIENTS[state.gradientId];
    polarity = "dark";
    ground = grad.panelGround;
    surface1 = "rgba(14, 14, 22, 0.84)";
    surface2 = "rgba(22, 22, 34, 0.90)";
    surfaceRaised = "rgba(28, 28, 42, 0.94)";
    shellBg = grad.cssGradient;
  } else if (state.themeId === "custom" && state.customTheme?.ground) {
    const customGround = normalizeHex(state.customTheme.ground, SOCIAL_THEMES.dark.ground);
    const bgTokens = getBackgroundTokens(customGround, systemDark ? "dark" : "light");
    polarity = bgTokens["--surface-polarity"];
    ground = bgTokens["--app-canvas"];
    surface1 = state.customTheme.surface
      ? normalizeHex(state.customTheme.surface, bgTokens["--surface-1"])
      : bgTokens["--surface-1"];
    surface2 = bgTokens["--surface-2"];
    surfaceRaised = bgTokens["--surface-raised"];
    textPrimary = bgTokens["--text-primary"];
    textSecondary = bgTokens["--text-secondary"];
    textMuted = bgTokens["--text-muted"];
    borderSubtle = bgTokens["--border-subtle"];
    borderStrong = bgTokens["--border-strong"];
    shellBg = ground;
  } else {
    const resolvedThemeId =
      state.themeId === "match-system"
        ? systemDark
          ? "dark"
          : "light"
        : state.themeId === "follow-aloft" || state.themeId === "custom"
          ? systemDark
            ? "dark"
            : "light"
          : state.themeId;
    const spec = SOCIAL_THEMES[resolvedThemeId];
    polarity = spec.polarity;
    ground = spec.ground;
    surface1 = spec.surface1;
    surface2 = spec.surface2;
    surfaceRaised = spec.surfaceRaised;
    shellBg = ground;

    if (polarity === "light") {
      textPrimary = "#0F172A";
      textSecondary = "#334155";
      textMuted = "#5B6577";
      borderSubtle = "rgba(15, 23, 42, 0.10)";
      borderStrong = "rgba(15, 23, 42, 0.20)";
    }
  }

  // Verify primary & secondary text contrast against solid panel surface (when hex)
  const sampleSurface = isValidHex(surface1) ? surface1 : ground;
  if (contrastRatio(textPrimary, sampleSurface) < 4.5) {
    textPrimary = polarity === "dark" ? "#F8FAFC" : "#090D16";
  }
  if (contrastRatio(textSecondary, sampleSurface) < 4.5) {
    textSecondary = polarity === "dark" ? "#CBD5E1" : "#1E293B";
  }
  const floatSurface = isValidHex(surfaceRaised) ? surfaceRaised : "#161622";

  return {
    "--social-text-scale": String(scale),
    "--social-shell-bg": shellBg,
    "--surface-polarity": polarity,
    "--app-canvas": ground,
    "--bg-void": ground,
    "--surface-1": surface1,
    "--bg-abyss": surface1,
    "--bg-card": surface1,
    "--surface-2": surface2,
    "--bg-shadow": surface2,
    "--surface-raised": surfaceRaised,
    "--bg-panel": surfaceRaised,
    "--sidebar-bg": surface1,
    "--sidebar-fg": textPrimary,
    "--sidebar-border": borderSubtle,
    "--input-bg": surface2,
    "--input-border": borderSubtle,
    "--dialog-bg": floatSurface,
    "--dialog-border": borderStrong,
    "--text-primary": textPrimary,
    "--text-secondary": textSecondary,
    "--text-muted": textMuted,
    "--border-subtle": borderSubtle,
    "--border-strong": borderStrong,
    "--aloft-ground": ground,
    "--aloft-sunken": surface2,
    "--aloft-plane": surface1,
    "--aloft-raised": surfaceRaised,
    "--aloft-float": floatSurface,
    "--aloft-ink": textPrimary,
    "--aloft-ink-soft": textSecondary,
    "--aloft-ink-faint": textMuted,
    "--aloft-line": borderSubtle,
    "--aloft-line-strong": borderStrong,
    ...buildAccentVars(accent, sampleSurface),
  };
}
