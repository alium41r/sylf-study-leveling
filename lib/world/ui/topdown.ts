/**
 * An island seen from straight above, as a picture for the map: the topmost thing in every column, lit from the
 * north-west. Pure work with no DOM or three.js, so a worker can do it.
 */
import { BLOCKS } from "../blocks";
import type { IslandBuild, MapPicture, PropPlacement, VoxelGrid } from "../contracts";
import { propModel } from "../props";
import { hash2, hash3 } from "../voxel/noise";

export const MAP_METRES = 0.25;

/** Somewhere worth naming. Echo places carry their id, so the map shows only the ones a person has found. */
export interface MapPlace { kind: "tree" | "shrine" | "market" | "dock" | "library" | "garden" | "anchor" | "echo"; label: string; x: number; z: number; echo?: string }
/** What drawMap makes: a MapPicture that also says where things are. */
export interface IslandPicture extends MapPicture { places: MapPlace[] }
/** An area of the world in metres, seen from above. */
export interface MapBox { x0: number; z0: number; x1: number; z1: number }

/** How far one thing can change how another pixel looks: the reach of a shadow. */
const REACH = 9;
const NOTHING = -1e9;
const WATER_SHALLOW = 0x7fc6cd;
const WATER_DEEP = 0x3d86ad;
const FALLING = 0xb4dfe6;

/** The top of everything over a window of pixels. Pixel (0, 0) has its north-west corner at (x0, z0) pixels of the world. */
interface Layers { x0: number; z0: number; w: number; d: number; height: Float32Array; colour: Int32Array; water: Uint8Array }

/** A prop model seen from above, kept once for each kind. */
interface Stencil { grid: VoxelGrid; top: Int16Array }
const stencils = new Map<string, Stencil>();

function stencil(kind: PropPlacement["kind"]): Stencil {
  let made = stencils.get(kind);
  if (!made) {
    const grid = propModel(kind);
    const top = new Int16Array(grid.nx * grid.nz).fill(-1);
    for (let z = 0; z < grid.nz; z++)
      for (let x = 0; x < grid.nx; x++)
        for (let y = grid.ny - 1; y >= 0; y--)
          if (grid.data[x + grid.nx * (z + grid.nz * y)]) {
            top[x + grid.nx * z] = y;
            break;
          }
    stencils.set(kind, (made = { grid, top }));
  }
  return made;
}

/** The block's colour with the same slight difference from its neighbours that the world shows. */
function shaded(block: number, x: number, y: number, z: number): number {
  const def = BLOCKS[block];
  if (!def) return 0x808080;
  return tint(def.color, 1 + (hash3(x, y, z, 7) - 0.5) * (def.grain ?? 0.35) * 0.2);
}

function tint(colour: number, by: number): number {
  const r = Math.min(255, ((colour >> 16) & 255) * by) | 0;
  const g = Math.min(255, ((colour >> 8) & 255) * by) | 0;
  const b = Math.min(255, (colour & 255) * by) | 0;
  return (r << 16) | (g << 8) | b;
}

function mix(a: number, b: number, t: number): number {
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t;
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t;
  const bl = (a & 255) + ((b & 255) - (a & 255)) * t;
  return ((r | 0) << 16) | ((g | 0) << 8) | (bl | 0);
}

/** A prop's footprint on the ground. The echo stones stay off the map: finding them is the game. */
function footprint(prop: PropPlacement): MapBox | null {
  if (prop.kind === "echo-stone") return null;
  const { grid } = stencil(prop.kind);
  const scale = prop.scale ?? 1;
  const x0 = grid.origin.x * scale, z0 = grid.origin.z * scale;
  const x1 = x0 + grid.nx * grid.cell * scale, z1 = z0 + grid.nz * grid.cell * scale;
  // Quarter turns counter-clockwise from above: (x, z) goes to (z, -x).
  const box = prop.rot === 1 ? [z0, -x1, z1, -x0] : prop.rot === 2 ? [-x1, -z1, -x0, -z0] : prop.rot === 3 ? [-z1, x0, -z0, x1] : [x0, z0, x1, z1];
  return { x0: prop.x + box[0], z0: prop.z + box[1], x1: prop.x + box[2], z1: prop.z + box[3] };
}

const pixel = (metres: number): number => Math.floor(metres / MAP_METRES + 1e-6);
const pixelEnd = (metres: number): number => Math.ceil(metres / MAP_METRES - 1e-6);

/** Everything that stands in the window, highest thing winning in each pixel. */
function compose(build: IslandBuild, x0: number, z0: number, w: number, d: number): Layers {
  const layers: Layers = { x0, z0, w, d, height: new Float32Array(w * d).fill(NOTHING), colour: new Int32Array(w * d), water: new Uint8Array(w * d) };
  for (const grid of build.grids) composeGrid(layers, grid);
  for (const prop of build.props) composeProp(layers, prop);
  composeWater(layers, build);
  return layers;
}

function composeGrid(layers: Layers, grid: VoxelGrid): void {
  const { x0, z0, w, d, height, colour } = layers;
  const { data, nx, ny, nz, cell, origin } = grid;
  const size = Math.round(cell / MAP_METRES);
  const left = pixel(origin.x) - x0, up = pixel(origin.z) - z0;
  const plane = nx * nz;
  const lastZ = Math.min(nz, Math.ceil((d - up) / size)), lastX = Math.min(nx, Math.ceil((w - left) / size));
  for (let gz = Math.max(0, Math.floor(-up / size)); gz < lastZ; gz++)
    for (let gx = Math.max(0, Math.floor(-left / size)); gx < lastX; gx++) {
      let y = ny - 1;
      let i = gx + nx * gz + plane * y;
      while (y >= 0 && !data[i]) {
        y--;
        i -= plane;
      }
      if (y < 0) continue;
      const top = origin.y + (y + 1) * cell;
      let tone = -1;
      for (let pz = Math.max(0, up + gz * size); pz < Math.min(d, up + (gz + 1) * size); pz++)
        for (let px = Math.max(0, left + gx * size); px < Math.min(w, left + (gx + 1) * size); px++) {
          const at = px + w * pz;
          if (top <= height[at]) continue;
          if (tone < 0) tone = shaded(data[i], gx, y, gz);
          height[at] = top;
          colour[at] = tone;
        }
    }
}

function composeProp(layers: Layers, prop: PropPlacement): void {
  const box = footprint(prop);
  if (!box) return;
  const { x0, z0, w, d, height, colour } = layers;
  const { grid, top } = stencil(prop.kind);
  const scale = prop.scale ?? 1;
  const step = grid.cell * scale;
  for (let pz = Math.max(0, pixel(box.z0) - z0); pz < Math.min(d, pixelEnd(box.z1) - z0); pz++) {
    const dz = (z0 + pz + 0.5) * MAP_METRES - prop.z;
    for (let px = Math.max(0, pixel(box.x0) - x0); px < Math.min(w, pixelEnd(box.x1) - x0); px++) {
      const dx = (x0 + px + 0.5) * MAP_METRES - prop.x;
      const lx = prop.rot === 1 ? -dz : prop.rot === 2 ? -dx : prop.rot === 3 ? dz : dx;
      const lz = prop.rot === 1 ? dx : prop.rot === 2 ? -dz : prop.rot === 3 ? -dx : dz;
      const mx = Math.floor((lx / scale - grid.origin.x) / grid.cell);
      const mz = Math.floor((lz / scale - grid.origin.z) / grid.cell);
      if (mx < 0 || mz < 0 || mx >= grid.nx || mz >= grid.nz) continue;
      const y = top[mx + grid.nx * mz];
      if (y < 0) continue;
      const at = px + w * pz;
      const h = prop.y + grid.origin.y * scale + (y + 1) * step;
      if (h <= height[at]) continue;
      height[at] = h;
      colour[at] = shaded(grid.data[mx + grid.nx * (mz + grid.nz * y)], mx, y, mz);
    }
  }
}

function composeWater(layers: Layers, build: IslandBuild): void {
  const { x0, z0, w, d, height, colour, water } = layers;
  for (const body of build.water) {
    for (let pz = Math.max(0, pixel(body.z0) - z0); pz < Math.min(d, pixelEnd(body.z1) - z0); pz++)
      for (let px = Math.max(0, pixel(body.x0) - x0); px < Math.min(w, pixelEnd(body.x1) - x0); px++) {
        const at = px + w * pz;
        const under = height[at];
        if (under >= body.y) continue;
        const depth = under === NOTHING ? 1 : Math.min(1, (body.y - under) / 1.2);
        // Short pale dashes, so water is told from a flat surface by more than its colour.
        const glint = hash2((x0 + px) >> 2, z0 + pz, 9) > 0.955;
        const tone = body.kind === "fall" ? FALLING : mix(WATER_SHALLOW, WATER_DEEP, depth);
        colour[at] = glint ? mix(tone, 0xffffff, 0.45) : tone;
        height[at] = body.y;
        water[at] = 1;
      }
  }
}

/** Lights the window's pixels from the north-west and writes those inside `area` (window pixels) into the picture. */
function light(layers: Layers, picture: MapPicture, left: number, up: number, width: number, depth: number, ground: number): void {
  const { x0, z0, w, d, height, colour, water } = layers;
  const out = picture.rgba;
  const ox = pixel(picture.x), oz = pixel(picture.z);
  const at = (x: number, z: number): number => (x < 0 || z < 0 || x >= w || z >= d ? NOTHING : height[x + w * z]);
  const or = (value: number, fallback: number): number => (value === NOTHING ? fallback : value);
  const shore = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < w && z < d && !water[x + w * z] && height[x + w * z] !== NOTHING;
  for (let pz = up; pz < up + depth; pz++) {
    for (let px = left; px < left + width; px++) {
      const o = ((x0 + px - ox) + picture.width * (z0 + pz - oz)) * 4;
      const h = at(px, pz);
      if (h === NOTHING) {
        out[o + 3] = 0;
        continue;
      }
      const i = px + w * pz;
      let tone = colour[i];
      let shade = 1;
      if (water[i]) {
        // Lighter where it meets the shore.
        if (shore(px - 1, pz) || shore(px + 1, pz) || shore(px, pz - 1) || shore(px, pz + 1)) tone = mix(tone, 0xffffff, 0.42);
        else if (shore(px - 2, pz) || shore(px + 2, pz) || shore(px, pz - 2) || shore(px, pz + 2)) tone = mix(tone, 0xffffff, 0.2);
      } else {
        // Slopes: ground falling to the south-east is turned from the light.
        const sx = or(at(px + 2, pz), h) - or(at(px - 2, pz), h);
        const sz = or(at(px, pz + 2), h) - or(at(px, pz - 2), h);
        shade += Math.max(-0.2, Math.min(0.16, (sx + sz) * 0.11));
        // Edges: a dark line where the height drops sharply, a lit lip on the side facing the light.
        if (h - or(at(px + 1, pz), h - 9) > 0.45 || h - or(at(px, pz + 1), h - 9) > 0.45) shade *= 0.7;
        else if (h - or(at(px - 1, pz), h - 9) > 0.45 || h - or(at(px, pz - 1), h - 9) > 0.45) shade *= 1.14;
        shade *= 1 + Math.max(-0.08, Math.min(0.1, (h - ground) * 0.012));
      }
      // A short soft shadow from anything tall to the north-west.
      let shadow = 0;
      for (let n = 1; n <= REACH; n++) {
        const over = at(px - n, pz - n) - h - n * 0.3;
        if (over > 0) shadow = Math.max(shadow, Math.min(1, over / 0.7) * (1 - n / (REACH + 2)));
      }
      if (shadow) {
        shade *= 1 - shadow * 0.36;
        // Shade leans cool, as it does under the world's sky.
        tone = mix(tone, 0x2c3566, shadow * 0.14);
      }
      out[o] = ((tone >> 16) & 255) * shade;
      out[o + 1] = ((tone >> 8) & 255) * shade;
      out[o + 2] = (tone & 255) * shade;
      out[o + 3] = 255;
    }
  }
}

function placesOf(build: IslandBuild): MapPlace[] {
  const places: MapPlace[] = [];
  const middle = (kind: MapPlace["kind"], label: string, points: readonly { x: number; z: number }[]) => {
    if (points.length) places.push({ kind, label, x: points.reduce((sum, p) => sum + p.x, 0) / points.length, z: points.reduce((sum, p) => sum + p.z, 0) / points.length });
  };
  middle("tree", "Golden tree", build.props.filter((prop) => prop.kind === "golden-tree"));
  middle("market", "Market", build.props.filter((prop) => prop.kind === "stall" && build.id === "market"));
  if (build.id === "library") {
    // The largest thing built there is the library itself. Desks and benches are far too many to name one by one.
    const volume = (grid: VoxelGrid) => grid.nx * grid.ny * grid.nz * grid.cell ** 3;
    const [hall] = build.grids.slice(1).filter((grid) => !grid.id.includes("stairs")).sort((a, b) => volume(b) - volume(a));
    if (hall) places.push({ kind: "library", label: "Library", x: hall.origin.x + (hall.nx * hall.cell) / 2, z: hall.origin.z + (hall.nz * hall.cell) / 2 });
    middle("garden", "Reading garden", build.interactables.filter((item) => item.id.includes("garden")));
  }
  for (const item of build.interactables) {
    if (item.kind === "shrine") places.push({ kind: "shrine", label: "Shrine", x: item.x, z: item.z });
    else if (item.kind === "dock") places.push({ kind: "dock", label: item.title ?? "Dock", x: item.x, z: item.z });
    else if (item.kind === "anchor") places.push({ kind: "anchor", label: "Arrival stone", x: item.x, z: item.z });
    else if (item.kind === "echo") places.push({ kind: "echo", label: item.title ?? "Echo", x: item.x, z: item.z, echo: item.id });
  }
  return places;
}

/** The smallest window of pixels holding every grid, prop and sheet of water. */
function extent(build: IslandBuild): { x0: number; z0: number; x1: number; z1: number } {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const take = (box: MapBox) => {
    x0 = Math.min(x0, pixel(box.x0));
    z0 = Math.min(z0, pixel(box.z0));
    x1 = Math.max(x1, pixelEnd(box.x1));
    z1 = Math.max(z1, pixelEnd(box.z1));
  };
  for (const { origin, nx, nz, cell } of build.grids) take({ x0: origin.x, z0: origin.z, x1: origin.x + nx * cell, z1: origin.z + nz * cell });
  for (const prop of build.props) {
    const box = footprint(prop);
    if (box) take(box);
  }
  build.water.forEach(take);
  return { x0, z0, x1, z1 };
}

/** The whole island, cropped to what exists and clear wherever there is only sky. */
export function drawMap(build: IslandBuild, version = 1): IslandPicture {
  const all = extent(build);
  const w = all.x1 - all.x0, d = all.z1 - all.z0;
  const layers = compose(build, all.x0, all.z0, w, d);
  let left = w, up = d, right = 0, down = 0;
  for (let z = 0; z < d; z++)
    for (let x = 0; x < w; x++)
      if (layers.height[x + w * z] !== NOTHING) {
        if (x < left) left = x;
        if (x >= right) right = x + 1;
        if (z < up) up = z;
        if (z >= down) down = z + 1;
      }
  const width = Math.max(0, right - left), height = Math.max(0, down - up);
  const picture: IslandPicture = {
    island: build.id, x: (all.x0 + left) * MAP_METRES, z: (all.z0 + up) * MAP_METRES, width, height, metres: MAP_METRES,
    rgba: new Uint8ClampedArray(width * height * 4), version, places: placesOf(build),
  };
  light(layers, picture, left, up, width, height, build.arrival.y);
  return picture;
}

/**
 * Draws again after blocks or props changed inside `box` (world metres, x1 and z1 exclusive; it must cover what the change
 * covered before and after). Gives a new object with the next version. The pixels are redrawn in place while the change
 * stays inside the old picture; otherwise the whole island is drawn again.
 */
export function redrawMap(picture: IslandPicture, build: IslandBuild, box: MapBox): IslandPicture {
  const x0 = pixel(box.x0), z0 = pixel(box.z0), x1 = pixelEnd(box.x1), z1 = pixelEnd(box.z1);
  const ox = pixel(picture.x), oz = pixel(picture.z), right = ox + picture.width, down = oz + picture.height;
  // Growing past the edge, or clearing something that may have set the edge, moves the crop.
  if (x0 <= ox || z0 <= oz || x1 >= right || z1 >= down) return drawMap(build, picture.version + 1);
  // A change shows up to REACH away, and drawing those pixels needs what stands another REACH beyond.
  const left = Math.max(ox, x0 - REACH), up = Math.max(oz, z0 - REACH);
  const width = Math.min(right, x1 + REACH) - left, depth = Math.min(down, z1 + REACH) - up;
  const layers = compose(build, left - REACH, up - REACH, width + REACH * 2, depth + REACH * 2);
  light(layers, picture, REACH, REACH, width, depth, build.arrival.y);
  return { ...picture, version: picture.version + 1, places: placesOf(build) };
}
