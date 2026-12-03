// Desktop: the rim of floating glass bends what is behind it, as a real pane of curved glass does.
//
// One SVG filter per surface size does what the CSS backdrop filter does (blur, saturate, compress, measured to match in
// Chromium's sRGB pipeline) and adds the lens. Within the rim every point samples the backdrop from further in, so the
// edge magnifies and curves what lies behind it, and the rim bends the backdrop while it is still sharp, fading into the
// blurred body: thick glass is clear at its edge and diffuse in its depth. The compression still applies to the rim, so
// the legibility range holds everywhere. The displacement map (and the rim mask, in its blue channel) is drawn once per
// size on a quarter-size canvas and stretched; Chromium runs the filter on the GPU, only when what is behind changes.
//
// The tint is drawn as two crossed gradients that fade out across the rim, so the bend reads clearly at the edge while
// the body keeps the opacity the legibility solve chose (text never sits in the rim: it is narrower than any padding).
import type { ResolvedGlass } from "../theme/glass";
import type { LensStyle } from "./glass-lens";

export type { LensStyle };

const SVG_NS = "http://www.w3.org/2000/svg";
const MAP_SCALE = 0.25;
const MAX_IDLE = 24;

interface Entry { id: string; node: SVGFilterElement; refs: number; style: LensStyle }

const entries = new Map<string, Entry>();
let defs: SVGDefsElement | null = null;
let serial = 0;

function container(): SVGDefsElement | null {
  if (defs?.isConnected) return defs;
  if (typeof document === "undefined" || !document.body) return null;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.position = "absolute";
  svg.style.pointerEvents = "none";
  defs = document.createElementNS(SVG_NS, "defs");
  svg.appendChild(defs);
  document.body.appendChild(svg);
  return defs;
}

/**
 * Inward displacement for a rounded rectangle, strongest at the edge and gone `rim` px in, encoded around 128 in R and G.
 * Blue carries how much of the sharp, bent backdrop shows there.
 */
export function displacementMap(width: number, height: number, radius: number, rim: number): { width: number; height: number; data: Uint8ClampedArray } {
  const cw = Math.max(4, Math.round(width * MAP_SCALE));
  const ch = Math.max(4, Math.round(height * MAP_SCALE));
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

function mapImage(width: number, height: number, radius: number, rim: number): string | null {
  const map = displacementMap(width, height, radius, rim);
  const canvas = document.createElement("canvas");
  canvas.width = map.width;
  canvas.height = map.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(map.width, map.height);
  image.data.set(map.data);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

/** CSS saturate() as a color matrix, which unlike feColorMatrix's "saturate" type is defined above 1. */
function saturateMatrix(s: number): string {
  const r = 0.213, g = 0.715, b = 0.072;
  const rows = [
    [r + (1 - r) * s, g - g * s, b - b * s],
    [r - r * s, g + (1 - g) * s, b - b * s],
    [r - r * s, g - g * s, b + (1 - b) * s],
  ];
  return [...rows.map((row) => `${row.map((v) => +v.toFixed(4)).join(" ")} 0 0`), "0 0 0 1 0"].join(" ");
}

function tintLayers(width: number, height: number, rim: number, glass: ResolvedGlass): string {
  // Two crossed layers that together give the solved opacity in the body: 1 - (1 - a)^2 = opacity.
  const a = 1 - Math.sqrt(1 - Math.min(0.999, glass.tint.opacity));
  const hex = glass.tint.color.replace("#", "");
  const [cr, cg, cb] = [0, 2, 4].map((o) => parseInt(hex.slice(o, o + 2), 16));
  const at = (alpha: number) => `rgba(${cr}, ${cg}, ${cb}, ${+alpha.toFixed(3)})`;
  const across = (size: number, angle: number) => `linear-gradient(${angle}deg, ${at(a * 0.35)} 0px, ${at(a)} ${rim}px, ${at(a)} ${size - rim}px, ${at(a * 0.35)} ${size}px)`;
  return [across(width, 90), across(height, 180)].join(", ");
}

function build(width: number, height: number, radius: number, glass: ResolvedGlass): Entry | null {
  const lens = glass.lens;
  const root = container();
  if (!lens || !root) return null;
  const href = mapImage(width, height, radius, lens.rimWidth);
  if (!href) return null;
  const id = `sylf-glass-lens-${++serial}`;
  const { contrast: c, brightness: b } = glass.compress;
  const slope = +(c * b).toFixed(4);
  const intercept = +((0.5 - 0.5 * c) * b).toFixed(4);
  const filter = document.createElementNS(SVG_NS, "filter");
  filter.setAttribute("id", id);
  filter.setAttribute("x", "0");
  filter.setAttribute("y", "0");
  filter.setAttribute("width", String(width));
  filter.setAttribute("height", String(height));
  filter.setAttribute("filterUnits", "userSpaceOnUse");
  filter.setAttribute("primitiveUnits", "userSpaceOnUse");
  filter.setAttribute("color-interpolation-filters", "sRGB");
  // CSS blur(r) is a Gaussian with standard deviation r, so the body matches the plain live glass exactly.
  filter.innerHTML = [
    `<feImage href="${href}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="map"/>`,
    `<feDisplacementMap in="SourceGraphic" in2="map" scale="${lens.refraction * 2}" xChannelSelector="R" yChannelSelector="G" result="bent"/>`,
    `<feGaussianBlur in="bent" stdDeviation="1" edgeMode="duplicate" result="clear"/>`,
    `<feColorMatrix in="map" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0" result="mask"/>`,
    `<feComposite in="clear" in2="mask" operator="in" result="rim"/>`,
    `<feGaussianBlur in="SourceGraphic" stdDeviation="${glass.blur}" edgeMode="duplicate" result="soft"/>`,
    `<feMerge result="glass"><feMergeNode in="soft"/><feMergeNode in="rim"/></feMerge>`,
    `<feColorMatrix in="glass" type="matrix" values="${saturateMatrix(glass.saturate)}" result="rich"/>`,
    `<feComponentTransfer in="rich"><feFuncR type="linear" slope="${slope}" intercept="${intercept}"/><feFuncG type="linear" slope="${slope}" intercept="${intercept}"/><feFuncB type="linear" slope="${slope}" intercept="${intercept}"/></feComponentTransfer>`,
  ].join("");
  root.appendChild(filter);
  return {
    id,
    node: filter,
    refs: 0,
    style: { backdropFilter: `url(#${id})`, backgroundColor: "transparent", backgroundImage: [glass.sheen, tintLayers(width, height, lens.rimWidth, glass)].filter(Boolean).join(", ") },
  };
}

const keyFor = (width: number, height: number, radius: number, glass: ResolvedGlass) => `${width}x${height}r${radius}|${glass.tint.color}@${glass.tint.opacity}|${glass.sheen.length}|${glass.compress.contrast},${glass.compress.brightness}`;

function evictIdle() {
  if (entries.size <= MAX_IDLE) return;
  for (const [key, entry] of entries) {
    if (entries.size <= MAX_IDLE) break;
    if (entry.refs > 0) continue;
    entry.node.remove();
    entries.delete(key);
  }
}

/** The lens for one surface size, built on first use. Pure for a given key, so it can be read while rendering. */
export function lensStyle(width: number, height: number, radius: number, glass: ResolvedGlass): (LensStyle & { key: string }) | null {
  if (!glass.lens || width < 8 || height < 8) return null;
  const w = Math.round(width);
  const h = Math.round(height);
  const key = keyFor(w, h, radius, glass);
  let entry = entries.get(key);
  if (!entry || !entry.node.isConnected) {
    const built = build(w, h, radius, glass);
    if (!built) return null;
    entry = built;
    entries.set(key, entry);
    evictIdle();
  }
  return { ...entry.style, key };
}

/** Keeps a lens alive while a surface shows it; idle lenses past a small budget are removed. */
export function retainLens(key: string | null): () => void {
  const entry = key ? entries.get(key) : undefined;
  if (!entry) return () => {};
  entry.refs += 1;
  return () => {
    entry.refs -= 1;
    evictIdle();
  };
}
