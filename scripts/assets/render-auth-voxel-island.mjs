/**
 * Reproducible voxel ray tracer for the Sylf authentication Floating Sanctuary.
 *
 * Adapts the zero-dependency Amanatides-Woo voxel tracer from
 * `native/tooling/world-art/render.mjs` and the Sylf World palette & terrain
 * conventions (`lib/world/blocks.ts`, `lib/world/gen/terrain.ts`,
 * `native/tooling/world-art/scenes.mjs`) to bake compact, alpha-transparent
 * WebP plates into `public/auth/`.
 *
 * Run: node scripts/assets/render-auth-voxel-island.mjs [--spp=24]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(here, "../../public/auth");
const META_OUT = path.resolve(here, "../../app/components/auth/voxelIslandAnchors.generated.ts");

// ── Color & Vector Math ──────────────────────────────────────────────────────

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const hex = (value) => [1, 3, 5].map((i) => toLinear(parseInt(value.slice(i, i + 2), 16) / 255));
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const mul = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normalize = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tone = (v) => {
  const x = v * 1.04;
  return toSrgb(Math.min(1, x < 0.72 ? x : 0.72 + 0.28 * (1 - Math.exp(-(x - 0.72) / 0.28))));
};

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, z, seed = 1) {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2(x, z, seed = 1) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ── Voxel Grid ───────────────────────────────────────────────────────────────

function createGrid(nx, ny, nz) {
  const cells = new Uint8Array(nx * ny * nz);
  return {
    nx,
    ny,
    nz,
    cells,
    lights: [],
    set(x, y, z, value) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      const iz = Math.round(z);
      if (ix >= 0 && iy >= 0 && iz >= 0 && ix < nx && iy < ny && iz < nz) {
        cells[ix + nx * (iy + ny * iz)] = value;
      }
    },
    get(x, y, z) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      const iz = Math.round(z);
      return ix >= 0 && iy >= 0 && iz >= 0 && ix < nx && iy < ny && iz < nz
        ? cells[ix + nx * (iy + ny * iz)]
        : 0;
    },
    box(x0, y0, z0, x1, y1, z1, value) {
      const ax = Math.min(Math.round(x0), Math.round(x1));
      const bx = Math.max(Math.round(x0), Math.round(x1));
      const ay = Math.min(Math.round(y0), Math.round(y1));
      const by = Math.max(Math.round(y0), Math.round(y1));
      const az = Math.min(Math.round(z0), Math.round(z1));
      const bz = Math.max(Math.round(z0), Math.round(z1));
      for (let z = az; z <= bz; z++) {
        for (let y = ay; y <= by; y++) {
          for (let x = ax; x <= bx; x++) {
            this.set(x, y, z, typeof value === "function" ? value(x, y, z) : value);
          }
        }
      }
    },
    surfaceY(x, z) {
      const ix = Math.round(x);
      const iz = Math.round(z);
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return -1;
      for (let y = ny - 1; y >= 0; y--) {
        if (cells[ix + nx * (y + ny * iz)] !== 0) return y;
      }
      return -1;
    },
  };
}

// ── Sylf World Palette (from lib/world/blocks.ts & world-art/scenes.mjs) ────

const BLOCK_COLORS = {
  grass: "#7fa03a",
  grassLight: "#93b04a",
  moss: "#5f7a3c",
  soil: "#b06b45",
  soilDark: "#8a5138",
  path: "#c38659",
  sand: "#d9c096",
  rock: "#988679",
  rockCool: "#757881",
  rockDark: "#5f5560",
  rockDeep: "#4a4352",
  stone: "#aba094",
  stoneLight: "#c4b8a8",
  cobble: "#88848c",
  sandstone: "#d4bc98",
  mortar: "#6e655f",
  plaster: "#efe4cc",
  slate: "#464552",
  timber: "#b8703c",
  plank: "#cfa064",
  darkwood: "#624334",
  vermilion: "#dc5a39",
  vermilionDark: "#b8432c",
  vermilionLight: "#ec7a54",
  tile: "#528e93",
  tileDark: "#3b6c73",
  tileLight: "#72abad",
  leaf: "#5c9434",
  leafDark: "#3f7440",
  sakura: "#f1afc1",
  sakuraLight: "#ffd6ce",
  sakuraDark: "#ce8b96",
  gold: "#efb23f",
  goldLight: "#f8d062",
  amber: "#db963c",
  flowerRed: "#de504a",
  flowerWhite: "#f7f2e6",
  flowerYellow: "#f5cc42",
  water: "#6ec4ce",
  waterDeep: "#4897a8",
  foam: "#e8f8fb",
  bookIndigo: "#5c58ad",
  bookTeal: "#46868c",
  bookCrimson: "#bd4e4a",
  pages: "#f2e7d2",
  mug: "#ebe0cc",
  tea: "#9b6442",
  lamp: "#ffe196",
  window: "#ffd788",
  crystal: "#9cdce3",
  iron: "#3a3842",
};

function makePalette() {
  const names = Object.keys(BLOCK_COLORS);
  const id = Object.fromEntries(names.map((name, i) => [name, i + 1]));
  const palette = [
    null,
    ...names.map((name) => ({
      name,
      color: hex(BLOCK_COLORS[name]),
      emissive:
        name === "lamp"
          ? 1.5
          : name === "window"
            ? 1.15
            : name === "crystal"
              ? 0.45
              : name === "goldLight"
                ? 0.08
                : 0,
      alwaysGlow: name === "crystal",
    })),
  ];
  return { id, palette };
}

// ── Scene: Main Floating Sanctuary Island ───────────────────────────────────

const ISLAND_ANCHORS_3D = {
  companion: [78, 60, 82],
  lanternMain: [102, 68, 97],
  lanternBack: [72, 68, 57],
  shrineLamp: [102, 74, 48],
};

function buildSanctuaryIsland() {
  const { id, palette } = makePalette();
  const grid = createGrid(164, 138, 152);
  const cx = 82;
  const cz = 76;
  const groundY = 58;

  // Organic rounded island outline on a 2-voxel macro lattice for chunky stepped edges.
  const outline = (x, z) => {
    const dx = (x - cx) / 48;
    const dz = (z - cz) / 41;
    const base = (1 - Math.sqrt(dx * dx + dz * dz)) * 41;
    const w1 = (valueNoise2(x / 18, z / 18, 17) - 0.5) * 9.5;
    const w2 = (valueNoise2(x / 8, z / 8, 29) - 0.5) * 4.5;
    return base + w1 + w2;
  };

  // Sculpt main island terrain on 2x2 columns so every cliff face reads as bold Sylf World blocks.
  for (let mz = 10; mz < 142; mz += 2) {
    for (let mx = 10; mx < 154; mx += 2) {
      const dist = outline(mx + 0.5, mz + 0.5);
      if (dist <= 0) continue;

      const nGrass = valueNoise2(mx / 10, mz / 10, 3);
      const nSoil = valueNoise2(mx / 12, mz / 12, 7);
      const nRock = valueNoise2(mx / 14, mz / 14, 11);

      const grassBlock = nGrass > 0.62 ? id.grassLight : nGrass < 0.24 ? id.moss : id.grass;

      // Edge exposure -> grass teeth overhang (iconic Sylf World terrain detail).
      const exposed =
        outline(mx - 2, mz) <= 0 ||
        outline(mx + 2, mz) <= 0 ||
        outline(mx, mz - 2) <= 0 ||
        outline(mx, mz + 2) <= 0;
      const hangRoll = hash2(mx, mz, 41);
      const grassHang = exposed ? (hangRoll > 0.68 ? 4 : hangRoll > 0.35 ? 2 : 0) : 0;

      // Soil band thickness: 6 to 9 voxels.
      const soilDepth = 6 + Math.round(nSoil * 3);
      const soilBottom = groundY - soilDepth;

      // Tapered chunky hanging rock underside (broader 4-voxel macro tiers, Sylf World style).
      const rx4 = Math.floor(mx / 4) * 4;
      const rz4 = Math.floor(mz / 4) * 4;
      const dist4 = outline(rx4 + 2, rz4 + 2);
      let rockReach;
      if (dist4 < 5) rockReach = 4 + Math.floor(hash2(rx4, rz4, 51) * 4);
      else if (dist4 < 12) rockReach = 10 + Math.floor(hash2(rx4, rz4, 52) * 5);
      else if (dist4 < 20) rockReach = 18 + Math.floor(hash2(rx4, rz4, 53) * 6);
      else {
        const core = 24 + Math.min(12, (dist4 - 20) * 0.7) + Math.floor(hash2(rx4, rz4, 54) * 5);
        const rootCluster = valueNoise2(rx4 / 18, rz4 / 18, 67);
        const rootHang = rootCluster > 0.56 ? Math.floor((rootCluster - 0.56) * 28) : 0;
        rockReach = Math.min(40, core + rootHang);
      }
      // Quantize underside to bold 3-voxel steps for a sculpted floating-island silhouette.
      const rockBottom = Math.max(10, Math.floor((soilBottom - rockReach) / 3) * 3);

      // Fill column (2x2 footprint).
      for (let dz = 0; dz < 2; dz++) {
        for (let dx = 0; dx < 2; dx++) {
          const x = mx + dx;
          const z = mz + dz;
          for (let y = rockBottom; y < soilBottom; y++) {
            const b =
              y < rockBottom + 6 || y < 22
                ? id.rockDark
                : nRock > 0.52
                  ? id.rockCool
                  : id.rock;
            grid.set(x, y, z, b);
          }
          for (let y = soilBottom; y < groundY - 2; y++) {
            grid.set(x, y, z, y < soilBottom + 2 ? id.soilDark : id.soil);
          }
          for (let y = groundY - 2 - grassHang; y <= groundY; y++) {
            grid.set(x, y, z, grassBlock);
          }
        }
      }
    }
  }

  // Subtle luminous sky-crystals tucked cleanly in the hanging rock underside.
  for (const [cx0, cy0, cz0] of [
    [66, 29, 98],
    [98, 25, 92],
    [82, 16, 84],
  ]) {
    grid.box(cx0, cy0, cz0, cx0 + 2, cy0 + 4, cz0 + 2, id.crystal);
  }

  // Back-left raised grassy terrace (for the Cherry Blossom Tree, y = 59..64).
  for (let mz = 34; mz < 78; mz += 2) {
    for (let mx = 28; mx < 78; mx += 2) {
      const dx = (mx - 52) / 22;
      const dz = (mz - 54) / 18;
      const inside = 1 - Math.sqrt(dx * dx + dz * dz) + (valueNoise2(mx / 10, mz / 10, 91) - 0.5) * 0.28;
      if (inside <= 0 || outline(mx, mz) <= 2) continue;
      const topY = groundY + 6;
      const edge = inside < 0.16;
      const hang = edge && hash2(mx, mz, 93) > 0.45 ? 2 : 0;
      const gCol = hash2(mx, mz, 94) > 0.55 ? id.grassLight : id.grass;
      grid.box(mx, groundY + 1, mz, mx + 1, topY - 2, mz + 1, id.soil);
      grid.box(mx, topY - 1 - hang, mz, mx + 1, topY, mz + 1, gCol);
    }
  }

  // Back-right stone dais terrace (for the miniature Sylf World Gate/Shrine, y = 59..63).
  for (let mz = 34; mz < 68; mz += 2) {
    for (let mx = 84; mx < 126; mx += 2) {
      const dx = (mx - 103) / 20;
      const dz = (mz - 50) / 16;
      const inside = 1 - Math.sqrt(dx * dx + dz * dz) + (valueNoise2(mx / 9, mz / 9, 97) - 0.5) * 0.22;
      if (inside <= 0 || outline(mx, mz) <= 2) continue;
      const topY = groundY + 5;
      const gCol = hash2(mx, mz, 98) > 0.6 ? id.grassLight : id.grass;
      grid.box(mx, groundY + 1, mz, mx + 1, topY - 2, mz + 1, id.soil);
      grid.box(mx, topY - 1, mz, mx + 1, topY, mz + 1, gCol);
    }
  }

  // Central stone sanctuary plaza (concentric stone tribute to Dawnreach's plaza, flat at groundY).
  const plazaX = 78;
  const plazaZ = 82;
  for (let z = plazaZ - 19; z <= plazaZ + 19; z++) {
    for (let x = plazaX - 21; x <= plazaX + 21; x++) {
      if (outline(x, z) <= 3) continue;
      const d = Math.hypot((x - plazaX) / 1.08, z - plazaZ);
      if (d > 17.5) continue;
      let b = id.sandstone;
      if (d > 15.2) b = (Math.floor(x / 3) + Math.floor(z / 3)) % 2 === 0 ? id.stone : id.cobble;
      else if (d > 10.5 && d < 12.2) b = id.stoneLight;
      else if (d < 4.5) b = id.stoneLight;
      else b = (Math.floor(x / 4) + Math.floor(z / 4)) % 2 === 0 ? id.sandstone : id.stoneLight;
      grid.box(x, groundY - 1, z, x, groundY, z, b);
    }
  }

  // Stone stairs leading from the central plaza up to the back-right shrine terrace.
  for (let step = 0; step < 3; step++) {
    const sy = groundY + 1 + step * 2;
    const sz = 66 - step * 3;
    grid.box(92, groundY, sz, 108, sy, sz + 3, (x, y) =>
      x === 92 || x === 108 ? id.cobble : y === sy ? id.sandstone : id.stone
    );
  }

  // Warm clay stepping path curving from the plaza toward the cherry tree steps.
  const pathPts = [
    [64, 78],
    [58, 72],
    [56, 66],
    [60, 62],
  ];
  for (const [px, pz] of pathPts) {
    grid.box(px - 3, groundY, pz - 2, px + 3, groundY, pz + 2, (x, _, z) =>
      hash2(x, z, 111) > 0.72 ? id.sandstone : id.path
    );
  }
  // Small 2-step stair onto the cherry blossom terrace.
  grid.box(56, groundY + 1, 64, 65, groundY + 2, 67, id.stoneLight);
  grid.box(56, groundY + 1, 61, 65, groundY + 4, 64, id.stone);

  // ── Right-edge Spring Pool & Mini Waterfall (visible on front-right cliff edge!) ──
  const poolX0 = 104;
  const poolX1 = 128;
  const poolZ0 = 66;
  const poolZ1 = 92;
  for (let z = poolZ0; z <= poolZ1; z++) {
    for (let x = poolX0; x <= poolX1; x++) {
      const dx = (x - 115) / 11;
      const dz = (z - 77) / 9;
      const d = Math.hypot(dx, dz);
      if (d <= 1.0 && outline(x, z) > 0.5) {
        grid.box(x, groundY - 3, z, x, groundY - 2, z, id.rockCool);
        grid.box(x, groundY - 1, z, x, groundY, z, d < 0.52 ? id.waterDeep : id.water);
      } else if (d <= 1.24 && outline(x, z) > 1.5 && x < 123 && z < 86) {
        if (grid.surfaceY(x, z) <= groundY) {
          grid.set(x, groundY, z, hash2(x, z, 121) > 0.5 ? id.stone : id.rockCool);
        }
      }
    }
  }
  // Channel leading to the front-right cliff lip so the waterfall cascades right toward the camera!
  for (let x = 112; x <= 118; x++) {
    let lipZ = 78;
    while (lipZ < 120 && outline(x, lipZ + 1) > 0) lipZ++;
    for (let z = 78; z <= lipZ; z++) {
      grid.box(x, groundY - 1, z, x, groundY, z, x === 112 || x === 118 ? id.foam : id.water);
    }
    const dropBottom = groundY - 21 - ((x * 3) % 4);
    for (let y = dropBottom; y <= groundY; y++) {
      const isFoam = y <= dropBottom + 3 || y >= groundY - 1 || (y + x) % 6 === 0;
      grid.set(x, y, lipZ + 1, isFoam ? id.foam : id.water);
      if (y > groundY - 15) grid.set(x, y, lipZ, id.waterDeep);
    }
  }

  // ── Miniature Sylf World Vermilion Gate & Teal-Tiled Shrine (Back-Right) ──
  const gx = 102;
  const gz = 48;
  const gy = groundY + 6;
  // Stone plinth under the gate.
  grid.box(gx - 15, gy - 1, gz - 7, gx + 15, gy, gz + 7, (x, _, z) =>
    (Math.floor(x / 4) + Math.floor(z / 4)) % 2 === 0 ? id.stoneLight : id.stone
  );
  // Two vermilion posts on dark slate feet (from native/tooling/world-art/scenes.mjs).
  for (const side of [-1, 1]) {
    const px = gx + side * 10;
    grid.box(px - 2, gy + 1, gz - 2, px + 2, gy + 4, gz + 2, id.slate);
    grid.box(px - 1, gy + 5, gz - 1, px + 1, gy + 24, gz + 1, (x) =>
      x === px - 1 ? id.vermilionLight : x === px + 1 ? id.vermilionDark : id.vermilion
    );
  }
  // Tie beam & head beam.
  grid.box(gx - 13, gy + 17, gz - 1, gx + 13, gy + 19, gz + 1, (_, y) =>
    y === gy + 17 ? id.vermilionDark : id.vermilion
  );
  grid.box(gx - 15, gy + 22, gz - 1, gx + 15, gy + 24, gz + 1, (_, y) =>
    y === gy + 22 ? id.vermilionDark : y === gy + 24 ? id.vermilionLight : id.vermilion
  );
  // Name plate with gold Sylf sprout mark!
  grid.box(gx - 3, gy + 19, gz + 1, gx + 3, gy + 22, gz + 2, id.darkwood);
  for (const [dx, dy] of [
    [0, 19],
    [0, 20],
    [0, 21],
    [-1, 21],
    [1, 21],
    [2, 22],
  ]) {
    grid.set(gx + dx, gy + dy, gz + 2, id.goldLight);
  }
  // Rafters + stepped ribbed teal tile roof!
  grid.box(gx - 17, gy + 25, gz - 4, gx + 17, gy + 25, gz + 4, id.timber);
  for (let course = 0; course < 5; course++) {
    const ry = gy + 26 + course * 2;
    const halfW = 19 - course * 2;
    const halfD = 7 - course;
    grid.box(gx - halfW, ry, gz - halfD, gx + halfW, ry + 1, gz + halfD, (x, _, z) => {
      if ((x + course) % 4 === 0) return id.tileLight;
      return Math.abs(z - gz) % 2 === 0 ? id.tile : id.tileDark;
    });
    // Lifted eave corners on lowest course.
    if (course === 0) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          grid.box(
            gx + sx * halfW - (sx > 0 ? 1 : 0),
            ry + 2,
            gz + sz * halfD - (sz > 0 ? 1 : 0),
            gx + sx * halfW + (sx < 0 ? 1 : 0),
            ry + 2,
            gz + sz * halfD + (sz < 0 ? 1 : 0),
            id.tileLight
          );
        }
      }
    }
  }
  // Timber ridge beam.
  grid.box(gx - 11, gy + 36, gz - 1, gx + 11, gy + 37, gz + 1, id.timber);
  grid.box(gx - 12, gy + 36, gz - 1, gx - 10, gy + 38, gz + 1, id.darkwood);
  grid.box(gx + 10, gy + 36, gz - 1, gx + 12, gy + 38, gz + 1, id.darkwood);
  // Subtle hanging lantern beneath the gate tie beam!
  grid.box(gx, gy + 15, gz, gx, gy + 16, gz, id.iron);
  grid.box(gx - 1, gy + 12, gz - 1, gx + 1, gy + 14, gz + 1, id.lamp);
  grid.box(gx - 1, gy + 11, gz - 1, gx + 1, gy + 11, gz + 1, id.darkwood);
  grid.lights.push({ at: [gx + 0.5, gy + 13, gz + 3.5], reach: 44, power: 0.9, color: "#ffc778" });

  // ── Cherry Blossom Voxel Tree (Back-Left Terrace, inspired by lib/world/props/trees.ts) ──
  const tx = 48;
  const tz = 52;
  const ty = groundY + 7;
  // Buttress roots & stepped warm trunk.
  grid.box(tx - 5, ty, tz - 3, tx + 4, ty + 2, tz + 4, id.soilDark);
  grid.box(tx - 3, ty, tz - 5, tx + 3, ty + 2, tz + 5, id.soilDark);
  grid.box(tx - 3, ty + 2, tz - 3, tx + 3, ty + 15, tz + 3, (x, y, z) =>
    hash2(x + y, z, 141) > 0.65 ? id.darkwood : id.soilDark
  );
  // Forking limbs leaning slightly over the study plaza for lovely framing.
  const drawLimb = (from, to, r) => {
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = from[0] + (to[0] - from[0]) * t;
      const y = from[1] + (to[1] - from[1]) * t;
      const z = from[2] + (to[2] - from[2]) * t;
      grid.box(x - r, y - r, z - r, x + r, y + r, z + r, id.soilDark);
    }
  };
  drawLimb([tx, ty + 12, tz], [tx - 9, ty + 20, tz + 4], 1.5);
  drawLimb([tx, ty + 14, tz], [tx + 8, ty + 23, tz - 2], 1.5);
  drawLimb([tx, ty + 15, tz], [tx + 1, ty + 26, tz + 2], 1.5);

  // Layered terraced cherry blossom canopy (2-voxel chunks so silhouette reads crisp & voxel-y).
  const blossomBlobs = [
    { x: tx + 1, y: ty + 27, z: tz + 1, rx: 14, ry: 10, rz: 13 },
    { x: tx - 10, y: ty + 22, z: tz + 5, rx: 10, ry: 7.5, rz: 9.5 },
    { x: tx + 11, y: ty + 24, z: tz - 2, rx: 10.5, ry: 7.5, rz: 9.5 },
    { x: tx - 2, y: ty + 34, z: tz + 0, rx: 9, ry: 5.5, rz: 8.5 },
    { x: tx + 4, y: ty + 20, z: tz + 9, rx: 7.5, ry: 5.5, rz: 7.5 },
  ];
  for (let bz = tz - 20; bz <= tz + 20; bz += 2) {
    for (let by = ty + 14; by <= ty + 42; by += 2) {
      for (let bx = tx - 22; bx <= tx + 24; bx += 2) {
        let hitBlob = null;
        let minNorm = 99;
        for (const b of blossomBlobs) {
          const nx = (bx - b.x) / b.rx;
          const ny = (by - b.y) / b.ry;
          const nz = (bz - b.z) / b.rz;
          const d = nx * nx + ny * ny + nz * nz;
          if (d < minNorm) {
            minNorm = d;
            hitBlob = b;
          }
        }
        const jitter = (hash2(bx + by, bz, 151) - 0.5) * 0.24;
        if (minNorm + jitter > 1.0) continue;
        const relY = (by - hitBlob.y) / hitBlob.ry;
        const col =
          relY > 0.25
            ? id.sakuraLight
            : relY < -0.32
              ? id.sakuraDark
              : hash2(bx, bz + by, 152) > 0.72
                ? id.sakuraLight
                : id.sakura;
        grid.box(bx, by, bz, bx + 1, by + 1, bz + 1, col);
      }
    }
  }

  // Scattered fallen pink cherry petals on the grass & plaza edge!
  for (const [px, pz] of [
    [42, 74],
    [54, 78],
    [62, 68],
    [48, 86],
    [68, 92],
    [38, 66],
  ]) {
    const sy = grid.surfaceY(px, pz);
    if (sy >= groundY) grid.box(px, sy + 1, pz, px + 1, sy + 1, pz + 1, id.sakuraLight);
  }

  // ── Two Stone Garden Lanterns (placed explicitly on ground terraces, never on canopy!) ──
  const buildLantern = (lx, lz, baseY, power) => {
    const ly = baseY;
    grid.box(lx - 3, ly + 1, lz - 3, lx + 3, ly + 2, lz + 3, id.stone);
    grid.box(lx - 1, ly + 3, lz - 1, lx + 1, ly + 7, lz + 1, id.stoneLight);
    grid.box(lx - 3, ly + 8, lz - 3, lx + 3, ly + 9, lz + 3, id.stone);
    grid.box(lx - 2, ly + 10, lz - 2, lx + 2, ly + 13, lz + 2, id.lamp);
    for (const [dx, dz] of [
      [-2, -2],
      [2, -2],
      [-2, 2],
      [2, 2],
    ]) {
      grid.box(lx + dx, ly + 10, lz + dz, lx + dx, ly + 13, lz + dz, id.iron);
    }
    grid.box(lx - 4, ly + 14, lz - 4, lx + 4, ly + 15, lz + 4, id.tileDark);
    grid.box(lx - 2, ly + 16, lz - 2, lx + 2, ly + 16, lz + 2, id.tileLight);
    grid.box(lx - 1, ly + 17, lz - 1, lx + 1, ly + 17, lz + 1, id.iron);
    grid.lights.push({ at: [lx, ly + 12, lz + 4], reach: 64, power, color: "#ffc977" });
  };

  // Front-right beside the plaza & pool, and back-center flanking the stair approach.
  buildLantern(102, 97, groundY, 1.55);
  buildLantern(74, 57, groundY, 1.05);

  // ── Cozy Study Corner (Front-Left: Voxel Books Stack + Low Study Table + Mug) ──
  const bx = 54;
  const bz = 88;
  const by = groundY + 1;
  // Low timber & plank study bench/table.
  grid.box(bx - 7, by, bz - 4, bx - 5, by + 3, bz + 4, id.darkwood);
  grid.box(bx + 5, by, bz - 4, bx + 7, by + 3, bz + 4, id.darkwood);
  grid.box(bx - 8, by + 4, bz - 5, bx + 8, by + 5, bz + 5, (x, _, z) =>
    (x + z) % 3 === 0 ? id.timber : id.plank
  );
  // Stack of 3 chunky voxel books on the left side of the table!
  // Bottom book (indigo)
  grid.box(bx - 6, by + 6, bz - 3, bx + 1, by + 8, bz + 3, (x, y, z) =>
    y === by + 7 && (x === bx + 1 || z === bz + 3) ? id.pages : id.bookIndigo
  );
  // Middle book (teal, slightly offset)
  grid.box(bx - 5, by + 9, bz - 2, bx + 1, by + 11, bz + 3, (x, y, z) =>
    y === by + 10 && (x === bx + 1 || z === bz + 3) ? id.pages : id.bookTeal
  );
  // Top book (crimson, smaller)
  grid.box(bx - 4, by + 12, bz - 2, bx, by + 13, bz + 2, id.bookCrimson);
  // Cozy voxel tea mug on the right side of the table!
  grid.box(bx + 3, by + 6, bz - 1, bx + 6, by + 9, bz + 2, id.mug);
  grid.box(bx + 4, by + 9, bz, bx + 5, by + 9, bz + 1, id.tea);
  grid.box(bx + 7, by + 7, bz, bx + 7, by + 8, bz + 1, id.mug);

  // ── Bushes, Mossy Rocks & Voxel Wildflowers ──
  const buildBush = (ux, uz, r) => {
    const uy = grid.surfaceY(ux, uz);
    if (uy < 0) return;
    for (let z = -r; z <= r; z++) {
      for (let y = 0; y <= r + 1; y++) {
        for (let x = -r; x <= r; x++) {
          if (x * x + (y - 1) * (y - 1) * 1.2 + z * z <= r * r + 1.5) {
            const c = y > r - 1 ? id.leaf : hash2(ux + x, uz + z, 171) > 0.45 ? id.leaf : id.leafDark;
            grid.set(ux + x, uy + 1 + y, uz + z, c);
          }
        }
      }
    }
  };
  buildBush(38, 72, 4);
  buildBush(118, 56, 4);
  buildBush(94, 102, 3);
  buildBush(64, 104, 3);

  // Tiny voxel wildflowers (placed strictly on grass groundY, clear of lanterns & water).
  const flowers = [
    [45, 78, id.flowerYellow],
    [47, 81, id.flowerWhite],
    [91, 100, id.flowerRed],
    [87, 102, id.flowerYellow],
    [122, 86, id.flowerWhite],
    [70, 104, id.flowerRed],
    [84, 105, id.flowerYellow],
    [116, 61, id.flowerRed],
    [40, 62, id.flowerWhite],
  ];
  for (const [fx, fz, col] of flowers) {
    const fy = grid.surfaceY(fx, fz);
    const surfaceBlock = fy >= 0 ? grid.get(fx, fy, fz) : 0;
    if (
      fy >= groundY &&
      (surfaceBlock === id.grass || surfaceBlock === id.grassLight || surfaceBlock === id.moss)
    ) {
      grid.set(fx, fy + 1, fz, id.leaf);
      grid.box(fx, fy + 2, fz, fx + 1, fy + 2, fz + 1, col);
    }
  }

  return { grid, palette };
}

// ── Scene: Floating Voxel Mini-Islets ───────────────────────────────────────

function buildMiniIslet(variant) {
  const { id, palette } = makePalette();
  const grid = createGrid(44, 52, 44);
  const cx = 22;
  const cz = 22;
  const topY = 28;
  const radius = variant === "left" ? 12 : 10;

  for (let z = 6; z < 38; z += 2) {
    for (let x = 6; x < 38; x += 2) {
      const dist = radius - Math.hypot(x - cx, z - cz) + (valueNoise2(x / 6, z / 6, variant === "left" ? 201 : 211) - 0.5) * 3;
      if (dist <= 0) continue;
      const bottom = Math.max(4, Math.floor((topY - 4 - dist * 1.8) / 2) * 2);
      grid.box(x, bottom, z, x + 1, topY - 4, z + 1, (ix, iy) =>
        iy < bottom + 6 ? id.rockDeep : hash2(ix, iy, 222) > 0.5 ? id.rockCool : id.rock
      );
      grid.box(x, topY - 4, z, x + 1, topY - 2, z + 1, id.soil);
      grid.box(x, topY - 1, z, x + 1, topY, z + 1, hash2(x, z, 223) > 0.55 ? id.grassLight : id.grass);
    }
  }

  if (variant === "left") {
    // Tiny voxel sakura sapling!
    grid.box(cx - 1, topY + 1, cz - 1, cx + 1, topY + 8, cz + 1, id.soilDark);
    for (let z = cz - 7; z <= cz + 7; z += 2) {
      for (let y = topY + 7; y <= topY + 17; y += 2) {
        for (let x = cx - 7; x <= cx + 7; x += 2) {
          if (Math.hypot((x - cx) / 6.5, (y - (topY + 11.5)) / 5.2, (z - cz) / 6.5) <= 1) {
            grid.box(x, y, z, x + 1, y + 1, z + 1, y > topY + 12 ? id.sakuraLight : id.sakura);
          }
        }
      }
    }
  } else {
    // Tiny stone cairn & glowing crystal!
    grid.box(cx - 3, topY + 1, cz - 2, cx + 2, topY + 3, cz + 2, id.stone);
    grid.box(cx - 1, topY + 4, cz - 1, cx + 1, topY + 7, cz + 1, id.crystal);
    grid.box(cx + 3, topY + 1, cz + 2, cx + 5, topY + 3, cz + 4, id.leaf);
  }
  return { grid, palette };
}

// ── Scene: Chunky Sylf World Pillow Clouds ──────────────────────────────────

function pillow(grid, x0, y0, z0, w, h, d, radius, value) {
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;
  const cx = x0 + hx;
  const cy = y0 + hy;
  const cz = z0 + hz;
  for (let z = z0; z < z0 + d; z++) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const dx = Math.max(0, Math.abs(x + 0.5 - cx) - hx + radius);
        const dy = Math.max(0, Math.abs(y + 0.5 - cy) - hy + radius);
        const dz = Math.max(0, Math.abs(z + 0.5 - cz) - hz + radius);
        if (dx * dx + dy * dy + dz * dz <= radius * radius) grid.set(x, y, z, value);
      }
    }
  }
}

function buildCloud(variant) {
  const palette = [
    null,
    { color: hex("#f5f1f8"), emissive: 0 },
    { color: hex("#ffffff"), emissive: 0 },
    { color: hex("#ebe5f4"), emissive: 0 },
  ];
  const grid = variant === "a" ? createGrid(150, 74, 60) : createGrid(110, 54, 44);
  const blocks =
    variant === "a"
      ? [
          [10, 8, 16, 42, 14, 28],
          [40, 6, 10, 58, 20, 38],
          [94, 8, 16, 46, 14, 26],
          [34, 24, 16, 30, 16, 26],
          [60, 24, 12, 38, 26, 34],
          [96, 20, 18, 24, 12, 22],
          [70, 48, 18, 24, 14, 22],
        ]
      : [
          [6, 6, 12, 34, 12, 22],
          [32, 4, 8, 46, 18, 30],
          [72, 8, 12, 30, 10, 20],
          [36, 20, 12, 30, 16, 22],
          [62, 20, 14, 14, 9, 16],
        ];
  blocks.forEach(([x, y, z, w, h, d], idx) =>
    pillow(grid, x, y, z, w, h, d, Math.min(6, Math.floor(h / 2) - 1), 1 + (idx % 3))
  );
  return { grid, palette };
}

// ── Amanatides-Woo Voxel Ray Tracer ─────────────────────────────────────────

function trace(grid, origin, direction, maximum, hit) {
  const { nx, ny, nz, cells } = grid;
  let tMin = 0;
  let tMax = maximum;
  const bounds = [nx, ny, nz];
  for (let axis = 0; axis < 3; axis++) {
    const d = direction[axis];
    if (Math.abs(d) < 1e-9) {
      if (origin[axis] < 0 || origin[axis] >= bounds[axis]) return false;
      continue;
    }
    let a = (0 - origin[axis]) / d;
    let b = (bounds[axis] - origin[axis]) / d;
    if (a > b) {
      const swap = a;
      a = b;
      b = swap;
    }
    tMin = Math.max(tMin, a);
    tMax = Math.min(tMax, b);
    if (tMin > tMax) return false;
  }
  let t = tMin + 1e-5;
  let x = Math.min(nx - 1, Math.max(0, Math.floor(origin[0] + direction[0] * t)));
  let y = Math.min(ny - 1, Math.max(0, Math.floor(origin[1] + direction[1] * t)));
  let z = Math.min(nz - 1, Math.max(0, Math.floor(origin[2] + direction[2] * t)));
  const stepX = direction[0] > 0 ? 1 : -1;
  const stepY = direction[1] > 0 ? 1 : -1;
  const stepZ = direction[2] > 0 ? 1 : -1;
  const deltaX = Math.abs(1 / direction[0]);
  const deltaY = Math.abs(1 / direction[1]);
  const deltaZ = Math.abs(1 / direction[2]);
  let nextX = ((stepX > 0 ? x + 1 : x) - origin[0]) / direction[0];
  let nextY = ((stepY > 0 ? y + 1 : y) - origin[1]) / direction[1];
  let nextZ = ((stepZ > 0 ? z + 1 : z) - origin[2]) / direction[2];
  if (!Number.isFinite(nextX)) nextX = Infinity;
  if (!Number.isFinite(nextY)) nextY = Infinity;
  if (!Number.isFinite(nextZ)) nextZ = Infinity;
  let axis = -1;
  for (;;) {
    const cell = cells[x + nx * (y + ny * z)];
    if (cell !== 0) {
      hit.cell = cell;
      hit.x = x;
      hit.y = y;
      hit.z = z;
      hit.axis = axis;
      hit.t = t;
      hit.sign = axis === 0 ? -stepX : axis === 1 ? -stepY : -stepZ;
      return true;
    }
    if (nextX < nextY && nextX < nextZ) {
      x += stepX;
      t = nextX;
      nextX += deltaX;
      axis = 0;
      if (x < 0 || x >= nx) return false;
    } else if (nextY < nextZ) {
      y += stepY;
      t = nextY;
      nextY += deltaY;
      axis = 1;
      if (y < 0 || y >= ny) return false;
    } else {
      z += stepZ;
      t = nextZ;
      nextZ += deltaZ;
      axis = 2;
      if (z < 0 || z >= nz) return false;
    }
    if (t > maximum) return false;
  }
}

function occupied(grid, x, y, z) {
  const { nx, ny, nz, cells } = grid;
  return x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && cells[x + nx * (y + ny * z)] !== 0;
}

function project(camera, point, width, height) {
  const forward = normalize([
    camera.target[0] - camera.position[0],
    camera.target[1] - camera.position[1],
    camera.target[2] - camera.position[2],
  ]);
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const offset = [
    point[0] - camera.position[0],
    point[1] - camera.position[1],
    point[2] - camera.position[2],
  ];
  const depth = dot(offset, forward);
  const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
  const x = dot(offset, right) / depth / (halfHeight * (width / height));
  const y = dot(offset, up) / depth / halfHeight;
  return { x: +((x + 1) / 2).toFixed(4), y: +((1 - y) / 2).toFixed(4) };
}

function renderModel(grid, palette, lighting, camera, width, height, samples, options = {}) {
  const random = seeded(options.seed ?? 7);
  const pixels = new Uint8Array(width * height * 4);
  const forward = normalize([
    camera.target[0] - camera.position[0],
    camera.target[1] - camera.position[1],
    camera.target[2] - camera.position[2],
  ]);
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const aspect = width / height;
  const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
  const sun = normalize(lighting.sunDirection);
  const sunColor = hex(lighting.sunColor).map((v) => v * lighting.sunPower);
  const ambientUp = hex(lighting.ambientUp).map((v) => v * lighting.ambientPower);
  const ambientDown = hex(lighting.ambientDown).map((v) => v * lighting.ambientPower);
  const lights = (grid.lights ?? []).map((l) => ({
    ...l,
    color: hex(l.color).map((v) => v * lighting.lanternPower * l.power),
  }));
  const fill = options.fill ?? 0;
  const smooth = options.smooth ?? 0;
  const hit = {};
  const probe = {};

  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let covered = 0;
      for (let s = 0; s < samples; s++) {
        const u = ((px + random()) / width) * 2 - 1;
        const v = 1 - ((py + random()) / height) * 2;
        const direction = normalize(add(add(forward, right, u * halfHeight * aspect), up, v * halfHeight));
        if (!trace(grid, camera.position, direction, 1e5, hit)) continue;
        covered++;
        const entry = palette[hit.cell];
        const face = [0, 0, 0];
        if (hit.axis >= 0) face[hit.axis] = hit.sign;
        else face[1] = 1;
        const point = [
          camera.position[0] + direction[0] * hit.t,
          camera.position[1] + direction[1] * hit.t,
          camera.position[2] + direction[2] * hit.t,
        ];
        const start = add(point, face, 0.02);

        let normal = face;
        if (smooth) {
          let gx = 0;
          let gy = 0;
          let gz = 0;
          for (let dz = -smooth; dz <= smooth; dz++) {
            for (let dy = -smooth; dy <= smooth; dy++) {
              for (let dx = -smooth; dx <= smooth; dx++) {
                if (occupied(grid, hit.x + dx, hit.y + dy, hit.z + dz)) {
                  gx -= dx;
                  gy -= dy;
                  gz -= dz;
                }
              }
            }
          }
          normal = normalize([gx + face[0] * 2, gy + face[1] * 2, gz + face[2] * 2]);
        }

        let shade = entry.color;
        // Soft chiselled voxel bevel edge highlight.
        const axisA = (hit.axis + 1) % 3;
        const axisB = (hit.axis + 2) % 3;
        const local = [point[0] - hit.x, point[1] - hit.y, point[2] - hit.z];
        const cell = [hit.x, hit.y, hit.z];
        let edge = 0;
        for (const axis of smooth ? [] : [axisA, axisB]) {
          if (axis < 0) continue;
          for (const side of [-1, 1]) {
            const near = side < 0 ? local[axis] : 1 - local[axis];
            if (near > 0.28) continue;
            const neighbour = [...cell];
            neighbour[axis] += side;
            const above = [...cell];
            if (hit.axis >= 0) above[hit.axis] += hit.sign;
            const across = [...above];
            across[axis] += side;
            if (
              !occupied(grid, neighbour[0], neighbour[1], neighbour[2]) &&
              !occupied(grid, across[0], across[1], across[2])
            ) {
              edge = Math.max(edge, 1 - near / 0.28);
            }
          }
        }

        let light = [0, 0, 0];
        const facing = dot(normal, sun);
        if (facing > 0) {
          const spread = lighting.sunSpread;
          const jitter = normalize([
            sun[0] + (random() - 0.5) * spread,
            sun[1] + (random() - 0.5) * spread,
            sun[2] + (random() - 0.5) * spread,
          ]);
          const blocked = trace(grid, start, jitter, 420, probe);
          light = add(light, sunColor, facing * (blocked ? (options.translucent ?? 0) : 1));
        }

        // Hemisphere ambient occlusion (2 samples per camera ray).
        for (let bounce = 0; bounce < 2; bounce++) {
          const a = 2 * Math.PI * random();
          const z = Math.sqrt(random());
          const radial = Math.sqrt(1 - z * z);
          const tangent =
            Math.abs(normal[1]) < 0.9
              ? normalize(cross(normal, [0, 1, 0]))
              : normalize(cross(normal, [1, 0, 0]));
          const bitangent = cross(normal, tangent);
          const ray = normalize(
            add(add(add([0, 0, 0], normal, z), tangent, radial * Math.cos(a)), bitangent, radial * Math.sin(a))
          );
          const blocked = trace(grid, start, ray, options.occlusion ?? 26, probe);
          const skyBounce = mix(ambientDown, ambientUp, ray[1] * 0.5 + 0.5);
          if (!blocked) light = add(light, skyBounce, 0.5);
          else light = add(light, mul(skyBounce, palette[probe.cell].color), 0.5 * (0.5 + fill));
        }

        // Local warm lantern point lights.
        if (lighting.lanternPower > 0.01) {
          for (const lamp of lights) {
            const offset = [lamp.at[0] - start[0], lamp.at[1] - start[1], lamp.at[2] - start[2]];
            const distance = Math.hypot(offset[0], offset[1], offset[2]);
            if (distance > lamp.reach) continue;
            const toward = [offset[0] / distance, offset[1] / distance, offset[2] / distance];
            const litDot = dot(normal, toward);
            if (litDot <= 0) continue;
            if (!trace(grid, start, toward, distance - 2.5, probe)) {
              light = add(light, lamp.color, (litDot * (1 - distance / lamp.reach) ** 2 * 30) / (distance + 6));
            }
          }
        }

        shade = mix(shade, [1, 1, 1], edge * 0.09);
        let color = mul(shade, light);
        if (entry.emissive) {
          const mult = entry.alwaysGlow ? 0.65 : lighting.lanternPower;
          color = add(color, entry.color, entry.emissive * mult);
        }
        r += color[0];
        g += color[1];
        b += color[2];
      }

      const offset = (py * width + px) * 4;
      if (covered) {
        pixels[offset] = Math.round(tone(r / covered) * 255);
        pixels[offset + 1] = Math.round(tone(g / covered) * 255);
        pixels[offset + 2] = Math.round(tone(b / covered) * 255);
        pixels[offset + 3] = Math.round((covered / samples) * 255);
      }
    }
  }
  return pixels;
}

// ── Lighting & Plate Specifications ─────────────────────────────────────────

const ISLAND_CAMERA = {
  position: [164, 146, 336],
  target: [80, 57, 74],
  fov: 25.5,
};

const LIGHTING_LIT = {
  sunDirection: [-0.56, 0.72, 0.42],
  sunColor: "#ffe4c0",
  sunPower: 1.38,
  sunSpread: 0.14,
  ambientUp: "#aab8f2",
  ambientDown: "#857399",
  ambientPower: 0.86,
  lanternPower: 1.75,
};

const LIGHTING_DIM = {
  sunDirection: [-0.5, 0.68, 0.48],
  sunColor: "#b4c5f5",
  sunPower: 0.9,
  sunSpread: 0.18,
  ambientUp: "#7f92db",
  ambientDown: "#5b517a",
  ambientPower: 0.74,
  lanternPower: 0.05,
};

const CLOUD_LIGHTING = {
  sunDirection: [-0.6, 0.58, 0.52],
  sunColor: "#ffdec4",
  sunPower: 1.35,
  sunSpread: 0.2,
  ambientUp: "#c2bce8",
  ambientDown: "#8b7eb2",
  ambientPower: 0.85,
  lanternPower: 0,
};

const JOBS = [
  {
    name: "voxel-island-lit",
    kind: "island",
    width: 840,
    height: 760,
    lighting: LIGHTING_LIT,
    camera: ISLAND_CAMERA,
    options: { seed: 11 },
  },
  {
    name: "voxel-island-dim",
    kind: "island",
    width: 840,
    height: 760,
    lighting: LIGHTING_DIM,
    camera: ISLAND_CAMERA,
    options: { seed: 11 },
  },
  {
    name: "voxel-islet-left",
    kind: "islet-left",
    width: 180,
    height: 196,
    lighting: LIGHTING_LIT,
    camera: { position: [62, 58, 108], target: [22, 26, 22], fov: 28 },
    options: { seed: 13 },
  },
  {
    name: "voxel-islet-right",
    kind: "islet-right",
    width: 156,
    height: 168,
    lighting: LIGHTING_LIT,
    camera: { position: [-14, 54, 102], target: [22, 23, 22], fov: 28 },
    options: { seed: 17 },
  },
  {
    name: "voxel-cloud-a",
    kind: "cloud-a",
    width: 300,
    height: 150,
    lighting: CLOUD_LIGHTING,
    camera: { position: [100, 84, 380], target: [75, 34, 30], fov: 13 },
    options: { seed: 3, occlusion: 12, fill: 0.92, smooth: 3, translucent: 0.55 },
  },
  {
    name: "voxel-cloud-b",
    kind: "cloud-b",
    width: 220,
    height: 110,
    lighting: CLOUD_LIGHTING,
    camera: { position: [70, 66, 290], target: [55, 26, 22], fov: 13 },
    options: { seed: 5, occlusion: 12, fill: 0.92, smooth: 3, translucent: 0.55 },
  },
];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

function encodePngRgba(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  const row = Buffer.alloc(stride);
  const previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    rgba.subarray(y * stride, (y + 1) * stride).forEach((v, idx) => {
      row[idx] = v;
    });
    const offset = y * (stride + 1);
    raw[offset] = 4;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? row[i - 4] : 0;
      const b = previous[i];
      const c = i >= 4 ? previous[i - 4] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      raw[offset + 1 + i] = (row[i] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
    }
    row.copy(previous);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function runJob(job, spp) {
  let built;
  if (job.kind === "island") built = buildSanctuaryIsland();
  else if (job.kind === "islet-left") built = buildMiniIslet("left");
  else if (job.kind === "islet-right") built = buildMiniIslet("right");
  else if (job.kind === "cloud-a") built = buildCloud("a");
  else built = buildCloud("b");

  const pixels = renderModel(
    built.grid,
    built.palette,
    job.lighting,
    job.camera,
    job.width,
    job.height,
    spp,
    job.options
  );

  const outPath = path.join(OUT_DIR, `${job.name}.webp`);
  const tmpPng = path.join(os.tmpdir(), `${job.name}-${process.pid}.png`);
  fs.writeFileSync(tmpPng, encodePngRgba(job.width, job.height, pixels));
  try {
    execFileSync("cwebp", ["-quiet", "-q", "88", "-alpha_q", "95", "-m", "6", tmpPng, "-o", outPath]);
  } finally {
    fs.rmSync(tmpPng, { force: true });
  }

  return {
    file: `${job.name}.webp`,
    width: job.width,
    height: job.height,
    bytes: fs.statSync(outPath).size,
  };
}

if (!isMainThread) {
  const { job, spp } = workerData;
  const result = await runJob(job, spp);
  parentPort.postMessage(result);
} else {
  const sppArg = process.argv.find((a) => a.startsWith("--spp="));
  const spp = Number(sppArg ? sppArg.split("=")[1] : 20);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const started = Date.now();
  const concurrency = Math.max(2, Math.min(JOBS.length, os.cpus().length - 1));
  let next = 0;
  const results = [];

  await new Promise((resolve, reject) => {
    const launch = () => {
      if (next >= JOBS.length) {
        if (results.length === JOBS.length) resolve();
        return;
      }
      const job = JOBS[next++];
      const worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: { job, spp },
      });
      worker.on("message", (msg) => {
        results.push(msg);
        console.log(`${msg.file} ${msg.width}x${msg.height} ${(msg.bytes / 1024).toFixed(1)} KB`);
        launch();
      });
      worker.on("error", reject);
    };
    for (let i = 0; i < concurrency; i++) launch();
  });

  // Project 3D anchors into exact plate percentages for zero-drift DOM placement.
  const islandJob = JOBS[0];
  const anchors = Object.fromEntries(
    Object.entries(ISLAND_ANCHORS_3D).map(([key, pt]) => [
      key,
      project(ISLAND_CAMERA, pt, islandJob.width, islandJob.height),
    ])
  );

  fs.writeFileSync(
    META_OUT,
    `// Generated by scripts/assets/render-auth-voxel-island.mjs. Do not edit by hand.
export const VOXEL_ISLAND_SIZE = { width: ${islandJob.width}, height: ${islandJob.height} } as const;

export const VOXEL_ISLAND_ANCHORS = ${JSON.stringify(anchors, null, 2)} as const;
`
  );

  const totalKb = results.reduce((sum, r) => sum + r.bytes, 0) / 1024;
  console.log(`Baked ${results.length} plates (${totalKb.toFixed(1)} KB total) in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}
