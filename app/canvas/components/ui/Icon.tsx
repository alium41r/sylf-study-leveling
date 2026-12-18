import { memo, type CSSProperties } from "react";
import { glyphs, type GlyphName } from "./glyphs";

// Theme variables, so the cap and join follow the Aloft icon style; React types these as keyword unions only.
const ICON_STROKE_STYLE = { strokeLinecap: "var(--aloft-icon-cap, butt)", strokeLinejoin: "var(--aloft-icon-join, miter)" } as unknown as CSSProperties;

export interface IconProps {
  name: GlyphName;
  size?: number;
  /** Lights the mark in the accent mote. */
  active?: boolean;
  /** Overrides currentColor for the line. */
  tone?: string;
  /** Accessible name; the icon is decorative (aria-hidden) without it. */
  title?: string;
  className?: string;
}

export const Icon = memo(function Icon({ name, size = 20, active, tone, title, className }: IconProps) {
  const glyph = glyphs[name] as { d: string; mark?: readonly [number, number] };
  const color = tone ?? "currentColor";
  const fill = active ? "var(--aloft-accent-mote, currentColor)" : color;
  const mark = glyph.mark;
  const side = name === "more" ? 2.4 : 2.3;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      style={tone ? { color: tone } : undefined}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {glyph.d ? (
        <path
          d={glyph.d}
          stroke={color}
          strokeWidth="var(--aloft-icon-stroke, 1.5)"
          style={ICON_STROKE_STYLE}
        />
      ) : null}
      {name === "more"
        ? [4, 10, 16].map((x) => <MarkSquare key={x} x={x} y={10} side={side} fill={fill} />)
        : mark
          ? <MarkSquare x={mark[0]} y={mark[1]} side={side} fill={fill} />
          : null}
    </svg>
  );
});

function MarkSquare({ x, y, side, fill }: { x: number; y: number; side: number; fill: string }) {
  return (
    <rect
      x={x - side / 2}
      y={y - side / 2}
      width={side}
      height={side}
      fill={fill}
      style={{
        // Round marks (marker radius above 1px) become discs; square ones stay square, as in native.
        rx: `clamp(0px, calc((var(--aloft-marker-radius, 0px) - 1px) * 100), ${side / 2}px)`,
        transformOrigin: `${x}px ${y}px`,
        transform: "rotate(var(--aloft-marker-rotate, 0deg))",
      } as CSSProperties}
    />
  );
}
