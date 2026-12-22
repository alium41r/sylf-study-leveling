import { beforeAll, describe, expect, it } from "vitest";
import { B } from "@/lib/world/blocks";
import type { IslandBuild } from "@/lib/world/contracts";
import { buildDawnreach } from "@/lib/world/gen/dawnreach";
import { buildHome } from "@/lib/world/gen/home";
import { buildLibrary } from "@/lib/world/gen/library";
import { buildMarket } from "@/lib/world/gen/market";
import { surfaceAt } from "@/lib/world/gen/terrain";
import { drawMap, MAP_METRES, redrawMap, type IslandPicture } from "@/lib/world/ui/topdown";
import { fillBox } from "@/lib/world/voxel/grid";

const BUILDS = { dawnreach: buildDawnreach, home: buildHome, library: buildLibrary, market: buildMarket };

/** The picture's colour at a place in the world, or null where it is clear. */
function at(picture: IslandPicture, x: number, z: number): [number, number, number] | null {
  const px = Math.floor((x - picture.x) / picture.metres), pz = Math.floor((z - picture.z) / picture.metres);
  if (px < 0 || pz < 0 || px >= picture.width || pz >= picture.height) return null;
  const o = (px + picture.width * pz) * 4;
  return picture.rgba[o + 3] ? [picture.rgba[o], picture.rgba[o + 1], picture.rgba[o + 2]] : null;
}

/** The mean colour of a small square, so grain and seams do not decide a test. */
function around(picture: IslandPicture, x: number, z: number, reach = 0.75): [number, number, number] {
  const sum = [0, 0, 0];
  let n = 0;
  for (let dx = -reach; dx <= reach; dx += MAP_METRES)
    for (let dz = -reach; dz <= reach; dz += MAP_METRES) {
      const c = at(picture, x + dx, z + dz);
      if (!c) continue;
      c.forEach((v, i) => (sum[i] += v));
      n++;
    }
  return [sum[0] / n, sum[1] / n, sum[2] / n];
}

describe("the map seen from above", () => {
  let dawn: IslandBuild;
  let picture: IslandPicture;
  beforeAll(() => {
    dawn = buildDawnreach();
    picture = drawMap(dawn);
  }, 60_000);

  it.each(Object.keys(BUILDS) as (keyof typeof BUILDS)[])("%s is opaque over its ground", (id) => {
    const build = BUILDS[id]();
    const drawn = drawMap(build);
    let ground = 0, covered = 0;
    for (let x = drawn.x + 0.125; x < drawn.x + drawn.width * MAP_METRES; x += 0.5)
      for (let z = drawn.z + 0.125; z < drawn.z + drawn.height * MAP_METRES; z += 0.5)
        if (surfaceAt(build.grids[0], x, z) !== null) {
          ground++;
          if (at(drawn, x, z)) covered++;
        }
    expect(ground).toBeGreaterThan(500);
    expect(covered).toBe(ground);
    expect(drawn.rgba.length).toBe(drawn.width * drawn.height * 4);
  }, 60_000);

  it("leaves only sky outside what is built", () => {
    // Every clear or painted pixel answers to something: a grid column, a prop or water.
    const solid = drawMap({ ...dawn, props: [], water: [] });
    let loose = 0;
    for (let x = solid.x + 0.125; x < solid.x + solid.width * MAP_METRES; x += MAP_METRES)
      for (let z = solid.z + 0.125; z < solid.z + solid.height * MAP_METRES; z += MAP_METRES)
        if (!!at(solid, x, z) !== dawn.grids.some((grid) => surfaceAt(grid, x, z) !== null)) loose++;
    expect(loose).toBe(0);
    expect(at(picture, -35, -33)).toBeNull();
  }, 60_000);

  it("shows known places in their own colours", () => {
    // The plaza's sandstone: warm and pale, red above green above blue.
    const [r, g, b] = around(picture, 0, -4.5);
    expect(r).toBeGreaterThan(140);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    // The pool: blue above red.
    const water = around(picture, 20, -10);
    expect(water[2]).toBeGreaterThan(water[0] + 30);
    // The golden tree's crown.
    const tree = dawn.props.find((prop) => prop.kind === "golden-tree")!;
    const crown = around(picture, tree.x + 2, tree.z + 1, 2);
    expect(crown[0]).toBeGreaterThan(160);
    expect(crown[1]).toBeGreaterThan(crown[2] + 40);
    // The shrine's roof: much of what is seen over it is teal tile, green and blue above red. The ridges are orange.
    const shrine = dawn.grids.find((grid) => grid.id === "dawnreach-shrine")!;
    let teal = 0, seen = 0;
    for (let x = 0; x < shrine.nx * shrine.cell; x += MAP_METRES)
      for (let z = 0; z < shrine.nz * shrine.cell; z += MAP_METRES) {
        if (surfaceAt(shrine, shrine.origin.x + x, shrine.origin.z + z) === null) continue;
        const c = at(picture, shrine.origin.x + x, shrine.origin.z + z)!;
        seen++;
        if (c[1] > c[0] + 8 && c[2] > c[0] + 8) teal++;
      }
    expect(teal / seen).toBeGreaterThan(0.35);
  });
  it("names the places and keeps echo stones off the picture", () => {
    expect(picture.places.map((place) => place.kind)).toEqual(expect.arrayContaining(["tree", "shrine", "dock", "echo"]));
    const stone = dawn.props.find((prop) => prop.kind === "echo-stone")!;
    const without = drawMap({ ...dawn, props: dawn.props.filter((prop) => prop !== stone) });
    expect(without.rgba).toEqual(picture.rgba);
  });

  it("names the library and its garden once each, and no single desk", () => {
    const labels = drawMap(buildLibrary()).places.filter((place) => place.kind !== "echo").map((place) => place.label);
    expect(labels.sort()).toEqual(["Library", "Reading garden"]);
  }, 60_000);

  it("redraws a box to the same picture as drawing everything", () => {
    const build = buildHome();
    const grid = build.grids[0];
    const before = drawMap(build);
    // A tower near the middle, and a tree that is moved.
    const x = Math.floor((-84 - grid.origin.x) / grid.cell), z = Math.floor((0 - grid.origin.z) / grid.cell), y = Math.floor((0 - grid.origin.y) / grid.cell);
    fillBox(grid, x, y, z, x + 11, y + 15, z + 7, B.tile);
    const tower = { x0: -84, z0: 0, x1: -81, z1: 2 };
    const redrawn = redrawMap(before, build, tower);
    expect(redrawn.version).toBe(before.version + 1);
    expect(redrawn.rgba).toBe(before.rgba);
    expect(redrawn.rgba).toEqual(drawMap(build).rgba);

    // Past the edge it draws the whole island again.
    fillBox(grid, 1, y - 4, 1, 4, y, 4, B.grass);
    const grown = redrawMap(redrawn, build, { x0: grid.origin.x + 0.25, z0: grid.origin.z + 0.25, x1: grid.origin.x + 1.25, z1: grid.origin.z + 1.25 });
    expect(grown.x).toBeLessThan(redrawn.x);
    expect(grown.rgba).toEqual(drawMap(build).rgba);
  }, 60_000);

  it("is quick enough to draw when the map opens", () => {
    drawMap(dawn);
    const started = performance.now();
    drawMap(dawn);
    const took = performance.now() - started;
    console.log(`drawMap(dawnreach) ${took.toFixed(1)} ms, ${picture.width} x ${picture.height}`);
    expect(took).toBeLessThan(400);
  });
});
