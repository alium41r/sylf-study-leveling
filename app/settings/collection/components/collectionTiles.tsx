"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import type { LucideIcon } from "lucide-react";
import { Check, Lock } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import styles from "./collection.module.css";

/** One thing in the gallery: everything the tile and its sheet need, derived from data the page already loads. */
export interface Tile {
  key: string;
  name: string;
  art: TileArt;
  rarity?: string;
  active?: boolean;
  locked?: boolean;
  quantity?: number;
  /** Short chips for the sheet (type, size, level). */
  chips: string[];
  detail?: string;
  /** Wide (16:10) tile for backdrops. */
  wide?: boolean;
  /** Where the sheet's action goes (hidden while Sylf World is off for World pages). */
  link?: { href: string; label: string };
}
export type TileArt =
  | { kind: "image"; src: string }
  | { kind: "icon"; icon: LucideIcon }
  | { kind: "text"; text: string; className?: string }
  | { kind: "frame"; className: string }
  | { kind: "wave"; seed: string };

const RARITIES = ["common", "rare", "epic", "legendary", "mythic"] as const;
export function rarityOf(value?: string) {
  const lower = (value || "").toLowerCase();
  return RARITIES.find((rarity) => rarity === lower) ?? "common";
}
const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
export const rarityLabel = (value?: string) => (value ? label(value) : "");

function waveBars(seed: string) {
  let hash = 7;
  for (let index = 0; index < seed.length; index++) hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  return Array.from({ length: 11 }, () => {
    hash = (hash * 1103515245 + 12345) >>> 0;
    return 6 + (hash % 28);
  });
}

export function Art({ art, name }: { art: TileArt; name: string }) {
  if (art.kind === "image")
    return <Image className={styles.artImage} src={art.src} alt="" fill sizes="(min-width: 640px) 200px, 50vw" loading="lazy" unoptimized />;
  if (art.kind === "icon") {
    const Icon = art.icon;
    return <Icon className={styles.artIcon} aria-hidden="true" />;
  }
  if (art.kind === "text") return <span className={`${styles.artText} ${art.className ?? ""}`}>{art.text}</span>;
  if (art.kind === "frame")
    return (
      <span className={styles.artFrameWrap} aria-hidden="true">
        <span className={`${styles.artFrame} ${art.className}`} title={name} />
      </span>
    );
  const bars = waveBars(art.seed);
  return (
    <svg className={styles.artWave} viewBox="0 0 66 40" aria-hidden="true" focusable="false">
      {bars.map((height, index) => (
        <rect key={index} x={index * 6 + 1} y={20 - height / 2} width="4" height={height} rx="2" />
      ))}
    </svg>
  );
}

function tileLabel(tile: Tile) {
  return [
    tile.name,
    tile.rarity ? rarityLabel(tile.rarity) : "",
    tile.active ? "equipped" : "",
    tile.locked ? "locked" : "",
    tile.quantity && tile.quantity > 1 ? `quantity ${tile.quantity}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

export function TileButton({ tile, onOpen, mini = false }: { tile: Tile; onOpen: (tile: Tile) => void; mini?: boolean }) {
  return (
    <button
      type="button"
      className={`${styles.tile} ${mini ? styles.tileMini : ""}`}
      data-rarity={tile.rarity ? rarityOf(tile.rarity) : undefined}
      data-locked={tile.locked ? "" : undefined}
      data-wide={tile.wide ? "" : undefined}
      aria-label={tileLabel(tile)}
      onClick={() => onOpen(tile)}
    >
      <span className={styles.tileArt}>
        <Art art={tile.art} name={tile.name} />
        {tile.active && (
          <span className={styles.tick} aria-hidden="true">
            <Check size={12} strokeWidth={3} />
          </span>
        )}
        {tile.locked && (
          <span className={styles.lock} aria-hidden="true">
            <Lock size={14} />
          </span>
        )}
        {tile.quantity !== undefined && tile.quantity > 1 && <span className={styles.qty}>×{tile.quantity}</span>}
      </span>
      <span className={styles.tileName} aria-hidden="true">
        {tile.name}
      </span>
    </button>
  );
}

export function TileGrid({ tiles, onOpen, wide = false, after }: { tiles: Tile[]; onOpen: (tile: Tile) => void; wide?: boolean; after?: ReactNode }): ReactNode {
  return (
    <div className={`${styles.gallery} ${wide ? styles.galleryWide : ""}`}>
      {tiles.map((tile) => (
        <TileButton key={tile.key} tile={tile} onOpen={onOpen} />
      ))}
      {after}
    </div>
  );
}

/** Shelf + tiles placeholder; offers a retry only once the wait is real. */
export function CollectionSkeleton({ slow, onRetry }: { slow: boolean; onRetry: () => void }) {
  return (
    <div className={styles.skel} aria-busy="true">
      <div className={styles.skelShelf} aria-hidden="true">
        {[1, 2, 3, 4].map((key) => (
          <div key={key} className={`sylf-shimmer ${styles.skelCat}`} />
        ))}
      </div>
      <div className={`${styles.gallery} ${styles.galleryWide}`} aria-hidden="true">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((key) => (
          <div key={key} className={`sylf-shimmer ${styles.skelTile}`} />
        ))}
      </div>
      {slow && (
        <div className={styles.skelRetry}>
          <Button onClick={onRetry}>Try again</Button>
        </div>
      )}
    </div>
  );
}
