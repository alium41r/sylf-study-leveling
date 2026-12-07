import {
  getContrastRatio,
  isDarkColor,
  isValidHex,
  normalizeHex,
} from "./color-utils";
import { isClearOrSafeImageAddress } from "./image-address";

// ─── Canonical Union Types ───────────────────────────────────────────────────

export type ProfileCardStyle =
  | "solid"
  | "gradient"
  | "glass"
  | "frosted"
  | "velvet"
  | "midnight";

export type ProfileBorderStyle =
  | "subtle"
  | "glow"
  | "gradient"
  | "prismatic"
  | "neon"
  | "double";

export type ProfileAvatarShape = "circle" | "squircle" | "hex";

export type AvatarDecorationId =
  | "none"
  | "sakura-petals"
  | "solar-flare"
  | "aurora-ring"
  | "cat-ears"
  | "cyber-hud"
  | "angel-halo"
  | "void-flame"
  | "starlight-crown"
  | "crystal-prism"
  | "lightning-arc"
  | "leaf-sylph"
  | "orbit-spark"
  | "glitch-frame"
  | "bubble-pearl"
  | "frost-crystal";

export type ProfileEffectId =
  | "none"
  | "falling-petals"
  | "shooting-stars"
  | "floating-embers"
  | "aurora-curtain"
  | "snowfall"
  | "cyber-rain"
  | "fireflies"
  | "prism-shimmer"
  | "sparkle-dust"
  | "rain-glass"
  | "confetti-celebration";

export type BannerMode = "image" | "gradient" | "animated";

export type BannerAnimatedId =
  | "aurora-waves"
  | "starfield-drift"
  | "liquid-silk"
  | "sunset-shimmer"
  | "cyber-grid"
  | "ember-flow"
  | "sakura-breeze"
  | "prism-mesh"
  | "ocean-caustics"
  | "void-nebula";

export type BannerPatternId =
  | "none"
  | "dots"
  | "grid"
  | "hex"
  | "topo"
  | "diagonal"
  | "stars"
  | "waves";

export type BannerPosition = "top" | "center" | "bottom";

export type BackgroundEffectId =
  | "none"
  | "mesh-glow"
  | "starlight"
  | "grid-fade"
  | "aurora-veil"
  | "grain-silk"
  | "radial-spotlight"
  | "bokeh";

export type NameEffectId =
  | "solid"
  | "gradient"
  | "shimmer"
  | "neon-glow"
  | "rainbow"
  | "ember"
  | "frost"
  | "sunset";

export type NameFontId = "default" | "serif" | "mono" | "display" | "rounded";

export type LayoutDensity = "spacious" | "compact";

export type ProfilePresetId =
  | "default-aloft"
  | "midnight-sakura"
  | "cyber-neon"
  | "solar-eclipse"
  | "aurora-borealis"
  | "gilded-arcane"
  | "deep-ocean"
  | "sakura-velvet"
  | "obsidian-gold"
  | "cotton-candy-cloud";

export type CustomTagIconId =
  | "sparkles"
  | "flame"
  | "book"
  | "headphones"
  | "coffee"
  | "code"
  | "star"
  | "moon"
  | "compass"
  | "zap"
  | "heart"
  | "trophy";

export interface BannerGradientConfig {
  from: string;
  via?: string;
  to: string;
  angle: number;
}

export interface ProfileCustomTag {
  icon: CustomTagIconId;
  text: string;
}

export interface ProfileStyleConfig {
  presetId?: ProfilePresetId | null;
  primaryColor: string;
  secondaryColor: string;
  cardStyle: ProfileCardStyle;
  borderStyle: ProfileBorderStyle;
  surfaceOpacity: number;
  avatarShape: ProfileAvatarShape;
  avatarDecoration: AvatarDecorationId;
  profileEffect: ProfileEffectId;
  bannerMode: BannerMode;
  bannerAnimated: BannerAnimatedId;
  bannerGradient: BannerGradientConfig;
  bannerPattern: BannerPatternId;
  bannerPosition: BannerPosition;
  backgroundEffect: BackgroundEffectId;
  backgroundImageUrl: string | null;
  backgroundBlur: number;
  backgroundDim: number;
  nameEffect: NameEffectId;
  nameFont: NameFontId;
  nameColor: string | null;
  nameColorEnd: string | null;
  pronouns: string;
  customTag: ProfileCustomTag | null;
  statusEmoji: string;
  statusText: string;
  featuredBadges: string[];
  layoutDensity: LayoutDensity;
}

export interface ProfileStyleOptionMeta<T extends string = string> {
  id: T;
  label: string;
  description: string;
  swatch: string;
  accentPreview?: string;
}

export interface ProfileTwoTonePair {
  id: string;
  label: string;
  primary: string;
  secondary: string;
}

export interface ProfileStylePreset {
  id: ProfilePresetId;
  label: string;
  description: string;
  swatch: string;
  accentPreview: string;
  style: ProfileStyleConfig;
}

// ─── Option Metadata Catalogs ────────────────────────────────────────────────

export const PROFILE_TWO_TONE_PAIRS: readonly ProfileTwoTonePair[] = [
  { id: "aloft-dusk", label: "Aloft Dusk", primary: "#201b38", secondary: "#141122" },
  { id: "midnight-iris", label: "Midnight Iris", primary: "#261c4f", secondary: "#120e24" },
  { id: "sakura-plum", label: "Sakura Plum", primary: "#431c39", secondary: "#1a0d19" },
  { id: "cyber-teal", label: "Cyber Teal", primary: "#0f313e", secondary: "#091722" },
  { id: "obsidian-amber", label: "Obsidian Amber", primary: "#332211", secondary: "#140f0a" },
  { id: "aurora-pine", label: "Aurora Pine", primary: "#123832", secondary: "#0a1b1b" },
  { id: "crimson-velvet", label: "Crimson Velvet", primary: "#441522", secondary: "#190b10" },
  { id: "ocean-abyss", label: "Ocean Abyss", primary: "#102d4c", secondary: "#091526" },
  { id: "royal-indigo", label: "Royal Indigo", primary: "#1d275c", secondary: "#0d1229" },
  { id: "slate-mist", label: "Slate Mist", primary: "#252936", secondary: "#141720" },
  { id: "pearl-day", label: "Pearl Day", primary: "#f3f2f8", secondary: "#e4e2f0" },
  { id: "warm-parchment", label: "Warm Parchment", primary: "#f6efe2", secondary: "#eae0cd" },
  { id: "cloud-blossom", label: "Cloud Blossom", primary: "#fcecf4", secondary: "#e8eefc" },
  { id: "matcha-cream", label: "Matcha Cream", primary: "#eaf5ee", secondary: "#dcebe4" },
] as const;

export const PROFILE_CARD_STYLE_OPTIONS: readonly ProfileStyleOptionMeta<ProfileCardStyle>[] = [
  { id: "solid", label: "Solid", description: "Clean opaque Aloft card plane", swatch: "#201b38" },
  { id: "gradient", label: "Gradient", description: "Two-tone vertical color blend", swatch: "linear-gradient(165deg,#2c2352,#141122)" },
  { id: "glass", label: "Glass", description: "Translucent blurred backdrop shell", swatch: "rgba(127,104,236,0.28)" },
  { id: "frosted", label: "Frosted", description: "Crisp icy mist with bright rim", swatch: "rgba(215,226,255,0.24)" },
  { id: "velvet", label: "Velvet", description: "Deep matte plush vignette", swatch: "#291834" },
  { id: "midnight", label: "Midnight", description: "Ultra-deep obsidian framing", swatch: "#0c0b12" },
] as const;

export const PROFILE_BORDER_STYLE_OPTIONS: readonly ProfileStyleOptionMeta<ProfileBorderStyle>[] = [
  { id: "subtle", label: "Subtle", description: "Quiet hairline border", swatch: "#474166" },
  { id: "glow", label: "Glow", description: "Soft ambient accent halo", swatch: "#7f68ec", accentPreview: "#7f68ec" },
  { id: "gradient", label: "Gradient", description: "Two-tone edge sweep", swatch: "linear-gradient(135deg,#7f68ec,#e653ae)" },
  { id: "prismatic", label: "Prismatic", description: "Iridescent conic shimmer", swatch: "conic-gradient(#7f68ec,#40bafb,#4def77,#f2cc1f,#f0547b,#7f68ec)" },
  { id: "neon", label: "Neon", description: "Crisp high-energy luminous frame", swatch: "#35e2b5", accentPreview: "#35e2b5" },
  { id: "double", label: "Double", description: "Inlaid scholar double hairline", swatch: "#eab308", accentPreview: "#eab308" },
] as const;

export const PROFILE_AVATAR_SHAPE_OPTIONS: readonly ProfileStyleOptionMeta<ProfileAvatarShape>[] = [
  { id: "circle", label: "Circle", description: "Classic round portrait", swatch: "#7f68ec" },
  { id: "squircle", label: "Squircle", description: "Soft rounded square", swatch: "#587eeb" },
  { id: "hex", label: "Hex", description: "Faceted hexagon emblem", swatch: "#35e2b5" },
] as const;

export const AVATAR_DECORATION_OPTIONS: readonly ProfileStyleOptionMeta<AvatarDecorationId>[] = [
  { id: "none", label: "None", description: "No avatar frame decoration", swatch: "#3a3650" },
  { id: "sakura-petals", label: "Sakura Petals", description: "Drifting blossom petals around your avatar", swatch: "#f472b6", accentPreview: "#fbcfe8" },
  { id: "solar-flare", label: "Solar Flare", description: "Warm golden corona pulse", swatch: "#f59e0b", accentPreview: "#fde047" },
  { id: "aurora-ring", label: "Aurora Ring", description: "Rotating teal-to-violet ring", swatch: "#35e2b5", accentPreview: "#7f68ec" },
  { id: "cat-ears", label: "Cat Ears", description: "Playful silhouette ears atop the frame", swatch: "#e653ae", accentPreview: "#f9a8d4" },
  { id: "cyber-hud", label: "Cyber HUD", description: "Segmented telemetry reticle", swatch: "#40bafb", accentPreview: "#22d3ee" },
  { id: "angel-halo", label: "Angel Halo", description: "Floating radiant halo ring", swatch: "#fef08a", accentPreview: "#ffffff" },
  { id: "void-flame", label: "Void Flame", description: "Monarch violet-black flame aura", swatch: "#7c3aed", accentPreview: "#c084fc" },
  { id: "starlight-crown", label: "Starlight Crown", description: "Twinkling celestial crest", swatch: "#facc15", accentPreview: "#fef9c3" },
  { id: "crystal-prism", label: "Crystal Prism", description: "Refracting geometric facets", swatch: "#60a5fa", accentPreview: "#e0f2fe" },
  { id: "lightning-arc", label: "Lightning Arc", description: "Crackling electric arcs", swatch: "#38bdf8", accentPreview: "#facc15" },
  { id: "leaf-sylph", label: "Leaf Sylph", description: "Emerald spirit leaves & motes", swatch: "#4def77", accentPreview: "#a7f3d0" },
  { id: "orbit-spark", label: "Orbit Spark", description: "Circling orbital starlet", swatch: "#a78bfa", accentPreview: "#f472b6" },
  { id: "glitch-frame", label: "Glitch Frame", description: "Chromatic scanline jitter", swatch: "#f0547b", accentPreview: "#22d3ee" },
  { id: "bubble-pearl", label: "Bubble Pearl", description: "Iridescent floating soap bubbles", swatch: "#93c5fd", accentPreview: "#f5d0fe" },
  { id: "frost-crystal", label: "Frost Crystal", description: "Crystalline winter rime halo", swatch: "#bae6fd", accentPreview: "#e0f2fe" },
] as const;

export const PROFILE_EFFECT_OPTIONS: readonly ProfileStyleOptionMeta<ProfileEffectId>[] = [
  { id: "none", label: "None", description: "Calm static card surface", swatch: "#2c2840" },
  { id: "falling-petals", label: "Falling Petals", description: "Soft sakura petals drifting down", swatch: "#f472b6" },
  { id: "shooting-stars", label: "Shooting Stars", description: "Diagonal streaks across the sky", swatch: "#818cf8" },
  { id: "floating-embers", label: "Floating Embers", description: "Rising warm hearth sparks", swatch: "#f97316" },
  { id: "aurora-curtain", label: "Aurora Curtain", description: "Slow northern light ribbons", swatch: "#35e2b5" },
  { id: "snowfall", label: "Snowfall", description: "Quiet drifting snow crystals", swatch: "#e2e8f0" },
  { id: "cyber-rain", label: "Cyber Rain", description: "Vertical neon data streaks", swatch: "#22d3ee" },
  { id: "fireflies", label: "Fireflies", description: "Warm glowing woodland motes", swatch: "#facc15" },
  { id: "prism-shimmer", label: "Prism Shimmer", description: "Diagonal iridescent light sweep", swatch: "#db59f7" },
  { id: "sparkle-dust", label: "Sparkle Dust", description: "Twinkling ambient star dust", swatch: "#fde047" },
  { id: "rain-glass", label: "Rain Glass", description: "Soft window raindrops", swatch: "#60a5fa" },
  { id: "confetti-celebration", label: "Confetti", description: "Festive fluttering ribbons", swatch: "#f0547b" },
] as const;

export const BANNER_MODE_OPTIONS: readonly ProfileStyleOptionMeta<BannerMode>[] = [
  { id: "gradient", label: "Gradient", description: "Custom angled color sweep", swatch: "linear-gradient(135deg,#5a51e8,#e653ae)" },
  { id: "animated", label: "Animated", description: "Living procedural canvas banner", swatch: "linear-gradient(135deg,#15655a,#49269c)" },
  { id: "image", label: "Image", description: "Your uploaded or linked banner", swatch: "#312b4d" },
] as const;

export const BANNER_ANIMATED_OPTIONS: readonly ProfileStyleOptionMeta<BannerAnimatedId>[] = [
  { id: "aurora-waves", label: "Aurora Waves", description: "Flowing polar ribbons", swatch: "linear-gradient(135deg,#15655A,#49269C)" },
  { id: "starfield-drift", label: "Starfield Drift", description: "Slow deep-space star parallax", swatch: "linear-gradient(135deg,#0f172a,#312e81)" },
  { id: "liquid-silk", label: "Liquid Silk", description: "Satin indigo ripples", swatch: "linear-gradient(135deg,#3b0764,#6d28d9)" },
  { id: "sunset-shimmer", label: "Sunset Shimmer", description: "Warm rose-to-amber dusk", swatch: "linear-gradient(135deg,#9f1239,#ea580c)" },
  { id: "cyber-grid", label: "Cyber Grid", description: "Glowing synth horizon lines", swatch: "linear-gradient(135deg,#083344,#701a75)" },
  { id: "ember-flow", label: "Ember Flow", description: "Molten charcoal and amber glow", swatch: "linear-gradient(135deg,#451a03,#c2410c)" },
  { id: "sakura-breeze", label: "Sakura Breeze", description: "Blossom dusk gradient drift", swatch: "linear-gradient(135deg,#500724,#be185d)" },
  { id: "prism-mesh", label: "Prism Mesh", description: "Soft multi-hue light mesh", swatch: "linear-gradient(135deg,#2563eb,#db2777)" },
  { id: "ocean-caustics", label: "Ocean Caustics", description: "Sunlit underwater ripples", swatch: "linear-gradient(135deg,#0c4a6e,#0d9488)" },
  { id: "void-nebula", label: "Void Nebula", description: "Shadow Monarch violet clouds", swatch: "linear-gradient(135deg,#1e1b4b,#581c87)" },
] as const;

export const BANNER_PATTERN_OPTIONS: readonly ProfileStyleOptionMeta<BannerPatternId>[] = [
  { id: "none", label: "None", description: "Clean unpatterned banner", swatch: "#26213d" },
  { id: "dots", label: "Dots", description: "Fine halftone dot matrix", swatch: "#473f6e" },
  { id: "grid", label: "Grid", description: "Precision architectural grid", swatch: "#473f6e" },
  { id: "hex", label: "Hex", description: "Honeycomb geometric weave", swatch: "#473f6e" },
  { id: "topo", label: "Topo", description: "Topographic contour rings", swatch: "#473f6e" },
  { id: "diagonal", label: "Diagonal", description: "Subtle 45° hatched lines", swatch: "#473f6e" },
  { id: "stars", label: "Stars", description: "Scattered pinprick stars", swatch: "#473f6e" },
  { id: "waves", label: "Waves", description: "Gentle layered sine ripples", swatch: "#473f6e" },
] as const;

export const BANNER_POSITION_OPTIONS: readonly ProfileStyleOptionMeta<BannerPosition>[] = [
  { id: "top", label: "Top", description: "Align banner focal point to top", swatch: "#4c4669" },
  { id: "center", label: "Center", description: "Center banner focal point", swatch: "#4c4669" },
  { id: "bottom", label: "Bottom", description: "Align banner focal point to bottom", swatch: "#4c4669" },
] as const;

export const BACKGROUND_EFFECT_OPTIONS: readonly ProfileStyleOptionMeta<BackgroundEffectId>[] = [
  { id: "none", label: "None", description: "Pure card backdrop", swatch: "#1f1b33" },
  { id: "mesh-glow", label: "Mesh Glow", description: "Soft ambient corner blooms", swatch: "#6d28d9" },
  { id: "starlight", label: "Starlight", description: "Quiet constellations behind content", swatch: "#4f46e5" },
  { id: "grid-fade", label: "Grid Fade", description: "Technical grid fading to ground", swatch: "#0284c7" },
  { id: "aurora-veil", label: "Aurora Veil", description: "Subtle vertical color wash", swatch: "#0d9488" },
  { id: "grain-silk", label: "Grain Silk", description: "Tactile paper-silk texture", swatch: "#52525b" },
  { id: "radial-spotlight", label: "Spotlight", description: "Centered warm radial glow", swatch: "#d97706" },
  { id: "bokeh", label: "Bokeh", description: "Out-of-focus luminous orbs", swatch: "#db2777" },
] as const;

export const NAME_EFFECT_OPTIONS: readonly ProfileStyleOptionMeta<NameEffectId>[] = [
  { id: "solid", label: "Solid", description: "Crisp single-ink display name", swatch: "#f8fafc" },
  { id: "gradient", label: "Gradient", description: "Smooth two-color text gradient", swatch: "linear-gradient(90deg,#a78bfa,#f472b6)" },
  { id: "shimmer", label: "Shimmer", description: "Sweeping metallic light glint", swatch: "linear-gradient(90deg,#cbd5e1,#ffffff,#cbd5e1)" },
  { id: "neon-glow", label: "Neon Glow", description: "Luminous backlit halo", swatch: "#35e2b5" },
  { id: "rainbow", label: "Rainbow", description: "Full spectrum chromatic text", swatch: "linear-gradient(90deg,#f0547b,#f2cc1f,#4def77,#40bafb,#db59f7)" },
  { id: "ember", label: "Ember", description: "Molten amber-to-crimson glow", swatch: "linear-gradient(90deg,#fde047,#f97316,#ef4444)" },
  { id: "frost", label: "Frost", description: "Glacial ice-blue gradient", swatch: "linear-gradient(90deg,#e0f2fe,#38bdf8)" },
  { id: "sunset", label: "Sunset", description: "Rose-to-gold evening blend", swatch: "linear-gradient(90deg,#fb7185,#fbbf24)" },
] as const;

export const NAME_FONT_OPTIONS: readonly ProfileStyleOptionMeta<NameFontId>[] = [
  { id: "default", label: "Interface", description: "Clean geometric UI sans", swatch: "#e2e8f0" },
  { id: "serif", label: "Voice", description: "Editorial serif warmth", swatch: "#e2e8f0" },
  { id: "mono", label: "Instrument", description: "Technical fixed-width mono", swatch: "#e2e8f0" },
  { id: "display", label: "Display", description: "Bold wide-tracked header", swatch: "#e2e8f0" },
  { id: "rounded", label: "Rounded", description: "Friendly soft-cornered face", swatch: "#e2e8f0" },
] as const;

export const CUSTOM_TAG_ICONS: readonly CustomTagIconId[] = [
  "sparkles",
  "flame",
  "book",
  "headphones",
  "coffee",
  "code",
  "star",
  "moon",
  "compass",
  "zap",
  "heart",
  "trophy",
] as const;

// ─── Default & 10 Complete Curated Presets ───────────────────────────────────

export const DEFAULT_PROFILE_STYLE: ProfileStyleConfig = {
  presetId: "default-aloft",
  primaryColor: "#201b38",
  secondaryColor: "#141122",
  cardStyle: "solid",
  borderStyle: "subtle",
  surfaceOpacity: 94,
  avatarShape: "circle",
  avatarDecoration: "none",
  profileEffect: "none",
  bannerMode: "gradient",
  bannerAnimated: "aurora-waves",
  bannerGradient: {
    from: "#31245c",
    via: "#251c48",
    to: "#18132d",
    angle: 135,
  },
  bannerPattern: "none",
  bannerPosition: "center",
  backgroundEffect: "none",
  backgroundImageUrl: null,
  backgroundBlur: 8,
  backgroundDim: 60,
  nameEffect: "solid",
  nameFont: "default",
  nameColor: null,
  nameColorEnd: null,
  pronouns: "",
  customTag: null,
  statusEmoji: "",
  statusText: "",
  featuredBadges: [],
  layoutDensity: "spacious",
};

export const PROFILE_STYLE_PRESETS: readonly ProfileStylePreset[] = [
  {
    id: "default-aloft",
    label: "Default Aloft",
    description: "Quiet iris dusk with crisp Aloft framing",
    swatch: "#201b38",
    accentPreview: "#7f68ec",
    style: { ...DEFAULT_PROFILE_STYLE },
  },
  {
    id: "midnight-sakura",
    label: "Midnight Sakura",
    description: "Plum night velvet with drifting sakura petals",
    swatch: "#431c39",
    accentPreview: "#f472b6",
    style: {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "midnight-sakura",
      primaryColor: "#431c39",
      secondaryColor: "#1a0d19",
      cardStyle: "velvet",
      borderStyle: "glow",
      avatarDecoration: "sakura-petals",
      profileEffect: "falling-petals",
      bannerMode: "animated",
      bannerAnimated: "sakura-breeze",
      bannerGradient: { from: "#6d1b49", via: "#431c39", to: "#1a0d19", angle: 135 },
      bannerPattern: "stars",
      backgroundEffect: "mesh-glow",
      nameEffect: "gradient",
      nameFont: "serif",
      nameColor: "#fbcfe8",
      nameColorEnd: "#f472b6",
    },
  },
  {
    id: "cyber-neon",
    label: "Cyber Neon",
    description: "HUD telemetry reticle with synth rain",
    swatch: "#0f313e",
    accentPreview: "#22d3ee",
    style: {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "cyber-neon",
      primaryColor: "#0f313e",
      secondaryColor: "#091722",
      cardStyle: "glass",
      borderStyle: "neon",
      avatarShape: "squircle",
      avatarDecoration: "cyber-hud",
      profileEffect: "cyber-rain",
      bannerMode: "animated",
      bannerAnimated: "cyber-grid",
      bannerGradient: { from: "#083344", via: "#164e63", to: "#4a044e", angle: 120 },
      bannerPattern: "grid",
      backgroundEffect: "grid-fade",
      nameEffect: "neon-glow",
      nameFont: "mono",
      nameColor: "#38bdf8",
      nameColorEnd: "#35e2b5",
    },
  },
  {
    id: "solar-eclipse",
    label: "Solar Eclipse",
    description: "Volcanic obsidian warmed by solar corona",
    swatch: "#332211",
    accentPreview: "#f59e0b",
    style: {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "solar-eclipse",
      primaryColor: "#332211",
      secondaryColor: "#140f0a",
      cardStyle: "midnight",
      borderStyle: "glow",
      avatarDecoration: "solar-flare",
      profileEffect: "floating-embers",
      bannerMode: "animated",
      bannerAnimated: "ember-flow",
      bannerGradient: { from: "#7c2d12", via: "#451a03", to: "#140f0a", angle: 145 },
      bannerPattern: "topo",
      backgroundEffect: "radial-spotlight",
      nameEffect: "ember",
      nameFont: "display",
      nameColor: "#fde047",
      nameColorEnd: "#f97316",
    },
  },
  {
    id: "aurora-borealis",
    label: "Aurora Borealis",
    description: "Polar teal curtains and sparkling starlight",
    swatch: "#123832",
    accentPreview: "#35e2b5",
    style: {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "aurora-borealis",
      primaryColor: "#123832",
      secondaryColor: "#0a1b1b",
      cardStyle: "gradient",
      borderStyle: "prismatic",
      avatarDecoration: "aurora-ring",
      profileEffect: "aurora-curtain",
      bannerMode: "animated",
      bannerAnimated: "aurora-waves",
      bannerGradient: { from: "#15655A", via: "#09434E", to: "#49269C", angle: 135 },
      bannerPattern: "waves",
      backgroundEffect: "aurora-veil",
      nameEffect: "gradient",
      nameFont: "default",
      nameColor: "#5eead4",
      nameColorEnd: "#a78bfa",
    },
  },
  {
    id: "gilded-arcane",
    label: "Gilded Arcane",
    description: "Inlaid double rules with starlight crown",
    swatch: "#261c4f",
    accentPreview: "#eab308",
    style: {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "gilded-arcane",
      primaryColor: "#261c4f",
      secondaryColor: "#120e24",
      cardStyle: "velvet",
      borderStyle: "double",
      avatarShape: "hex",
      avatarDecoration: "starlight-crown",
      profileEffect: "sparkle-dust",
      bannerMode: "animated",
      bannerAnimated: "void-nebula",
      bannerGradient: { from: "#312e81", via: "#4c1d95", to: "#120e24", angle: 135 },
      bannerPattern: "hex",
      backgroundEffect: "starlight",
      nameEffect: "shimmer",
      nameFont: "serif",
      nameColor: "#fef08a",
      nameColorEnd: "#f59e0b",
    },
  },
  {
    id: "deep-ocean",
    label: "Deep Ocean",
    description: "Sunlit caustics and floating pearl bubbles",
    swatch: "#102d4c",
    accentPreview: "#40bafb",
    style: {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "deep-ocean",
      primaryColor: "#102d4c",
      secondaryColor: "#091526",
      cardStyle: "frosted",
      borderStyle: "gradient",
      avatarDecoration: "bubble-pearl",
      profileEffect: "rain-glass",
      bannerMode: "animated",
      bannerAnimated: "ocean-caustics",
      bannerGradient: { from: "#0c4a6e", via: "#0e7490", to: "#091526", angle: 140 },
      bannerPattern: "waves",
      backgroundEffect: "bokeh",
      nameEffect: "frost",
      nameFont: "rounded",
      nameColor: "#bae6fd",
      nameColorEnd: "#38bdf8",
    },
  },
  {
    id: "sakura-velvet",
    label: "Sakura Velvet",
    description: "Soft dusk rose with warm firefly glow",
    swatch: "#441522",
    accentPreview: "#f0547b",
    style: {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "sakura-velvet",
      primaryColor: "#441522",
      secondaryColor: "#190b10",
      cardStyle: "velvet",
      borderStyle: "gradient",
      avatarDecoration: "orbit-spark",
      profileEffect: "fireflies",
      bannerMode: "animated",
      bannerAnimated: "sunset-shimmer",
      bannerGradient: { from: "#881337", via: "#9d174d", to: "#190b10", angle: 135 },
      bannerPattern: "dots",
      backgroundEffect: "grain-silk",
      nameEffect: "sunset",
      nameFont: "serif",
      nameColor: "#fda4af",
      nameColorEnd: "#fbbf24",
    },
  },
  {
    id: "obsidian-gold",
    label: "Obsidian Gold",
    description: "Dark monarch frame with shooting stars",
    swatch: "#1e1b2e",
    accentPreview: "#f2cc1f",
    style: {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "obsidian-gold",
      primaryColor: "#1e1b2e",
      secondaryColor: "#0d0c14",
      cardStyle: "midnight",
      borderStyle: "double",
      avatarShape: "squircle",
      avatarDecoration: "void-flame",
      profileEffect: "shooting-stars",
      bannerMode: "animated",
      bannerAnimated: "starfield-drift",
      bannerGradient: { from: "#1f1c2c", via: "#2d2542", to: "#0d0c14", angle: 150 },
      bannerPattern: "diagonal",
      backgroundEffect: "starlight",
      nameEffect: "shimmer",
      nameFont: "display",
      nameColor: "#fde68a",
      nameColorEnd: "#eab308",
    },
  },
  {
    id: "cotton-candy-cloud",
    label: "Cotton Candy Cloud",
    description: "Daylight pastel pearl with prismatic sheen",
    swatch: "#fcecf4",
    accentPreview: "#7c3aed",
    style: {
      ...DEFAULT_PROFILE_STYLE,
      presetId: "cotton-candy-cloud",
      primaryColor: "#fcecf4",
      secondaryColor: "#e8eefc",
      cardStyle: "frosted",
      borderStyle: "prismatic",
      surfaceOpacity: 96,
      avatarDecoration: "angel-halo",
      profileEffect: "prism-shimmer",
      bannerMode: "animated",
      bannerAnimated: "prism-mesh",
      bannerGradient: { from: "#fbcfe8", via: "#ddd6fe", to: "#bfdbfe", angle: 125 },
      bannerPattern: "stars",
      backgroundEffect: "bokeh",
      nameEffect: "gradient",
      nameFont: "rounded",
      nameColor: "#6d28d9",
      nameColorEnd: "#db2777",
    },
  },
] as const;

// ─── Allowlist Sets & Sanitization Helpers ───────────────────────────────────

const CARD_STYLE_SET = new Set<ProfileCardStyle>(
  PROFILE_CARD_STYLE_OPTIONS.map((o) => o.id)
);
const BORDER_STYLE_SET = new Set<ProfileBorderStyle>(
  PROFILE_BORDER_STYLE_OPTIONS.map((o) => o.id)
);
const AVATAR_SHAPE_SET = new Set<ProfileAvatarShape>(
  PROFILE_AVATAR_SHAPE_OPTIONS.map((o) => o.id)
);
const AVATAR_DECORATION_SET = new Set<AvatarDecorationId>(
  AVATAR_DECORATION_OPTIONS.map((o) => o.id)
);
const PROFILE_EFFECT_SET = new Set<ProfileEffectId>(
  PROFILE_EFFECT_OPTIONS.map((o) => o.id)
);
const BANNER_MODE_SET = new Set<BannerMode>(
  BANNER_MODE_OPTIONS.map((o) => o.id)
);
const BANNER_ANIMATED_SET = new Set<BannerAnimatedId>(
  BANNER_ANIMATED_OPTIONS.map((o) => o.id)
);
const BANNER_PATTERN_SET = new Set<BannerPatternId>(
  BANNER_PATTERN_OPTIONS.map((o) => o.id)
);
const BANNER_POSITION_SET = new Set<BannerPosition>(
  BANNER_POSITION_OPTIONS.map((o) => o.id)
);
const BACKGROUND_EFFECT_SET = new Set<BackgroundEffectId>(
  BACKGROUND_EFFECT_OPTIONS.map((o) => o.id)
);
const NAME_EFFECT_SET = new Set<NameEffectId>(
  NAME_EFFECT_OPTIONS.map((o) => o.id)
);
const NAME_FONT_SET = new Set<NameFontId>(
  NAME_FONT_OPTIONS.map((o) => o.id)
);
const PRESET_ID_SET = new Set<ProfilePresetId>(
  PROFILE_STYLE_PRESETS.map((p) => p.id)
);
const CUSTOM_TAG_ICON_SET = new Set<CustomTagIconId>(CUSTOM_TAG_ICONS);

const STRICT_HEX6_RE = /^#[0-9A-Fa-f]{6}$/;

function pickEnum<T extends string>(
  value: unknown,
  allowed: Set<T>,
  fallback: T
): T {
  return typeof value === "string" && allowed.has(value as T)
    ? (value as T)
    : fallback;
}

function sanitizeStrictHex6(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!STRICT_HEX6_RE.test(trimmed)) return fallback;
  return trimmed.toLowerCase();
}

function sanitizeOptionalStrictHex6(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!STRICT_HEX6_RE.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sanitizePlainText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, maxLen);
}

export function sanitizeProfileStyle(raw: unknown): ProfileStyleConfig {
  const base = DEFAULT_PROFILE_STYLE;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ...base,
      bannerGradient: { ...base.bannerGradient },
      featuredBadges: [...base.featuredBadges],
    };
  }

  const obj = raw as Record<string, unknown>;

  const presetId =
    typeof obj.presetId === "string" && PRESET_ID_SET.has(obj.presetId as ProfilePresetId)
      ? (obj.presetId as ProfilePresetId)
      : null;

  const rawGradient =
    obj.bannerGradient && typeof obj.bannerGradient === "object" && !Array.isArray(obj.bannerGradient)
      ? (obj.bannerGradient as Record<string, unknown>)
      : {};
  const viaHex = sanitizeOptionalStrictHex6(rawGradient.via);

  const rawBgUrl = obj.backgroundImageUrl;
  const backgroundImageUrl =
    typeof rawBgUrl === "string" &&
    rawBgUrl.trim().length > 0 &&
    isClearOrSafeImageAddress(rawBgUrl.trim())
      ? rawBgUrl.trim()
      : null;

  let customTag: ProfileCustomTag | null = null;
  if (obj.customTag && typeof obj.customTag === "object" && !Array.isArray(obj.customTag)) {
    const ct = obj.customTag as Record<string, unknown>;
    const tagText = sanitizePlainText(ct.text, 8);
    if (tagText) {
      customTag = {
        icon: pickEnum(ct.icon, CUSTOM_TAG_ICON_SET, "sparkles"),
        text: tagText,
      };
    }
  }

  const featuredBadges: string[] = [];
  if (Array.isArray(obj.featuredBadges)) {
    const seen = new Set<string>();
    for (const item of obj.featuredBadges) {
      const clean = sanitizePlainText(item, 48);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        featuredBadges.push(clean);
        if (featuredBadges.length >= 6) break;
      }
    }
  }

  return {
    presetId,
    primaryColor: sanitizeStrictHex6(obj.primaryColor, base.primaryColor),
    secondaryColor: sanitizeStrictHex6(obj.secondaryColor, base.secondaryColor),
    cardStyle: pickEnum(obj.cardStyle, CARD_STYLE_SET, base.cardStyle),
    borderStyle: pickEnum(obj.borderStyle, BORDER_STYLE_SET, base.borderStyle),
    surfaceOpacity: clampNumber(obj.surfaceOpacity, 75, 100, base.surfaceOpacity),
    avatarShape: pickEnum(obj.avatarShape, AVATAR_SHAPE_SET, base.avatarShape),
    avatarDecoration: pickEnum(
      obj.avatarDecoration,
      AVATAR_DECORATION_SET,
      base.avatarDecoration
    ),
    profileEffect: pickEnum(
      obj.profileEffect,
      PROFILE_EFFECT_SET,
      base.profileEffect
    ),
    bannerMode: pickEnum(obj.bannerMode, BANNER_MODE_SET, base.bannerMode),
    bannerAnimated: pickEnum(
      obj.bannerAnimated,
      BANNER_ANIMATED_SET,
      base.bannerAnimated
    ),
    bannerGradient: {
      from: sanitizeStrictHex6(rawGradient.from, base.bannerGradient.from),
      ...(viaHex ? { via: viaHex } : {}),
      to: sanitizeStrictHex6(rawGradient.to, base.bannerGradient.to),
      angle: clampNumber(rawGradient.angle, 0, 360, base.bannerGradient.angle),
    },
    bannerPattern: pickEnum(
      obj.bannerPattern,
      BANNER_PATTERN_SET,
      base.bannerPattern
    ),
    bannerPosition: pickEnum(
      obj.bannerPosition,
      BANNER_POSITION_SET,
      base.bannerPosition
    ),
    backgroundEffect: pickEnum(
      obj.backgroundEffect,
      BACKGROUND_EFFECT_SET,
      base.backgroundEffect
    ),
    backgroundImageUrl,
    backgroundBlur: clampNumber(obj.backgroundBlur, 0, 20, base.backgroundBlur),
    backgroundDim: clampNumber(obj.backgroundDim, 30, 85, base.backgroundDim),
    nameEffect: pickEnum(obj.nameEffect, NAME_EFFECT_SET, base.nameEffect),
    nameFont: pickEnum(obj.nameFont, NAME_FONT_SET, base.nameFont),
    nameColor: sanitizeOptionalStrictHex6(obj.nameColor),
    nameColorEnd: sanitizeOptionalStrictHex6(obj.nameColorEnd),
    pronouns: sanitizePlainText(obj.pronouns, 32),
    customTag,
    statusEmoji: sanitizePlainText(obj.statusEmoji, 8),
    statusText: sanitizePlainText(obj.statusText, 80),
    featuredBadges,
    layoutDensity: obj.layoutDensity === "compact" ? "compact" : "spacious",
  };
}

export function extractProfileStyle(characterConfig: unknown): ProfileStyleConfig {
  if (!characterConfig || typeof characterConfig !== "object" || Array.isArray(characterConfig)) {
    return sanitizeProfileStyle(null);
  }
  const cfg = characterConfig as Record<string, unknown>;
  return sanitizeProfileStyle(cfg.profileStyle);
}

/**
 * Merges a sanitized `ProfileStyleConfig` into `existingConfig` under `.profileStyle`,
 * strictly preserving companion fields (`outfit`, `density`, `displayBorder`, `pixelGap`, etc.).
 */
export function mergeProfileStyleIntoCharacterConfig(
  existingConfig: unknown,
  nextStyle: ProfileStyleConfig | unknown
): Record<string, unknown> {
  const base =
    existingConfig && typeof existingConfig === "object" && !Array.isArray(existingConfig)
      ? { ...(existingConfig as Record<string, unknown>) }
      : {};

  base.profileStyle = sanitizeProfileStyle(nextStyle);
  return base;
}

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function randomizeProfileStyle(current?: ProfileStyleConfig): ProfileStyleConfig {
  const pair = pickRandom(PROFILE_TWO_TONE_PAIRS);
  const cardStyle = pickRandom(PROFILE_CARD_STYLE_OPTIONS).id;
  const borderStyle = pickRandom(PROFILE_BORDER_STYLE_OPTIONS).id;
  const avatarShape = pickRandom(PROFILE_AVATAR_SHAPE_OPTIONS).id;
  const avatarDecoration = pickRandom(
    AVATAR_DECORATION_OPTIONS.filter((o) => o.id !== "none")
  ).id;
  const profileEffect = pickRandom(PROFILE_EFFECT_OPTIONS).id;
  const bannerAnimated = pickRandom(BANNER_ANIMATED_OPTIONS).id;
  const bannerPattern = pickRandom(BANNER_PATTERN_OPTIONS).id;
  const backgroundEffect = pickRandom(BACKGROUND_EFFECT_OPTIONS).id;
  const nameEffect = pickRandom(NAME_EFFECT_OPTIONS).id;
  const nameFont = pickRandom(NAME_FONT_OPTIONS).id;
  const isLight = !isDarkColor(pair.primary);

  return sanitizeProfileStyle({
    ...(current ?? DEFAULT_PROFILE_STYLE),
    presetId: null,
    primaryColor: pair.primary,
    secondaryColor: pair.secondary,
    cardStyle,
    borderStyle,
    avatarShape,
    avatarDecoration,
    profileEffect,
    bannerMode: Math.random() > 0.35 ? "animated" : "gradient",
    bannerAnimated,
    bannerGradient: {
      from: pair.primary,
      via: isLight ? "#c4b5fd" : "#4c1d95",
      to: pair.secondary,
      angle: Math.floor(Math.random() * 12) * 30,
    },
    bannerPattern,
    backgroundEffect,
    nameEffect,
    nameFont,
    nameColor: isLight ? "#4c1d95" : "#e9d5ff",
    nameColorEnd: isLight ? "#be185d" : "#f472b6",
  });
}

// ─── WCAG-Safe CSS Variable Compiler (--ps-*) ────────────────────────────────

function solveContrastInk(surfaceHex: string, lightPreferred: string, darkPreferred: string): string {
  const crLight = getContrastRatio(surfaceHex, lightPreferred);
  const crDark = getContrastRatio(surfaceHex, darkPreferred);
  if (crLight >= 4.5 && crDark >= 4.5) {
    return isDarkColor(surfaceHex) ? lightPreferred : darkPreferred;
  }
  if (crLight >= 4.5) return lightPreferred;
  if (crDark >= 4.5) return darkPreferred;
  return getContrastRatio(surfaceHex, "#ffffff") >= getContrastRatio(surfaceHex, "#000000")
    ? "#ffffff"
    : "#000000";
}

function solveNameInk(candidateHex: string | null, surfaceHex: string, fallbackInk: string): string {
  if (!candidateHex || !isValidHex(candidateHex)) return fallbackInk;
  const norm = normalizeHex(candidateHex, fallbackInk);
  if (getContrastRatio(norm, surfaceHex) >= 4.5) return norm;
  return fallbackInk;
}

export function compileProfileStyleVars(rawStyle: ProfileStyleConfig): Record<string, string> {
  const style = sanitizeProfileStyle(rawStyle);
  const primary = style.primaryColor;
  const secondary = style.secondaryColor;
  const darkSurface = isDarkColor(primary);

  const ink = solveContrastInk(primary, "#f8fafc", "#0f172a");
  const inkSoft = solveContrastInk(primary, "#cbd5e1", "#334155");
  const inkMuted = solveContrastInk(primary, "#94a3b8", "#475569");

  const accentCandidate = style.nameColor ?? (darkSurface ? "#a78bfa" : "#6d28d9");
  const accent = solveNameInk(accentCandidate, primary, darkSurface ? "#c4b5fd" : "#5b21b6");
  const accentOn =
    getContrastRatio(accent, "#ffffff") >= 4.5
      ? "#ffffff"
      : getContrastRatio(accent, "#0f172a") >= 4.5
        ? "#0f172a"
        : "#000000";

  const namePrimary = solveNameInk(style.nameColor, primary, ink);
  const nameEnd = solveNameInk(style.nameColorEnd, primary, accent);

  const bannerGrad = style.bannerGradient.via
    ? `linear-gradient(${style.bannerGradient.angle}deg, ${style.bannerGradient.from}, ${style.bannerGradient.via}, ${style.bannerGradient.to})`
    : `linear-gradient(${style.bannerGradient.angle}deg, ${style.bannerGradient.from}, ${style.bannerGradient.to})`;

  const cardSurfaceBg =
    style.cardStyle === "solid"
      ? primary
      : style.cardStyle === "midnight"
        ? `linear-gradient(175deg, ${primary} 0%, #09080e 100%)`
        : `linear-gradient(165deg, ${primary} 0%, ${secondary} 100%)`;

  const nameFontStack =
    style.nameFont === "serif"
      ? "var(--aloft-font-voice, Georgia, 'Times New Roman', serif)"
      : style.nameFont === "mono"
        ? "var(--aloft-font-instrument, ui-monospace, SFMono-Regular, Menlo, monospace)"
        : style.nameFont === "display"
          ? "var(--aloft-font-voice, var(--aloft-font-interface, system-ui, sans-serif))"
          : style.nameFont === "rounded"
            ? "'Nunito', 'Quicksand', ui-rounded, system-ui, sans-serif"
            : "var(--aloft-font-interface, system-ui, -apple-system, sans-serif)";

  return {
    "--ps-primary": primary,
    "--ps-secondary": secondary,
    "--ps-surface-bg": cardSurfaceBg,
    "--ps-surface-opacity": (style.surfaceOpacity / 100).toFixed(2),
    "--ps-polarity": darkSurface ? "dark" : "light",
    "--ps-ink": ink,
    "--ps-ink-soft": inkSoft,
    "--ps-ink-muted": inkMuted,
    "--ps-line": darkSurface ? "rgba(255, 255, 255, 0.14)" : "rgba(15, 23, 42, 0.14)",
    "--ps-line-strong": darkSurface ? "rgba(255, 255, 255, 0.24)" : "rgba(15, 23, 42, 0.24)",
    "--ps-pill-bg": darkSurface ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.06)",
    "--ps-accent": accent,
    "--ps-accent-on": accentOn,
    "--ps-banner-gradient": bannerGrad,
    "--ps-banner-position": style.bannerPosition,
    "--ps-bg-blur": `${style.backgroundBlur}px`,
    "--ps-bg-dim": (style.backgroundDim / 100).toFixed(2),
    "--ps-name-color": namePrimary,
    "--ps-name-color-end": nameEnd,
    "--ps-name-font": nameFontStack,
  };
}
