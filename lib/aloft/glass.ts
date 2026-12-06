// Liquid Glass, resolved. A glass material is a recipe (axes.ts GlassSpec); this turns it into the tokens components
// read, for one palette, one platform and the person's accessibility settings.
//
// Three rules shape everything here (documentation/native/design/liquid-glass.md):
// 1. Content stays solid. Plane and raised surfaces are opaque and take only the glass finish: the lit rim, the sheen
//    and the soft shadow. Only what floats (popovers, sheets, the dock, the switcher) is see-through, as on Apple's.
// 2. Light is painted, not computed. Every highlight is a static gradient the GPU draws once, so glass costs nothing
//    per frame. The only live effect is the backdrop blur on desktop, which Chromium runs on the GPU.
// 3. Legibility is solved, not hoped for. Floating glass starts at its design opacity and the engine raises it until
//    every text role keeps its contrast floor over the brightest and darkest thing that could be behind it. Painted
//    light yields the same way: where a ground leaves text little headroom, the sheen and glow weaken instead.
import { composite, contrast, type Palette, type Polarity, type Presence } from "./palette";
import { withAlpha } from "./oklch";
import type { Elevation, GlassSpec } from "./axes";

/**
 * How floating glass treats what is behind it. "live" blurs and compresses it (desktop, on the GPU). "frosted" cannot
 * sample it (tablets: a live blur there would re-render the screen behind every frame) and leans on opacity instead.
 * "solid" is opaque: Reduce Transparency, More Contrast, or a renderer that cannot blur.
 */
export type GlassBackdrop = "live" | "frosted" | "solid";

export interface ResolvedGlass {
  backdrop: GlassBackdrop;
  /** Tint opacity of floating glass after legibility solving. 1 when solid. */
  floatOpacity: number;
  /** Fill per elevation. Content levels are opaque; float is see-through unless solid. */
  fill: Record<Elevation, string>;
  /** The float tint as a color and opacity, for layered fills (the desktop lens draws a clearer rim with them). */
  tint: { color: string; opacity: number };
  /** CSS backdrop-filter for live floating glass. Undefined unless live. */
  backdropFilter?: string;
  blur: number;
  saturate: number;
  /** How the backdrop is compressed after blurring: CSS contrast() then brightness(). */
  compress: { contrast: number; brightness: number };
  /** The sRGB range (0..1) light behind the glass is compressed into. Both ends are part of the legibility solve. */
  range: [number, number];
  /** The painted light after solving: the sheen's peak and the accent glow, weakened only where text needs it. */
  light: GlassLight;
  /** Background layers that light a neutral glass surface. */
  sheen: string;
  /** Background layers for filled controls (accent, emphasis, inverse), weakened until their labels keep contrast. */
  sheenOnFill: string;
  /** The lit edge. */
  rim: string;
  /** Bright inner highlight, for small glass bodies such as knobs and thumbs. */
  specular: string;
  /** Light that blooms where the glass is touched, and follows a pointer on desktop. */
  touch: string;
  /** The body of small glass controls (switch knobs, slider thumbs). */
  knob: string;
  /** Desktop only: the clear rim that bends what is behind it. */
  lens: { refraction: number; rimWidth: number; rimBlur: number } | null;
  /** A hairline ring that keeps light glass defined on light grounds. Empty in dark mode. */
  ring: string;
  /** Live glass only: the scale floating glass grows from instead of fading (see GlassSpec.emerge). Null otherwise. */
  emerge: number | null;
}

/** Light painted inside glass: the white sheen's peak opacity, and the accent glow along the bottom (color, opacity). */
export interface GlassLight { sheen: number; glow: [string, number] | null }

export interface GlassContext {
  palette: Palette;
  accentHex: string;
  presence: Presence;
  backdrop: GlassBackdrop;
}

const WHITE = "#ffffff";
const gray = (v: number) => { const c = Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0"); return `#${c}${c}${c}`; };
const white = (alpha: number) => `rgba(255, 255, 255, ${+alpha.toFixed(3)})`;

/** The sRGB range the backdrop is squeezed into by CSS contrast() then brightness(), measured to apply in sRGB. */
export function compressedRange(spec: GlassSpec, polarity: Polarity): [number, number] {
  const { contrast: c, brightness: b } = spec.compress[polarity];
  return [Math.max(0, (0.5 - 0.5 * c) * b), Math.min(1, (0.5 + 0.5 * c) * b)];
}

/** Text roles that sit on floating glass, and the floor each must keep there. */
function onGlassRoles(palette: Palette): [string, number][] {
  const c = palette.color;
  return [
    [c.ink, 4.5], [c.inkSoft, 4.5], [c.accent.ink, 4.5], [c.positive.ink, 4.5], [c.caution.ink, 4.5], [c.critical.ink, 4.5],
    [c.inkFaint, 3], [c.accent.mote, 3], [c.focus, 3], [c.lineStrong, 3],
  ];
}

/**
 * What painted light can make of a color under text: the sheen at its peak where it overlaps the caustic, and the accent
 * glow over the caustic along the bottom edge. The glow is counted at full strength, more than the gradient ever shows.
 */
function lit(color: string, light: GlassLight): string[] {
  const out = [color, composite(WHITE, light.sheen * 1.25, color)];
  if (light.glow) out.push(composite(light.glow[0], light.glow[1], composite(WHITE, light.sheen * 0.6, color)));
  return out;
}

/** Every color a reader could see behind text on floating glass, at a given tint opacity. */
export function glassBackdrops(tint: string, alpha: number, range: [number, number], light: GlassLight): string[] {
  return range.flatMap((v) => lit(composite(tint, alpha, gray(v)), light));
}

const holds = (roles: [string, number][], behind: string[]) => roles.every(([role, min]) => behind.every((surface) => contrast(role, surface) >= min));

/**
 * The painted light, weakened only as far as text needs. Firm glass inks leave headroom on most grounds, so the light
 * keeps its design strength; on mid-tone grounds white ink has little to spare, and the sheen and glow yield to it.
 */
export function solveLight(palette: Palette, sheen: number, glow: [string, number] | null): GlassLight {
  const roles = onGlassRoles(palette);
  const c = palette.color;
  for (const share of [1, 0.75, 0.5, 0.25]) {
    const light: GlassLight = { sheen: sheen * share, glow: glow && [glow[0], glow[1] * share] };
    if (holds(roles, [c.plane, c.raised, c.float].flatMap((surface) => lit(surface, light)))) return light;
  }
  return { sheen: 0, glow: null };
}

/**
 * The lowest opacity, from the design floor up, at which every role keeps its floor over both ends of the backdrop
 * range. Any backdrop color compresses into that range channel by channel, and compositing is monotonic per channel, so
 * the two ends bound everything in between, the plain ground included.
 */
function solveFloatOpacity(palette: Palette, floor: number, range: [number, number], light: GlassLight) {
  const roles = onGlassRoles(palette);
  const tint = palette.color.float;
  for (let alpha = floor; alpha < 1; alpha = +(alpha + 0.01).toFixed(2)) {
    if (holds(roles, glassBackdrops(tint, alpha, range, light))) return alpha;
  }
  return 1;
}

/** The light inside a glass surface: a lit top edge, a broad sheen from the upper left, a caustic along the bottom. */
function sheenLayers(peak: number, polarity: Polarity, glow: [string, number] | null) {
  const edge = Math.min(polarity === "dark" ? 0.3 : 0.95, peak * (polarity === "dark" ? 3.2 : 2.2));
  const layers = [
    `linear-gradient(180deg, ${white(edge)} 0px, ${white(0)} 1.5px)`,
    `linear-gradient(140deg, ${white(peak)} 0%, ${white(0)} 46%)`,
    `linear-gradient(0deg, ${white(peak * 0.6)} 0px, ${white(0)} 12px)`,
  ];
  if (glow && glow[1] > 0) layers.push(`radial-gradient(ellipse at 50% 140%, ${withAlpha(glow[0], +glow[1].toFixed(3))} 0%, transparent 72%)`);
  return layers.join(", ");
}

/** The strongest sheen up to `base` that keeps every label on a filled control at 4.5:1 where the light peaks. */
export function fillSheenPeak(palette: Palette, base: number) {
  const c = palette.color;
  const pairs = [[c.accent.on, c.accent.fill], [c.emphasis.on, c.emphasis.fill], [c.inverse.on, c.inverse.fill]];
  for (const share of [1, 0.75, 0.5, 0.25]) {
    const peak = base * share;
    if (pairs.every(([on, fill]) => contrast(on, composite(WHITE, peak * 1.25, fill)) >= 4.5)) return peak;
  }
  return 0;
}

export function resolveGlass(spec: GlassSpec, { palette, accentHex, presence, backdrop }: GlassContext): ResolvedGlass {
  const polarity = palette.polarity;
  const c = palette.color;
  const peak = spec.sheen[polarity];
  const live = backdrop === "live";
  const range: [number, number] = backdrop === "live" ? compressedRange(spec, polarity) : [0, 1];
  const glowStrength = { quiet: 0, balanced: polarity === "dark" ? 0.12 : 0.07, vivid: polarity === "dark" ? 0.2 : 0.12 }[presence];
  // Light first, on the opaque surfaces; then the float's opacity, over the backdrop, with that same light painted on.
  const light = solveLight(palette, peak, glowStrength > 0 ? [accentHex, glowStrength] : null);
  const opacity = backdrop === "solid" ? 1 : solveFloatOpacity(palette, live ? spec.floatOpacity.live : spec.floatOpacity.frosted, range, light);
  const fillPeak = fillSheenPeak(palette, Math.min(polarity === "dark" ? 0.16 : 0.24, peak * 1.6));

  return {
    backdrop,
    floatOpacity: opacity,
    fill: { plane: c.plane, raised: c.raised, float: opacity >= 1 ? c.float : withAlpha(c.float, opacity) },
    tint: { color: c.float, opacity },
    backdropFilter: live ? [`blur(${spec.blur}px)`, `saturate(${spec.saturate})`, spec.compress[polarity].contrast !== 1 ? `contrast(${spec.compress[polarity].contrast})` : "", `brightness(${spec.compress[polarity].brightness})`].filter(Boolean).join(" ") : undefined,
    blur: live ? spec.blur : 0,
    saturate: spec.saturate,
    compress: spec.compress[polarity],
    range,
    light,
    sheen: sheenLayers(light.sheen, polarity, light.glow),
    sheenOnFill: fillPeak > 0 ? sheenLayers(fillPeak, "dark", null) : "",
    rim: white(spec.rim[polarity]),
    specular: white(polarity === "dark" ? 0.55 : 0.95),
    touch: polarity === "dark" ? white(0.16 * spec.touchLight) : withAlpha(accentHex, 0.13 * spec.touchLight),
    knob: polarity === "dark" ? "#f3f5fa" : WHITE,
    lens: live && spec.refraction > 0 ? { refraction: spec.refraction, rimWidth: spec.rimWidth, rimBlur: spec.rimBlur } : null,
    ring: polarity === "light" ? "0px 0px 0px 0.5px rgba(28, 22, 48, 0.09)" : "",
    emerge: live ? spec.emerge : null,
  };
}
