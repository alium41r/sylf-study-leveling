/** Where the construction view sits on screen, and where things in it are, for the interface drawn over the top. */
import { Vector3, type PerspectiveCamera } from "three";
import type { ScreenAnchor, WorldEngine } from "../contracts";
import type { Box } from "../build/tools";

export type Insets = Parameters<WorldEngine["setInsets"]>[0];

/** Seconds for the view to cover most of the way to new insets. */
const EASE = 0.08;

export function createViewport(camera: PerspectiveCamera) {
  const size = { width: 1, height: 1 };
  const wanted = { x: 0, y: 0 };
  const shift = { x: 0, y: 0 };
  const corner = new Vector3();
  const out: ScreenAnchor = { x: 0, top: 0, bottom: 0 };

  const apply = (): void => {
    if (shift.x === 0 && shift.y === 0) camera.clearViewOffset();
    else camera.setViewOffset(size.width, size.height, shift.x, shift.y, size.width, size.height);
  };

  return {
    /** How far the view's centre has moved from the canvas's, in CSS pixels. */
    shift: shift as Readonly<typeof shift>,
    size: size as Readonly<typeof size>,
    resize(width: number, height: number): void {
      size.width = width;
      size.height = height;
      if (shift.x || shift.y) apply();
    },
    /** The subject belongs in the middle of what the interface leaves uncovered. */
    setInsets({ top, right, bottom, left }: Insets): void {
      wanted.x = (right - left) / 2;
      wanted.y = (bottom - top) / 2;
    },
    /** True while the view is still moving. */
    update(dt: number): boolean {
      if (shift.x === wanted.x && shift.y === wanted.y) return false;
      const k = 1 - Math.exp(-dt / EASE);
      shift.x += (wanted.x - shift.x) * k;
      shift.y += (wanted.y - shift.y) * k;
      if (Math.abs(wanted.x - shift.x) < 0.5 && Math.abs(wanted.y - shift.y) < 0.5) {
        shift.x = wanted.x;
        shift.y = wanted.y;
      }
      apply();
      return true;
    },
    /** Back to a centred lens at once, for the other cameras. The insets are remembered. */
    drop(): void {
      if (!shift.x && !shift.y) return;
      shift.x = shift.y = 0;
      camera.clearViewOffset();
    },
    /** A box's middle, top and bottom on the canvas. The same object every time. */
    project(box: Box): ScreenAnchor | null {
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? box.x1 : box.x0, i & 2 ? box.y1 : box.y0, i & 4 ? box.z1 : box.z0).applyMatrix4(camera.matrixWorldInverse);
        // Behind the lens a projection turns inside out.
        if (corner.z > -camera.near) return null;
        corner.applyMatrix4(camera.projectionMatrix);
        const x = ((corner.x + 1) / 2) * size.width;
        const y = ((1 - corner.y) / 2) * size.height;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      if (right < 0 || left > size.width || bottom < 0 || top > size.height) return null;
      out.x = (left + right) / 2;
      out.top = top;
      out.bottom = bottom;
      return out;
    },
  };
}
