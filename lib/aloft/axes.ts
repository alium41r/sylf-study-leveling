// The personality axes. A theme is a point in this space, not a palette: each axis is independent, so a user can take
// Voxel's corners with Student's typography. Layout structure and navigation are deliberately NOT an axis — every theme
// keeps the same hierarchy, placement and behavior, which is what keeps navigation consistent across personalities.
import type { Presence } from "./palette";
import type { FontId } from "./fonts";

export type ShapeId = "soft" | "precise" | "sigil" | "block" | "pillow" | "folio" | "liquid";
export type MaterialId = "aloft" | "hairline" | "inlay" | "extruded" | "plush" | "paper" | "glass";
export type MarkerId = "mote" | "bar" | "rune" | "voxel" | "bead" | "rule" | "droplet";
export type DensityId = "compact" | "comfortable" | "spacious";
export type MotionId = "glide" | "crisp" | "mystic" | "stepped" | "bounce" | "turn" | "fluid";
export type IntensityId = "still" | "subtle" | "standard" | "expressive";
export type RampId = "editorial" | "tight" | "ceremonial" | "arcade" | "friendly" | "book" | "glass";
export type IconStyleId = "square" | "butt" | "fine" | "chunky" | "round" | "pen" | "liquid";

export interface ThemeAxes {
  accentHex: string;
  groundDay: string;
  groundNight: string;
  presence: Presence;
  fontVoice: FontId;
  fontInterface: FontId;
  fontInstrument: FontId;
  ramp: RampId;
  shape: ShapeId;
  material: MaterialId;
  marker: MarkerId;
  density: DensityId;
  motion: MotionId;
  intensity: IntensityId;
  icons: IconStyleId;
}

export interface ShapeTokens {
  label: string;
  radius: { xs: number; sm: number; md: number; lg: number; xl: number; full: number };
  /** Transient surfaces sharpen the corner that points back to their origin. */
  tuck: boolean;
  corner: "round" | "ornament" | "pixel";
  /** Controls (buttons, chips, tabs, fields) become capsules: their ends are half their height. */
  capsule: boolean;
}

export const SHAPES: Record<ShapeId, ShapeTokens> = {
  soft: { label: "Soft", radius: { xs: 4, sm: 7, md: 10, lg: 14, xl: 20, full: 999 }, tuck: true, corner: "round", capsule: false },
  precise: { label: "Precise", radius: { xs: 2, sm: 3, md: 4, lg: 6, xl: 8, full: 999 }, tuck: false, corner: "round", capsule: false },
  sigil: { label: "Sigil", radius: { xs: 1, sm: 2, md: 3, lg: 4, xl: 6, full: 999 }, tuck: true, corner: "ornament", capsule: false },
  block: { label: "Block", radius: { xs: 0, sm: 0, md: 0, lg: 0, xl: 0, full: 0 }, tuck: false, corner: "pixel", capsule: false },
  pillow: { label: "Pillow", radius: { xs: 8, sm: 12, md: 17, lg: 24, xl: 32, full: 999 }, tuck: false, corner: "round", capsule: false },
  folio: { label: "Folio", radius: { xs: 1, sm: 2, md: 3, lg: 3, xl: 4, full: 999 }, tuck: false, corner: "round", capsule: false },
  // Concentric: each radius sits inside the next with even spacing, as water rounds everything it holds.
  liquid: { label: "Liquid", radius: { xs: 6, sm: 10, md: 14, lg: 20, xl: 28, full: 999 }, tuck: false, corner: "round", capsule: true },
};

export type Elevation = "plane" | "raised" | "float";

/**
 * How a glass material behaves. Content surfaces (plane, raised) stay solid and take only the glass finish; floating
 * surfaces are true glass. Every opacity here is a floor: the engine raises it until text on the glass keeps its
 * contrast over any backdrop (see theme/glass.ts), so these numbers shape the look but can never cost legibility.
 */
export interface GlassSpec {
  /** Tint opacity of floating glass where the backdrop is blurred live (desktop) or cannot be sampled (tablets). */
  floatOpacity: { live: number; frosted: number };
  /** Live backdrop blur for floating glass, in points. */
  blur: number;
  /** How much the colors seen through the glass are intensified. */
  saturate: number;
  /**
   * The glass compresses the light coming through it (CSS contrast, then brightness), so a white page behind dark glass
   * or a black photo behind light glass can never take the text with it. Measured in Chromium: applied in sRGB.
   */
  compress: Record<"dark" | "light", { contrast: number; brightness: number }>;
  /** Peak white of the sheen painted inside the glass, per polarity. */
  sheen: Record<"dark" | "light", number>;
  /** Opacity of the lit rim, per polarity. */
  rim: Record<"dark" | "light", number>;
  /** Points of displacement where the rim bends what is behind it (desktop). 0 turns the lens off. */
  refraction: number;
  /** Width of the thin, clearer rim where the lens bends light. Content padding is always wider. */
  rimWidth: number;
  /** Softness of the bent rim, in points: just enough that the bend never shows pixel steps. */
  rimBlur: number;
  /** Strength of the light that blooms from a touch or follows a pointer. */
  touchLight: number;
  /**
   * The scale live glass grows from as it appears, and shrinks to as it goes. Live glass cannot fade (an ancestor below
   * full opacity cuts Chromium's backdrop off, so it would show unblurred, then snap), so it emerges like a drop instead.
   */
  emerge: number;
}

export interface MaterialTokens {
  label: string;
  /** Border treatment per elevation: 0 relies on tone and shadow alone. */
  border: Record<Elevation, number>;
  borderRole: "line" | "lineStrong";
  /** Inner second rule, inset from the edge (inlay). */
  inlay: boolean;
  shadow: Record<Elevation, "none" | "low" | "mid" | "high" | "hard" | "aura">;
  /** Depth a pressed surface travels, in points. Extruded blocks really do sink. */
  pressDepth: number;
  /** Glass materials only. Components read the resolved `theme.glass`, never this. */
  glass: GlassSpec | null;
}

export const MATERIALS: Record<MaterialId, MaterialTokens> = {
  aloft: { label: "Aloft", border: { plane: 0, raised: 0, float: 1 }, borderRole: "line", inlay: false, shadow: { plane: "none", raised: "low", float: "high" }, pressDepth: 0, glass: null },
  hairline: { label: "Hairline", border: { plane: 1, raised: 1, float: 1 }, borderRole: "line", inlay: false, shadow: { plane: "none", raised: "none", float: "mid" }, pressDepth: 0, glass: null },
  inlay: { label: "Inlay", border: { plane: 1, raised: 1, float: 1 }, borderRole: "lineStrong", inlay: true, shadow: { plane: "none", raised: "aura", float: "aura" }, pressDepth: 0, glass: null },
  extruded: { label: "Extruded", border: { plane: 2, raised: 2, float: 2 }, borderRole: "lineStrong", inlay: false, shadow: { plane: "none", raised: "hard", float: "hard" }, pressDepth: 3, glass: null },
  plush: { label: "Plush", border: { plane: 0, raised: 0, float: 0 }, borderRole: "line", inlay: false, shadow: { plane: "low", raised: "mid", float: "high" }, pressDepth: 0, glass: null },
  paper: { label: "Paper", border: { plane: 0, raised: 1, float: 1 }, borderRole: "line", inlay: false, shadow: { plane: "none", raised: "none", float: "low" }, pressDepth: 0, glass: null },
  glass: {
    label: "Glass", border: { plane: 1, raised: 1, float: 1 }, borderRole: "line", inlay: false, shadow: { plane: "none", raised: "mid", float: "high" }, pressDepth: 0,
    glass: {
      // Clear water, not frosted pane: the body is lightly diffused and barely tinted (the legibility solve still lifts the
      // tint wherever a backdrop could take the text), and the optics live at the rim, where the lens bends the backdrop.
      floatOpacity: { live: 0.1, frosted: 0.9 },
      blur: 8,
      saturate: 1.55,
      compress: { dark: { contrast: 0.3, brightness: 0.44 }, light: { contrast: 0.22, brightness: 1.58 } },
      sheen: { dark: 0.05, light: 0.3 },
      rim: { dark: 0.34, light: 0.85 },
      refraction: 34,
      rimWidth: 18,
      rimBlur: 0.8,
      touchLight: 1.2,
      emerge: 0.3,
    },
  },
};

export interface MarkerTokens {
  label: string;
  width: number;
  height: number;
  radius: number;
  rotate: number;
  /** "under" sits beneath a label; "beside" sits at its leading edge. */
  stretch: boolean;
  glow: boolean;
  /** A specular point of light, so the mark reads as a bead of water. */
  gloss: boolean;
  /** "flow" stretches along its path and thins as it does, keeping its volume like a drop of water. */
  flight: "arc" | "snap" | "drift" | "step" | "hop" | "slide" | "flow";
}

export const MARKERS: Record<MarkerId, MarkerTokens> = {
  mote: { label: "Mote", width: 6, height: 6, radius: 1, rotate: 0, stretch: false, glow: false, gloss: false, flight: "arc" },
  bar: { label: "Bar", width: 16, height: 2, radius: 0, rotate: 0, stretch: true, glow: false, gloss: false, flight: "snap" },
  rune: { label: "Rune", width: 7, height: 7, radius: 0, rotate: 45, stretch: false, glow: true, gloss: false, flight: "drift" },
  voxel: { label: "Voxel", width: 8, height: 8, radius: 0, rotate: 0, stretch: false, glow: false, gloss: false, flight: "step" },
  bead: { label: "Bead", width: 7, height: 7, radius: 4, rotate: 0, stretch: false, glow: false, gloss: false, flight: "hop" },
  rule: { label: "Rule", width: 18, height: 1.5, radius: 0, rotate: 0, stretch: true, glow: false, gloss: false, flight: "slide" },
  droplet: { label: "Droplet", width: 7, height: 7, radius: 3.5, rotate: 0, stretch: false, glow: false, gloss: true, flight: "flow" },
};

export interface DensityTokens {
  label: string;
  /** Visual control height. Touch targets never fall below 44 pt; shorter controls extend their hit area instead. */
  control: { touch: number; pointer: number };
  /** Multiplies the spacing scale. */
  space: number;
  row: { touch: number; pointer: number };
}

export const DENSITIES: Record<DensityId, DensityTokens> = {
  compact: { label: "Compact", control: { touch: 40, pointer: 30 }, space: 0.78, row: { touch: 44, pointer: 32 } },
  comfortable: { label: "Comfortable", control: { touch: 44, pointer: 36 }, space: 1, row: { touch: 52, pointer: 40 } },
  spacious: { label: "Spacious", control: { touch: 50, pointer: 42 }, space: 1.2, row: { touch: 60, pointer: 48 } },
};

export interface SpringTokens { damping: number; stiffness: number; mass: number }

export interface MotionCharacter {
  label: string;
  /** Controls: fast, no visible overshoot. */
  settle: SpringTokens;
  /** Surfaces arriving: carries a little weight. */
  lift: SpringTokens;
  /** Panels and layout: long and smooth. */
  glide: SpringTokens;
  /** Frames per second when quantized, otherwise 0. No built-in character quantizes: 12 fps read as lag. */
  steps: number;
  /** Fraction a surface scales from while arriving. */
  enterScale: number;
  /** Points a surface travels while arriving. */
  enterTravel: number;
  /** Press scale at full intensity. Above 1, the surface swells toward the finger. */
  pressScale: number;
  /**
   * How liquid shapes are in motion, from 0 (rigid) to 1. Moving marks stretch along their path and thin across it,
   * keeping their area, and settle with a little slosh. Rigid characters leave this at 0.
   */
  liquid: number;
}

export const MOTION_CHARACTERS: Record<MotionId, MotionCharacter> = {
  glide: { label: "Glide", settle: { damping: 30, stiffness: 520, mass: 1 }, lift: { damping: 26, stiffness: 300, mass: 1 }, glide: { damping: 32, stiffness: 210, mass: 1 }, steps: 0, enterScale: 0.975, enterTravel: 8, pressScale: 0.975, liquid: 0 },
  crisp: { label: "Crisp", settle: { damping: 42, stiffness: 900, mass: 1 }, lift: { damping: 40, stiffness: 680, mass: 1 }, glide: { damping: 40, stiffness: 480, mass: 1 }, steps: 0, enterScale: 0.992, enterTravel: 3, pressScale: 0.99, liquid: 0 },
  mystic: { label: "Mystic", settle: { damping: 28, stiffness: 340, mass: 1 }, lift: { damping: 24, stiffness: 150, mass: 1 }, glide: { damping: 30, stiffness: 130, mass: 1 }, steps: 0, enterScale: 0.96, enterTravel: 14, pressScale: 0.98, liquid: 0 },
  // Voxel's character. It used to quantize every animation to 12 fps, which read as lag rather than pixel art: a press
  // got two frames. Blocks now snap: fast, critically damped springs at full frame rate that land square, with no
  // overshoot, no squash and no scale, so the extruded press and the blocky marker keep the feel without the stutter.
  stepped: { label: "Snap", settle: { damping: 60, stiffness: 900, mass: 1 }, lift: { damping: 50, stiffness: 620, mass: 1 }, glide: { damping: 43, stiffness: 460, mass: 1 }, steps: 0, enterScale: 1, enterTravel: 6, pressScale: 1, liquid: 0 },
  bounce: { label: "Bounce", settle: { damping: 15, stiffness: 340, mass: 1 }, lift: { damping: 15, stiffness: 210, mass: 1 }, glide: { damping: 20, stiffness: 180, mass: 1 }, steps: 0, enterScale: 0.92, enterTravel: 10, pressScale: 0.95, liquid: 0 },
  turn: { label: "Page turn", settle: { damping: 34, stiffness: 460, mass: 1 }, lift: { damping: 34, stiffness: 240, mass: 1 }, glide: { damping: 36, stiffness: 190, mass: 1 }, steps: 0, enterScale: 1, enterTravel: 5, pressScale: 0.992, liquid: 0 },
  // Water has weight and a little give: controls settle with barely any overshoot (damping ratio 0.79), arriving surfaces
  // slosh once (0.68), and panels drift in long and smooth (0.86). Mass above 1 is what makes it feel like liquid.
  fluid: { label: "Fluid", settle: { damping: 34, stiffness: 460, mass: 1 }, lift: { damping: 22, stiffness: 240, mass: 1.1 }, glide: { damping: 24, stiffness: 170, mass: 1.15 }, steps: 0, enterScale: 0.94, enterTravel: 6, pressScale: 1.035, liquid: 1 },
};

export const INTENSITIES: Record<IntensityId, { label: string; amount: number }> = {
  still: { label: "Still", amount: 0 },
  subtle: { label: "Subtle", amount: 0.55 },
  standard: { label: "Standard", amount: 1 },
  expressive: { label: "Expressive", amount: 1.4 },
};

export interface TypeRamp {
  label: string;
  hero: number; display: number; title: number; heading: number; subheading: number; body: number; small: number; label_: number; caption: number; readoutXL: number; readout: number; value: number;
  bodyLine: number;
  voiceCase: "none" | "uppercase";
  voiceTracking: number;
  labelCase: "none" | "uppercase";
  labelTracking: number;
  /** The voice role in italics for quotations, when the family has them. */
  quoteItalic: boolean;
  /** Captions are often full sentences, so they never take labelCase; a book sets them in italics instead. */
  captionItalic: boolean;
  /** The face hero, display and title take from the voice family. */
  voiceFace: "regular" | "strong";
}

export const RAMPS: Record<RampId, TypeRamp> = {
  editorial: { label: "Editorial", hero: 60, display: 42, title: 29, heading: 19, subheading: 16, body: 16, small: 14, label_: 14, caption: 12, readoutXL: 76, readout: 28, value: 14, bodyLine: 1.5, voiceCase: "none", voiceTracking: 0, labelCase: "none", labelTracking: 0, quoteItalic: true, captionItalic: false, voiceFace: "regular" },
  tight: { label: "Tight", hero: 42, display: 30, title: 22, heading: 16, subheading: 14, body: 14, small: 13, label_: 13, caption: 11, readoutXL: 60, readout: 22, value: 13, bodyLine: 1.45, voiceCase: "none", voiceTracking: -0.01, labelCase: "none", labelTracking: 0, quoteItalic: false, captionItalic: false, voiceFace: "regular" },
  ceremonial: { label: "Ceremonial", hero: 58, display: 42, title: 30, heading: 20, subheading: 16, body: 16, small: 14, label_: 14, caption: 12, readoutXL: 76, readout: 28, value: 14, bodyLine: 1.5, voiceCase: "none", voiceTracking: 0.03, labelCase: "none", labelTracking: 0.01, quoteItalic: false, captionItalic: false, voiceFace: "regular" },
  arcade: { label: "Arcade", hero: 54, display: 40, title: 28, heading: 18, subheading: 15, body: 15, small: 14, label_: 13, caption: 11, readoutXL: 68, readout: 26, value: 13, bodyLine: 1.45, voiceCase: "none", voiceTracking: 0, labelCase: "uppercase", labelTracking: 0.05, quoteItalic: false, captionItalic: false, voiceFace: "regular" },
  friendly: { label: "Friendly", hero: 56, display: 40, title: 29, heading: 20, subheading: 17, body: 17, small: 15, label_: 15, caption: 13, readoutXL: 72, readout: 28, value: 15, bodyLine: 1.5, voiceCase: "none", voiceTracking: 0, labelCase: "none", labelTracking: 0, quoteItalic: false, captionItalic: false, voiceFace: "regular" },
  book: { label: "Book", hero: 56, display: 40, title: 28, heading: 20, subheading: 17, body: 17, small: 15, label_: 13, caption: 13, readoutXL: 68, readout: 26, value: 14, bodyLine: 1.62, voiceCase: "none", voiceTracking: 0, labelCase: "uppercase", labelTracking: 0.09, quoteItalic: true, captionItalic: true, voiceFace: "regular" },
  glass: { label: "Glass", hero: 56, display: 38, title: 28, heading: 18, subheading: 15, body: 16, small: 14, label_: 14, caption: 12, readoutXL: 74, readout: 28, value: 14, bodyLine: 1.46, voiceCase: "none", voiceTracking: -0.014, labelCase: "none", labelTracking: 0, quoteItalic: false, captionItalic: false, voiceFace: "strong" },
};

export interface IconStyleTokens {
  label: string;
  stroke: number;
  cap: "square" | "butt" | "round";
  join: "miter" | "round";
  /** "liquid" draws the softened glyph set, each with a glass body (see icons.tsx). */
  set: "line" | "liquid";
  /** Opacity of a glyph's glass body. 0 draws line only. */
  body: number;
}

export const ICON_STYLES: Record<IconStyleId, IconStyleTokens> = {
  square: { label: "Square", stroke: 1.5, cap: "square", join: "miter", set: "line", body: 0 },
  butt: { label: "Exact", stroke: 1.5, cap: "butt", join: "miter", set: "line", body: 0 },
  fine: { label: "Fine", stroke: 1.15, cap: "butt", join: "miter", set: "line", body: 0 },
  chunky: { label: "Chunky", stroke: 2.1, cap: "square", join: "miter", set: "line", body: 0 },
  round: { label: "Round", stroke: 1.8, cap: "round", join: "round", set: "line", body: 0 },
  pen: { label: "Pen", stroke: 1.25, cap: "round", join: "round", set: "line", body: 0 },
  liquid: { label: "Liquid", stroke: 1.6, cap: "round", join: "round", set: "liquid", body: 0.17 },
};
