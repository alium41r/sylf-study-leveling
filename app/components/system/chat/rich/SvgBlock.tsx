"use client";

// A drawing Sylvie made, built from the sanitized tree only (`sanitizeSvg`), never from her text: no markup she wrote reaches the browser's
// parser, and only allowlisted elements and checked attribute values become React SVG elements. Ids are prefixed per drawing so two drawings
// on a page never borrow each other's markers or gradients.
//
// Her colours follow the student's theme (`adaptPaint`): greys become the theme's ink and surface, real colours keep their hue and are
// reflected on a dark surface, and lines and labels keep enough contrast to read. Text uses the page's font. A drawing whose parts run past
// its viewBox is widened to show them rather than clipped. "Expand" shows it large.
import { createElement, useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Maximize2, Shapes } from "lucide-react";
import { svgFrame, type SvgChild, type SvgNode } from "@/lib/ai/sylvie/rich/svg-sanitize";
import { adaptPaint, parsePaint, type PaintRole } from "@/lib/ai/sylvie/rich/svg-theme";
import { RichDialog } from "./RichDialog";
import styles from "./Rich.module.css";

const PAINTS = new Set(["fill", "stroke", "stop-color"]);
/** Attributes of the root that belong to the frame, not to what is drawn in it. */
const FRAME = new Set(["width", "height", "viewBox", "preserveAspectRatio", "x", "y", "id"]);
const TEXT = new Set(["text", "tspan"]);
/** Tags whose fill is a shape's body (a box, a blob), as opposed to a label or an arrowhead. */
const SHAPES = new Set(["rect", "circle", "ellipse", "polygon", "path"]);
/** Heaviest line, and largest label, a drawing keeps (in its own units): textbook line art, not poster art. */
const MAX_STROKE = 1.75;
const MAX_FONT = 16;
/** How much of a real colour a shape's fill keeps: a calm tint that still reads as that colour, on light or dark. */
const TINT = 0.2;
const camel = (name: string) => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

interface Look { ink: string; surface: string; prefix: string }
type Frame = { x: number; y: number; width: number; height: number };

/** The role a paint plays, so lines and labels can be kept readable: text is text, a stroke or anything inside a marker (an arrowhead) is a line. */
function roleOf(name: string, tag: string, inMarker: boolean): PaintRole {
  if (name === "stroke") return "stroke";
  if (name === "fill" && TEXT.has(tag)) return "text";
  if (name === "fill" && inMarker) return "stroke";
  return "fill";
}

/** A real colour (not a grey, `none` or a gradient reference): the kind of fill that is softened to a tint. */
function isSaturated(value: string): boolean {
  const color = parsePaint(value);
  return !!color && Math.max(color[0], color[1], color[2]) - Math.min(color[0], color[1], color[2]) > 51;
}

/** Checked attributes as React props. Paints go through `style`, where the theme's CSS variables resolve. */
function props(attrs: Record<string, string>, look: Look, tag: string, inMarker: boolean, skip?: Set<string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const style: Record<string, string> = {};
  for (const [name, raw] of Object.entries(attrs)) {
    if (skip?.has(name)) continue;
    let value = raw.replace(/url\(\s*#([\w-]+)\s*\)/g, (_, id: string) => `url(#${look.prefix}-${id})`);
    if (name === "id") value = `${look.prefix}-${raw}`;
    if (PAINTS.has(name)) {
      const paint = adaptPaint(value, look, roleOf(name, tag, inMarker));
      style[camel(name)] = name === "fill" && SHAPES.has(tag) && !inMarker && isSaturated(value) ? `color-mix(in srgb, ${paint} ${TINT * 100}%, transparent)` : paint;
    } else if (name === "stroke-width") {
      const width = Number.parseFloat(raw);
      out.strokeWidth = Number.isFinite(width) && width > MAX_STROKE ? String(MAX_STROKE) : value;
    } else if (name === "font-size") {
      const size = Number.parseFloat(raw);
      out.fontSize = Number.isFinite(size) && size > MAX_FONT ? String(MAX_FONT) : value;
    } else out[camel(name)] = value;
  }
  // Text without a fill of its own inherits the drawing's ink; with no font-family allowed, it uses the page's font.
  if (TEXT.has(tag) && !attrs.fill) style.fill = look.ink;
  if (Object.keys(style).length) out.style = style;
  return out;
}

function draw(child: SvgChild, key: number, look: Look, inMarker = false): ReactNode {
  if ("text" in child) return child.text;
  const marker = inMarker || child.tag === "marker";
  return createElement(child.tag, { key, ...props(child.attrs, look, child.tag, marker) }, ...child.children.map((item, index) => draw(item, index, look, marker)));
}

/** The words written in a drawing, for its accessible label. */
function words(node: SvgNode, out: string[] = []): string[] {
  for (const child of node.children) { if ("text" in child) out.push(child.text.trim()); else words(child, out); }
  return out;
}

const OPAQUE = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/;
/**
 * The colour a drawing really sits on: its own background composited over every translucent background above it (the Focus window is glass
 * over a picture). When nothing above is opaque, the page is assumed to be as dark or light as its text implies.
 */
function effectiveSurface(element: HTMLElement, ink: string): string {
  const layers: [number, number, number, number][] = [];
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const match = OPAQUE.exec(getComputedStyle(node).backgroundColor);
    if (!match) continue;
    const alpha = match[4] === undefined ? 1 : Number(match[4]);
    if (alpha <= 0) continue;
    layers.push([Number(match[1]), Number(match[2]), Number(match[3]), alpha]);
    if (alpha >= 1) break;
  }
  const inkMatch = OPAQUE.exec(ink);
  const rootAttrs = typeof document !== "undefined" ? document.documentElement.dataset : undefined;
  const declaredDark = rootAttrs?.surfacePolarity === "dark" || (rootAttrs?.surfacePolarity !== "light" && rootAttrs?.mode === "dark");
  const inkLight = inkMatch ? (Number(inkMatch[1]) + Number(inkMatch[2]) + Number(inkMatch[3])) / 3 > 128 : declaredDark;
  let base: [number, number, number] = layers.at(-1)?.[3] === 1 ? layers.pop()!.slice(0, 3) as [number, number, number] : inkLight ? [24, 24, 27] : [255, 255, 255];
  for (const [r, g, b, a] of layers.reverse()) base = [r * a + base[0] * (1 - a), g * a + base[1] * (1 - a), b * a + base[2] * (1 - a)];
  return `rgb(${base.map(Math.round).join(", ")})`;
}

/**
 * The theme's ink and surface as real colours, read from the drawing's frame, so colours can be fitted to them. Before they are read (and if
 * they cannot be), the CSS variables themselves are used: greys then snap to ink or surface, and colours are kept as drawn.
 */
function useInk(frame: RefObject<HTMLElement | null>) {
  const [look, setLook] = useState({ ink: "var(--text-primary)", surface: "var(--surface-1)" });
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element || typeof getComputedStyle === "undefined") return;
    const read = () => {
      const ink = getComputedStyle(element).color;
      if (!ink) return;
      const surface = effectiveSurface(element, ink);
      setLook(now => (now.ink === ink && now.surface === surface ? now : { ink, surface }));
    };
    read();
    // Appearance changes (mode, accent, background) are applied to the document's attributes and inline variables.
    const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(read);
    observer?.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode", "data-surface-polarity"] });
    observer?.observe(document.body, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode", "data-surface-polarity"] });
    return () => observer?.disconnect();
  }, [frame]);
  return look;
}

/** The drawing at one size: its frame widened, once measured, to take in anything drawn past the viewBox. */
function Drawing({ svg, look, label, maxWidth, maxHeight }: { svg: SvgNode; look: Look; label: string; maxWidth: number | string; maxHeight?: number | string }) {
  const authored = svgFrame(svg);
  const [frame, setFrame] = useState<Frame>(authored);
  const group = useRef<SVGGElement>(null);
  const drawn = useMemo(() => svg.children.map((child, index) => draw(child, index, look)), [svg, look]);
  const root = props(svg.attrs, look, "g", false, FRAME);
  const measure = useCallback(() => {
    const element = group.current;
    if (!element || typeof element.getBBox !== "function") return;
    let box: DOMRect | SVGRect;
    try { box = element.getBBox(); } catch { return; }
    if (!(box.width > 0) || !(box.height > 0)) return;
    const margin = Math.max(authored.width, authored.height) * 0.02;
    const x0 = Math.min(authored.x, box.x - margin), y0 = Math.min(authored.y, box.y - margin);
    const x1 = Math.max(authored.x + authored.width, box.x + box.width + margin), y1 = Math.max(authored.y + authored.height, box.y + box.height + margin);
    // Only grow, and only by a bounded amount: a stray far-off shape must not shrink the drawing to nothing.
    const next = { x: x0, y: y0, width: Math.min(x1 - x0, authored.width * 1.6), height: Math.min(y1 - y0, authored.height * 1.6) };
    setFrame(now => (Math.abs(now.x - next.x) + Math.abs(now.y - next.y) + Math.abs(now.width - next.width) + Math.abs(now.height - next.height) < 0.5 ? now : next));
  }, [authored.x, authored.y, authored.width, authored.height]);
  useLayoutEffect(() => { measure(); }, [measure, drawn]);
  const aspect = Math.min(4, Math.max(0.3, frame.width / frame.height));
  return <div className={styles.drawing} style={{ maxWidth, maxHeight, aspectRatio: String(aspect) }}>
    <svg viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`} preserveAspectRatio={svg.attrs.preserveAspectRatio ?? "xMidYMid meet"} role="img" aria-label={label}>
      <g ref={group} fontFamily="inherit" {...root} style={{ fill: look.ink, ...(root.style as Record<string, string> | undefined) }}>{drawn}</g>
    </svg>
  </div>;
}

export function SvgBlock({ svg }: { svg: SvgNode }) {
  const id = useId();
  const frameRef = useRef<HTMLDivElement>(null);
  const ink = useInk(frameRef);
  const [expanded, setExpanded] = useState(false);
  const authored = svgFrame(svg);
  const aspect = Math.min(4, Math.max(0.3, authored.width / authored.height));
  const look = useMemo(() => ({ ...ink, prefix: `d${id.replace(/[^a-zA-Z0-9_-]/g, "")}` }), [ink, id]);
  // The large view is a second drawing in the same page, so its ids get their own prefix.
  const bigLook = useMemo(() => ({ ...look, prefix: `${look.prefix}x` }), [look]);
  const said = words(svg).filter(Boolean).slice(0, 12).join(", ");
  const label = said ? `Diagram: ${said}` : "Diagram";
  return <figure className={styles.block} style={{ margin: 0 }}>
    <div className={styles.blockHeader}>
      <span className={styles.kind}><Shapes size={13} aria-hidden="true" />Diagram</span>
      <span className={styles.spacer} />
      <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Expand the diagram" title="Expand" onClick={() => setExpanded(true)}><Maximize2 size={15} /></button>
    </div>
    <div ref={frameRef} className={styles.drawingFrame}>
      <Drawing svg={svg} look={look} label={label} maxWidth={Math.min(720, 460 * aspect)} />
    </div>
    {expanded && <RichDialog title="Diagram" onClose={() => setExpanded(false)}>
      <div className={styles.drawingFrame} style={{ alignItems: "center" }}>
        <Drawing svg={svg} look={bigLook} label={label} maxWidth={`min(100%, calc((88vh - 80px) * ${aspect}))`} />
      </div>
    </RichDialog>}
  </figure>;
}
