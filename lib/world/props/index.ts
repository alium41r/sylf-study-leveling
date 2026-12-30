/** Every prop's definition and model. Models are shared and cached, so treat a returned grid as read only. */
import type { PropDef, PropKind, VoxelGrid } from "../contracts";
import { barrel, bed, bench, bookshelf, chair, crate, desk, fence, lanternPost, planter, pots, rug, signpost } from "./furniture";
import { armchair, bookCart, bookcaseLow, bookcaseTall, bookcaseTallB, bookcaseTallC, carrel, floorCushion, floorLamp, globe, sofa, stool, tableLong, tableLow, tableRound, tableSmall } from "./library";
import { arrivalAnchor, echoStone, fountain, pillar, stall, torii, well } from "./landmarks";
import { keeperLamp, lockerChest, petBed, storyBook, storyLamp } from "./story";
import { boulder, bush, bushFlower, flowers, grassTuft, lily, mossyRock } from "./plants";
import { cherryLarge, cherrySmall, goldenTree, treeRound, treeTall } from "./trees";

type Entry = Omit<PropDef, "kind"> & { model: () => VoxelGrid };

const LAMP = 0xffc65e;
const GLASS = 0x9ed5cf;
const box = (hx: number, h: number, hz = hx) => ({ hx, h, hz });
const nature = (label: string, model: () => VoxelGrid, cost: Entry["cost"], solid: Entry["solid"] = null, sways = true): Entry =>
  ({ label, group: "nature", model, cost, solid, ...(sways ? { sways } : {}) });
const furniture = (label: string, model: () => VoxelGrid, cost: Entry["cost"], solid: Entry["solid"], extra: Partial<Entry> = {}): Entry =>
  ({ label, group: "furniture", model, cost, solid, ...extra });
const world = (label: string, model: () => VoxelGrid, cost: Entry["cost"], solid: Entry["solid"], extra: Partial<Entry> = {}): Entry =>
  ({ label, group: "world", model, cost, solid, ...extra });

const ENTRIES: Record<PropKind, Entry> = {
  "golden-tree": nature("Golden tree", goldenTree, null, box(1.4, 6)),
  "cherry-large": nature("Large cherry tree", cherryLarge, { earth: 20, timber: 8 }, box(0.5, 3)),
  "cherry-small": nature("Small cherry tree", cherrySmall, { earth: 10, timber: 4 }, box(0.25, 2.5)),
  "tree-round": nature("Round tree", treeRound, { earth: 10, timber: 4 }, box(0.25, 2.5)),
  "tree-tall": nature("Tall tree", treeTall, { earth: 12, timber: 5 }, box(0.25, 2.5)),
  bush: nature("Bush", bush, { earth: 3 }),
  "bush-flower": nature("Flowering bush", bushFlower, { earth: 4 }),
  flowers: nature("Flowers", flowers, { earth: 1 }),
  "grass-tuft": nature("Grass tuft", grassTuft, { earth: 1 }),
  "mossy-rock": nature("Mossy rock", mossyRock, { stone: 3 }, box(0.75, 0.75, 0.6), false),
  boulder: nature("Boulder", boulder, { stone: 10 }, box(1.25, 1.5, 1), false),
  lily: nature("Lily pads", lily, { earth: 1 }, null, false),
  bench: furniture("Bench", bench, { timber: 6 }, box(0.95, 0.5, 0.45)),
  "lantern-post": furniture("Lantern post", lanternPost, { timber: 4, lumen: 1 }, box(0.2, 2.8), { light: { y: 2, color: LAMP, radius: 7 } }),
  fence: furniture("Fence", fence, { timber: 3 }, box(1, 1.1, 0.12)),
  planter: furniture("Planter", planter, { stone: 3, earth: 2 }, box(0.7, 0.5, 0.32)),
  pots: furniture("Flower pots", pots, { earth: 3, stone: 1 }, box(0.6, 0.45, 0.55)),
  crate: furniture("Crate", crate, { timber: 3 }, box(0.45, 0.95)),
  barrel: furniture("Barrel", barrel, { timber: 3 }, box(0.4, 0.95)),
  signpost: furniture("Signpost", signpost, { timber: 3 }, box(0.15, 2.2)),
  pillar: furniture("Stone pillar", pillar, { stone: 8 }, box(0.55, 2.3)),
  fountain: furniture("Fountain", fountain, { stone: 26 }, box(1.3, 0.6)),
  stall: furniture("Market stall", stall, null, box(1.4, 1, 0.9)),
  desk: furniture("Study desk", desk, { timber: 6, lumen: 1 }, box(0.7, 0.85, 0.35), { light: { y: 1.4, color: LAMP, radius: 3 } }),
  bookshelf: furniture("Bookshelf", bookshelf, { timber: 10 }, box(0.85, 2.3, 0.22)),
  chair: furniture("Chair", chair, { timber: 2 }, box(0.32, 0.5)),
  bed: furniture("Bed", bed, { timber: 8, earth: 2 }, box(0.7, 0.55, 1.05)),
  rug: furniture("Rug", rug, { timber: 2 }, null),
  armchair: furniture("Armchair", armchair, { timber: 3, earth: 1 }, box(0.5, 0.45, 0.43)),
  sofa: furniture("Sofa", sofa, { timber: 5, earth: 2 }, box(0.95, 0.45, 0.43)),
  stool: furniture("Stool", stool, { timber: 1 }, box(0.17, 0.44)),
  "floor-cushion": furniture("Floor cushion", floorCushion, { timber: 1 }, null),
  carrel: furniture("Study carrel", carrel, { timber: 7, lumen: 1 }, box(0.6, 1.3, 0.36)),
  "table-small": furniture("Table for two", tableSmall, { timber: 3 }, box(0.47, 0.72, 0.35)),
  "table-round": furniture("Round table", tableRound, { timber: 5 }, box(0.65, 0.72)),
  "table-long": furniture("Long table", tableLong, { timber: 14, lumen: 2 }, box(1.83, 0.72, 0.6), { light: { y: 1.1, color: LAMP, radius: 3.5 } }),
  "table-low": furniture("Low table", tableLow, { timber: 3 }, box(0.6, 0.36, 0.47)),
  "bookcase-tall": furniture("Tall bookcase", bookcaseTall, { timber: 16 }, box(0.75, 3.4, 0.24)),
  // Only the world's authors use the other two arrangements, so Build Mode lists one tall case.
  "bookcase-tall-b": furniture("Tall bookcase", bookcaseTallB, null, box(0.75, 3.4, 0.24)),
  "bookcase-tall-c": furniture("Tall bookcase", bookcaseTallC, null, box(0.75, 3.4, 0.24)),
  "bookcase-low": furniture("Low bookcase", bookcaseLow, { timber: 8 }, box(0.75, 1.1, 0.36)),
  "floor-lamp": furniture("Floor lamp", floorLamp, { timber: 2, lumen: 1 }, box(0.15, 1.7), { light: { y: 1.45, color: LAMP, radius: 4 } }),
  "book-cart": furniture("Book cart", bookCart, { timber: 5 }, box(0.48, 0.95, 0.23)),
  globe: furniture("Globe", globe, { timber: 2, stone: 1 }, box(0.25, 1)),
  "pet-bed": furniture("Pet bed", petBed, { timber: 3, earth: 2 }, null),
  "keeper-lamp": furniture("Keeper's lamp", keeperLamp, { timber: 4, lumen: 2 }, box(0.3, 1.18), { light: { y: 0.85, color: LAMP, radius: 5 } }),
  "story-lamp": world("The lamp under the tree", storyLamp, null, box(0.43, 1.9), { light: { y: 1.4, color: LAMP, radius: 6 } }),
  "story-book": world("The unwritten book", storyBook, null, box(0.37, 0.87, 0.31), { light: { y: 0.6, color: LAMP, radius: 2 } }),
  "locker-chest": world("Locker chest", lockerChest, null, box(0.5, 0.75, 0.33)),
  // One box would close the passage, so a torii has no solid part.
  torii: world("Torii gate", torii, { timber: 30, stone: 4 }, null),
  well: world("Well", well, { stone: 16, timber: 8, earth: 4 }, box(0.9, 0.85)),
  "echo-stone": world("Echo stone", echoStone, null, box(0.4, 1, 0.25), { light: { y: 0.65, color: GLASS, radius: 2 } }),
  "arrival-anchor": world("Arrival anchor", arrivalAnchor, null, null, { light: { y: 0.3, color: GLASS, radius: 2.5 } }),
};

const KINDS = Object.keys(ENTRIES) as PropKind[];

export const PROP_DEFS = Object.fromEntries(
  KINDS.map((kind) => {
    const { model, ...def } = ENTRIES[kind];
    void model;
    return [kind, { kind, ...def }];
  }),
) as Record<PropKind, PropDef>;

const cache = new Map<PropKind, VoxelGrid>();

export function propModel(kind: PropKind): VoxelGrid {
  let grid = cache.get(kind);
  if (!grid) {
    grid = ENTRIES[kind].model();
    cache.set(kind, grid);
  }
  return grid;
}
