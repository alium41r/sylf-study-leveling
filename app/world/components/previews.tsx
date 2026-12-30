"use client";

import { BLOCKS } from "@/lib/world/blocks";
import { BLOCK_SETS } from "@/lib/world/market/catalog";
import styles from "../story.module.css";

/*
 * Pictures of the goods that are not clothes or things made of blocks. Their colours are their own: a theme is shown in
 * the colours it brings, not the colours in use.
 */

const hex = (color: number) => `#${color.toString(16).padStart(6, "0")}`;
/** A colour, lighter or darker. */
const shade = (color: number, by: number) => hex([16, 8, 0].reduce((out, bit) => out | (Math.min(255, Math.round(((color >> bit) & 255) * by)) << bit), 0));

/** The blocks of a set, stacked as little cubes. */
export function BlockSetArt({ sku }: { sku: string }) {
  const colours = (BLOCK_SETS[sku] ?? []).map((key) => BLOCKS.find((block) => block?.key === key)?.color ?? 0x888888);
  const spots = [[22, 40], [58, 40], [40, 30], [40, 8]] as const;
  // The last block is the one on top; a set of three leaves the back place empty.
  const places = colours.length > 3 ? [spots[2], spots[0], spots[1], spots[3]] : [spots[0], spots[1], spots[3]];
  return (
    <svg viewBox="0 0 100 82" width="100%" height="100%" aria-hidden="true">
      {colours.map((color, i) => {
        const [x, y] = places[i];
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path d="M0 8 L18 0 L36 8 L18 16 Z" fill={shade(color, 1.18)} />
            <path d="M0 8 L18 16 V36 L0 28 Z" fill={hex(color)} />
            <path d="M36 8 L18 16 V36 L36 28 Z" fill={shade(color, 0.76)} />
          </g>
        );
      })}
    </svg>
  );
}

interface Palette { page: string; card: string; ink: string; soft: string; accent: string; edge: string; radius: number }
const PALETTES: Record<string, Palette> = {
  "theme:lantern-night": { page: "#0f1630", card: "#1b2547", ink: "#f3e9d2", soft: "#7c86ab", accent: "#f0b45a", edge: "#2c3862", radius: 6 },
  "theme:golden-tree": { page: "#e9cf94", card: "#fff3d6", ink: "#4a3020", soft: "#a98a5c", accent: "#b07c1f", edge: "#c9a869", radius: 4 },
  "theme:moon-garden": { page: "#d9d0ee", card: "#fbf8ff", ink: "#3b3160", soft: "#9d93bd", accent: "#d77fa8", edge: "#c3b6e2", radius: 8 },
  "unlock:liquid": { page: "url(#glass)", card: "rgba(255,255,255,0.42)", ink: "#132542", soft: "rgba(19,37,66,0.45)", accent: "#ffffff", edge: "rgba(255,255,255,0.85)", radius: 11 },
  "unlock:arcane": { page: "#15101f", card: "#241a36", ink: "#eadfbd", soft: "#7d6f94", accent: "#c9a227", edge: "#c9a227", radius: 2 },
};

/** A theme, as a small Sylf screen in its colours. */
export function ThemeArt({ sku }: { sku: string }) {
  if (sku === "unlock:skybreak") return <SkybreakArt />;
  const p = PALETTES[sku];
  if (!p) return null;
  return (
    <svg viewBox="0 0 100 70" width="100%" height="100%" aria-hidden="true">
      <defs>
        <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8fc0dd" />
          <stop offset="1" stopColor="#c7a6e2" />
        </linearGradient>
      </defs>
      <rect width="100" height="70" rx={p.radius} fill={p.page} />
      <rect x="6" y="7" width="20" height="56" rx={p.radius / 2} fill={p.card} />
      {[13, 21, 29, 37].map((y, i) => <rect key={y} x="10" y={y} width="12" height="3" rx="1" fill={i ? p.soft : p.accent} />)}
      <rect x="31" y="7" width="63" height="56" rx={p.radius / 2} fill={p.card} stroke={p.edge} strokeWidth="0.8" />
      <rect x="37" y="13" width="24" height="4" rx="1" fill={p.ink} />
      <circle cx="49" cy="39" r="13" fill="none" stroke={p.soft} strokeWidth="3" opacity="0.5" />
      <path d="M49 26 a13 13 0 1 1 -12.4 17" fill="none" stroke={p.accent} strokeWidth="3" strokeLinecap="round" />
      <rect x="44" y="37.5" width="10" height="3" rx="1" fill={p.ink} />
      {[29, 37, 45].map((y) => <rect key={y} x="69" y={y} width="19" height="3" rx="1" fill={p.soft} />)}
      <rect x="69" y="52" width="19" height="6" rx={p.radius / 2} fill={p.accent} />
    </svg>
  );
}

/** A new rank breaking the sky open. */
function SkybreakArt() {
  return (
    <svg viewBox="0 0 100 70" width="100%" height="100%" aria-hidden="true" className={styles.skybreak}>
      <rect width="100" height="70" rx="6" fill="#171d3f" />
      <g stroke="#f6d98a" strokeLinecap="round" strokeWidth="1.6">
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i * Math.PI) / 6;
          return <line key={i} x1={50 + Math.cos(a) * 15} y1={35 + Math.sin(a) * 15} x2={50 + Math.cos(a) * (i % 2 ? 26 : 32)} y2={35 + Math.sin(a) * (i % 2 ? 26 : 32)} />;
        })}
      </g>
      <path d="M50 22 L62 35 L50 48 L38 35 Z" fill="#fff2c9" />
      <path d="M50 28 L56 35 L50 42 L44 35 Z" fill="#c98a2b" />
    </svg>
  );
}

/** Things seen working, in the detail beside the list. */
const falling = (sku: "petals" | "stars") => (
  <svg viewBox="0 0 100 60" width="100%" height="100%" aria-hidden="true" className={styles.falling}>
    <rect width="100" height="60" rx="6" fill="#1d2a52" />
    {Array.from({ length: 14 }, (_, i) => {
      const x = 8 + ((i * 37) % 84);
      const y = 6 + ((i * 23) % 40);
      return (
        <g key={i} style={{ animationDelay: `${-(i * 230)}ms` }}>
          {sku === "petals"
            ? <ellipse cx={x} cy={y} rx="3" ry="1.8" transform={`rotate(${i * 41} ${x} ${y})`} fill={i % 3 ? "#f2b4c6" : "#fbdbe4"} />
            : <path d={`M${x} ${y - 3} L${x + 1} ${y - 1} L${x + 3} ${y} L${x + 1} ${y + 1} L${x} ${y + 3} L${x - 1} ${y + 1} L${x - 3} ${y} L${x - 1} ${y - 1} Z`} fill={i % 3 ? "#ffe08a" : "#ffffff"} />}
        </g>
      );
    })}
  </svg>
);

/** Half built by hand, half built by the mirror. */
const mirror = (
  <svg viewBox="0 0 100 60" width="100%" height="100%" aria-hidden="true">
    <rect width="100" height="60" rx="6" fill="#cfe3ee" />
    {[[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [2, 2]].map(([x, y], i) => (
      <g key={i}>
        <rect x={20 + x * 9} y={42 - y * 9} width="8.6" height="8.6" fill="#a9744a" />
        <rect className={styles.echoed} x={71.4 - x * 9} y={42 - y * 9} width="8.6" height="8.6" fill="#c08a5c" style={{ animationDelay: `${i * 220}ms` }} />
      </g>
    ))}
    <line x1="50" y1="6" x2="50" y2="54" stroke="#2f6d8c" strokeWidth="1.2" strokeDasharray="3 3" />
  </svg>
);

const roller = (
  <svg viewBox="0 0 100 60" width="100%" height="100%" aria-hidden="true">
    <rect width="100" height="60" rx="6" fill="#cfe3ee" />
    {Array.from({ length: 28 }, (_, i) => {
      const x = i % 7, y = Math.floor(i / 7);
      return (
        <g key={i}>
          <rect x={18 + x * 9} y={12 + y * 9} width="8.6" height="8.6" fill="#8d8a92" />
          <rect className={styles.echoed} x={18 + x * 9} y={12 + y * 9} width="8.6" height="8.6" fill="#c96f4a" style={{ animationDelay: `${x * 260}ms` }} />
        </g>
      );
    })}
  </svg>
);

/** By catalogue id. Anything not here shows its picture. */
export const PREVIEWS: Partial<Record<string, React.ReactNode>> = {
  "tool:mirror": mirror,
  "tool:roller": roller,
  "wear:trail-petals": falling("petals"),
  "wear:trail-stars": falling("stars"),
};
