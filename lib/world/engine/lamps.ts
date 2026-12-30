/**
 * The lamps hung over the Library's tables. They are taken out of the hall's cells and drawn on their own, so that one close to
 * the camera, or between it and the person, can be left out, as a wall would be.
 */
import * as THREE from "three";
import { BLOCKS } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { createVoxelMaterial, toGeometry } from "../render/material";
import { meshGrid } from "../voxel/mesh";

const id = (key: string): number => BLOCKS.findIndex((entry) => entry?.key === key);
/** Nearer to the camera than this, a lamp fills the view. */
const CLOSE = 4.5;

interface Lamp { mesh: THREE.Mesh; box: THREE.Box3 }

/**
 * A hung lamp is a cord into a slate cap, with four by four of lit glass under it. The cord is one of the middle four cells, which
 * one depending on which way the hall was turned. `x` and `z` are the glass's low corner.
 */
export function findHanging(grid: VoxelGrid): { x: number; y: number; z: number; cordX: number; cordZ: number; top: number }[] {
  const { nx, ny, nz, data } = grid;
  const [wood, slate, glass] = [id("darkwood"), id("slate"), id("lantern")];
  const found: { x: number; y: number; z: number; cordX: number; cordZ: number; top: number }[] = [];
  const at = (x: number, y: number, z: number): number => data[x + nx * (z + nz * y)];
  for (let y = 2; y < ny - 1; y++)
    for (let z = 2; z < nz - 2; z++)
      for (let x = 2; x < nx - 2; x++) {
        if (at(x, y, z) !== slate || at(x, y + 1, z) !== wood || at(x, y - 1, z) !== glass) continue;
        const corner = [1, 2].find((back) => at(x - back, y - 1, z - back) === glass && at(x - back + 3, y - 1, z - back + 3) === glass);
        if (!corner) continue;
        let top = y + 1;
        while (top + 1 < ny && at(x, top + 1, z) === wood) top++;
        // The beam it hangs from runs on to the side; the cord does not.
        if (top > y + 1 && (at(x + 1, top, z) === wood || at(x, top, z + 1) === wood)) top--;
        found.push({ x: x - corner, y, z: z - corner, cordX: x, cordZ: z, top });
      }
  return found;
}

export function createHangingLamps(scene: THREE.Scene, grids: readonly VoxelGrid[]) {
  const lamps: Lamp[] = [];
  /** The cells taken out of each grid, so their chunks can be meshed again. */
  const taken = new Map<VoxelGrid, number[]>();
  for (const grid of grids) {
    if (grid.id !== "library-hall") continue;
    const { nx, nz, cell, origin, data } = grid;
    const cells: number[] = [];
    taken.set(grid, cells);
    for (const spot of findHanging(grid)) {
      const low = spot.y - 2;
      const ny = spot.top - low + 1;
      const own = new Uint8Array(4 * ny * 4);
      for (let y = low; y <= spot.top; y++)
        for (let k = 0; k < 4; k++)
          for (let i = 0; i < 4; i++) {
            // Glass and cap fill the four by four; above them there is only the cord.
            if (y > spot.y && (spot.x + i !== spot.cordX || spot.z + k !== spot.cordZ)) continue;
            const from = spot.x + i + nx * (spot.z + k + nz * y);
            own[i + 4 * (k + 4 * (y - low))] = data[from];
            if (data[from]) cells.push(from);
            data[from] = 0;
          }
      const corner = { x: origin.x + spot.x * cell, y: origin.y + low * cell, z: origin.z + spot.z * cell };
      const made = meshGrid({ id: "lamp", cell, origin: corner, nx: 4, ny, nz: 4, data: own });
      if (!made) continue;
      const mesh = new THREE.Mesh(toGeometry(made), createVoxelMaterial({ cell }));
      mesh.position.set(corner.x, corner.y, corner.z);
      mesh.receiveShadow = true;
      scene.add(mesh);
      lamps.push({ mesh, box: new THREE.Box3(new THREE.Vector3(corner.x, corner.y, corner.z), new THREE.Vector3(corner.x + 4 * cell, corner.y + 3 * cell, corner.z + 4 * cell)).expandByScalar(0.35) });
    }
  }
  const ray = new THREE.Ray();
  const head = new THREE.Vector3();
  const hit = new THREE.Vector3();
  return {
    taken,
    /** `person` is where they stand. */
    update(camera: THREE.Vector3, person: { x: number; y: number; z: number }): void {
      head.set(person.x, person.y + 1.4, person.z);
      const reach = camera.distanceTo(head);
      ray.origin.copy(camera);
      ray.direction.subVectors(head, camera).normalize();
      for (const lamp of lamps) {
        const between = ray.intersectBox(lamp.box, hit) !== null && hit.distanceTo(camera) < reach;
        lamp.mesh.visible = !between && lamp.box.distanceToPoint(camera) > CLOSE;
      }
    },
    dispose(): void {
      for (const { mesh } of lamps) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      lamps.length = 0;
    },
  };
}
export type HangingLamps = ReturnType<typeof createHangingLamps>;
