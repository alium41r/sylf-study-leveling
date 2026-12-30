/** Dawnreach, the hub: a plaza under a golden tree, with a way to everywhere else. */
import type { IslandBuild, WaterBody } from "../contracts";
import { FALL, POOL_WATER, SPILL, type Point } from "./dawnreach-layout";
import { dressProps, interactables } from "./dawnreach-dressing";
import { buildBridges, buildPlaza, buildStairs } from "./dawnreach-structures";
import { buildTerrain } from "./dawnreach-terrain";
import { placeModel, shrine } from "./buildings";
import { farIslet } from "./far-islet";
import { FAR_WIND } from "./story-spots";

const WATER: readonly WaterBody[] = [
  { id: "dawn-pool", kind: "pool", x0: 12.5, z0: -16.5, x1: SPILL.x, z1: -7, y: POOL_WATER, bottom: -1.5 },
  { id: "dawn-spring", kind: "stream", x0: FALL.x0, z0: FALL.spring, x1: FALL.x1, z1: FALL.lip, y: FALL.upper, bottom: FALL.upper - 0.25, flow: { x: 0, z: 1 } },
  { id: "dawn-fall-upper", kind: "fall", x0: FALL.x0, z0: FALL.lip, x1: FALL.x1, z1: FALL.lip + 0.4, y: FALL.upper, bottom: FALL.lower },
  { id: "dawn-ledge", kind: "stream", x0: FALL.x0 - 0.5, z0: FALL.lip, x1: FALL.x1 + 0.5, z1: FALL.drop, y: FALL.lower, bottom: FALL.lower - 0.25, flow: { x: 0, z: 1 } },
  { id: "dawn-fall-lower", kind: "fall", x0: FALL.x0, z0: FALL.drop, x1: FALL.x1, z1: FALL.drop + 0.4, y: FALL.lower, bottom: POOL_WATER },
  { id: "dawn-spill", kind: "fall", x0: SPILL.x, z0: SPILL.z0, x1: SPILL.x + 0.6, z1: SPILL.z1, y: POOL_WATER, bottom: -24 },
];

/** Routes from the arrival point, each walkable without a jump. Every one starts where the person arrives. */
const START: Point = [0, 4];
const WEST: readonly Point[] = [START, [-7.5, 0], [-15, -1.5], [-21, 0]];
const SOUTH: readonly Point[] = [START, [0, 14]];
const SANCTUARY: readonly Point[] = [START, [1, -8], [1, -13], [1, -18], [5, -19.5]];
const POOLSIDE: readonly Point[] = [START, [9, 0], [14, -5]];
export const WAYPOINTS: Record<string, readonly Point[]> = {
  westDock: [...WEST, [-30, 0], [-37, 0], [-59, 0]],
  northDock: [...WEST.slice(0, 3), [-14, -8], [-14, -17], [-14, -24], [-13, -28], [-14, -33], [-14, -37.5]],
  eastDock: [START, [7.5, 1], [15, 1], [25, 0], [31, -1], [37, -1], [41.5, -1]],
  southWest: [...SOUTH, [-7, 10], [-15, 10], [-20.5, 15], [-22, 21], [-22, 28.5]],
  southEast: [...SOUTH, [8, 10], [15.5, 10.5], [20.5, 15], [22, 21], [22, 27.5]],
  viewpoint: [...SOUTH, [0.5, 21], [0, 28]],
  sanctuary: [...SANCTUARY, [10, -21], [13, -22]],
  poolEdge: [...POOLSIDE, [16, -7.5], [16, -9.5], [14, -5]],
  "echo-1": [...WEST, [-30, -4], [-31, -5]],
  "echo-2": [...SANCTUARY, [7.5, -23], [8, -28], [4.5, -30]],
  "echo-3": [...SOUTH, [0.5, 21], [-1, 28], [-2.5, 29]],
  "echo-4": [...POOLSIDE, [23, -6], [26.2, -6.5], [26.2, -15], [26.2, -18.5], [26.5, -20.5]],
};

export function buildDawnreach(): IslandBuild {
  const terrain = buildTerrain();
  const plaza = buildPlaza(terrain);
  const house = placeModel("dawnreach-shrine", shrine(), 16, 5, -29.5, 0);
  const grids = [terrain, plaza, buildStairs(), ...buildBridges(), house, farIslet()];
  return {
    id: "dawnreach",
    grids,
    props: dressProps(grids),
    water: WATER.map((body) => ({ ...body })),
    columns: [{ id: "far-wind", x: FAR_WIND.x, z: FAR_WIND.z, radius: FAR_WIND.radius, bottom: FAR_WIND.y, top: FAR_WIND.top, to: "dawnreach" }],
    interactables: interactables(grids),
    arrival: { x: START[0], y: 0, z: START[1], yaw: 0 },
  };
}
