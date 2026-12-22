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

export function createGlider(material: THREE.Material): Glider {
  const mint = BLOCKS[B.clothMint]!.color;
  const lilac = BLOCKS[B.clothLilac]!.color;
  const wood = BLOCKS[B.timber]!.color;
  const dark = BLOCKS[B.darkwood]!.color;
  const part = new Part();
  part.box(-0.72, -0.028, -0.03, 0.72, 0.028, 0.03, wood);
  // Each step out from the middle drops a little and loses some depth, like a paper kite.
  const steps = [
    { from: 0, to: 0.3, y: 0.52, front: -0.46, back: 0.5 },
    { from: 0.3, to: 0.62, y: 0.47, front: -0.43, back: 0.45 },
    { from: 0.62, to: 0.94, y: 0.41, front: -0.37, back: 0.37 },
    { from: 0.94, to: 1.22, y: 0.34, front: -0.29, back: 0.27 },
    { from: 1.22, to: 1.42, y: 0.27, front: -0.19, back: 0.17 },
  ];
  // The cloth sits behind the hand bar, so the weight hangs under its middle.
  const back = 0.27;
  for (const side of [-1, 1]) {
    steps.forEach((s, i) => {
      const x0 = side < 0 ? -s.to : s.from;
      const x1 = side < 0 ? -s.from : s.to;
      const even = i % 2 === 0;
      part.box(x0, s.y, back + s.front, x1, s.y + 0.07, back + s.back - 0.14, even ? mint : lilac);
      part.box(x0, s.y - 0.04, back + s.back - 0.14, x1, s.y + 0.03, back + s.back, even ? lilac : mint);
      part.box(x0, s.y - 0.012, back + s.front - 0.065, x1, s.y + 0.085, back + s.front, wood);
    });
    part.box(side * 0.66 - 0.025, 0.02, -0.025, side * 0.66 + 0.025, 0.44, 0.025, dark);
  }
  part.box(-0.035, 0.57, back - 0.5, 0.035, 0.63, back + 0.46, dark);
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
