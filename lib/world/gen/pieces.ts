/** The build pieces: each one is a small box of 0.25 m cells made to the size asked for, so it can be stamped anywhere. */
import { B, PLACEABLE_BLOCKS } from "../blocks";
import type { BuildUi, PieceId, Rot } from "../contracts";
import { rotateCells, type CellBox } from "../voxel/stamp";

/** Sizes are in half metres, as the interface holds them. */
export interface PieceDef {
  label: string;
  defaultBlock: number;
  blocks: number[];
  size: BuildUi["size"];
  min: BuildUi["size"];
  max: BuildUi["size"];
}

const WALLS = [B.plaster, B.plank, B.timber, B.darkwood, B.stone, B.cobble, B.sandstone, B.brick, B.slate];
const MASONRY = [B.stone, B.cobble, B.sandstone, B.brick, B.slate];
const WOOD = [B.timber, B.darkwood, B.vermilion, B.plank];

const def = (label: string, blocks: number[], size: [number, number, number], min: [number, number, number], max: [number, number, number]): PieceDef => ({
  label,
  defaultBlock: blocks[0],
  blocks,
  size: { w: size[0], h: size[1], d: size[2] },
  min: { w: min[0], h: min[1], d: min[2] },
  max: { w: max[0], h: max[1], d: max[2] },
});

export const PIECES: Record<PieceId, PieceDef> = {
  block: def("Block", [B.stone, ...PLACEABLE_BLOCKS.map((b) => b.id).filter((id) => id !== B.stone)], [1, 1, 1], [1, 1, 1], [8, 8, 8]),
  wall: def("Wall", WALLS, [4, 6, 1], [1, 1, 1], [12, 8, 2]),
  window: def("Window wall", WALLS, [4, 6, 1], [3, 4, 1], [8, 8, 1]),
  door: def("Door wall", WALLS, [4, 6, 1], [4, 6, 1], [8, 8, 1]),
  floor: def("Floor", [B.plank, B.timber, B.darkwood, ...MASONRY], [4, 1, 4], [1, 1, 1], [12, 1, 12]),
  roof: def("Roof", [B.tile, B.tileDark, B.slate, B.plank, B.darkwood, B.vermilion], [4, 3, 6], [1, 3, 2], [12, 3, 16]),
  pillar: def("Pillar", [...WOOD, B.stone, B.sandstone], [1, 6, 1], [1, 1, 1], [2, 12, 2]),
  stairs: def("Stairs", [B.stone, B.cobble, B.sandstone, B.plank, B.timber, B.darkwood], [3, 2, 4], [1, 1, 2], [8, 6, 12]),
  fence: def("Fence", [...WOOD, B.stone], [4, 2, 1], [1, 2, 1], [12, 3, 1]),
  foundation: def("Foundation", MASONRY, [4, 1, 4], [1, 1, 1], [12, 4, 12]),
};

type Put = (x: number, y: number, z: number, block: number) => void;

function box(nx: number, ny: number, nz: number, paint: (x: number, y: number, z: number) => number): CellBox {
  const data = new Uint8Array(nx * ny * nz);
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) data[x + nx * (z + nz * y)] = paint(x, y, z);
  return { nx, ny, nz, data };
}

/** Plaster gets a timber frame: end posts, a sill, a top plate and a post every two metres. */
function wallAt(block: number, x: number, y: number, nx: number, ny: number): number {
  if (block !== B.plaster) return block;
  return y === 0 || y === ny - 1 || x === 0 || x === nx - 1 || (nx > 10 && x % 8 === 0) ? B.timber : block;
}

/** A wall with a framed hole. `inside` says what the hole holds in each layer of the thickness. */
function opening(block: number, nx: number, ny: number, nz: number, hole: { x0: number; x1: number; y0: number; y1: number }, inside: (x: number, y: number, z: number) => number): CellBox {
  return box(nx, ny, nz, (x, y, z) => {
    if (x >= hole.x0 && x <= hole.x1 && y >= hole.y0 && y <= hole.y1) return inside(x, y, z);
    if (x >= hole.x0 - 1 && x <= hole.x1 + 1 && y >= hole.y0 - 1 && y <= hole.y1 + 1) return B.darkwood;
    return wallAt(block, x, y, nx, ny);
  });
}

function roof(block: number, nx: number, nz: number): CellBox {
  const rise = (z: number) => Math.min(z, nz - 1 - z);
  const top = rise(Math.floor((nz - 1) / 2));
  const data = new Uint8Array(nx * (top + 3) * nz);
  const put: Put = (x, y, z, cell) => (data[x + nx * (z + nz * y)] = cell);
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const i = rise(z);
      const tile = i === 0 ? B.timber : block === B.tile && i % 2 === 0 ? B.tileDark : block;
      put(x, i, z, tile);
      put(x, i + 1, z, tile);
      // The ridge beam rests directly on the two courses at the peak, with no daylight under it.
      if (i === top) put(x, top + 2, z, B.timber);
    }
  return { nx, ny: top + 3, nz, data };
}

/** Builds a piece. `size` is in half metres; stairs run one half metre forward for each quarter metre they climb. */
export function pieceCells(piece: PieceId, block: number, size: BuildUi["size"], rot: Rot): CellBox {
  const { min, max } = PIECES[piece];
  const cells = (axis: "w" | "h" | "d") => Math.round(Math.max(min[axis], Math.min(max[axis], size[axis]))) * 2;
  const nx = cells("w");
  const ny = cells("h");
  const nz = cells("d");
  let made: CellBox;
  switch (piece) {
    case "wall":
      made = box(nx, ny, nz, (x, y) => wallAt(block, x, y, nx, ny));
      break;
    case "window": {
      const paper = Math.floor((nz - 1) / 2);
      const hole = { x0: 2, x1: nx - 3, y0: 3, y1: ny - 3 };
      made = opening(block, nx, ny, nz, hole, (x, y, z) => (z !== paper ? 0 : x === Math.floor(nx / 2) && nx > 6 ? B.darkwood : B.window));
      break;
    }
    case "door": {
      const width = Math.min(nx - 2, 6);
      const x0 = Math.floor((nx - width) / 2);
      made = opening(block, nx, ny, nz, { x0, x1: x0 + width - 1, y0: 0, y1: Math.min(ny - 2, 10) - 1 }, () => 0);
      break;
    }
    case "floor":
      made = box(nx, 1, nz, () => block);
      break;
    case "roof":
      made = roof(block, nx, nz);
      break;
    case "pillar":
      made = box(nx, ny, nx, (x, y, z) => {
        const end = y === 0 || y === ny - 1;
        if (!end && nx > 2 && (x === 0 || x === nx - 1 || z === 0 || z === nx - 1)) return 0;
        return y === 0 && WOOD.includes(block) ? B.stone : block;
      });
      break;
    case "stairs":
      made = box(nx, ny, ny * 2, (_x, y, z) => (y <= ny - 1 - Math.floor(z / 2) ? block : 0));
      break;
    case "fence":
      made = box(nx, ny, 1, (x, y) => (x % 4 === 0 || x === nx - 1 || y === ny - 1 || y === ny - 3 ? block : 0));
      break;
    case "foundation":
      made = box(nx, ny, nz, (x, y, z) => (block === B.stone && (Math.floor(x / 3) + Math.floor(z / 3) + y) % 3 === 0 ? B.cobble : block));
      break;
    default:
      made = box(nx, ny, nz, () => block);
  }
  const turned = rotateCells(made.nx, made.ny, made.nz, made.data, rot);
  return { nx: turned.nx, ny: made.ny, nz: turned.nz, data: turned.data };
}
