/** Planting, furniture and the things a person can read or sit on. */
import { B } from "../blocks";
import type { Interactable, PropKind, PropPlacement, Rot, VoxelGrid } from "../contracts";
import { indexOf } from "../voxel/grid";
import { hash2 } from "../voxel/noise";
import { ECHOES } from "./echoes";
import { PLAZA_RADIUS, type Point } from "./dawnreach-layout";
import { groundAt } from "./dawnreach-structures";
import { FAR_LAMP, STORY_BOOK, STORY_LAMP, STORY_SYLVIE } from "./story-spots";
import { surfaceAt } from "./terrain";

type Spot = readonly [kind: PropKind, x: number, z: number, rot?: Rot];

/** Placed by hand: trees where the plan has them, then furniture along the routes. */
const SPOTS: readonly Spot[] = [
  ["golden-tree", 1, -23],
  ["cherry-large", -21.5, -28],
  ["cherry-small", -25, -21.5, 1],
  ["cherry-large", -31.5, -10.5, 1],
  ["cherry-small", -7.5, -9.5, 2],
  ["cherry-large", 30.5, 6.5, 2],
  ["cherry-small", -9.5, -29.5, 3],
  ["tree-round", 11.5, 19],
  ["tree-round", -12, 18.5, 1],
  ["tree-tall", -28.5, 16, 2],
  ["tree-round", 27.75, -19.5, 2],
  ["tree-tall", 27, 14.5, 3],

  ["torii", 1, -17.5],
  ["boulder", -29.5, -17.5],
  ["boulder", 25.5, -27.5, 1],
  ["mossy-rock", -32, -4.5],
  ["mossy-rock", -22, -19, 1],
  ["mossy-rock", 30, -6],
  ["mossy-rock", 12.5, -7.5, 1],
  ["mossy-rock", -5.5, -12.5, 2],
  ["mossy-rock", 31, 10, 3],
  ["mossy-rock", -5, 28, 2],

  // Rocks on the ledges break the sanctuary's face.
  ["mossy-rock", -3, -13.5], ["mossy-rock", 5, -13, 1], ["boulder", 8.5, -16.5, 2], ["mossy-rock", -8.5, -18, 3],

  ["bench", 2, 29.5],
  ["bench", 16.5, -5, 2],
  ["bench", -3.5, -28.5],

  ["lantern-post", -18, -4.5],
  ["lantern-post", -34.5, 2.5],
  ["lantern-post", 17, -0.5, 2],
  ["lantern-post", 34.5, -3.5, 2],
  ["lantern-post", -2.5, 15.5],
  ["lantern-post", 2.5, 27, 2],
  ["lantern-post", -24.5, 24],
  ["lantern-post", 24.5, 23, 2],
  ["lantern-post", -16.5, -10],
  ["lantern-post", -2.75, -11],

  ["signpost", -10.5, 2.5],
  ["signpost", 10.5, 3],
  ["signpost", 2.75, 11],

  // A calm corner of fence in each clearing, and rails where paths pass near a drop.
  ["fence", -20, -10], ["fence", -18, -10], ["fence", -16.5, -8.5, 1],
  ["fence", -31, 6.5], ["fence", -31, 8.5, 1], ["fence", -30, 9.5],
  ["fence", 26, 9.5], ["fence", 28, 9.5],
  ["fence", -3, 31], ["fence", -1, 31], ["fence", 1, 31],
  ["fence", -24.75, 23, 1], ["fence", -24.5, 26, 1],
  ["fence", 24.75, 22, 1], ["fence", 24.5, 25, 1],
];

/** Where each of the island's echo stones stands. */
const ECHO_SPOTS: Record<string, Point> = { "echo-1": [-31, -6], "echo-2": [3, -30], "echo-3": [-3.5, 29], "echo-4": [26.5, -21.5] };

type Mix = "meadow" | "hedge" | "bloom" | "stony";
const MIXES: Record<Mix, readonly PropKind[]> = {
  meadow: ["grass-tuft", "grass-tuft", "flowers", "grass-tuft"],
  hedge: ["bush", "grass-tuft", "bush-flower", "grass-tuft", "flowers"],
  bloom: ["flowers", "flowers", "grass-tuft", "bush-flower"],
  stony: ["grass-tuft", "bush", "grass-tuft"],
};

/** Clusters of small plants. The lawns between them stay open. */
const CLUSTERS: readonly (readonly [number, number, Mix])[] = [
  [-15, -28, "hedge"], [-19, -22, "meadow"], [-27, -19, "bloom"], [-8, -20, "meadow"], [-24, -32, "meadow"],
  [-11, -13, "hedge"], [-7, -13, "bloom"], [-23, -12.5, "hedge"], [-33.5, -5, "meadow"], [-30, 3.5, "bloom"],
  [-27, 11, "meadow"], [-19, 6, "bloom"], [-26.5, 19, "hedge"], [-15, 20, "meadow"], [-6, 20, "bloom"],
  [-4.5, 26, "meadow"], [5, 25.5, "hedge"], [6, 18, "meadow"], [15, 18.5, "bloom"], [26, 17, "meadow"],
  [30, 3, "bloom"], [20, 9, "meadow"], [32, -4.5, "stony"], [15, -5, "bloom"], [5.5, -10, "hedge"],
  [10, -11.5, "meadow"], [7, -16, "stony"], [9, -20, "bloom"], [-4, -20.5, "meadow"], [-3, -31, "stony"],
  [21, -29, "stony"], [25, -20, "meadow"], [-16, 3, "meadow"], [13, -31.5, "meadow"], [-32, -14, "stony"],
];

export function dressProps(grids: readonly VoxelGrid[]): PropPlacement[] {
  const terrain = grids[0];
  const props: PropPlacement[] = [];
  const add = (kind: PropKind, x: number, z: number, rot: Rot) => {
    props.push({ id: `dawn-${props.length + 1}`, kind, x, y: groundAt(grids, x, z), z, rot });
  };
  for (const [kind, x, z, rot = 0] of SPOTS) add(kind, x, z, rot);
  props[0].scale = 1.25;
  for (const [x, z] of Object.values(ECHO_SPOTS)) add("echo-stone", x, z, 0);
  // Both face east, to where Sylvie does not stand.
  add("story-lamp", STORY_LAMP.x, STORY_LAMP.z, 0);
  add("story-book", STORY_BOOK.x, STORY_BOOK.z, 0);
  const fixed = props.slice();

  /** Plants sit on open grass, away from edges, the plaza and everything placed by hand. */
  const grows = (x: number, z: number): boolean => {
    const top = surfaceAt(terrain, x, z);
    if (top === null || Math.hypot(x, z) < PLAZA_RADIUS + 0.9) return false;
    for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]] as const) if (surfaceAt(terrain, x + dx, z + dz) !== top) return false;
    const ix = Math.floor((x - terrain.origin.x) / terrain.cell);
    const iz = Math.floor((z - terrain.origin.z) / terrain.cell);
    const block = terrain.data[indexOf(terrain, ix, Math.round((top - terrain.origin.y) / terrain.cell) - 1, iz)];
    if (block !== B.grass && block !== B.grassLight) return false;
    if (groundAt(grids, x, z) !== top) return false;
    if ([STORY_LAMP, STORY_BOOK, STORY_SYLVIE].some((p) => Math.hypot(p.x - x, p.z - z) < 1.6)) return false;
    return fixed.every((p) => Math.hypot(p.x - x, p.z - z) > 1.4);
  };

  CLUSTERS.forEach(([cx, cz, mix], n) => {
    const kinds = MIXES[mix];
    let placed = 0;
    const taken: Point[] = [];
    for (let i = 0; placed < 5 && i < 40; i++) {
      const angle = hash2(n, i, 31) * Math.PI * 2;
      const reach = Math.sqrt(hash2(n, i, 32)) * 2.2;
      const x = Math.round((cx + Math.cos(angle) * reach) * 4) / 4;
      const z = Math.round((cz + Math.sin(angle) * reach) * 4) / 4;
      if (!grows(x, z) || taken.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.8)) continue;
      taken.push([x, z]);
      add(kinds[placed % kinds.length], x, z, Math.floor(hash2(n, i, 33) * 4) as Rot);
      placed++;
    }
  });
  add("lily", 16, -11.5, 0);
  props[props.length - 1].y = -0.25;
  add("lily", 26, -12, 1);
  props[props.length - 1].y = -0.25;
  return props;
}

export function interactables(grids: readonly VoxelGrid[]): Interactable[] {
  const list: Interactable[] = [];
  const add = (id: string, kind: Interactable["kind"], x: number, z: number, radius: number, prompt: string, title?: string, text?: string) => {
    list.push({ id, kind, x, y: groundAt(grids, x, z), z, radius, prompt, ...(title ? { title, text } : {}) });
  };
  for (const echo of ECHOES) {
    const spot = ECHO_SPOTS[echo.id];
    if (spot) add(echo.id, "echo", spot[0], spot[1], 1.8, "Read the echo stone", echo.title, echo.text);
  }
  add("dawn-sign-west", "sign", -10.5, 2.5, 1.8, "Read the sign", "West", "Over the bridge is your island.");
  add("dawn-sign-east", "sign", 10.5, 3, 1.8, "Read the sign", "East", "The east dock waits for a friend. The market stairs are south east.");
  add("dawn-sign-south", "sign", 2.75, 11, 1.8, "Read the sign", "South", "The viewpoint is straight on. Stairs on the left lead to the market, on the right to the library.");
  const waiting = "An island for a friend will anchor here one day.";
  add("dawn-dock-north", "dock", -14, -37.5, 2.2, "Read the gate sign", "North dock", waiting);
  add("dawn-dock-east", "dock", 41.5, -1, 2.2, "Read the gate sign", "East dock", waiting);
  add("story-book", "book", STORY_BOOK.x, STORY_BOOK.z, 1.4, "Look at the book");
  list.push({ id: "far-lamp", kind: "lamp", ...FAR_LAMP, radius: 2, prompt: "Look at the lamp" });
  add("dawn-shrine", "shrine", 13, -22, 2.5, "Look at the shrine", "The small shrine", "Someone sweeps the step here. There is no rule about what to leave, and nothing to ask for.");
  add("dawn-bench-south", "bench", 2, 29.5, 1.6, "Sit for a while");
  add("dawn-bench-pool", "bench", 16.5, -5, 1.6, "Sit by the water");
  add("dawn-bench-tree", "bench", -3.5, -28.5, 1.6, "Sit under the tree");
  return list;
}
