import { memo } from "react";
import type { SpaceId } from "@/lib/spaces-navigation";

/*
 * Glyphs from Sylf Native's icon set (native/packages/design-system/src/icons.tsx), drawn on a 20-unit grid: a line
 * drawing plus one filled mark, the Marker in miniature, which lights in the accent when active.
 */
const GLYPHS = {
  /** The Spaces icon is one grid of four cells; the empty cell holds the mark of the current Space. */
  spacesHome: { d: "M11 3h6v6h-6ZM11 11h6v6h-6ZM3 11h6v6H3Z", mark: [6, 6] },
  spacesWorkspace: { d: "M3 3h6v6H3ZM11 11h6v6h-6ZM3 11h6v6H3Z", mark: [14, 6] },
  spacesWorld: { d: "M3 3h6v6H3ZM11 3h6v6h-6ZM3 11h6v6H3Z", mark: [14, 14] },
  home: { d: "M2.5 10L10 3.5l7.5 6.5M4.5 8.5v9h11v-9", mark: [10, 13] },
  workspace: { d: "M2.5 3.5h15v10h-15ZM7 16.5h6", mark: [13.5, 7.5] },
  world: { d: "M2.5 10.5h15M4.5 10.5l2.5 4h2l1 3 1-3h2l2.5-4", mark: [10, 5.5] },
  today: { d: "M2.5 14.5h15M5.5 14.5a4.5 4.5 0 0 1 9 0M4.5 17.5h11", mark: [10, 5] },
  settings: {
    d: "M15.5 10a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0ZM10 2v2.5M10 15.5V18M2 10h2.5M15.5 10H18M4.3 4.3l1.8 1.8M13.9 13.9l1.8 1.8M4.3 15.7l1.8-1.8M13.9 6.1l1.8-1.8",
    mark: [10, 10],
  },
} as const satisfies Record<string, { d: string; mark: readonly [number, number] }>;

export type SpaceGlyphName = keyof typeof GLYPHS;

export const SPACE_GLYPH: Record<SpaceId, SpaceGlyphName> = { home: "home", workspace: "workspace", world: "world" };
export const CORNER_GLYPH: Record<SpaceId, SpaceGlyphName> = { home: "spacesHome", workspace: "spacesWorkspace", world: "spacesWorld" };

export const SpaceGlyph = memo(function SpaceGlyph({
  name,
  size = 20,
  active = false,
  className,
}: {
  name: SpaceGlyphName;
  size?: number;
  /** Lights the mark in the accent. */
  active?: boolean;
  className?: string;
}) {
  const glyph = GLYPHS[name];
  const [x, y] = glyph.mark;
  const pixel = 2.4;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
      data-space-glyph={name}
    >
      <path d={glyph.d} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <rect
        x={x - pixel / 2}
        y={y - pixel / 2}
        width={pixel}
        height={pixel}
        rx={pixel / 2}
        fill={active ? "var(--accent-primary)" : "currentColor"}
      />
    </svg>
  );
});
