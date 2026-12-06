// Sylvie's drawings in the student's colours. A model draws for white paper; the website may be dark, or use a custom background and accent.
// `themePaint` (svg-sanitize.ts) already turns greys into amounts of the theme's ink. This adds what it leaves alone, real colours:
//
// - On a dark surface a colour keeps its hue and saturation and has its lightness reflected (a pastel fill becomes a deep tint, a navy line
//   becomes a light blue one). Greys are reflected the same way by `themePaint`, so whatever contrasted on paper still contrasts: white text on
//   a navy box becomes dark text on a light blue box.
// - Lines and text then get at least a 3:1 contrast with the surface on either polarity (a yellow label on white is darkened until it reads),
//   still in their own hue. Fills are not forced: a fill sits on the surface by design.
//
// Pure, so it is tested without a browser. A colour it cannot read, `none` and local references (`url(#…)`) are returned as written.
import { readColor, themePaint } from "./svg-sanitize";

export type PaintRole = "fill" | "stroke" | "text";
export interface PaintTheme { ink: string; surface: string }

/** Named colours a drawing may use (svg-sanitize's allowlist), as hex. Neutrals are read by `readColor` itself. */
const NAMED: Record<string, string> = {
  red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500", purple: "#800080", pink: "#ffc0cb", brown: "#a52a2a",
  cyan: "#00ffff", magenta: "#ff00ff", navy: "#000080", teal: "#008080", maroon: "#800000", olive: "#808000", lime: "#00ff00", aqua: "#00ffff",
  fuchsia: "#ff00ff", gold: "#ffd700", indigo: "#4b0082", violet: "#ee82ee", crimson: "#dc143c", coral: "#ff7f50", salmon: "#fa8072",
  tomato: "#ff6347", orchid: "#da70d6", plum: "#dda0dd", tan: "#d2b48c", khaki: "#f0e68c", beige: "#f5f5dc", ivory: "#fffff0", lavender: "#e6e6fa",
  turquoise: "#40e0d0", skyblue: "#87ceeb", steelblue: "#4682b4", royalblue: "#4169e1", darkblue: "#00008b", darkred: "#8b0000", darkgreen: "#006400",
  darkorange: "#ff8c00", lightblue: "#add8e6", lightgreen: "#90ee90", forestgreen: "#228b22", seagreen: "#2e8b57", firebrick: "#b22222",
  chocolate: "#d2691e", sienna: "#a0522d", goldenrod: "#daa520", orangered: "#ff4500", hotpink: "#ff69b4", deeppink: "#ff1493",
  mediumpurple: "#9370db", rebeccapurple: "#663399",
};
/** A colour whose channels differ by no more than this (of 255) is a grey, and `themePaint` decides it. The same threshold as svg-sanitize. */
const NEUTRAL_SPREAD = 51;
/** The least contrast a line or a label keeps with the surface it is drawn on. */
export const MIN_LINE_CONTRAST = 3;

type Rgba = [number, number, number, number];

/** Reads any colour a drawing may use: hex, rgb()/rgba(), hsl()/hsla() and the allowlisted names. */
export function parsePaint(value: string): Rgba | null {
  const key = value.trim().toLowerCase();
  if (NAMED[key]) return readColor(NAMED[key]!);
  const hsl = /^hsla?\(\s*([-\d.]+)(?:deg)?\s*[,\s]\s*([\d.]+)%\s*[,\s]\s*([\d.]+)%\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(key);
  if (hsl) {
    const alpha = hsl[4] === undefined ? 1 : hsl[4].endsWith("%") ? Number.parseFloat(hsl[4]) / 100 : Number.parseFloat(hsl[4]);
    const [r, g, b] = fromHsl(((Number.parseFloat(hsl[1]!) % 360) + 360) % 360, Math.min(1, Number.parseFloat(hsl[2]!) / 100), Math.min(1, Number.parseFloat(hsl[3]!) / 100));
    return [r, g, b, Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1))];
  }
  return readColor(key);
}

function toHsl(r: number, g: number, b: number): [number, number, number] {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue), min = Math.min(red, green, blue);
  const light = (max + min) / 2;
  if (max === min) return [0, 0, light];
  const delta = max - min;
  const saturation = light > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  const hue = max === red ? (green - blue) / delta + (green < blue ? 6 : 0) : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
  return [hue * 60, saturation, light];
}

function fromHsl(hue: number, saturation: number, light: number): [number, number, number] {
  const chroma = (1 - Math.abs(2 * light - 1)) * saturation;
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - chroma / 2;
  const [r, g, b] = hue < 60 ? [chroma, x, 0] : hue < 120 ? [x, chroma, 0] : hue < 180 ? [0, chroma, x] : hue < 240 ? [0, x, chroma] : hue < 300 ? [x, 0, chroma] : [chroma, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/** WCAG relative luminance of a colour (0 black to 1 white). */
export function luminance([r, g, b]: readonly number[]): number {
  const linear = (channel: number) => { const value = channel / 255; return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * linear(r!) + 0.7152 * linear(g!) + 0.0722 * linear(b!);
}
/** WCAG contrast ratio between two colours (1 to 21). */
export function contrastRatio(a: readonly number[], b: readonly number[]): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}
/** Whether a surface is dark: text drawn on it should be light. */
export const isDarkSurface = (surface: readonly number[]): boolean => luminance(surface) < 0.18;

const write = ([r, g, b]: readonly number[], alpha: number) => alpha < 1
  ? `rgba(${Math.round(r!)}, ${Math.round(g!)}, ${Math.round(b!)}, ${+alpha.toFixed(3)})`
  : `#${[r!, g!, b!].map((channel) => Math.round(Math.min(255, Math.max(0, channel))).toString(16).padStart(2, "0")).join("")}`;

/**
 * The colour to paint with, for this theme. Greys, black, white and `currentColor` follow the theme's ink and surface (`themePaint`); real
 * colours keep their hue and saturation, are reflected on a dark surface, and (as lines and text) keep at least `MIN_LINE_CONTRAST` with the
 * surface. Without a readable surface (before the page's colours are known) a colour is kept as written.
 */
export function adaptPaint(value: string, theme: PaintTheme, role: PaintRole = "fill"): string {
  const key = value.trim();
  const lower = key.toLowerCase();
  if (!key || lower === "none" || lower === "transparent" || lower.startsWith("url(")) return value;
  if (lower === "currentcolor") return themePaint(value, theme);
  const color = parsePaint(key);
  if (!color) return value;
  const [r, g, b, alpha] = color;
  if (Math.max(r, g, b) - Math.min(r, g, b) <= NEUTRAL_SPREAD) return themePaint(NAMED[lower] ?? (key.startsWith("hsl") ? write([r, g, b], alpha) : value), theme);
  const surface = readColor(theme.surface);
  if (!surface) return value;
  const dark = isDarkSurface(surface);
  const [authoredHue, saturation, authoredLight] = toHsl(r, g, b);
  let hue = authoredHue, light = authoredLight;
  if (dark) light = 1 - light;
  if (role !== "fill") {
    // Lines and labels move away from the surface's lightness, in small steps, until they read; at the end of the range they stop.
    const direction = dark ? 1 : -1;
    for (let guard = 0; guard < 60 && contrastRatio(fromHsl(hue, saturation, light), surface) < MIN_LINE_CONTRAST; guard++) {
      const next = Math.min(1, Math.max(0, light + direction * 0.02));
      if (next === light) break;
      light = next;
    }
  }
  // Fills are reflected like her greys and nothing more, so a label keeps its contrast with the box it sits in.
  if (!dark && light === authoredLight) return value;
  hue = ((hue % 360) + 360) % 360;
  return write(fromHsl(hue, saturation, light), alpha);
}
