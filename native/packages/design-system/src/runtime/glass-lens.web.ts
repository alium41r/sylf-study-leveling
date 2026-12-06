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
import { aloft } from "@sylf/shared";
import type { ResolvedGlass } from "../theme/glass";
import type { LensStyle } from "./glass-lens";

export type { LensStyle };

const SVG_NS = "http://www.w3.org/2000/svg";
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

/** Drawn once, in lib/aloft/lens.ts, for every platform. */
export const displacementMap = aloft.displacementMap;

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

function build(width: number, height: number, radius: number, glass: ResolvedGlass): Entry | null {
  const lens = glass.lens;
  const root = container();
  if (!lens || !root) return null;
  const href = mapImage(width, height, radius, lens.rimWidth);
  if (!href) return null;
  const id = `sylf-glass-lens-${++serial}`;
  const filter = document.createElementNS(SVG_NS, "filter");
  filter.setAttribute("id", id);
  filter.setAttribute("x", "0");
  filter.setAttribute("y", "0");
  filter.setAttribute("width", String(width));
  filter.setAttribute("height", String(height));
  filter.setAttribute("filterUnits", "userSpaceOnUse");
  filter.setAttribute("primitiveUnits", "userSpaceOnUse");
  filter.setAttribute("color-interpolation-filters", "sRGB");
  filter.innerHTML = aloft.lensFilterMarkup(href, width, height, glass);
  root.appendChild(filter);
  return {
    id,
    node: filter,
    refs: 0,
    style: { backdropFilter: `url(#${id})`, backgroundColor: "transparent", backgroundImage: [glass.sheen, aloft.lensTintLayers(width, height, glass)].filter(Boolean).join(", ") },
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
