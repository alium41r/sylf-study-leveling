"use client";

import { useMemo, type CSSProperties } from "react";
import { useOptionalAloft } from "@/app/components/aloft/AloftProvider";
import { compileTheme, THEME_PRESETS } from "@/lib/aloft";
import { MARKET_THEMES } from "@/lib/aloft/market-themes";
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

/** A theme, as a small Sylf screen dressed in it: its own colours for the mode in use, its own lettering and corners. */
export function ThemeArt({ sku }: { sku: string }) {
  if (sku === "unlock:skybreak") return <SkybreakArt />;
  return <ThemeScreen sku={sku} />;
}

function ThemeScreen({ sku }: { sku: string }) {
  const mode = useOptionalAloft()?.mode ?? (typeof document !== "undefined" && document.documentElement.dataset.mode === "dark" ? "dark" : "light");
  const axes = MARKET_THEMES.find((theme) => theme.sku === sku)?.axes ?? (sku === "unlock:liquid" ? THEME_PRESETS.liquid.axes : sku === "unlock:arcane" ? THEME_PRESETS.arcane.axes : null);
  const theme = useMemo(() => (axes ? compileTheme(axes, { mode }) : null), [axes, mode]);
  if (!theme) return null;
  return (
    <span className={styles.themeArt} style={theme.vars as CSSProperties} data-glass={theme.glass ? "" : undefined} aria-hidden="true">
      <span className={styles.themeSide}>
        <i data-on="" />
        <i />
        <i />
        <i />
      </span>
      <span className={styles.themeCard}>
        <b>Focus</b>
        <span className={styles.themeClock}>25:00</span>
        <span className={styles.themeButton}>Start</span>
      </span>
    </span>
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
