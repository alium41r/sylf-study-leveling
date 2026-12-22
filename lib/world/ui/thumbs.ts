/**
 * Small isometric pictures of voxel models for the library cards, as flat SVG paths. Visible faces fall on a triangle
 * lattice, so each triangle keeps only its nearest face, and triangles of one colour are joined into outlines.
 */
import { AIR, B, BLOCKS } from "../blocks";
import { createGrid, fillBox, setBlock } from "../voxel/grid";
import { hash3 } from "../voxel/noise";

export interface Cells { nx: number; ny: number; nz: number; data: Uint8Array }
export interface Thumbnail { viewBox: string; paths: { fill: string; d: string }[] }

const COS = 0.866;
const MAX_SIDE = 28;

/** Shrinks a big model, keeping the commonest solid block of each group so trunks and roofs survive. */
function sample(cells: Cells, max = MAX_SIDE): Cells {
  const k = Math.ceil(Math.max(cells.nx, cells.ny, cells.nz) / max);
  if (k <= 1) return cells;
  const nx = Math.ceil(cells.nx / k), ny = Math.ceil(cells.ny / k), nz = Math.ceil(cells.nz / k);
  const data = new Uint8Array(nx * ny * nz);
  const count = new Uint16Array(256);
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        count.fill(0);
        let best = AIR;
        let filled = 0;
        for (let j = y * k; j < Math.min(cells.ny, (y + 1) * k); j++)
          for (let l = z * k; l < Math.min(cells.nz, (z + 1) * k); l++)
            for (let i = x * k; i < Math.min(cells.nx, (x + 1) * k); i++) {
              const block = cells.data[i + cells.nx * (l + cells.nz * j)];
              if (block === AIR) continue;
              filled++;
              if (++count[block] > (best === AIR ? 0 : count[best])) best = block;
            }
        if (filled >= Math.max(1, (k * k) / 3)) data[x + nx * (z + nz * y)] = best;
      }
  return { nx, ny, nz, data };
}

function shade(color: number, factor: number): string {
  const channel = (shift: number) => Math.min(255, Math.round(((color >> shift) & 255) * factor));
  return `#${((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, "0")}`;
}

// A lattice triangle has one upright edge at column u from row v to v + 2, and its third corner one column to the side.
type Triangle = { u: number; v: number; side: 1 | -1; depth: number; fill: string };

export function thumbnail(source: Cells): Thumbnail {
  const { nx, ny, nz, data } = sample(source);
  const at = (x: number, y: number, z: number) => (x < nx && y < ny && z < nz ? data[x + nx * (z + nz * y)] : AIR);
  const nearest = new Map<string, Triangle>();
  const put = (u: number, v: number, side: 1 | -1, depth: number, fill: string) => {
    const key = `${u},${v},${side}`;
    const held = nearest.get(key);
    if (!held || held.depth < depth) nearest.set(key, { u, v, side, depth, fill });
  };
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        const id = at(x, y, z);
        const block = BLOCKS[id];
        if (!block) continue;
        const speckle = (block.grain ?? 0.35) >= 0.4 && hash3(x, y, z, 7) < 0.3 ? 0.93 : 1;
        const u = x - z;
        const v = x + z - 2 * y;
        const depth = x + y + z;
        if (at(x, y + 1, z) === AIR) {
          const fill = shade(block.color, 1.1 * speckle);
          put(u, v - 2, 1, depth + 0.3, fill);
          put(u, v - 2, -1, depth + 0.3, fill);
        }
        if (at(x + 1, y, z) === AIR) {
          const fill = shade(block.color, 0.66 * speckle);
          put(u + 1, v - 1, -1, depth + 0.2, fill);
          put(u, v, 1, depth + 0.2, fill);
        }
        if (at(x, y, z + 1) === AIR) {
          const fill = shade(block.color, 0.86 * speckle);
          put(u - 1, v - 1, 1, depth + 0.1, fill);
          put(u, v, -1, depth + 0.1, fill);
        }
      }

  // Edges shared by two triangles of one colour cancel, leaving each colour's outline.
  const edges = new Map<string, Set<string>>();
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const { u, v, side, fill } of nearest.values()) {
    const tip: [number, number] = [u + side, v + 1];
    const corners: [number, number][] = side === 1 ? [[u, v], tip, [u, v + 2]] : [[u, v], [u, v + 2], tip];
    let set = edges.get(fill);
    if (!set) edges.set(fill, (set = new Set()));
    for (let i = 0; i < 3; i++) {
      const a = corners[i].join(","), b = corners[(i + 1) % 3].join(",");
      if (!set.delete(`${b}|${a}`)) set.add(`${a}|${b}`);
    }
    minU = Math.min(minU, u, tip[0]);
    maxU = Math.max(maxU, u, tip[0]);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v + 2);
  }
  if (!nearest.size) return { viewBox: "0 0 1 1", paths: [] };

  const screen = (point: string) => {
    const [u, v] = point.split(",").map(Number);
    return `${+(u * COS).toFixed(2)} ${v / 2}`;
  };
  const paths = [...edges].map(([fill, set]) => {
    const next = new Map<string, string[]>();
    for (const edge of set) {
      const [a, b] = edge.split("|");
      const list = next.get(a);
      if (list) list.push(b);
      else next.set(a, [b]);
    }
    let d = "";
    for (const [start, list] of next) {
      while (list.length) {
        const loop = [start];
        let point = list.pop()!;
        while (point !== start) {
          loop.push(point);
          point = next.get(point)!.pop()!;
        }
        const corners = loop.filter((here, i) => {
          const [au, av] = loop[(i + loop.length - 1) % loop.length].split(",").map(Number);
          const [bu, bv] = here.split(",").map(Number);
          const [cu, cv] = loop[(i + 1) % loop.length].split(",").map(Number);
          return (bu - au) * (cv - bv) !== (bv - av) * (cu - bu);
        });
        d += `M${corners.map(screen).join("L")}Z`;
      }
    }
    return { fill, d };
  });

  const width = (maxU - minU) * COS, height = (maxV - minV) / 2;
  const side = Math.max(width, height * 1.08) * 1.06;
  const x = minU * COS - (side - width) / 2, y = minV / 2 - (side - height) / 2;
  return { viewBox: [x, y, side, side].map((n) => +n.toFixed(2)).join(" "), paths };
}

/* ── Pictures of the terrain tools ──────────────────────────────────────── */

/** A small floating tile of ground, shaped to show what a tool does. */
export function terrainModel(tool: string): Cells {
  const grid = createGrid(tool, 1, { x: 0, y: 0, z: 0 }, 9, 12, 9);
  const ground = (x0: number, z0: number, x1: number, z1: number, top: number) => {
    fillBox(grid, x0, 1, z0, x1, Math.max(1, top - 1), z1, B.soil);
    fillBox(grid, x0, top, z0, x1, top, z1, B.grass);
  };
  fillBox(grid, 2, 0, 2, 6, 0, 6, B.rock);
  ground(0, 0, 8, 8, 3);
  if (tool === "raise") {
    ground(1, 1, 5, 5, 5);
  } else if (tool === "lower") {
    fillBox(grid, 3, 2, 3, 8, 3, 8, AIR);
    fillBox(grid, 3, 1, 3, 8, 1, 8, B.grass);
  } else if (tool === "flatten") {
    ground(0, 0, 8, 8, 4);
    fillBox(grid, 2, 4, 2, 6, 4, 6, B.grassLight);
  } else if (tool === "terrace") {
    ground(0, 0, 8, 5, 5);
    ground(0, 0, 5, 2, 7);
  } else if (tool === "add") {
    ground(0, 0, 4, 4, 5);
    fillBox(grid, 5, 7, 5, 7, 7, 7, B.soil);
    fillBox(grid, 5, 8, 5, 7, 8, 7, B.grassLight);
  } else if (tool === "remove") {
    fillBox(grid, 4, 2, 4, 8, 3, 8, AIR);
  } else if (tool === "paint") {
    fillBox(grid, 0, 3, 4, 8, 3, 6, B.path);
    fillBox(grid, 5, 3, 0, 8, 3, 8, B.sand);
  } else {
    fillBox(grid, 0, 0, 0, 8, 11, 8, AIR);
    ground(0, 0, 3, 3, 2);
    fillBox(grid, 4, 9, 4, 8, 9, 8, B.grass);
    fillBox(grid, 4, 8, 4, 8, 8, 8, B.soil);
    fillBox(grid, 5, 7, 5, 7, 7, 7, B.soil);
    fillBox(grid, 5, 6, 5, 7, 6, 7, B.rock);
    setBlock(grid, 6, 5, 6, B.rockDark);
  }
  return grid;
}
