import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { B } from "@/lib/world/blocks";
import type { Rot, VoxelGrid } from "@/lib/world/contracts";
import { applyDiff, decodeCells, encodeCells, encodeDiff, forEachRun } from "@/lib/world/voxel/codec";
import { createGrid, fillBox, setBlock } from "@/lib/world/voxel/grid";
import { meshGrid, meshRegion, type MeshData } from "@/lib/world/voxel/mesh";
import { fbm2, hash2, hash3, valueNoise2 } from "@/lib/world/voxel/noise";
import { raycastGrid, raycastGrids } from "@/lib/world/voxel/raycast";
import { rotateCells, stamp } from "@/lib/world/voxel/stamp";

const ZERO = { x: 0, y: 0, z: 0 };
const grid = (nx = 4, ny = 4, nz = 4, cell = 1): VoxelGrid => createGrid("t", cell, ZERO, nx, ny, nz);
const faces = (mesh: MeshData | null): number => (mesh ? mesh.index.length / 6 : 0);

describe("mesh", () => {
  it("counts faces for a cube, a slab, neighbours and different blocks", () => {
    const g = grid();
    expect(meshGrid(g)).toBeNull();
    setBlock(g, 1, 1, 1, B.stone);
    expect(faces(meshGrid(g))).toBe(6);
    setBlock(g, 2, 1, 1, B.stone);
    expect(faces(meshGrid(g))).toBe(6);
    setBlock(g, 2, 1, 1, B.plank);
    expect(faces(meshGrid(g))).toBe(10);
    fillBox(g, 0, 0, 0, 3, 0, 3, B.stone);
    fillBox(g, 0, 1, 0, 3, 3, 3, 0);
    expect(faces(meshGrid(g))).toBe(6);
  });

  it("darkens the corner beside a raised block and keeps the quads apart", () => {
    const g = grid(3, 3, 3);
    fillBox(g, 0, 0, 0, 1, 0, 0, B.stone);
    setBlock(g, 1, 1, 0, B.stone);
    const mesh = meshGrid(g)!;
    const ao = new Set<number>();
    for (let v = 0; v < mesh.position.length / 3; v++) {
      const top = mesh.normal[v * 3 + 1] === 127 && mesh.position[v * 3 + 1] === 1;
      if (top) ao.add(mesh.shade[v * 4] * 10 + mesh.position[v * 3]);
    }
    expect([...ao].sort((a, b) => a - b)).toEqual([2221, 2550]);
  });

  it("winds every triangle counter-clockwise seen from outside", () => {
    const g = grid(5, 5, 5, 0.5);
    for (let i = 0; i < g.data.length; i++) g.data[i] = hash2(i, 7) > 0.55 ? B.rock : 0;
    const mesh = meshGrid(g)!;
    const p = (v: number) => new THREE.Vector3().fromArray(mesh.position, v * 3);
    let volume = 0;
    for (let i = 0; i < mesh.index.length; i += 3) {
      const [a, b, c] = [mesh.index[i], mesh.index[i + 1], mesh.index[i + 2]];
      const cross = p(b).sub(p(a)).cross(p(c).sub(p(a)));
      expect(cross.dot(new THREE.Vector3().fromArray(mesh.normal, a * 3))).toBeGreaterThan(0);
      volume += p(a).dot(p(b).cross(p(c))) / 6;
    }
    expect(volume).toBeCloseTo(g.data.filter(Boolean).length * 0.125, 4);
  });

  it("hides faces against cells outside the region", () => {
    const g = grid(4, 1, 1);
    fillBox(g, 0, 0, 0, 3, 0, 0, B.stone);
    expect(faces(meshRegion(g, 0, 0, 0, 2, 1, 1))).toBe(5);
    expect(faces(meshRegion(g, 1, 0, 0, 3, 1, 1))).toBe(4);
  });
});

describe("raycast", () => {
  const g = createGrid("r", 0.5, { x: -1, y: 0, z: 0 }, 4, 4, 4);
  setBlock(g, 2, 1, 1, B.stone);

  it("reports the face it enters, from outside and inside the grid", () => {
    const outside = raycastGrid(g, { x: -5, y: 0.75, z: 0.75 }, { x: 2, y: 0, z: 0 }, 20)!;
    expect([outside.x, outside.y, outside.z, outside.block]).toEqual([2, 1, 1, B.stone]);
    expect(outside.normal).toEqual({ x: -1, y: 0, z: 0 });
    expect(outside.distance).toBeCloseTo(5);
    expect(raycastGrid(g, { x: 0.25, y: 1.9, z: 0.75 }, { x: 0, y: -1, z: 0 }, 5)!.normal).toEqual({ x: 0, y: 1, z: 0 });
    const within = raycastGrid(g, { x: 0.25, y: 0.75, z: 0.75 }, { x: 0, y: 0, z: -1 }, 5)!;
    expect([within.distance, within.normal.z]).toEqual([0, 1]);
  });

  it("misses past its range, beside the grid and pointing away", () => {
    expect(raycastGrid(g, { x: -5, y: 0.75, z: 0.75 }, { x: 1, y: 0, z: 0 }, 4)).toBeNull();
    expect(raycastGrid(g, { x: -5, y: 5, z: 0.75 }, { x: 1, y: 0, z: 0 }, 20)).toBeNull();
    expect(raycastGrid(g, { x: -5, y: 0.75, z: 0.75 }, { x: -1, y: 0, z: 0 }, 20)).toBeNull();
  });

  it("picks the nearest across grids", () => {
    const near = createGrid("near", 1, { x: -3, y: 0, z: 0 }, 1, 1, 1);
    near.data[0] = B.rock;
    expect(raycastGrids([g, near], { x: -5, y: 0.75, z: 0.75 }, { x: 1, y: 0, z: 0 }, 20)!.grid.id).toBe("near");
  });
});

describe("codec", () => {
  it("round trips edits, including none and everything", () => {
    const base = new Uint8Array(5000);
    base.fill(B.grass, 0, 1000);
    expect(encodeDiff(base, base)).toBe("");
    const data = base.slice();
    data.fill(0, 10, 20);
    data.fill(B.plank, 990, 4000);
    data[4999] = B.window;
    expect(applyDiff(base, encodeDiff(base, data))).toEqual(data);
    const full = new Uint8Array(70000).fill(B.stone);
    expect(decodeCells(encodeCells(full), full.length)).toEqual(full);
  });

  it("only lists changed cells", () => {
    const base = new Uint8Array([B.stone, 0, B.stone]);
    const runs: number[][] = [];
    forEachRun(encodeDiff(base, new Uint8Array([B.stone, B.stone, B.stone])), (s, l, b) => runs.push([s, l, b]));
    expect(runs).toEqual([[1, 1, B.stone]]);
  });

  it("rejects malformed text", () => {
    const b64 = (...bytes: number[]) => btoa(String.fromCharCode(...bytes));
    const bad = ["!!!!", "abc", b64(0, 1), b64(0, 0x80), b64(0, 9, B.stone), b64(0, 0, B.stone), b64(0, 1, 250), b64(0x80, 0x80, 0x80, 0x80, 0x80, 1, 1, 1)];
    for (const text of bad) expect(() => applyDiff(new Uint8Array(8), text), text).toThrow();
    expect(() => forEachRun(b64(0, 1, 250), () => {})).toThrow();
    expect(() => decodeCells("", -1)).toThrow();
  });
});

describe("stamp and noise", () => {
  it("turns like three.js rotation.y, and four turns change nothing", () => {
    const data = new Uint8Array(3 * 2 * 2);
    data[2] = B.stone; // x = 2, y = 0, z = 0
    for (const rot of [1, 2, 3] as Rot[]) {
      const turned = rotateCells(3, 2, 2, data, rot);
      const at = turned.data.indexOf(B.stone);
      const centre = new THREE.Vector3(2.5 - 1.5, 0, 0.5 - 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), (rot * Math.PI) / 2);
      expect(at % turned.nx).toBe(Math.round(centre.x + turned.nx / 2 - 0.5));
      expect(Math.floor(at / turned.nx)).toBe(Math.round(centre.z + turned.nz / 2 - 0.5));
    }
    let box: { nx: number; nz: number; data: Uint8Array } = { nx: 3, nz: 2, data: data.slice() };
    for (let i = 0; i < 4; i++) box = rotateCells(box.nx, 2, box.nz, box.data, 1);
    expect(box).toEqual({ nx: 3, nz: 2, data });
  });

  it("stamps with a list of changes and clips to the target", () => {
    const g = grid(2, 1, 1);
    setBlock(g, 0, 0, 0, B.rock);
    const source = { nx: 3, ny: 1, nz: 1, data: new Uint8Array([B.plank, 0, B.plank]) };
    expect(stamp(g, source, -1, 0, 0, { skipAir: true })).toEqual([{ i: 1, from: 0, to: B.plank }]);
    expect(stamp(g, source, -1, 0, 0)).toEqual([{ i: 0, from: B.rock, to: 0 }]);
  });

  it("is repeatable and stays between 0 and 1", () => {
    for (const value of [hash2(3, -4, 9), hash3(1, 2, 3), valueNoise2(1.5, -2.25, 4), fbm2(10.1, 3.3, 2)]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(hash2(3, -4, 9)).toBe(hash2(3, -4, 9));
    expect(hash2(3, -4, 9)).not.toBe(hash2(3, -4, 10));
  });
});
