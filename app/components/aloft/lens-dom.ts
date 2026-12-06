// The web host for the glass lens (the maths and the filter live in lib/aloft/lens.ts). One SVG filter per surface size
// bends the backdrop at the rim of floating glass, as a pane of curved glass does; Chromium runs it on the GPU. Browsers
// that cannot take an SVG filter as a backdrop filter (Safari, Firefox) keep the plain blurred glass.
import { displacementMap, lensFilterMarkup, lensTintLayers, type ResolvedGlass } from "@/lib/aloft";

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_IDLE = 24;
/** The filter region may exceed the surface so a surface growing under a spring is never clipped while its lens catches up. */
const REGION_PAD = 96;

interface Entry { id: string; node: SVGFilterElement; refs: number }
const entries = new Map<string, Entry>();
let defs: SVGDefsElement | null = null;
let serial = 0;

export function lensSupported(): boolean {
  return typeof document !== "undefined" && typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("backdrop-filter", "url(#aloft)");
}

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

const signature = (glass: ResolvedGlass) => `${glass.tint.color}@${glass.tint.opacity}|${glass.blur}|${glass.saturate}|${glass.compress.contrast},${glass.compress.brightness}|${glass.lens?.refraction},${glass.lens?.rimWidth},${glass.lens?.rimBlur}`;

function evictIdle() {
  if (entries.size <= MAX_IDLE) return;
  for (const [key, entry] of entries) {
    if (entries.size <= MAX_IDLE) break;
    if (entry.refs > 0) continue;
    entry.node.remove();
    entries.delete(key);
  }
}

/** The light that follows a pointer across glass: a soft bloom at --lens-x/--lens-y, off the surface until a pointer arrives. */
const TOUCH_LIGHT = "radial-gradient(circle 150px at var(--lens-x, -400px) var(--lens-y, -400px), var(--aloft-glass-touch), transparent 72%)";

export interface Lens { key: string; backdropFilter: string; backgroundColor: string; backgroundImage: string }

/** The lens for one surface size, built on first use. */
export function lensFor(width: number, height: number, radius: number, glass: ResolvedGlass): Lens | null {
  const lens = glass.lens;
  if (!lens || width < 8 || height < 8) return null;
  const w = Math.round(width);
  const h = Math.round(height);
  const r = Math.round(radius);
  const key = `${w}x${h}r${r}|${signature(glass)}`;
  let entry = entries.get(key);
  if (!entry || !entry.node.isConnected) {
    const root = container();
    const href = root ? mapImage(w, h, r, lens.rimWidth) : null;
    if (!root || !href) return null;
    const id = `aloft-lens-${++serial}`;
    const node = document.createElementNS(SVG_NS, "filter");
    node.setAttribute("id", id);
    node.setAttribute("x", "0");
    node.setAttribute("y", "0");
    node.setAttribute("width", String(w + REGION_PAD));
    node.setAttribute("height", String(h + REGION_PAD));
    node.setAttribute("filterUnits", "userSpaceOnUse");
    node.setAttribute("primitiveUnits", "userSpaceOnUse");
    node.setAttribute("color-interpolation-filters", "sRGB");
    node.innerHTML = lensFilterMarkup(href, w, h, glass);
    root.appendChild(node);
    entry = { id, node, refs: 0 };
    entries.set(key, entry);
    evictIdle();
  }
  return {
    key,
    backdropFilter: `url(#${entry.id})`,
    backgroundColor: "transparent",
    backgroundImage: [TOUCH_LIGHT, glass.sheen, lensTintLayers(w, h, glass)].filter(Boolean).join(", "),
  };
}

export function retain(key: string | null): () => void {
  const entry = key ? entries.get(key) : undefined;
  if (!entry) return () => undefined;
  entry.refs += 1;
  return () => { entry.refs -= 1; evictIdle(); };
}
