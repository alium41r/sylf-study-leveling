"use client";

// Shared pieces for the Messages and Groups hubs: the pixel crest that gives
// every group a unique emblem, conversation avatars and compact timestamps.

import React, { memo } from "react";
import { TargetPixelCompanion } from "@/app/components/companion/TargetPixelCompanion";
import type { SelectedPixelCompanion } from "@/lib/pixel-companion-contract";
import styles from "./Comms.module.css";

export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * A 5×5 mirrored pixel crest derived from a seed (the group's name or id), so
 * a group without an uploaded image still has a recognisable emblem. Colours
 * are accent tokens, so crests follow the member's appearance.
 */
export const PixelCrest = memo(function PixelCrest({ seed, size = 64 }: { seed: string; size?: number }) {
  const hash = hashString(seed || "sylf");
  const cells: Array<{ x: number; y: number; tone: number }> = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      const bit = (hash >> (y * 3 + x)) & 1;
      if (!bit) continue;
      const tone = (hash >> (15 + ((y + x) % 8))) & 1;
      cells.push({ x, y, tone });
      if (x < 2) cells.push({ x: 4 - x, y, tone });
    }
  }
  const hue = ["var(--accent-primary)", "var(--accent-primary-light)"];
  return (
    <svg width={size} height={size} viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden="true" style={{ display: "block" }}>
      <rect width="7" height="7" style={{ fill: "color-mix(in oklab, var(--accent-primary-dark) 72%, #000)" }} />
      {cells.map((c, i) => (
        <rect key={i} x={c.x + 1} y={c.y + 1} width="1" height="1" style={{ fill: hue[c.tone] }} />
      ))}
    </svg>
  );
});

export function initialOf(value: string | null | undefined): string {
  return (value || "S").trim().charAt(0).toUpperCase() || "S";
}

/** Square avatar: uploaded image, else pixel companion, else initial. */
export function CommsAvatar({
  avatarUrl,
  companion,
  name,
  online,
  size = 52,
}: {
  avatarUrl?: string | null;
  companion?: SelectedPixelCompanion;
  name: string;
  online?: boolean;
  size?: number;
}) {
  return (
    <span className={styles.avatar} style={{ width: size, height: size }}>
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" />
      ) : companion && !companion.unavailable && (companion.config || companion.creation) ? (
        <TargetPixelCompanion companion={companion} size={size - 4} label={`${name} companion`} />
      ) : (
        <span className={styles.avatarInitial}>{initialOf(name)}</span>
      )}
      {online && <span className={styles.presence} aria-label="Online" />}
    </span>
  );
}

/** "now", "5m", "3h", "Mon", "12 Mar" */
export function shortStamp(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diff = Math.max(0, nowMs - t);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "now";
  if (min < 60) return `${min}m`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}h`;
  const date = new Date(t);
  if (hours < 24 * 6) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** A small pixel speech bubble used by the empty states. */
export function PixelBubble() {
  // 7 columns × 6 rows; 1 = outline, 2 = fill, 3 = dots
  const px = [
    0, 1, 1, 1, 1, 1, 0,
    1, 2, 2, 2, 2, 2, 1,
    1, 2, 3, 2, 3, 2, 1,
    1, 2, 2, 2, 2, 2, 1,
    0, 1, 1, 2, 1, 1, 0,
    0, 0, 0, 1, 0, 0, 0,
  ];
  const color = (v: number) =>
    v === 1 ? "var(--accent-primary)" : v === 2 ? "var(--accent-primary-dim)" : v === 3 ? "var(--accent-text-light)" : "transparent";
  return (
    <div className={styles.emptyArt} aria-hidden="true">
      {px.map((v, i) => (
        <span key={i} style={{ background: color(v) }} />
      ))}
    </div>
  );
}
