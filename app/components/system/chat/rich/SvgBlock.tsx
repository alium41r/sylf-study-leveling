"use client";

// A drawing Sylvie made, built from the sanitized tree only (`sanitizeSvg`), never from her text: no markup she wrote reaches the browser's
// parser, and only allowlisted elements and checked attribute values become React SVG elements. Ids are prefixed per drawing so two drawings
// on a page never borrow each other's markers or gradients. Greys she drew for white paper take the theme's ink and surface (`themePaint`),
// so a diagram reads in dark mode and with custom colours; real colours are kept.
import { createElement, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Shapes } from "lucide-react";
import { svgFrame, themePaint, type SvgChild, type SvgNode } from "@/lib/ai/sylvie/rich/svg-sanitize";
import styles from "./Rich.module.css";

const PAINTS = new Set(["fill", "stroke", "stop-color"]);
/** Attributes of the root that belong to the frame, not to what is drawn in it. */
const FRAME = new Set(["width", "height", "viewBox", "preserveAspectRatio", "x", "y", "id"]);
const camel = (name: string) => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

interface Look { ink: string; surface: string; prefix: string }

/** Checked attributes as React props. Paints go through `style`, where the theme's CSS variables resolve. */
function props(attrs: Record<string, string>, look: Look, skip?: Set<string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const style: Record<string, string> = {};
  for (const [name, raw] of Object.entries(attrs)) {
    if (skip?.has(name)) continue;
    let value = raw.replace(/url\(\s*#([\w-]+)\s*\)/g, (_, id: string) => `url(#${look.prefix}-${id})`);
    if (name === "id") value = `${look.prefix}-${raw}`;
    if (PAINTS.has(name)) style[camel(name)] = themePaint(value, look);
    else out[camel(name)] = value;
  }
  if (Object.keys(style).length) out.style = style;
  return out;
}

function draw(child: SvgChild, key: number, look: Look): ReactNode {
  if ("text" in child) return child.text;
  return createElement(child.tag, { key, ...props(child.attrs, look) }, ...child.children.map((item, index) => draw(item, index, look)));
}

/** The words written in a drawing, for its accessible label. */
function words(node: SvgNode, out: string[] = []): string[] {
  for (const child of node.children) { if ("text" in child) out.push(child.text.trim()); else words(child, out); }
  return out;
}

/**
 * The theme's ink and surface as real colours, read from the drawing's frame, so mid greys can be mixed between them. Before it is read (and
 * if it cannot be), the CSS variables themselves are used: greys then snap to ink or surface, which still reads.
 */
function useInk(frame: RefObject<HTMLElement | null>) {
  const [look, setLook] = useState({ ink: "var(--text-primary)", surface: "var(--surface-1)" });
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element || typeof getComputedStyle === "undefined") return;
    const read = () => {
      const style = getComputedStyle(element);
      const ink = style.color, surface = style.backgroundColor;
      if (ink && surface && !/rgba?\(0,\s*0,\s*0,\s*0\)/.test(surface)) setLook(now => (now.ink === ink && now.surface === surface ? now : { ink, surface }));
    };
    read();
    // Appearance changes (mode, accent, background) are applied to the document's attributes and inline variables.
    const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(read);
    observer?.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    observer?.observe(document.body, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    return () => observer?.disconnect();
  }, [frame]);
  return look;
}

export function SvgBlock({ svg }: { svg: SvgNode }) {
  const id = useId();
  const frameRef = useRef<HTMLDivElement>(null);
  const ink = useInk(frameRef);
  const frame = svgFrame(svg);
  const aspect = Math.min(4, Math.max(0.3, frame.width / frame.height));
  const look = useMemo(() => ({ ...ink, prefix: `d${id.replace(/[^a-zA-Z0-9_-]/g, "")}` }), [ink, id]);
  const drawn = useMemo(() => svg.children.map((child, index) => draw(child, index, look)), [svg, look]);
  const said = words(svg).filter(Boolean).slice(0, 12).join(", ");
  const root = props(svg.attrs, look, FRAME);
  return <figure className={styles.block} style={{ margin: 0 }}>
    <div className={styles.blockHeader}><span className={styles.kind}><Shapes size={13} aria-hidden="true" />Diagram</span></div>
    <div ref={frameRef} className={styles.drawing} style={{ maxWidth: Math.min(680, 440 * aspect), aspectRatio: String(aspect), color: "var(--text-primary)", background: "var(--surface-1)" }}>
      <svg viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`} preserveAspectRatio={svg.attrs.preserveAspectRatio ?? "xMidYMid meet"} role="img" aria-label={said ? `Diagram: ${said}` : "Diagram"}>
        <g fontFamily="inherit" {...root} style={{ fill: look.ink, ...(root.style as Record<string, string> | undefined) }}>{drawn}</g>
      </svg>
    </div>
  </figure>;
}
