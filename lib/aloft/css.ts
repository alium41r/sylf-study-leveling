// Compiles an Aloft theme into the CSS custom properties the web app reads. Pure: no DOM, no React.
//
// The web already routes almost every color through a shared semantic token layer (--app-canvas, --surface-1, --text-primary,
// --accent-primary ...). Rather than teach hundreds of stylesheets about Aloft, this compiler fills that layer from the solved
// Aloft palette, and adds the Aloft-only axes (shape, material, density, type, motion, icons, marker) as --aloft-* tokens plus
// the Tailwind theme variables (--radius-*, --shadow-*, --font-*), so every page follows the theme with no per-page code.
import { MATERIALS, SHAPES, DENSITIES, MARKERS, MOTION_CHARACTERS, INTENSITIES, RAMPS, ICON_STYLES, type Elevation, type MaterialTokens, type SpringTokens, type ThemeAxes } from "./axes";
import { FONT_FAMILIES, type FontFamily, type FontId } from "./fonts";
import { resolveGlass, type GlassBackdrop, type ResolvedGlass } from "./glass";
import { mixColors, withAlpha } from "./oklch";
import { composite, contrast, groundPolarity, resolvePalette, type Palette, type Polarity } from "./palette";
import { activeGround } from "./preference";

export interface CompileContext {
  mode: Polarity;
  moreContrast?: boolean;
  reducedMotion?: boolean;
  reducedTransparency?: boolean;
  /** Multiplies type on top of the browser's own size. 1 leaves the document at its default. */
  textScale?: number;
  /** What this browser can do behind floating glass. "live" blurs the backdrop; "frosted" leans on opacity alone. */
  backdrop?: Exclude<GlassBackdrop, "solid">;
}

export interface CompiledTheme {
  /** Custom properties for the document root (or a preview scope). */
  vars: Record<string, string>;
  /** Attributes the stylesheet keys on (data-surface-polarity, data-aloft-shape ...). */
  attributes: Record<string, string>;
  palette: Palette;
  glass: ResolvedGlass | null;
  /** The ground this mode paints, also used for the browser's theme-color. */
  ground: string;
  polarity: Polarity;
  /** Whether motion is reduced to fades (system setting or the Still intensity). */
  reducedMotion: boolean;
  /** Font families this theme asks for, so a caller can warm them before the swap. */
  families: FontId[];
}

const px = (n: number) => `${+n.toFixed(2)}px`;
const em = (n: number) => `${+n.toFixed(4)}em`;
const NO_SHADOW = "0 0 #0000";

/** Generic fallbacks, so text keeps its character for the moment before a face arrives. */
const FALLBACK: Record<FontId, string> = {
  "newsreader": "Georgia, 'Times New Roman', serif",
  "instrument-sans": "system-ui, -apple-system, 'Segoe UI', sans-serif",
  "spline-mono": "ui-monospace, SFMono-Regular, Menlo, monospace",
  "plex-sans": "system-ui, -apple-system, 'Segoe UI', sans-serif",
  "plex-mono": "ui-monospace, SFMono-Regular, Menlo, monospace",
  "cinzel": "Georgia, 'Times New Roman', serif",
  "alegreya-sans": "system-ui, -apple-system, 'Segoe UI', sans-serif",
  "pixelify": "ui-monospace, SFMono-Regular, Menlo, monospace",
  "space-grotesk": "system-ui, -apple-system, 'Segoe UI', sans-serif",
  "jersey": "ui-monospace, SFMono-Regular, Menlo, monospace",
  "fraunces": "Georgia, 'Times New Roman', serif",
  "nunito": "system-ui, -apple-system, 'Segoe UI', sans-serif",
  "literata": "Georgia, 'Times New Roman', serif",
};

/** The CSS family name a catalog family is registered under (see aloftFontFaceCss). */
export const cssFamilyName = (id: FontId) => `Aloft ${FONT_FAMILIES[id].label}`;
const stack = (id: FontId) => `"${cssFamilyName(id)}", ${FALLBACK[id]}`;

const WEIGHTS: [keyof FontFamily["faces"], number][] = [["light", 300], ["regular", 400], ["medium", 500], ["strong", 600]];

/**
 * A face drawn far smaller than its point size is corrected in the @font-face itself, so that text which only takes the family
 * (font-mono, tabular numbers, a label's inherited size) reads at the same apparent size as the type ramp. Smaller
 * differences stay in the ramp, where they cannot disturb a page's own sizes.
 */
const faceScale = (family: FontFamily) => (family.metrics.size >= 1.2 ? family.metrics.size : 1);

/**
 * @font-face rules for the whole catalog. A browser downloads a face only when text uses it, so declaring all 13 families costs
 * nothing until a theme asks for one. One file serves every weight the catalog assigns it, so Tailwind's font-medium and
 * font-bold land on a real face instead of a synthesized one.
 */
export function aloftFontFaceCss(baseUrl = "/fonts/aloft"): string {
  const rules: string[] = [];
  for (const family of Object.values(FONT_FAMILIES)) {
    const files = new Map<string, { min: number; max: number; italic: boolean }>();
    for (const [face, weight] of WEIGHTS) {
      const file = family.faces[face];
      if (!file) continue;
      const entry = files.get(file) ?? { min: weight, max: weight, italic: false };
      entry.min = Math.min(entry.min, weight);
      entry.max = Math.max(entry.max, weight);
      files.set(file, entry);
    }
    // The strongest face also covers every heavier weight.
    const strong = family.faces.strong;
    const strongEntry = files.get(strong);
    if (strongEntry) strongEntry.max = 900;
    const regular = files.get(family.faces.regular);
    if (regular && family.faces.regular === strong) { regular.min = 400; regular.max = 900; }
    if (family.faces.italic) files.set(family.faces.italic, { min: 400, max: 900, italic: true });
    for (const [file, { min, max, italic }] of files) {
      rules.push(`@font-face{font-family:"${cssFamilyName(family.id)}";src:url("${baseUrl}/${file}.ttf") format("truetype");font-weight:${min === max ? min : `${min} ${max}`};font-style:${italic ? "italic" : "normal"};font-display:swap${faceScale(family) === 1 ? "" : `;size-adjust:${Math.round(faceScale(family) * 100)}%`}}`);
    }
  }
  return rules.join("\n");
}

/** Every file the catalog can ask the browser for, for tests and the font sync script. */
export const aloftFontFiles = (): string[] => [...new Set(Object.values(FONT_FAMILIES).flatMap((family) => Object.values(family.faces) as string[]))];

/**
 * A spring's settle time, in milliseconds. The slowest pole of a damped oscillator decides when it stops moving, which is
 * how long a CSS transition has to run to feel like it.
 */
export function springDuration({ damping, stiffness, mass }: SpringTokens): number {
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const decay = zeta >= 1 ? w0 * (zeta - Math.sqrt(zeta * zeta - 1)) : zeta * w0;
  return Math.round(Math.min(900, Math.max(80, (4 / decay) * 1000)));
}

/** An easing curve with the same character as the spring: it overshoots where the spring does. */
export function springEasing({ damping, stiffness, mass }: SpringTokens): string {
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta >= 0.95) return "cubic-bezier(0.22, 1, 0.36, 1)";
  if (zeta >= 0.7) return "cubic-bezier(0.34, 1.18, 0.5, 1)";
  if (zeta >= 0.55) return "cubic-bezier(0.34, 1.32, 0.5, 1)";
  return "cubic-bezier(0.34, 1.62, 0.5, 1)";
}

function shadowFor(kind: MaterialTokens["shadow"][Elevation], palette: Palette): string {
  if (kind === "none") return NO_SHADOW;
  if (kind === "hard") return `0px 4px 0px ${palette.color.lineStrong}`;
  if (kind === "aura") return `0px 0px 22px ${palette.polarity === "dark" ? palette.color.accent.wash : "rgba(40, 24, 80, 0.14)"}`;
  return palette.shadow[kind];
}

function typeRamp(axes: ThemeAxes) {
  const ramp = RAMPS[axes.ramp];
  const voice = FONT_FAMILIES[axes.fontVoice];
  const ui = FONT_FAMILIES[axes.fontInterface];
  const mono = FONT_FAMILIES[axes.fontInstrument];
  const make = (family: FontFamily, size: number, lineRatio: number, tracking: number) => {
    const scale = faceScale(family);
    const fontSize = Math.round((size * family.metrics.size) / scale * 2) / 2;
    return { size: fontSize, line: Math.round(fontSize * scale * lineRatio * family.metrics.line), tracking: tracking + family.metrics.tracking };
  };
  return {
    hero: make(voice, ramp.hero, 1.08, ramp.voiceTracking - 0.015),
    display: make(voice, ramp.display, 1.12, ramp.voiceTracking - 0.012),
    title: make(voice, ramp.title, 1.2, ramp.voiceTracking - 0.008),
    quote: make(voice, ramp.heading + 1, 1.4, ramp.voiceTracking),
    heading: make(ui, ramp.heading, 1.32, -0.006),
    subheading: make(ui, ramp.subheading, 1.36, -0.002),
    body: make(ui, ramp.body, ramp.bodyLine, 0),
    small: make(ui, ramp.small, 1.44, 0),
    label: make(ui, ramp.label_, 1.3, ramp.labelTracking),
    caption: make(ui, ramp.caption, 1.34, 0.012),
    readoutXL: make(mono, ramp.readoutXL, 1.04, -0.03),
    readout: make(mono, ramp.readout, 1.16, -0.02),
    value: make(mono, ramp.value, 1.3, 0),
    micro: make(mono, ramp.caption - 1, 1.3, 0.03),
  };
}

export function compileTheme(axes: ThemeAxes, context: CompileContext): CompiledTheme {
  const { mode, moreContrast = false, reducedMotion = false, reducedTransparency = false, textScale = 1, backdrop = "live" } = context;
  const material = MATERIALS[axes.material];
  const spec = material.glass;
  const ground = activeGround(axes, mode);
  const sheen = spec ? spec.sheen[groundPolarity(ground)] : 0;
  const palette = resolvePalette({ groundHex: ground, accentHex: axes.accentHex, presence: axes.presence, moreContrast, glass: spec ? { sheen } : undefined });
  const solid = reducedTransparency || moreContrast;
  const glass = spec ? resolveGlass(spec, { palette, accentHex: axes.accentHex, presence: axes.presence, backdrop: solid ? "solid" : backdrop }) : null;
  const c = palette.color;
  const dark = palette.polarity === "dark";
  const shape = SHAPES[axes.shape];
  const density = DENSITIES[axes.density];
  const character = MOTION_CHARACTERS[axes.motion];
  const marker = MARKERS[axes.marker];
  const icon = ICON_STYLES[axes.icons];
  const reduced = reducedMotion || axes.intensity === "still";
  const amount = reduced ? 0 : INTENSITIES[axes.intensity].amount;
  const r = shape.radius;
  const shadows = {
    plane: shadowFor(material.shadow.plane, palette),
    raised: shadowFor(material.shadow.raised, palette),
    float: shadowFor(material.shadow.float, palette),
  };
  const ring = glass?.ring ?? "";
  const withRing = (shadow: string) => (ring ? (shadow === NO_SHADOW ? ring : `${shadow}, ${ring}`) : shadow);
  const border = (level: Elevation) => (moreContrast ? Math.max(1, material.border[level]) : Math.max(material.border[level], level !== "plane" && palette.report.surfacesCompressed ? 1 : 0));
  const borderColor = glass && !moreContrast ? glass.rim : c[material.borderRole];
  const accent = c.accent;
  const ramp = typeRamp(axes);
  const instrument = FONT_FAMILIES[axes.fontInstrument];
  const ramps = RAMPS[axes.ramp];

  // Legacy surface semantics: surface-2 is the inset (input/track) level. It is raised in dark and sunken in light, as before.
  const inset = dark ? c.raised : c.sunken;
  const clear = glass?.fill.float;
  const overlay = dark ? "#ffffff" : "#16121f";
  const sidebar = glass ? clear! : dark ? c.sunken : c.plane;

  const vars: Record<string, string> = {
    // ── Aloft: color ──────────────────────────────────────────
    "--aloft-ground": c.ground, "--aloft-sunken": c.sunken, "--aloft-plane": c.plane, "--aloft-raised": c.raised, "--aloft-float": c.float,
    "--aloft-ink": c.ink, "--aloft-ink-soft": c.inkSoft, "--aloft-ink-faint": c.inkFaint, "--aloft-ink-ghost": c.inkGhost,
    "--aloft-line": c.line, "--aloft-line-strong": c.lineStrong,
    "--aloft-accent": accent.fill, "--aloft-accent-on": accent.on, "--aloft-accent-ink": accent.ink, "--aloft-accent-mote": accent.mote, "--aloft-accent-wash": accent.wash, "--aloft-accent-line": accent.line,
    "--aloft-emphasis": c.emphasis.fill, "--aloft-emphasis-on": c.emphasis.on,
    "--aloft-inverse": c.inverse.fill, "--aloft-inverse-on": c.inverse.on,
    "--aloft-hover": c.hover, "--aloft-press": c.press, "--aloft-selected": c.selected, "--aloft-focus": c.focus, "--aloft-scrim": c.scrim,
    "--aloft-positive": c.positive.ink, "--aloft-positive-wash": c.positive.wash, "--aloft-positive-mark": c.positive.mark,
    "--aloft-caution": c.caution.ink, "--aloft-caution-wash": c.caution.wash, "--aloft-caution-mark": c.caution.mark,
    "--aloft-critical": c.critical.ink, "--aloft-critical-wash": c.critical.wash, "--aloft-critical-mark": c.critical.mark,

    // ── Aloft: shape, material, depth ─────────────────────────
    "--aloft-radius-xs": px(r.xs), "--aloft-radius-sm": px(r.sm), "--aloft-radius-md": px(r.md), "--aloft-radius-lg": px(r.lg), "--aloft-radius-xl": px(r.xl),
    "--aloft-radius-full": r.full === 0 ? "0px" : px(r.full),
    // Capsule controls (Liquid) take half their height; every other shape rounds them like a card.
    "--aloft-radius-control": shape.capsule ? "999px" : px(r.md),
    "--aloft-border-plane": px(border("plane")), "--aloft-border-raised": px(border("raised")), "--aloft-border-float": px(border("float")),
    "--aloft-border-color": borderColor,
    "--aloft-shadow-plane": withRing(shadows.plane), "--aloft-shadow-raised": withRing(shadows.raised), "--aloft-shadow-float": withRing(shadows.float),
    "--aloft-press-depth": px(material.pressDepth),
    "--aloft-inlay": material.inlay ? "1" : "0",

    // ── Aloft: type ───────────────────────────────────────────
    "--aloft-font-voice": stack(axes.fontVoice), "--aloft-font-interface": stack(axes.fontInterface), "--aloft-font-instrument": stack(axes.fontInstrument),
    "--aloft-instrument-numeric": instrument.tabular === "feature" || instrument.tabular === "native" ? "tabular-nums" : "normal",
    "--aloft-voice-case": ramps.voiceCase, "--aloft-voice-tracking": em(ramps.voiceTracking),
    "--aloft-label-case": ramps.labelCase, "--aloft-label-tracking": em(ramps.labelTracking),
    "--aloft-quote-style": ramps.quoteItalic ? "italic" : "normal",
    "--aloft-caption-style": ramps.captionItalic ? "italic" : "normal",
    "--aloft-body-leading": String(ramps.bodyLine),

    // ── Aloft: density, space, control ────────────────────────
    "--aloft-density": String(density.space),
    "--aloft-density-scale": String(density.space),
    "--aloft-space": `${+(0.25 * density.space).toFixed(4)}rem`,
    "--aloft-control": px(density.control.pointer), "--aloft-control-touch": px(density.control.touch),
    "--aloft-row": px(density.row.pointer), "--aloft-row-touch": px(density.row.touch),

    // ── Aloft: icons and marker ───────────────────────────────
    "--aloft-icon-stroke": String(icon.stroke), "--aloft-icon-cap": icon.cap, "--aloft-icon-join": icon.join === "miter" ? "miter" : "round",
    "--aloft-marker-width": px(marker.width), "--aloft-marker-height": px(marker.height), "--aloft-marker-radius": px(marker.radius),
    "--aloft-marker-half": px((marker.rotate !== 0 ? marker.width * Math.SQRT2 : marker.width) / 2),
    "--aloft-marker-rotate": `${marker.rotate}deg`, "--aloft-marker-glow": marker.glow ? `0 0 10px ${accent.mote}` : "none",
    "--aloft-marker-gloss": marker.gloss ? `radial-gradient(circle at 32% 28%, ${glass?.specular ?? "rgba(255, 255, 255, 0.6)"} 0%, transparent 46%)` : "none",

    // ── Aloft: motion ─────────────────────────────────────────
    "--aloft-motion-amount": String(amount),
    "--aloft-press-scale": String(+(1 - (1 - character.pressScale) * amount).toFixed(4)),
    "--aloft-enter-scale": String(+(1 - (1 - character.enterScale) * amount).toFixed(4)),
    "--aloft-enter-travel": px(character.enterTravel * amount),
    "--aloft-duration-settle": `${reduced ? 90 : Math.round(springDuration(character.settle) / Math.max(amount, 0.55))}ms`,
    "--aloft-duration-lift": `${reduced ? 110 : Math.round(springDuration(character.lift) / Math.max(amount, 0.55))}ms`,
    "--aloft-duration-glide": `${reduced ? 180 : Math.round(springDuration(character.glide) / Math.max(amount, 0.55))}ms`,
    "--aloft-ease-settle": reduced ? "ease-out" : springEasing(character.settle),
    "--aloft-ease-lift": reduced ? "ease-out" : springEasing(character.lift),
    "--aloft-ease-glide": reduced ? "ease-out" : springEasing(character.glide),

    // How much a pressed control dims. Pressing is state, not motion, so it survives reduced motion, and a theme that
    // does not scale (Voxel) still answers. Water swells toward the finger and brightens instead.
    "--aloft-press-dim": String(+(character.pressScale > 1 ? (1 - character.pressScale) * 1.6 : Math.max((1 - character.pressScale) * 1.6, material.pressDepth * 0.03, 0.04)).toFixed(3)),

    // ── Aloft: glass (only a glass material fills these) ──────
    "--aloft-glass-fill": glass ? glass.fill.float : c.float,
    "--aloft-glass-filter": glass?.backdropFilter ?? "none",
    "--aloft-glass-sheen": glass?.sheen ?? "none",
    "--aloft-glass-sheen-on-fill": glass?.sheenOnFill || "none",
    "--aloft-glass-rim": glass?.rim ?? "transparent",
    "--aloft-glass-specular": glass?.specular ?? "transparent",
    "--aloft-glass-touch": glass?.touch ?? "transparent",
  };

  for (const [name, t] of Object.entries(ramp)) {
    // Pixel sizes do not follow the root's font size, so the text size preference is applied to them here.
    vars[`--aloft-type-${name}-size`] = px(t.size * textScale);
    vars[`--aloft-type-${name}-line`] = px(t.line * textScale);
    vars[`--aloft-type-${name}-tracking`] = em(t.tracking);
  }

  // ── Short aliases the sweep stylesheets use ──────────────────
  vars["--font-ui"] = "var(--aloft-font-interface)";
  vars["--font-voice"] = "var(--aloft-font-voice)";
  vars["--font-instrument"] = "var(--aloft-font-instrument)";

  // ── Tailwind theme variables, so utility classes follow the theme ──
  vars["--font-sans"] = "var(--aloft-font-interface)";
  vars["--font-serif"] = "var(--aloft-font-voice)";
  vars["--font-mono"] = "var(--aloft-font-instrument)";
  vars["--radius-xs"] = px(r.xs); vars["--radius-sm"] = px(r.xs); vars["--radius-md"] = px(r.sm); vars["--radius-lg"] = px(r.md);
  vars["--radius-xl"] = px(r.lg); vars["--radius-2xl"] = px(r.xl); vars["--radius-3xl"] = px(Math.round(r.xl * 1.3)); vars["--radius-4xl"] = px(Math.round(r.xl * 1.7));
  const raised = withRing(shadows.raised);
  const float = withRing(shadows.float);
  vars["--shadow-2xs"] = raised === NO_SHADOW ? NO_SHADOW : raised; vars["--shadow-xs"] = vars["--shadow-2xs"]; vars["--shadow-sm"] = vars["--shadow-2xs"]; vars["--shadow-md"] = vars["--shadow-2xs"];
  vars["--shadow-lg"] = float; vars["--shadow-xl"] = float; vars["--shadow-2xl"] = float;
  vars["--shadow-card"] = raised;

  // Hovered fills keep their usual shade while the label still reads on it, and otherwise move away from the label.
  const hoverFor = (fill: string, on: string, usual: string) => (contrast(on, usual) >= 4.5 ? usual : mixColors(fill, contrast(on, "#000000") >= contrast(on, "#ffffff") ? "#000000" : "#ffffff", 0.12));
  for (const [name, { fill, on }] of [["emphasis", c.emphasis], ["inverse", c.inverse], ["critical", { fill: c.critical.ink, on: c.ground }]] as const) vars[`--aloft-${name}-hover`] = hoverFor(fill, on, composite(fill, 0.88, c.ground));

  // ── Legacy bridge: the semantic tokens every stylesheet already reads ──
  // The "light" accent is written as text across the app, so in both modes it is the accent solved for text.
  const lightFor = accent.ink;
  const darkFor = dark ? mixColors(accent.fill, "#000000", 0.4) : accent.ink;
  Object.assign(vars, {
    "--surface-polarity": palette.polarity,
    "--app-canvas": c.ground, "--bg-void": c.ground,
    "--surface-1": c.plane, "--bg-abyss": c.plane, "--bg-card": c.plane, "--bg-surface-dark": c.plane,
    "--surface-2": inset, "--bg-shadow": inset,
    "--surface-raised": c.float, "--bg-panel": c.float, "--bg-surface-elevated": dark ? c.float : c.float,
    "--text-primary": c.ink, "--text-secondary": c.inkSoft, "--text-muted": c.inkFaint, "--text-system": accent.ink,
    "--border-subtle": c[material.borderRole], "--border-strong": c.lineStrong, "--border-active": accent.line,
    "--sub-surface": withAlpha(overlay, dark ? 0.04 : 0.035), "--sub-border": c.line,
    "--input-bg": inset, "--input-border": c.lineStrong,
    "--dialog-bg": glass ? glass.fill.float : c.float, "--dialog-border": borderColor,
    "--tab-bar-bg": c.selected, "--tab-bar-border": c.line,
    "--chip-bg": c.hover, "--chip-border": c.line, "--track-bg": c.press,
    "--overlay-bg": c.scrim, "--bg-overlay": c.scrim,
    "--sidebar-bg": sidebar, "--sidebar-fg": c.ink, "--sidebar-border": c.line,
    "--glass-liquid-bg": glass ? glass.fill.float : withAlpha(c.float, 0.86),
    "--glass-liquid-border": glass ? glass.rim : c.line,
    "--glass-liquid-shadow": float, "--glass-liquid-specular": glass?.specular ?? withAlpha("#ffffff", dark ? 0.12 : 0.6),
    "--card-shadow": raised,
    "--accent-primary": accent.fill, "--accent": accent.fill, "--accent-purple": accent.fill, "--accent-blue": accent.fill,
    "--accent-primary-light": lightFor, "--accent-cyan": lightFor, "--accent-hover": hoverFor(accent.fill, accent.on, dark ? lightFor : darkFor),
    "--accent-primary-dark": darkFor,
    "--accent-primary-dim": withAlpha(accent.fill, 0.15), "--accent-muted": withAlpha(accent.fill, 0.15), "--accent-primary-mid": withAlpha(accent.fill, 0.4),
    "--accent-foreground": accent.on, "--accent-contrast": accent.on,
    "--accent-text": accent.ink, "--accent-text-light": accent.ink,
    "--focus-ring": c.focus,
    "--status-gold": c.caution.ink, "--status-gold-dim": c.caution.wash, "--status-green": c.positive.ink, "--status-green-dim": c.positive.wash, "--status-red": c.critical.ink, "--status-red-dim": c.critical.wash,
    "--accent-gold": c.caution.ink, "--accent-green": c.positive.ink, "--accent-red": c.critical.ink,
    "--text-glow": "none",
    "--background": c.ground, "--foreground": c.ink,
    "--ease-spring": "var(--aloft-ease-lift)", "--ease-smooth": "var(--aloft-ease-glide)",
    "--duration-fast": "var(--aloft-duration-settle)", "--duration-normal": "var(--aloft-duration-lift)", "--duration-slow": "var(--aloft-duration-glide)",
  });
  // A glow is light on a dark ground and a soft shadow on a pale one, tinted by the accent either way.
  const glow = dark ? `0 0 20px ${withAlpha(accent.fill, 0.15)}, 0 0 60px ${withAlpha(accent.fill, 0.15)}` : `0 4px 20px ${withAlpha(accent.fill, 0.15)}, 0 0 10px rgba(0, 0, 0, 0.05)`;
  vars["--glow-purple"] = glow; vars["--glow-blue"] = glow;
  vars["--glow-gold"] = `0 0 20px ${withAlpha(c.caution.mark, 0.3)}`; vars["--glow-red"] = `0 0 20px ${withAlpha(c.critical.mark, 0.3)}`; vars["--glow-green"] = `0 0 15px ${withAlpha(c.positive.mark, 0.3)}`;

  if (textScale !== 1) vars["--aloft-text-scale"] = String(textScale);

  const attributes: Record<string, string> = {
    "data-mode": mode,
    "data-surface-polarity": palette.polarity,
    "data-app-background": "custom",
    "data-aloft-shape": axes.shape,
    "data-aloft-material": axes.material,
    "data-aloft-marker": axes.marker,
    "data-aloft-density": axes.density,
    "data-aloft-motion": axes.motion,
    "data-aloft-icons": axes.icons,
    "data-aloft-ramp": axes.ramp,
    "data-aloft-glass": glass ? (glass.backdrop === "live" ? "live" : glass.backdrop === "solid" ? "solid" : "frosted") : "none",
    "data-aloft-motion-reduced": reduced ? "true" : "false",
  };

  return { vars, attributes, palette, glass, ground: c.ground, polarity: palette.polarity, reducedMotion: reduced, families: [axes.fontVoice, axes.fontInterface, axes.fontInstrument] };
}
