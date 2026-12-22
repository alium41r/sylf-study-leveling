/** The map's island outlines, traced from the same shapes the islands are generated from. */
import type { IslandId } from "../contracts";
import { coast } from "../gen/dawnreach-layout";
import { blob, rectShape, union, type Falloff } from "../gen/terrain";

// The home, library and market shapes repeat the numbers in their generators; a test holds the two together.
export const ISLAND_SHAPES: Record<IslandId, { x: number; z: number; inside: Falloff }> = {
  dawnreach: { x: 0, z: 0, inside: coast },
  home: { x: -82, z: 0, inside: union(blob(-84, 0, 17.5, 15.5, 1.7, 41), blob(-73, 2, 8, 8, 1, 42), rectShape(-72, -3.5, -60, 3.5)) },
  library: { x: -36, z: 84, inside: union(blob(-36, 84, 28, 28, 1.8, 61), rectShape(-25.5, 53, -18.5, 62), blob(-34, 57, 4.5, 4.5, 0.4, 62)) },
  market: { x: 28, z: 66, inside: union(blob(28, 66, 15.5, 15.5, 1.5, 71), rectShape(18.5, 49, 25.5, 58), blob(36, 52, 4.5, 4.5, 0.4, 72)) },
};

/** The furthest point inside the shape in each direction from the island's middle, as [x, z]. */
export function outline(id: IslandId, steps = 72): [number, number][] {
  const { x, z, inside } = ISLAND_SHAPES[id];
  return Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let r = 50;
    while (r > 0 && inside(x + cos * r, z + sin * r) <= 0) r -= 0.5;
    return [x + cos * r, z + sin * r];
  });
}

const paths: Partial<Record<IslandId, string>> = {};
export function outlinePath(id: IslandId): string {
  return (paths[id] ??= `M${outline(id).map(([x, z]) => `${x.toFixed(1)} ${z.toFixed(1)}`).join("L")}Z`);
}
