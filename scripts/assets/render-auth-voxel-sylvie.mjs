/**
 * Reproducible 3D voxel ray tracer for Sylvie (the hooded celestial ghost
 * companion) on the Sylf authentication Floating Sanctuary.
 *
 * Uses the exact same Amanatides-Woo voxel tracer, sun direction, and soft
 * hemisphere AO lighting as `render-auth-voxel-island.mjs` so Sylvie fits
 * seamlessly into the Sylf World voxel island.
 *
 * Outputs 4 compact WebP sprites into `public/auth/`:
 *   - voxel-sylvie-reading.webp  (focused reading with open voxel star-book)
 *   - voxel-sylvie-curious.webp  (curious asymmetric eyes when filling email)
 *   - voxel-sylvie-sleepy.webp   (closed sleepy eyes for password privacy)
 *   - voxel-sylvie-hello.webp    (happy waving greeting with gold sparkles)
 *
 * Run: node scripts/assets/render-auth-voxel-sylvie.mjs [--spp=24]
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
  const x = v * 1.05;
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
    ellipsoid(cx, cy, cz, rx, ry, rz, value) {
      for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) {
        for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
          for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
            const dx = (x - cx) / rx;
            const dy = (y - cy) / ry;
            const dz = (z - cz) / rz;
            if (dx * dx + dy * dy + dz * dz <= 1) {
              this.set(x, y, z, typeof value === "function" ? value(x, y, z) : value);
            }
          }
        }
      }
    },
  };
}

// ── Sylvie Palette (canonical ORIGINAL colors from companion/model.ts) ───────

const SYLVIE_COLORS = {
  ivory: "#fff7e8",
  cream: "#f3e6d8",
  fold: "#d9cddf",
  periwinkle: "#8791f0",
  periwinkleDeep: "#5a63c4",
  ribbonLight: "#b4b9ff",
  face: "#1d213d",
  faceShade: "#161931",
  body: "#282e52",
  bodyLight: "#3e4572",
  gold: "#e6ab76",
  goldDeep: "#be855c",
  goldLight: "#ffe3a8",
  gem: "#7784ff",
  eyeCore: "#f7fdff",
  eyeGlow: "#96b5ff",
  eyeBlue: "#6276f2",
  blush: "#eb93b6",
  bookCover: "#2f3561",
  bookPages: "#fff4df",
};

function makePalette() {
  const names = Object.keys(SYLVIE_COLORS);
  const id = Object.fromEntries(names.map((n, i) => [n, i + 1]));
  const palette = [
    null,
    ...names.map((name) => ({
      name,
      color: hex(SYLVIE_COLORS[name]),
      emissive:
        name === "eyeCore"
          ? 1.55
          : name === "eyeGlow"
            ? 1.05
            : name === "eyeBlue"
              ? 0.55
              : name === "goldLight"
                ? 0.42
                : name === "gem"
                  ? 0.65
                  : name === "bookPages"
                    ? 0.14
                    : name === "blush"
                      ? 0.25
                      : 0,
    })),
  ];
  return { id, palette };
}

// ── 3D Voxel Sylvie Sculpt ───────────────────────────────────────────────────

/**
 * Builds Sylvie in a 68x84x58 voxel grid centered at (34, y, 28).
 * Pose: "reading" | "curious" | "sleepy" | "hello"
 */
function buildVoxelSylvie(pose) {
  const { id, palette } = makePalette();
  const grid = createGrid(68, 84, 58);
  const cx = 34;
  const cz = 28;
  const holdingBook = pose !== "hello";

  // 1. Floating ghost feet & dark-indigo spirit body (y = 8..31).
  // Two cute tapered floating ghost legs.
  for (const side of [-1, 1]) {
    const lx = cx + side * 3;
    grid.box(lx - 1, 9, cz - 1, lx + 1, 10, cz + 1, id.body);
    grid.box(lx - 2, 11, cz - 2, lx + 2, 16, cz + 2, (x) =>
      x === lx + side * 2 ? id.bodyLight : id.body
    );
  }
  // Core torso.
  grid.box(cx - 5, 16, cz - 4, cx + 5, 30, cz + 4, (x, _, z) =>
    z === cz + 4 && Math.abs(x - cx) <= 2 ? id.bodyLight : id.body
  );

  // 2. Periwinkle back cloak tail (gives rich depth from 3/4 view).
  for (let y = 11; y <= 28; y++) {
    const t = (28 - y) / 17;
    const halfW = Math.round(6 + t * 5.5);
    const backZ = Math.round(cz - 5 - t * 3.5);
    grid.box(cx - halfW, y, backZ, cx + halfW, y, cz - 4, (x) =>
      Math.abs(x - cx) >= halfW - 1 ? id.periwinkleDeep : id.periwinkle
    );
  }

  // 3. Swept ivory & gold front cloak panels fanning left & right (y = 10..29).
  for (const side of [-1, 1]) {
    for (let y = 10; y <= 29; y++) {
      const t = (29 - y) / 19; // 0 at chest, 1 at tips
      const inner = Math.round(1 + t * 6.5);
      const outer = Math.round(5.5 + t * 10);
      const zFront = Math.round(cz + 4 - t * 1.5);
      const zBack = Math.round(cz + 1 - t * 2.5);
      for (let d = inner; d <= outer; d++) {
        const x = cx + side * d;
        const isRim = d === inner || d === outer || y === 10;
        const col = isRim ? id.gold : d > inner + 2 && t > 0.35 ? id.ivory : id.cream;
        grid.box(x, y, zBack, x, y, zFront, col);
      }
    }
  }

  // 4. Iconic looping side ribbons (smooth closed cream + periwinkle ribbon bows).
  for (const side of [-1, 1]) {
    // Upper cream ribbon wing flaring out smoothly from shoulder.
    for (let step = 0; step <= 10; step++) {
      const t = step / 10;
      const x = cx + side * (7 + step);
      const yTop = Math.round(28 - t * 3.5);
      const yBot = Math.round(24.5 - t * 2.5);
      const zMid = Math.round(cz - 1 - t * 1.2);
      grid.box(x, yBot, zMid - 1, x, yTop, zMid + 2, (_, y) =>
        y === yTop || y === yBot ? id.gold : id.ivory
      );
    }
    // Closed periwinkle ribbon loop arcing smoothly out and curving back into the cloak!
    for (let a = 0; a <= 28; a++) {
      const ang = (a / 28) * Math.PI * 1.75 - 0.55;
      const x = Math.round(cx + side * (15 + Math.cos(ang) * 5.8));
      const y = Math.round(21.5 + Math.sin(ang) * 4.2);
      const z = Math.round(cz - 2 + Math.sin(ang) * 1.2);
      grid.box(x - 1, y - 1, z - 1, x + 1, y + 1, z + 1, (_, yy) =>
        yy > y ? id.ribbonLight : yy < y ? id.periwinkleDeep : id.periwinkle
      );
    }
  }

  // 5. Gold shoulder collar & diamond chest clasp with glowing periwinkle gem!
  grid.box(cx - 7, 29, cz + 2, cx + 7, 30, cz + 5, id.gold);
  // Diamond clasp at (cx, 28, cz + 6).
  for (let dy = -3; dy <= 3; dy++) {
    const span = 3 - Math.abs(dy);
    for (let dx = -span; dx <= span; dx++) {
      const isCenter = Math.abs(dx) + Math.abs(dy) <= 1;
      grid.box(
        cx + dx,
        28 + dy,
        cz + 5,
        cx + dx,
        28 + dy,
        cz + 7,
        isCenter ? id.gem : Math.abs(dx) + Math.abs(dy) === 3 ? id.gold : id.goldLight
      );
    }
  }

  // 6. Iconic Cozy Rounded-Peak Celestial Hood (y = 31..55).
  for (let y = 31; y <= 55; y++) {
    const t = (y - 31) / 24; // 0 at chin, 1 at crown
    // Wide around cheeks (t ~ 0.2), softly domed arch into a gentle cozy peak!
    const widthProfile =
      t < 0.22
        ? 14.5 + (t / 0.22) * 3.0
        : 17.5 * Math.pow(Math.max(0, 1 - (t - 0.22) / 0.8), 0.56);
    const rx = Math.max(2.2, widthProfile);
    const rz = Math.max(2.2, rx * 0.84);

    for (let z = Math.floor(cz - rz - 2); z <= Math.ceil(cz + rz + 2); z++) {
      for (let x = Math.floor(cx - rx - 2); x <= Math.ceil(cx + rx + 2); x++) {
        const nx = (x - cx) / rx;
        const nz = (z - cz) / rz;
        const dist2 = nx * nx + nz * nz;
        if (dist2 > 1.0) continue;

        // Soft arched front face opening carved into z > cz + 3.
        const faceH = (y - 32.5) / 17.5; // 0 at chin, 1 at top of face arch
        const archHalfW =
          faceH >= 0 && faceH <= 1
            ? Math.max(0, 11.6 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, faceH - 0.16) / 0.84, 1.55)), 0.65))
            : -1;
        const inFaceArch = archHalfW > 0 && Math.abs(x - cx) <= archHalfW;

        if (inFaceArch && z > cz + 3) continue;

        if (inFaceArch && z >= cz - 4 && z <= cz + 3) {
          grid.set(x, y, z, z === cz + 3 ? id.face : id.faceShade);
          continue;
        }

        const nearArchRim =
          archHalfW >= 0 &&
          z >= cz + 3 &&
          Math.abs(Math.abs(x - cx) - archHalfW) <= 1.8 &&
          y >= 31 &&
          y <= 51;
        const bottomRim = y <= 32 && z >= cz - 2;
        const innerLining = dist2 < 0.72 && z >= cz + 1 && y < 50;
        const sideBlueFlap =
          y >= 32 &&
          y <= 43 &&
          Math.abs(x - cx) >= rx - 2.6 &&
          z >= cz - 3 &&
          z <= cz + 4;

        let col = id.ivory;
        if (nearArchRim || bottomRim) col = id.gold;
        else if (sideBlueFlap) col = z > cz + 1 ? id.periwinkle : id.periwinkleDeep;
        else if (innerLining) col = id.periwinkle;
        else if (z < cz - 2 || y < 38) col = id.cream;
        else if (Math.abs(x - cx) > rx * 0.72) col = id.fold;

        grid.set(x, y, z, col);
      }
    }
  }

  // Extra periwinkle outer hood flare flaps on lower left/right (iconic wing-like silhouette).
  for (const side of [-1, 1]) {
    for (let y = 32; y <= 41; y++) {
      const flare = Math.round((41 - y) * 0.35);
      const x0 = cx + side * (15 + flare);
      grid.box(x0 - 1, y, cz - 3, x0 + 1, y, cz + 2, (x) =>
        Math.abs(x - cx) >= 16 + flare ? id.periwinkleDeep : id.periwinkle
      );
    }
  }

  // Solid recessed midnight-indigo face plane so eyes sit crisply inside the shadow of the hood.
  for (let y = 33; y <= 48; y++) {
    const faceH = (y - 32.5) / 17.5;
    const archHalfW = Math.floor(
      Math.max(0, 10.8 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, faceH - 0.16) / 0.84, 1.55)), 0.65))
    );
    if (archHalfW > 0) {
      grid.box(cx - archHalfW, y, cz - 1, cx + archHalfW, y, cz + 3, id.face);
    }
  }

  // 7. Expressive Voxel Glowing Eyes (at z = cz + 4, right on the dark face void).
  const ez = cz + 4;
  const ey = 41;
  const drawOpenDiamondEye = (ex, eyeY, big) => {
    if (big) {
      // 4x6 luminous diamond-spindle eye with bright white star center!
      grid.box(ex - 1, eyeY - 2, ez, ex + 1, eyeY + 2, ez, id.eyeGlow);
      grid.set(ex, eyeY + 3, ez, id.eyeBlue);
      grid.set(ex, eyeY - 3, ez, id.eyeBlue);
      grid.set(ex - 2, eyeY, ez, id.eyeBlue);
      grid.set(ex + 2, eyeY, ez, id.eyeBlue);
      grid.box(ex, eyeY - 1, ez, ex, eyeY + 1, ez, id.eyeCore);
      grid.set(ex - 1, eyeY + 1, ez, id.eyeCore);
    } else {
      // Compact curious right eye.
      grid.box(ex - 1, eyeY - 1, ez, ex + 1, eyeY + 1, ez, id.eyeGlow);
      grid.set(ex, eyeY, ez, id.eyeCore);
      grid.set(ex, eyeY + 2, ez, id.eyeBlue);
    }
  };

  if (pose === "reading") {
    // Focused downward-angled glowing diamond eyes reading the book!
    drawOpenDiamondEye(cx - 5, ey, true);
    drawOpenDiamondEye(cx + 5, ey, true);
    // Subtle focused brow bevel at inner top.
    grid.set(cx - 4, ey + 2, ez, id.face);
    grid.set(cx + 4, ey + 2, ez, id.face);
  } else if (pose === "curious") {
    // Iconic asymmetric curious eyes (wide left eye, cute smaller lower right eye).
    drawOpenDiamondEye(cx - 5, ey + 1, true);
    drawOpenDiamondEye(cx + 5, ey - 1, false);
  } else if (pose === "sleepy") {
    // Peaceful downward-curved closed eyes for password privacy.
    for (const side of [-1, 1]) {
      const ex = cx + side * 5;
      grid.set(ex - 2, ey, ez, id.eyeGlow);
      grid.set(ex - 1, ey - 1, ez, id.eyeCore);
      grid.set(ex, ey - 1, ez, id.eyeCore);
      grid.set(ex + 1, ey - 1, ez, id.eyeCore);
      grid.set(ex + 2, ey, ez, id.eyeGlow);
    }
  } else if (pose === "hello") {
    // Cheerful happy ^ ^ smiling glowing eyes + soft cheek blushes!
    for (const side of [-1, 1]) {
      const ex = cx + side * 5;
      grid.set(ex - 2, ey - 1, ez, id.eyeGlow);
      grid.set(ex - 1, ey, ez, id.eyeCore);
      grid.set(ex, ey + 1, ez, id.eyeCore);
      grid.set(ex + 1, ey, ez, id.eyeCore);
      grid.set(ex + 2, ey - 1, ez, id.eyeGlow);
      // Cute rosy cheek dot.
      grid.box(ex + side * 2, ey - 4, ez, ex + side * 3, ey - 4, ez, id.blush);
    }
  }

  // 8. Floating Golden Halo Ring & Iconic 4-Pointed Crown Star (closely framing the hood peak).
  const haloBaseY = 59;
  for (let deg = 0; deg < 360; deg += 4) {
    const rad = (deg * Math.PI) / 180;
    const hx = Math.round(cx + Math.cos(rad) * 14);
    const hz = Math.round(cz + Math.sin(rad) * 8);
    const hy = Math.round(haloBaseY - Math.sin(rad) * 1.4);
    if (hz > cz + 5 && Math.abs(hx - cx) <= 3) continue;
    grid.box(hx, hy, hz, hx, hy + 1, hz, deg % 20 === 0 ? id.goldLight : id.gold);
  }
  // 4-Pointed Crown Star centered at (cx, 62, cz + 7).
  const sy = 62;
  const sz = cz + 7;
  for (let dy = -6; dy <= 6; dy++) {
    const w = dy === 0 ? 5 : Math.abs(dy) <= 1 ? 3 : Math.abs(dy) <= 2 ? 2 : Math.abs(dy) <= 4 ? 1 : 0;
    for (let dx = -w; dx <= w; dx++) {
      const isCore = Math.abs(dx) + Math.abs(dy) <= 2;
      const isEdge = Math.abs(dx) === w || Math.abs(dy) >= 5;
      grid.box(
        cx + dx,
        sy + dy,
        sz - (isCore ? 1 : 0),
        cx + dx,
        sy + dy,
        sz + (isCore ? 1 : 0),
        isCore ? id.goldLight : isEdge ? id.gold : id.goldLight
      );
    }
  }

  // 9. Action Props: Open Floating Voxel Star-Book OR Waving Arm & Sparkles!
  if (holdingBook) {
    // Open V-shaped voxel star-book floating cleanly at front chest (y = 17..25, z = cz + 9..15).
    const by = 18;
    const bz = cz + 11;
    // Spine.
    grid.box(cx, by - 1, bz - 1, cx, by + 5, bz + 1, id.gold);
    for (const side of [-1, 1]) {
      for (let d = 1; d <= 7; d++) {
        const x = cx + side * d;
        const zPage = bz + Math.round(d * 0.35);
        // Dark indigo cover on outside/bottom.
        grid.box(x, by - 1, zPage - 1, x, by + 5, zPage, id.bookCover);
        // Gold edge trim on bottom & outer edge.
        if (d === 7) grid.box(x, by - 1, zPage, x, by + 5, zPage + 1, id.gold);
        grid.set(x, by - 1, zPage + 1, id.gold);
        // Cream open pages on the inside face!
        if (d <= 6) {
          grid.box(x, by, zPage + 1, x, by + 4, zPage + 1, id.bookPages);
        }
      }
      // Glowing little gold star emblem on each open page!
      const sx = cx + side * 4;
      const szPage = bz + 2;
      grid.set(sx, by + 2, szPage + 1, id.goldLight);
      grid.set(sx, by + 3, szPage + 1, id.gold);
      grid.set(sx, by + 1, szPage + 1, id.gold);
      grid.set(sx - 1, by + 2, szPage + 1, id.gold);
      grid.set(sx + 1, by + 2, szPage + 1, id.gold);

      // Cute dark-indigo voxel mitten hands holding the book edges!
      grid.box(cx + side * 8, by + 1, bz + 1, cx + side * 9, by + 3, bz + 3, id.body);
      // Ivory sleeve connecting shoulder to hand.
      grid.box(cx + side * 7, by + 2, bz - 3, cx + side * 9, by + 4, bz, id.ivory);
    }
    // Gentle warm glow from the open book pages onto Sylvie's hood & cloak!
    grid.lights.push({ at: [cx, by + 4, bz + 5], reach: 30, power: 0.75, color: "#ffe4a8" });
  } else {
    // HELLO pose: cheerful raised waving right arm (clearly visible beside hood) + golden sparkles!
    for (let step = 0; step <= 11; step++) {
      const x = cx + 8 + Math.round(step * 1.15);
      const y = 25 + Math.round(step * 1.25);
      const z = cz + 5 + Math.round(step * 0.4);
      grid.box(
        x - 1,
        y - 1,
        z - 1,
        x + 1,
        y + 1,
        z + 1,
        step >= 9 ? id.body : step === 8 ? id.gold : id.ivory
      );
    }
    // Three tiny floating golden 4-point voxel sparkles!
    for (const [sx, sy2, sz2] of [
      [cx - 19, 53, cz + 6],
      [cx + 22, 52, cz + 7],
      [cx + 18, 20, cz + 8],
    ]) {
      grid.set(sx, sy2, sz2, id.goldLight);
      grid.set(sx - 1, sy2, sz2, id.gold);
      grid.set(sx + 1, sy2, sz2, id.gold);
      grid.set(sx, sy2 - 1, sz2, id.gold);
      grid.set(sx, sy2 + 1, sz2, id.gold);
    }
  }

  // Soft magical eye & crown star light.
  grid.lights.push({ at: [cx, 41, cz + 10], reach: 26, power: 0.65, color: "#b6cbff" });
  grid.lights.push({ at: [cx, 62, cz + 11], reach: 26, power: 0.6, color: "#ffe2a6" });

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

function renderModel(grid, palette, lighting, camera, width, height, samples) {
  const random = seeded(19);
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
    color: hex(l.color).map((v) => v * l.power),
  }));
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

        let shade = entry.color;
        const axisA = (hit.axis + 1) % 3;
        const axisB = (hit.axis + 2) % 3;
        const local = [point[0] - hit.x, point[1] - hit.y, point[2] - hit.z];
        const cell = [hit.x, hit.y, hit.z];
        let edge = 0;
        for (const axis of [axisA, axisB]) {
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
        const facing = dot(face, sun);
        if (facing > 0) {
          const jitter = normalize([
            sun[0] + (random() - 0.5) * lighting.sunSpread,
            sun[1] + (random() - 0.5) * lighting.sunSpread,
            sun[2] + (random() - 0.5) * lighting.sunSpread,
          ]);
          if (!trace(grid, start, jitter, 200, probe)) {
            light = add(light, sunColor, facing);
          }
        }

        for (let bounce = 0; bounce < 2; bounce++) {
          const a = 2 * Math.PI * random();
          const z = Math.sqrt(random());
          const radial = Math.sqrt(1 - z * z);
          const tangent =
            Math.abs(face[1]) < 0.9
              ? normalize(cross(face, [0, 1, 0]))
              : normalize(cross(face, [1, 0, 0]));
          const bitangent = cross(face, tangent);
          const ray = normalize(
            add(add(add([0, 0, 0], face, z), tangent, radial * Math.cos(a)), bitangent, radial * Math.sin(a))
          );
          const blocked = trace(grid, start, ray, 18, probe);
          const skyBounce = mix(ambientDown, ambientUp, ray[1] * 0.5 + 0.5);
          if (!blocked) light = add(light, skyBounce, 0.5);
          else light = add(light, mul(skyBounce, palette[probe.cell].color), 0.26);
        }

        for (const lamp of lights) {
          const offset = [lamp.at[0] - start[0], lamp.at[1] - start[1], lamp.at[2] - start[2]];
          const distance = Math.hypot(offset[0], offset[1], offset[2]);
          if (distance > lamp.reach) continue;
          const toward = [offset[0] / distance, offset[1] / distance, offset[2] / distance];
          const litDot = dot(face, toward);
          if (litDot <= 0) continue;
          if (!trace(grid, start, toward, distance - 1.5, probe)) {
            light = add(light, lamp.color, (litDot * (1 - distance / lamp.reach) ** 2 * 14) / (distance + 4));
          }
        }

        shade = mix(shade, [1, 1, 1], edge * 0.08);
        let color = mul(shade, light);
        if (entry.emissive) {
          color = add(color, entry.color, entry.emissive);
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

// ── PNG Encoding + WebP Conversion ──────────────────────────────────────────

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

// ── Camera & Lighting (matched to voxel-island-lit.webp!) ───────────────────

const WIDTH = 320;
const HEIGHT = 380;

// Slight 3/4 elevation matching the island camera so Sylvie stands right in the scene.
const SYLVIE_CAMERA = {
  position: [52, 66, 186],
  target: [34, 39, 28],
  fov: 25,
};

const SYLVIE_LIGHTING = {
  sunDirection: [-0.54, 0.7, 0.48],
  sunColor: "#ffe6c6",
  sunPower: 1.25,
  sunSpread: 0.16,
  ambientUp: "#b6c2f7",
  ambientDown: "#8b7da6",
  ambientPower: 0.88,
};

const POSES = ["reading", "curious", "sleepy", "hello"];

function runPose(pose, spp) {
  const { grid, palette } = buildVoxelSylvie(pose);
  const pixels = renderModel(grid, palette, SYLVIE_LIGHTING, SYLVIE_CAMERA, WIDTH, HEIGHT, spp);
  const outPath = path.join(OUT_DIR, `voxel-sylvie-${pose}.webp`);
  const tmpPng = path.join(os.tmpdir(), `voxel-sylvie-${pose}-${process.pid}.png`);
  fs.writeFileSync(tmpPng, encodePngRgba(WIDTH, HEIGHT, pixels));
  try {
    execFileSync("cwebp", ["-quiet", "-q", "90", "-alpha_q", "96", "-m", "6", tmpPng, "-o", outPath]);
  } finally {
    fs.rmSync(tmpPng, { force: true });
  }
  return {
    file: `voxel-sylvie-${pose}.webp`,
    width: WIDTH,
    height: HEIGHT,
    bytes: fs.statSync(outPath).size,
  };
}

if (!isMainThread) {
  const { pose, spp } = workerData;
  parentPort.postMessage(runPose(pose, spp));
} else {
  const sppArg = process.argv.find((a) => a.startsWith("--spp="));
  const spp = Number(sppArg ? sppArg.split("=")[1] : 24);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const started = Date.now();
  const results = [];
  await new Promise((resolve, reject) => {
    for (const pose of POSES) {
      const worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: { pose, spp },
      });
      worker.on("message", (msg) => {
        results.push(msg);
        console.log(`${msg.file} ${msg.width}x${msg.height} ${(msg.bytes / 1024).toFixed(1)} KB`);
        if (results.length === POSES.length) resolve();
      });
      worker.on("error", reject);
    }
  });
  const totalKb = results.reduce((sum, r) => sum + r.bytes, 0) / 1024;
  console.log(`Baked ${results.length} voxel Sylvie sprites (${totalKb.toFixed(1)} KB total) in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}
