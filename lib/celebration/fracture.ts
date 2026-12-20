import { seeded } from "./motion";

/** A pane of glass breaking outward from one point. The cracks drawn first are exactly the edges the shards separate along later. */

export interface Point { x: number; y: number }

export interface Shard {
  /** Corners in pixels, in order. They may lie outside the pane. */
  points: Point[];
  center: Point;
  /** 0 at the impact, 1 at the far corner. */
  distance: number;
  /** 0 is the ring nearest the impact. */
  ring: number;
  /** The part of the pane the shard can cover. */
  bounds: { left: number; top: number; right: number; bottom: number };
}

export interface Crack {
  points: Point[];
  /** Where the crack starts and ends as a share of the way out, so it can be drawn growing from the impact. */
  from: number;
  to: number;
  /** Rays run outward from the impact; webs join one ray to the next. */
  kind: "ray" | "web";
}

export interface Fracture { impact: Point; shards: Shard[]; cracks: Crack[] }

const RINGS = [0.11, 0.3, 0.62];

export function fracture(width: number, height: number, impact: Point, rays: number, seed: number): Fracture {
  const random = seeded(seed);
  const reach = Math.max(
    Math.hypot(impact.x, impact.y),
    Math.hypot(width - impact.x, impact.y),
    Math.hypot(impact.x, height - impact.y),
    Math.hypot(width - impact.x, height - impact.y),
  );
  // The outermost ring has to clear the corners even on the straight line between two rays.
  const outer = (reach * 1.06) / Math.cos((Math.PI / rays) * 1.7);

  const angles = Array.from({ length: rays }, (_, i) => ((i + (random() - 0.5) * 0.6) / rays) * Math.PI * 2);
  const at = (angle: number, radius: number): Point => ({ x: impact.x + Math.cos(angle) * radius, y: impact.y + Math.sin(angle) * radius });
  /** nodes[ray][ring]: ring 0 is the impact itself, the last ring is past the corners. */
  const nodes = angles.map((angle) => [
    impact,
    ...RINGS.map((ring) => at(angle + (random() - 0.5) * 0.16, reach * ring * (0.78 + random() * 0.44))),
    at(angle, outer),
  ]);
  const last = RINGS.length + 1;

  const shards: Shard[] = [];
  const cracks: Crack[] = [];
  for (let ray = 0; ray < rays; ray += 1) {
    const next = (ray + 1) % rays;
    for (let ring = 0; ring < last; ring += 1) {
      const points = ring === 0 ? [impact, nodes[ray][1], nodes[next][1]] : [nodes[ray][ring], nodes[ray][ring + 1], nodes[next][ring + 1], nodes[next][ring]];
      const xs = points.map((point) => point.x);
      const ys = points.map((point) => point.y);
      const bounds = {
        left: Math.max(0, Math.min(...xs)),
        top: Math.max(0, Math.min(...ys)),
        right: Math.min(width, Math.max(...xs)),
        bottom: Math.min(height, Math.max(...ys)),
      };
      if (bounds.right - bounds.left < 1 || bounds.bottom - bounds.top < 1) continue;
      const center = { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 };
      shards.push({ points, center, ring, bounds, distance: Math.min(1, Math.hypot(center.x - impact.x, center.y - impact.y) / reach) });
    }
    cracks.push({ points: nodes[ray], from: 0, to: 1, kind: "ray" });
    RINGS.forEach((radius, index) => cracks.push({ points: [nodes[ray][index + 1], nodes[next][index + 1]], from: radius, to: radius + 0.12, kind: "web" }));
  }
  return { impact, shards, cracks };
}
