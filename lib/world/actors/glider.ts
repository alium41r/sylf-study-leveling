/** The little cloth and timber glider. Its origin is the hand bar, so it sits where the avatar's hands are. */
import * as THREE from "three";
import { B, BLOCKS } from "../blocks";
import { Part, Spring, clamp, partMesh } from "./rig";

export interface Glider {
  object: THREE.Mesh;
  /** Unfolds with a quick spring while open, folds away otherwise. */
  update(dt: number, open: boolean): void;
  dispose(): void;
}

/** The sails a person can buy. Anything else is the plain mint and lilac one. */
export const GLIDER_IDS: readonly string[] = ["wear:glider-sakura", "wear:glider-paper", "wear:glider-dusk"];

/** The cloth sits behind the hand bar, so the weight hangs under its middle. */
const BACK = 0.27;

/** Each step out from the middle drops a little and loses some depth, like a kite. */
const STEPS = [
  { from: 0, to: 0.3, y: 0.52, front: -0.46, back: 0.5 },
  { from: 0.3, to: 0.62, y: 0.47, front: -0.43, back: 0.45 },
  { from: 0.62, to: 0.94, y: 0.41, front: -0.37, back: 0.37 },
  { from: 0.94, to: 1.22, y: 0.34, front: -0.29, back: 0.27 },
  { from: 1.22, to: 1.42, y: 0.27, front: -0.19, back: 0.17 },
];

interface Cloth { main: number; other: number; frame: number; spine: number }

function kite(part: Part, cloth: Cloth, extra?: (x0: number, x1: number, step: (typeof STEPS)[number], i: number) => void): void {
  for (const side of [-1, 1]) {
    STEPS.forEach((s, i) => {
      const x0 = side < 0 ? -s.to : s.from;
      const x1 = side < 0 ? -s.from : s.to;
      const even = i % 2 === 0;
      part.box(x0, s.y, BACK + s.front, x1, s.y + 0.07, BACK + s.back - 0.14, even ? cloth.main : cloth.other);
      part.box(x0, s.y - 0.04, BACK + s.back - 0.14, x1, s.y + 0.03, BACK + s.back, even ? cloth.other : cloth.main);
      part.box(x0, s.y - 0.012, BACK + s.front - 0.065, x1, s.y + 0.085, BACK + s.front, cloth.frame);
      extra?.(x0, x1, s, i);
    });
  }
  part.box(-0.035, 0.57, BACK - 0.5, 0.035, 0.63, BACK + 0.46, cloth.spine);
}

/** A folded sheet: a sharp nose, two swept wings and the crease down the middle. */
function plane(part: Part): void {
  const paper = 0xf6f0de;
  const shade = 0xe4dbc4;
  // Strips from the middle out, each starting further back, so the two edges run to one long point in front.
  for (let i = 0; i < 12; i++) {
    const x0 = i * 0.105;
    const x1 = x0 + 0.105;
    const front = -0.92 + i * 0.118;
    const y = 0.46 + i * 0.016;
    for (const s of [-1, 1]) {
      const left = Math.min(s * x0, s * x1);
      const right = Math.max(s * x0, s * x1);
      // One wing catches more light than the other, as folded paper does.
      part.box(left, y, BACK + front, right, y + 0.035, BACK + 0.55, s < 0 ? shade : paper);
      // Still ruled: it was homework.
      for (const z of [-0.08, 0.18]) if (z > front + 0.08) part.box(left, y + 0.034, BACK + z, right, y + 0.04, BACK + z + 0.02, 0x9db4cf);
    }
  }
  // The wing tips turn up.
  for (const s of [-1, 1]) part.box(s * 1.26 - 0.015, 0.65, BACK + 0.4, s * 1.26 + 0.015, 0.8, BACK + 0.55, paper);
  part.box(-0.02, 0.28, BACK - 0.3, 0.02, 0.47, BACK + 0.55, shade);
  part.box(-0.02, 0.37, BACK - 0.65, 0.02, 0.47, BACK - 0.3, shade);
  part.box(-0.03, 0.46, BACK - 1.04, 0.03, 0.495, BACK - 0.88, paper);
  // A tick in red, from whoever once marked it.
  part.box(0.22, 0.533, BACK + 0.3, 0.34, 0.54, BACK + 0.335, 0xc4483a);
  part.box(0.33, 0.533, BACK + 0.22, 0.365, 0.54, BACK + 0.335, 0xc4483a);
}

/** Bar, struts and sails, written around the hand bar. */
export function buildSails(part: Part, id: string | null): void {
  const wood = BLOCKS[B.timber]!.color;
  const dark = BLOCKS[B.darkwood]!.color;
  part.box(-0.72, -0.028, -0.03, 0.72, 0.028, 0.03, wood);
  for (const side of [-1, 1]) part.box(side * 0.66 - 0.025, 0.02, -0.025, side * 0.66 + 0.025, 0.46, 0.025, dark);
  if (id === "wear:glider-paper") {
    plane(part);
  } else if (id === "wear:glider-sakura") {
    kite(part, { main: 0xf4b9ca, other: 0xffdbe2, frame: 0x8a5a48, spine: 0x8a5a48 }, (x0, x1, step, i) => {
      // A blossom on each panel, and a scalloped edge behind.
      const x = (x0 + x1) / 2;
      const z = BACK + (i % 2 ? -0.02 : -0.16);
      const y = step.y + 0.07;
      part.box(x - 0.07, y, z - 0.025, x + 0.07, y + 0.012, z + 0.025, 0xfff6f2);
      part.box(x - 0.025, y, z - 0.07, x + 0.025, y + 0.012, z + 0.07, 0xfff6f2);
      part.box(x - 0.022, y, z - 0.022, x + 0.022, y + 0.018, z + 0.022, 0xe9a23f);
      part.box(x - 0.08, step.y - 0.035, BACK + step.back, x + 0.08, step.y + 0.02, BACK + step.back + 0.07, 0xf4b9ca);
    });
  } else if (id === "wear:glider-dusk") {
    kite(part, { main: 0x3d3566, other: 0x55488a, frame: 0xdfae4f, spine: 0xdfae4f }, (x0, x1, step) => {
      part.box(x0, step.y - 0.045, BACK + step.back, x1, step.y + 0.015, BACK + step.back + 0.05, 0xdfae4f);
    });
    for (const s of [-1, 1]) part.box(s * 1.42 - 0.03, 0.25, BACK - 0.22, s * 1.42 + 0.03, 0.36, BACK + 0.2, 0xdfae4f);
  } else {
    kite(part, { main: BLOCKS[B.clothMint]!.color, other: BLOCKS[B.clothLilac]!.color, frame: wood, spine: dark });
  }
}

export function createGlider(material: THREE.Material, id: string | null = null): Glider {
  const part = new Part();
  buildSails(part, id);
  const object = partMesh(part, material);
  object.visible = false;
  const open = new Spring(0);
  return {
    object,
    update(dt, isOpen) {
      const k = open.to(isOpen ? 1 : 0, isOpen ? 17 : 20, dt, isOpen ? 0.55 : 1);
      object.visible = k > 0.03;
      const s = clamp(k, 0.001, 1.2);
      object.scale.set(s, 0.55 + 0.45 * s, 0.35 + 0.65 * s);
    },
    dispose() {
      object.geometry.dispose();
      object.removeFromParent();
    },
  };
}
