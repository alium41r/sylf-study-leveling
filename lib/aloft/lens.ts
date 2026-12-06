// The glass lens, as pure data. A floating glass surface bends what is behind it where its curved rim is: within the rim every
// point samples the backdrop from further in, so the edge magnifies and curves what lies behind it. This file draws the
// displacement map for that bend and writes the SVG filter that applies it; the platform runtimes (the web's
// app/components/aloft/LiquidGlass.tsx, Native's glass-lens.web.ts) only host the result. No DOM, no globals.
import type { ResolvedGlass } from "./glass";

/** The map is drawn at a quarter of the surface's size and stretched: it is smooth, so nothing is lost. */
export const LENS_MAP_SCALE = 0.25;

/**
 * Displacement for a rounded rectangle, strongest at the edge and gone `rim` px in, encoded around 128 in R and G. Blue
 * carries how much of the sharp, bent backdrop shows there (the rest is the diffuse body of the glass).
 */
export function displacementMap(width: number, height: number, radius: number, rim: number): { width: number; height: number; data: Uint8ClampedArray } {
  const cw = Math.max(4, Math.round(width * LENS_MAP_SCALE));
  const ch = Math.max(4, Math.round(height * LENS_MAP_SCALE));
  const data = new Uint8ClampedArray(cw * ch * 4);
  const r = Math.min(radius, width / 2, height / 2);
  const hw = width / 2;
  const hh = height / 2;
  for (let py = 0; py < ch; py++) {
    for (let px = 0; px < cw; px++) {
      const x = ((px + 0.5) / cw) * width - hw;
      const y = ((py + 0.5) / ch) * height - hh;
      const qx = Math.abs(x) - (hw - r);
      const qy = Math.abs(y) - (hh - r);
      // Distance in from the edge of the rounded rectangle, and the outward normal there.
      let depth: number;
      let nx: number;
      let ny: number;
      if (qx > 0 && qy > 0) {
        const d = Math.hypot(qx, qy) || 1;
        depth = r - d;
        nx = (qx / d) * Math.sign(x);
        ny = (qy / d) * Math.sign(y);
      } else if (qx > qy) {
        depth = r - qx;
        nx = Math.sign(x);
        ny = 0;
      } else {
        depth = r - qy;
        nx = 0;
        ny = Math.sign(y);
      }
      const t = depth < rim ? 1 - Math.max(0, depth) / rim : 0;
      // A curved rim bends hardest at its edge: ease the strength like the slope of a quarter circle.
      const strength = t * t * (3 - 2 * t);
      const i = (py * cw + px) * 4;
      data[i] = 128 - nx * strength * 127;
      data[i + 1] = 128 - ny * strength * 127;
      data[i + 2] = Math.min(1, strength * 1.25) * 255;
      data[i + 3] = 255;
    }
  }
  return { width: cw, height: ch, data };
}

/** CSS saturate() as a color matrix, which unlike feColorMatrix's "saturate" type is defined above 1. */
export function saturateMatrix(s: number): string {
  const r = 0.213, g = 0.715, b = 0.072;
  const rows = [
    [r + (1 - r) * s, g - g * s, b - b * s],
    [r - r * s, g + (1 - g) * s, b - b * s],
    [r - r * s, g - g * s, b + (1 - b) * s],
  ];
  return [...rows.map((row) => `${row.map((v) => +v.toFixed(4)).join(" ")} 0 0`), "0 0 0 1 0"].join(" ");
}

/**
 * The filter that does what the CSS backdrop filter does (blur, saturate, compress; measured to match in Chromium's sRGB
 * pipeline) and adds the lens. The rim bends the backdrop while it is still sharp and fades into the blurred body: thick
 * glass is clear at its edge and diffuse in its depth. `href` is the displacement map as an image.
 */
export function lensFilterMarkup(href: string, width: number, height: number, glass: ResolvedGlass): string {
  const lens = glass.lens;
  if (!lens) return "";
  const { contrast: c, brightness: b } = glass.compress;
  const slope = +(c * b).toFixed(4);
  const intercept = +((0.5 - 0.5 * c) * b).toFixed(4);
  // CSS blur(r) is a Gaussian with standard deviation r, so the body matches the plain live glass exactly.
  return [
    `<feImage href="${href}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="map"/>`,
    `<feDisplacementMap in="SourceGraphic" in2="map" scale="${lens.refraction * 2}" xChannelSelector="R" yChannelSelector="G" result="bent"/>`,
    `<feGaussianBlur in="bent" stdDeviation="${lens.rimBlur}" edgeMode="duplicate" result="clear"/>`,
    `<feColorMatrix in="map" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0" result="mask"/>`,
    `<feComposite in="clear" in2="mask" operator="in" result="rim"/>`,
    `<feGaussianBlur in="SourceGraphic" stdDeviation="${glass.blur}" edgeMode="duplicate" result="soft"/>`,
    `<feMerge result="glass"><feMergeNode in="soft"/><feMergeNode in="rim"/></feMerge>`,
    `<feColorMatrix in="glass" type="matrix" values="${saturateMatrix(glass.saturate)}" result="rich"/>`,
    `<feComponentTransfer in="rich"><feFuncR type="linear" slope="${slope}" intercept="${intercept}"/><feFuncG type="linear" slope="${slope}" intercept="${intercept}"/><feFuncB type="linear" slope="${slope}" intercept="${intercept}"/></feComponentTransfer>`,
  ].join("");
}

/**
 * The tint, drawn as two crossed gradients that fade out across the rim, so the bend reads clearly at the edge while the
 * body keeps the opacity the legibility solve chose (text never sits in the rim: it is narrower than any padding).
 */
export function lensTintLayers(width: number, height: number, glass: ResolvedGlass): string {
  const lens = glass.lens;
  if (!lens) return "";
  const rim = lens.rimWidth;
  // Two crossed layers that together give the solved opacity in the body: 1 - (1 - a)^2 = opacity.
  const a = 1 - Math.sqrt(1 - Math.min(0.999, glass.tint.opacity));
  const hex = glass.tint.color.replace("#", "");
  const [cr, cg, cb] = [0, 2, 4].map((o) => parseInt(hex.slice(o, o + 2), 16));
  const at = (alpha: number) => `rgba(${cr}, ${cg}, ${cb}, ${+alpha.toFixed(3)})`;
  const across = (size: number, angle: number) => `linear-gradient(${angle}deg, ${at(a * 0.35)} 0px, ${at(a)} ${rim}px, ${at(a)} ${size - rim}px, ${at(a * 0.35)} ${size}px)`;
  return [across(width, 90), across(height, 180)].join(", ");
}
