/* eslint-disable @next/next/no-img-element -- Pre-baked static WebP voxel plates (1.4–48 KB) bypass /_next/image re-encoding to preserve crisp voxel edges and instant decode. */
import type { CSSProperties } from "react";
import {
  VOXEL_ISLAND_ANCHORS,
  VOXEL_ISLAND_SIZE,
} from "./voxelIslandAnchors.generated";
import styles from "./StudyIsland.module.css";

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

const PIXEL_STARS: readonly (readonly [x: number, y: number, size: number, slow?: boolean])[] = [
  [10, 14, 3],
  [21, 8, 2, true],
  [34, 18, 2],
  [58, 7, 3, true],
  [79, 11, 2],
  [90, 22, 3, true],
  [14, 72, 2, true],
  [86, 76, 2],
  [72, 86, 3, true],
  [28, 84, 2],
];

const BLOSSOM_PETALS: readonly {
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
  pale?: boolean;
  desktopOnly?: boolean;
}[] = [
  { left: "26%", top: "24%", size: 5, delay: "0s", duration: "11s" },
  { left: "34%", top: "19%", size: 4, delay: "-3.6s", duration: "13s", pale: true },
  { left: "41%", top: "28%", size: 5, delay: "-7.2s", duration: "12s" },
  { left: "22%", top: "36%", size: 4, delay: "-5.1s", duration: "14s", pale: true, desktopOnly: true },
  { left: "46%", top: "21%", size: 4, delay: "-9.4s", duration: "15s", desktopOnly: true },
];

/**
 * Baked Sylf World voxel island layers:
 * - Dimmed twilight plate as base
 * - Lit golden-lantern plate overlaid with GPU opacity crossfade
 * - Exact projected warm lantern glow spots (no CSS filter blur)
 */
export function IslandScenery() {
  return (
    <div
      className={styles.islandPlates}
      aria-hidden="true"
      data-island-scenery="true"
    >
      <img
        src="/auth/voxel-island-dim.webp"
        alt=""
        width={VOXEL_ISLAND_SIZE.width}
        height={VOXEL_ISLAND_SIZE.height}
        decoding="async"
        draggable={false}
        className={styles.islandPlateDim}
      />
      <img
        src="/auth/voxel-island-lit.webp"
        alt=""
        width={VOXEL_ISLAND_SIZE.width}
        height={VOXEL_ISLAND_SIZE.height}
        decoding="async"
        fetchPriority="high"
        draggable={false}
        className={styles.islandPlateLit}
      />
      <span
        className={`${styles.lanternGlow} ${styles.lanternGlowMain}`}
        style={
          {
            left: pct(VOXEL_ISLAND_ANCHORS.lanternMain.x),
            top: pct(VOXEL_ISLAND_ANCHORS.lanternMain.y),
          } as CSSProperties
        }
      />
      <span
        className={`${styles.lanternGlow} ${styles.lanternGlowSmall}`}
        style={
          {
            left: pct(VOXEL_ISLAND_ANCHORS.lanternBack.x),
            top: pct(VOXEL_ISLAND_ANCHORS.lanternBack.y),
          } as CSSProperties
        }
      />
      <span
        className={`${styles.lanternGlow} ${styles.lanternGlowSmall}`}
        style={
          {
            left: pct(VOXEL_ISLAND_ANCHORS.shrineLamp.x),
            top: pct(VOXEL_ISLAND_ANCHORS.shrineLamp.y),
          } as CSSProperties
        }
      />
    </div>
  );
}

/** Crisp pixel starlight and chunky Sylf World voxel clouds + companion mini-islets. */
export function VoxelAtmosphere() {
  return (
    <div className={styles.atmosphere} aria-hidden="true">
      <div className={styles.pixelSky}>
        {PIXEL_STARS.map(([x, y, size, slow]) => (
          <i
            key={`${x}-${y}`}
            className={slow ? styles.pixelStarSlow : styles.pixelStar}
            style={{
              left: `${x}%`,
              top: `${y}%`,
              width: `${size}px`,
              height: `${size}px`,
            }}
          />
        ))}
      </div>

      <img
        src="/auth/voxel-cloud-a.webp"
        alt=""
        width={300}
        height={150}
        decoding="async"
        draggable={false}
        className={styles.cloudBack}
      />
      <img
        src="/auth/voxel-cloud-b.webp"
        alt=""
        width={220}
        height={110}
        decoding="async"
        draggable={false}
        className={styles.cloudRight}
      />

      <img
        src="/auth/voxel-islet-left.webp"
        alt=""
        width={180}
        height={196}
        decoding="async"
        draggable={false}
        className={styles.isletLeft}
      />
      <img
        src="/auth/voxel-islet-right.webp"
        alt=""
        width={156}
        height={168}
        decoding="async"
        draggable={false}
        className={styles.isletRight}
      />
    </div>
  );
}

/** Square voxel cherry-blossom petals drifting calmly from the sakura canopy. */
export function VoxelPetals() {
  return (
    <div className={styles.petals} aria-hidden="true">
      {BLOSSOM_PETALS.map((petal, index) => (
        <i
          key={index}
          className={`${styles.petal} ${petal.pale ? styles.petalPale : ""} ${petal.desktopOnly ? styles.petalDesktopOnly : ""}`}
          style={
            {
              left: petal.left,
              top: petal.top,
              width: `${petal.size}px`,
              height: `${petal.size}px`,
              animationDelay: petal.delay,
              animationDuration: petal.duration,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
