/** Objects as instanced meshes, one per kind and 32 m square, so each square can be culled and rebuilt alone. */
import * as THREE from "three";
import type { PropKind, PropPlacement } from "../contracts";
import { PROP_DEFS, propModel } from "../props";
import { goldenTree } from "../props/trees";
import { createVoxelMaterial, toGeometry } from "../render/material";
import type { LampPoint } from "../render/lighting";
import type { SolidBox } from "../voxel/physics";
import { meshGrid } from "../voxel/mesh";
import { PROP_LAYER } from "./chunks";

const SQUARE = 32;
/** Low things that vanish into the grass at a distance and cast no shadow worth drawing. */
const SMALL: ReadonlySet<PropKind> = new Set(["grass-tuft", "flowers", "bush", "bush-flower", "lily", "pots", "rug", "chair"]);

/** Solid boxes of one object in the world. */
export function solidBoxes(prop: PropPlacement, into: SolidBox[]): void {
  const scale = prop.scale ?? 1;
  const turned = prop.rot % 2 === 1;
  const box = (dx: number, hx: number, h: number, hz: number): void => {
    // Local x turns towards -z, a quarter turn at a time.
    const x = prop.x + (prop.rot === 0 ? dx : prop.rot === 2 ? -dx : 0);
    const z = prop.z + (prop.rot === 1 ? -dx : prop.rot === 3 ? dx : 0);
    const wx = (turned ? hz : hx) * scale;
    const wz = (turned ? hx : hz) * scale;
    into.push({ x0: x - wx, y0: prop.y, z0: z - wz, x1: x + wx, y1: prop.y + h * scale, z1: z + wz });
  };
  // A torii's posts are solid and the way between them is not.
  if (prop.kind === "torii") for (const side of [-2.1, 2.1]) box(side * scale, 0.25, 3, 0.25);
  const solid = PROP_DEFS[prop.kind].solid;
  if (solid) box(0, solid.hx, solid.h, solid.hz);
}

export function lampsOf(props: Iterable<PropPlacement>, into: LampPoint[]): void {
  for (const prop of props) {
    const light = PROP_DEFS[prop.kind].light;
    if (light) into.push({ x: prop.x, y: prop.y + light.y * (prop.scale ?? 1), z: prop.z, color: light.color, radius: light.radius });
  }
}

/** A few thousandths larger or smaller than its neighbours, so two objects that touch never share a surface and flicker. */
export function ownSize({ x, z }: Pick<PropPlacement, "x" | "z">): number {
  const seed = Math.sin(x * 12.9898 + z * 78.233) * 24634.6345;
  return 1 + (seed - Math.floor(seed)) * 0.006;
}

/** The golden tree's crown is rebuilt in this many steps as it fills in. */
const CROWN_STEPS = 16;

interface Batch { mesh: THREE.InstancedMesh; signature: string; props: PropPlacement[]; x: number; z: number; small: boolean }

interface PropRenderer {
  /** Makes one group show exactly these objects, rebuilding only the kinds and squares that differ. */
  set(group: string, props: Iterable<PropPlacement>): void;
  /** Thins the golden tree's crown to what the story has left of it. */
  thin(bare: number): void;
  /** Hides small things beyond `distance` metres of the eye. */
  cull(eye: THREE.Vector3, distance: number): void;
  dispose(): void;
}

export function createPropRenderer(scene: THREE.Scene): PropRenderer {
  const groups = new Map<string, Map<string, Batch>>();
  const geometries = new Map<PropKind, THREE.BufferGeometry | null>();
  const matrix = new THREE.Matrix4();
  const offset = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  let bare = 0;
  const modelOf = (kind: PropKind) => (kind === "golden-tree" && bare > 0 ? goldenTree(bare) : propModel(kind));
  const geometryOf = (kind: PropKind): THREE.BufferGeometry | null => {
    let geometry = geometries.get(kind);
    if (geometry === undefined) {
      const data = meshGrid(modelOf(kind));
      geometry = data ? toGeometry(data) : null;
      geometries.set(kind, geometry);
    }
    return geometry;
  };

  const drop = (batch: Batch): void => {
    scene.remove(batch.mesh);
    batch.mesh.dispose();
  };

  const build = (kind: PropKind, props: PropPlacement[], signature: string): Batch | null => {
    const geometry = geometryOf(kind);
    if (!geometry) return null;
    const model = modelOf(kind);
    const material = createVoxelMaterial({ cell: model.cell, sway: !!PROP_DEFS[kind].sways, leaves: kind === "golden-tree", layer: PROP_LAYER });
    const mesh = new THREE.InstancedMesh(geometry, material, props.length);
    // The model's corner sits relative to the foot; applying it per instance keeps the cell lines on the cells.
    offset.makeTranslation(model.origin.x, model.origin.y, model.origin.z);
    props.forEach((prop, i) => {
      position.set(prop.x, prop.y, prop.z);
      rotation.setFromAxisAngle(UP, (prop.rot * Math.PI) / 2);
      scale.setScalar((prop.scale ?? 1) * ownSize(prop));
      mesh.setMatrixAt(i, matrix.compose(position, rotation, scale).multiply(offset));
    });
    const small = SMALL.has(kind);
    mesh.castShadow = !small;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return { mesh, signature, props, small, x: mesh.boundingSphere!.center.x, z: mesh.boundingSphere!.center.z };
  };

  return {
    set(group, props) {
      const wanted = new Map<string, PropPlacement[]>();
      for (const prop of props) {
        const key = `${prop.kind}:${Math.floor(prop.x / SQUARE)}:${Math.floor(prop.z / SQUARE)}`;
        const list = wanted.get(key);
        if (list) list.push(prop);
        else wanted.set(key, [prop]);
      }
      let batches = groups.get(group);
      if (!batches) groups.set(group, (batches = new Map()));
      for (const [key, batch] of batches) {
        if (wanted.has(key)) continue;
        drop(batch);
        batches.delete(key);
      }
      for (const [key, list] of wanted) {
        const signature = list.map((p) => `${p.x},${p.y},${p.z},${p.rot},${p.scale ?? 1}`).join(";");
        const old = batches.get(key);
        if (old?.signature === signature) continue;
        if (old) drop(old);
        const next = build(list[0].kind, list, signature);
        if (next) batches.set(key, next);
        else batches.delete(key);
      }
    },
    thin(next) {
      const step = Math.round(Math.min(1, Math.max(0, next)) * CROWN_STEPS) / CROWN_STEPS;
      if (step === bare) return;
      bare = step;
      const old = geometries.get("golden-tree");
      if (!old) return;
      const trees: [Map<string, Batch>, string, Batch][] = [];
      for (const batches of groups.values()) for (const [key, batch] of batches) if (key.startsWith("golden-tree:")) trees.push([batches, key, batch]);
      geometries.delete("golden-tree");
      for (const [batches, key, batch] of trees) {
        // A thinner crown can have a smaller box, and its corner moves with it, so the instances are placed again.
        const made = build("golden-tree", batch.props, batch.signature);
        drop(batch);
        if (made) batches.set(key, made);
      }
      old.dispose();
    },
    cull(eye, distance) {
      const limit = (distance + SQUARE / 2) ** 2;
      for (const batches of groups.values())
        for (const batch of batches.values()) if (batch.small) batch.mesh.visible = (batch.x - eye.x) ** 2 + (batch.z - eye.z) ** 2 < limit;
    },
    dispose() {
      for (const batches of groups.values()) for (const batch of batches.values()) drop(batch);
      groups.clear();
      for (const geometry of geometries.values()) geometry?.dispose();
      geometries.clear();
    },
  };
}
