/**
 * Clothes for the avatar, one draw each. Every piece is written in the avatar's own space, standing, facing -z, around
 * the pivot of the joint it rides on. Pieces that must give way to a seat or the wind carry extra shapes to blend to.
 */
import * as THREE from "three";
import type { WearSlot } from "../contracts";
import { Part, joinGeometry, morphOf } from "./rig";

/** How a hat treats the hair under it: clipped to its crown, or tucked right inside a hood. */
export type HairCover = "none" | "hat" | "hood";

interface Piece {
  slot: WearSlot;
  /** The joint's position in the standing avatar; the mesh's vertices are relative to it. */
  pivot: readonly [number, number, number];
  cover: HairCover;
  build(solid: Part, glow: Part): void;
  /** Shapes to blend to, in model space: `lift` as the wind takes it, `sit` out of the way of a seat. */
  lift?: (point: THREE.Vector3) => void;
  sit?: (point: THREE.Vector3) => void;
}

const HEAD = [0, 1.35, 0] as const;
const TORSO = [0, 0.76, 0] as const;
const WOOD = 0x624334;
const GOLD = 0xd9a94e;
const LEATHER = 0x9a6a42;
const LEATHER_DARK = 0x74492f;
const CREAM = 0xe9dfc4;

/** A box and its mirror image. */
function pair(p: Part, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number): void {
  p.box(x0, y0, z0, x1, y1, z1, hex);
  p.box(-x1, y0, z0, -x0, y1, z1, hex);
}

const head = (build: Piece["build"], cover: HairCover = "hat"): Piece => ({ slot: "head", pivot: HEAD, cover, build });

function beanie(p: Part, main: number, fold: number, stripe: number): void {
  p.box(-0.258, 1.722, -0.25, 0.258, 1.8, 0.262, fold);
  for (let x = -0.23; x < 0.22; x += 0.092) p.box(x, 1.726, -0.257, x + 0.036, 1.796, -0.248, main);
  p.box(-0.248, 1.795, -0.238, 0.248, 1.875, 0.25, main);
  p.box(-0.251, 1.825, -0.241, 0.251, 1.85, 0.253, stripe);
  p.box(-0.21, 1.87, -0.2, 0.21, 1.925, 0.21, main);
  p.box(-0.14, 1.92, -0.13, 0.14, 1.955, 0.14, main);
}

const wool = head((p) => {
  beanie(p, 0x4f8a90, 0x3f747c, CREAM);
  p.box(-0.065, 1.95, -0.06, 0.065, 2.04, 0.07, CREAM);
  p.box(-0.04, 2.035, -0.035, 0.04, 2.06, 0.045, CREAM);
});

const cat = head((p) => {
  beanie(p, 0xa58fb8, 0x8b769f, 0xb9a4ca);
  pair(p, 0.085, 1.91, -0.07, 0.24, 1.985, 0.05, 0xa58fb8);
  pair(p, 0.12, 1.98, -0.06, 0.225, 2.035, 0.04, 0xa58fb8);
  pair(p, 0.16, 2.03, -0.05, 0.21, 2.08, 0.03, 0xa58fb8);
  pair(p, 0.13, 1.935, -0.08, 0.2, 2.0, -0.06, 0xe7a3b0);
  pair(p, 0.16, 1.995, -0.07, 0.195, 2.035, -0.05, 0xe7a3b0);
});

const straw = head((p) => {
  const reed = 0xdcb86a;
  const weave = 0xc79f55;
  p.box(-0.4, 1.752, -0.34, 0.4, 1.792, 0.35, reed);
  p.box(-0.33, 1.753, -0.41, 0.33, 1.791, 0.42, reed);
  p.box(-0.3, 1.79, -0.3, 0.3, 1.8, 0.31, weave);
  p.box(-0.255, 1.79, -0.245, 0.255, 1.88, 0.26, reed);
  p.box(-0.263, 1.795, -0.253, 0.263, 1.838, 0.268, 0xc0503c);
  p.box(-0.2, 1.875, -0.19, 0.2, 1.93, 0.2, reed);
  p.box(-0.13, 1.925, -0.12, 0.13, 1.945, 0.13, weave);
});

const ribbon = head((p) => {
  const rose = 0xd9647a;
  const deep = 0xb04a62;
  // A band over the hair and a full bow to one side.
  p.box(-0.246, 1.792, -0.06, 0.246, 1.83, 0.012, rose);
  p.box(-0.224, 1.825, -0.06, 0.224, 1.866, 0.012, rose);
  p.box(-0.19, 1.86, -0.06, 0.19, 1.912, 0.012, rose);
  // Each loop opens wider than the knot it is tied from.
  p.box(-0.168, 1.905, -0.078, -0.108, 1.965, 0.018, deep);
  p.box(-0.21, 1.915, -0.066, -0.165, 1.965, 0.008, rose);
  p.box(-0.29, 1.905, -0.072, -0.205, 2.015, 0.012, rose);
  p.box(-0.111, 1.915, -0.066, -0.066, 1.965, 0.008, rose);
  p.box(-0.071, 1.905, -0.072, 0.014, 2.015, 0.012, rose);
  p.box(-0.2, 1.72, 0.2, -0.15, 1.91, 0.245, deep);
  p.box(-0.12, 1.76, 0.2, -0.07, 1.91, 0.24, rose);
  p.box(-0.21, 1.86, 0.0, -0.06, 1.915, 0.225, rose);
}, "none");

const hoodKeeper = head((p) => {
  const cloth = 0x4a5a72;
  const fold = 0x3b495f;
  /** A layer of the hood whose back corners step in. */
  const round = (half: number, y0: number, y1: number, front: number, back: number, hex: number): void => {
    p.box(-half, y0, front, half, y1, back - 0.045, hex);
    p.box(-half + 0.065, y0, back - 0.045, half - 0.065, y1, back, hex);
  };
  // Stepped in towards the crown, so it sits round the head like cloth and not like a crate.
  round(0.272, 1.8, 1.865, -0.235, 0.32, cloth);
  round(0.24, 1.86, 1.91, -0.22, 0.31, cloth);
  round(0.19, 1.905, 1.945, -0.19, 0.29, cloth);
  round(0.12, 1.94, 1.97, -0.13, 0.25, cloth);
  // The point droops behind instead of standing up.
  p.box(-0.1, 1.82, 0.3, 0.1, 1.9, 0.36, fold);
  p.box(-0.055, 1.75, 0.34, 0.055, 1.84, 0.39, fold);
  // Sides and back close right down to the mantle, so no hair shows. The back swells in two steps and tucks in at
  // the nape, so it is round from behind and not a flat wall.
  pair(p, 0.245, 1.38, -0.19, 0.295, 1.79, 0.19, cloth);
  pair(p, 0.215, 1.35, 0.185, 0.265, 1.79, 0.255, cloth);
  p.box(-0.22, 1.33, 0.253, 0.22, 1.81, 0.285, cloth);
  p.box(-0.165, 1.43, 0.28, 0.165, 1.79, 0.325, cloth);
  // A warm gold edge arching round the face, drawn to a soft peak over the brow.
  p.box(-0.075, 1.875, -0.285, 0.075, 1.915, -0.215, cloth);
  p.box(-0.075, 1.862, -0.295, 0.075, 1.89, -0.262, GOLD);
  p.box(-0.15, 1.842, -0.265, 0.15, 1.875, -0.215, GOLD);
  pair(p, 0.14, 1.815, -0.26, 0.215, 1.855, -0.21, GOLD);
  pair(p, 0.205, 1.76, -0.255, 0.265, 1.825, -0.2, GOLD);
  pair(p, 0.245, 1.42, -0.245, 0.29, 1.77, -0.19, GOLD);
  // The mantle over the shoulders.
  p.box(-0.34, 1.29, -0.04, 0.34, 1.37, 0.29, fold);
  p.box(-0.25, 1.29, 0.285, 0.25, 1.37, 0.335, fold);
  pair(p, 0.14, 1.285, -0.2, 0.33, 1.36, -0.03, fold);
  pair(p, 0.14, 1.27, -0.205, 0.33, 1.295, -0.17, GOLD);
  p.box(-0.04, 1.29, -0.2, 0.04, 1.36, -0.165, GOLD);
  pair(p, 0.04, 1.31, -0.19, 0.14, 1.345, -0.165, GOLD);
}, "hood");

function scarf(main: number, stripe: number): Piece {
  return {
    slot: "neck",
    pivot: TORSO,
    cover: "none",
    build(p) {
      pair(p, 0.085, 1.29, -0.17, 0.2, 1.39, 0.165, main);
      p.box(-0.175, 1.285, -0.205, 0.175, 1.375, -0.12, main);
      p.box(-0.17, 1.3, 0.11, 0.17, 1.385, 0.19, main);
      p.box(-0.19, 1.325, -0.212, 0.19, 1.35, -0.2, stripe);
      // Knot and one hanging end.
      p.box(0.02, 1.25, -0.235, 0.15, 1.33, -0.16, main);
      p.box(0.035, 1.03, -0.205, 0.14, 1.26, -0.165, main);
      p.box(0.033, 1.08, -0.208, 0.142, 1.11, -0.162, stripe);
      for (const x of [0.038, 0.078, 0.115]) p.box(x, 0.99, -0.2, x + 0.022, 1.035, -0.17, stripe);
    },
  };
}

const satchel: Piece = {
  slot: "back",
  pivot: TORSO,
  cover: "none",
  build(p) {
    p.box(0.02, 0.76, 0.15, 0.31, 1.03, 0.262, LEATHER);
    p.box(0.012, 0.92, 0.145, 0.318, 1.045, 0.275, LEATHER_DARK);
    p.box(0.14, 0.9, 0.27, 0.19, 0.95, 0.29, GOLD);
    p.box(0.05, 0.79, 0.26, 0.13, 0.87, 0.272, LEATHER_DARK);
    // The strap runs from the far shoulder across the chest and the back.
    for (let i = 0; i < 9; i++) {
      const x = -0.21 + i * 0.052;
      const y = 1.27 - i * 0.052;
      p.box(x - 0.028, y - 0.04, -0.172, x + 0.036, y + 0.035, -0.142, LEATHER_DARK);
      if (i < 6) p.box(x - 0.028, y - 0.04, 0.142, x + 0.036, y + 0.035, 0.17, LEATHER_DARK);
    }
    pair(p, 0.16, 0.85, -0.15, 0.248, 0.9, 0.16, LEATHER_DARK);
    p.box(-0.225, 1.31, -0.165, -0.17, 1.37, 0.16, LEATHER_DARK);
  },
  // Against a chair back the bag flattens to the body.
  sit(point) {
    if (point.z > 0.15) point.z = 0.15 + (point.z - 0.15) * 0.3;
  },
};

/** The collar line a cape hangs from. */
const HANG = 1.29;
const CAPE_PIVOT = [0, HANG, 0.165] as const;

function cape(band: (step: number) => number, collar: number, clasp: number, extra?: (p: Part, glow: Part) => void): Piece {
  return {
    slot: "back",
    pivot: CAPE_PIVOT,
    cover: "none",
    build(p, glow) {
      for (let i = 0; i < 6; i++) {
        const top = HANG - i * 0.125;
        const half = 0.27 + i * 0.022;
        p.box(-half, top - 0.125, 0.164, half, top, 0.2, band(i));
        // Two soft folds give the cloth a fall without stripes.
        pair(p, half * 0.42, top - 0.125, 0.198, half * 0.58, top, 0.208, band(i));
      }
      p.box(-0.295, 1.27, 0.12, 0.295, 1.34, 0.195, collar);
      pair(p, 0.17, 1.3, -0.12, 0.26, 1.362, 0.13, collar);
      pair(p, 0.13, 1.26, -0.175, 0.2, 1.33, -0.12, clasp);
      extra?.(p, glow);
    },
    // Swung out behind about the collar, more the lower down it is.
    lift(point) {
      const down = HANG - point.y;
      if (down <= 0) return;
      const angle = 0.75 + Math.min(down, 0.75) * 0.6;
      point.z += down * Math.sin(angle);
      point.y = HANG - down * Math.cos(angle);
      point.x *= 1 + down * 0.15;
    },
    // Gathered up above the seat, drawn in and close to the back so no chair comes through it.
    sit(point) {
      const down = HANG - point.y;
      point.z = Math.min(point.z, 0.185);
      if (down <= 0) return;
      point.y = HANG - down * 0.56;
      point.x *= 1 - down * 0.32;
    },
  };
}

const capePlain = cape((i) => (i === 5 ? 0x74685a : 0x9a8c78), 0x74685a, GOLD);
const capeDusk = cape((i) => [0xd98d92, 0xcf8598, 0xbc7ea2, 0xa877aa, 0x9371ae, 0x7d69a8][i], 0xb9788f, GOLD);
const capeNight = cape((i) => (i === 5 ? 0x26304f : 0x2f3b63), 0x26304f, 0xc9d4f0, (_, glow) => {
  // A few pale stars, each a small cross on the outside of the cloth.
  for (const [x, y, r] of [[-0.19, 1.13, 0.028], [0.12, 1.02, 0.02], [-0.05, 0.86, 0.018], [0.22, 0.79, 0.03], [-0.24, 0.66, 0.022], [0.06, 0.62, 0.02]] as const) {
    const z = 0.207;
    glow.box(x - r, y - r / 3, z, x + r, y + r / 3, z + 0.008, 0xdfe8ff);
    glow.box(x - r / 3, y - r, z, x + r / 3, y + r, z + 0.008, 0xdfe8ff);
  }
});

const lanternBelt: Piece = {
  slot: "back",
  pivot: TORSO,
  cover: "none",
  build(p, glow) {
    p.box(-0.258, 0.805, -0.17, 0.258, 0.855, 0.17, LEATHER_DARK);
    // Hung at the front of the left hip, clear of the swinging hand.
    p.box(-0.175, 0.765, -0.2, -0.135, 0.84, -0.165, LEATHER);
    p.box(-0.215, 0.74, -0.25, -0.095, 0.775, -0.15, WOOD);
    glow.box(-0.2, 0.62, -0.238, -0.11, 0.742, -0.162, 0xffc65e);
    for (const x of [-0.21, -0.115]) for (const z of [-0.248, -0.165]) p.box(x, 0.615, z, x + 0.015, 0.745, z + 0.015, WOOD);
    p.box(-0.215, 0.592, -0.25, -0.095, 0.622, -0.15, WOOD);
  },
  // On a seat the lantern rides up to rest on the lap.
  sit(point) {
    if (point.z > -0.149 || point.y > 0.8) return;
    point.y += 0.19;
    point.z -= 0.07;
  },
};

const PIECES: Record<string, Piece> = {
  "wear:hat-wool": wool,
  "wear:hat-ribbon": ribbon,
  "wear:hat-cat": cat,
  "wear:hat-straw": straw,
  "wear:hood-keeper": hoodKeeper,
  "wear:scarf-red": scarf(0xc4483a, 0xe9b06a),
  "wear:scarf-green": scarf(0x5d8a5c, CREAM),
  "wear:satchel": satchel,
  "wear:cape-plain": capePlain,
  "wear:cape-dusk": capeDusk,
  "wear:cape-night": capeNight,
  "wear:lantern-belt": lanternBelt,
};

export const WEAR_IDS: readonly string[] = Object.keys(PIECES);

const find = (id: unknown): Piece | null => (typeof id === "string" && Object.prototype.hasOwnProperty.call(PIECES, id) ? PIECES[id] : null);

/** The vertex colour material, with a second channel for the parts that are lit from inside. */
export function wearMaterial(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float glow;\nvarying float vGlow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = glow;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vGlow;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * 0.75;");
  };
  material.customProgramCacheKey = () => "sylf-wear";
  return material;
}

export interface WearPiece {
  slot: WearSlot;
  cover: HairCover;
  /** Its `position` is the pivot in the standing avatar's space. Dispose its geometry when done. */
  mesh: THREE.Mesh;
  /** Blends towards the windblown and seated shapes, 0 to 1 each. */
  pose(lift: number, sit: number): void;
}

export function wearPiece(id: string | null | undefined, material: THREE.Material): WearPiece | null {
  const piece = find(id);
  if (!piece) return null;
  const [px, py, pz] = piece.pivot;
  const solid = new Part(px, py, pz, 0.006);
  const lamp = new Part(px, py, pz, 0);
  piece.build(solid, lamp);
  const parts = [solid.geometry(), lamp.geometry()];
  const dull = parts[0].getAttribute("position").count;
  const geometry = joinGeometry(parts);
  const count = geometry.getAttribute("position").count;
  const glow = new Float32Array(count).fill(1, dull);
  geometry.setAttribute("glow", new THREE.BufferAttribute(glow, 1));
  const shapes = [piece.lift, piece.sit].map((shape) =>
    morphOf(geometry, (point) => {
      if (!shape) return;
      point.x += px;
      point.y += py;
      point.z += pz;
      shape(point);
      point.x -= px;
      point.y -= py;
      point.z -= pz;
    }),
  );
  if (piece.lift || piece.sit) geometry.morphAttributes.position = shapes;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = id as string;
  mesh.position.set(px, py, pz);
  mesh.castShadow = true;
  return {
    slot: piece.slot,
    cover: piece.cover,
    mesh,
    pose(lift, sit) {
      const influences = mesh.morphTargetInfluences;
      if (!influences?.length) return;
      influences[0] = lift;
      influences[1] = sit;
    },
  };
}

/** One piece on its own, centred on the origin, for a picture in the shop. The caller disposes it. */
export function wearModel(id: string): THREE.Mesh | null {
  const material = wearMaterial();
  const piece = wearPiece(id, material);
  if (!piece) {
    material.dispose();
    return null;
  }
  const { mesh } = piece;
  mesh.geometry.computeBoundingBox();
  const centre = mesh.geometry.boundingBox!.getCenter(new THREE.Vector3());
  mesh.position.copy(centre).negate();
  mesh.geometry.addEventListener("dispose", () => material.dispose());
  return mesh;
}
