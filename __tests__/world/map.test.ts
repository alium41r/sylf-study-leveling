import { describe, expect, it } from "vitest";
import { buildDawnreach } from "@/lib/world/gen/dawnreach";
import { buildHome } from "@/lib/world/gen/home";
import { buildLibrary } from "@/lib/world/gen/library";
import { buildMarket } from "@/lib/world/gen/market";
import { surfaceAt } from "@/lib/world/gen/terrain";
import { ISLAND_SHAPES, outline, outlinePath } from "@/lib/world/ui/map";

const BUILDS = { dawnreach: buildDawnreach, home: buildHome, library: buildLibrary, market: buildMarket };

describe("the map's outlines", () => {
  it.each(Object.keys(BUILDS) as (keyof typeof BUILDS)[])("%s matches the ground that is generated", (id) => {
    const ground = BUILDS[id]().grids[0];
    const { x: cx, z: cz } = ISLAND_SHAPES[id];
    const edge = outline(id);
    const has = ([x, z]: [number, number]) => surfaceAt(ground, x, z) !== null;
    // Just inside the drawn coast there is ground; well outside it there is none. A few points may land on a notch.
    const toward = ([x, z]: [number, number], metres: number): [number, number] => {
      const length = Math.hypot(x - cx, z - cz);
      return [x + ((x - cx) / length) * metres, z + ((z - cz) / length) * metres];
    };
    expect(edge.filter((point) => has(toward(point, -2))).length / edge.length).toBeGreaterThan(0.9);
    expect(edge.filter((point) => !has(toward(point, 3))).length / edge.length).toBeGreaterThan(0.85);
    expect(outlinePath(id)).toMatch(/^M.+Z$/);
  }, 30_000);
});
