/**
 * Draws what Build Mode is about to do: the ghost of the plan and its outline, the terrain brush lying on the ground, the
 * selection, guide lines round the pointer and the parts of blueprints still to be built.
 */
import * as THREE from "three";
import { AIR } from "../blocks";
import type { CellChange, VoxelGrid } from "../contracts";
import { createVoxelMaterial, toGeometry } from "../render/material";
import { createGrid } from "../voxel/grid";
import { meshGrid } from "../voxel/mesh";
import type { BuildView } from "./session";
import type { Box } from "./tools";

const AMBER = 0xffb648;
const CORAL = 0xe2705c;
const CYAN = 0x8fe3e0;
const BLUE = 0x6f9cf0;
/** Vertex tints for flat ghosts, in the working colour space. */
const BLUEPRINT = [0.44, 0.61, 0.94] as const;
const NEXT = [1, 0.47, 0.06] as const;
const SELECT = 0xfff0c4;
/** A six metre brush covers 24 by 24 squares. */
const MAX_SQUARES = 700;
/** Above this many cells a ghost loses its cell lines and shows only its nearest faces, which keeps it calm. */
const BUSY_CELLS = 1500;
/** Larger boxes get an outline only. */
const MAX_VOLUME = 3_000_000;
const GRID_HALF = 8;
const GRID_STEP = 0.5;

const flat = (color: number, opacity: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false, toneMapped: false });

/** A box drawn as twelve thin beams, since WebGL lines are only a pixel wide. */
function createOutline(color: number, thickness: number) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, 12);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 4;
  const matrix = new THREE.Matrix4();
  return {
    mesh,
    set(box: Box | null, tint?: number): void {
      mesh.visible = !!box;
      if (!box) return;
      if (tint !== undefined) material.color.setHex(tint);
      const low = [box.x0, box.y0, box.z0];
      const size = [box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0];
      let n = 0;
      for (let axis = 0; axis < 3; axis++)
        for (let corner = 0; corner < 4; corner++) {
          const b = (axis + 1) % 3;
          const c = (axis + 2) % 3;
          const scale = [thickness, thickness, thickness];
          const at = [0, 0, 0];
          scale[axis] = size[axis] + thickness;
          at[axis] = low[axis] + size[axis] / 2;
          at[b] = low[b] + (corner & 1 ? size[b] : 0);
          at[c] = low[c] + (corner & 2 ? size[c] : 0);
          matrix.makeScale(scale[0], scale[1], scale[2]).setPosition(at[0], at[1], at[2]);
          mesh.setMatrixAt(n++, matrix);
        }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose(): void {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** One flat colour, a touch lighter on top so the shape still reads. */
function shadeByFacing(geometry: THREE.BufferGeometry, [r, g, b]: readonly [number, number, number]): void {
  const normals = geometry.getAttribute("normal");
  const colors = geometry.getAttribute("color");
  for (let n = 0; n < normals.count; n++) {
    const light = 0.84 + 0.16 * normals.getY(n) + 0.08 * normals.getX(n);
    colors.setXYZ(n, r * light, g * light, b * light);
  }
}

interface Calm {
  material: THREE.Material;
  depth: THREE.Material;
  tint: readonly [number, number, number];
  /** How many cells before it is worth it. */
  over: number;
}

/**
 * A mesh of some cells, rebuilt in place. With `calm`, a large one is drawn flat in two passes, depth first, so only the
 * faces nearest the eye show and the layers behind do not pile up.
 */
function createCellMesh(grid: VoxelGrid, material: THREE.Material, calm?: Calm) {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.visible = false;
  mesh.renderOrder = 3;
  const depth = calm && new THREE.Mesh(mesh.geometry, calm.depth);
  if (depth) {
    depth.renderOrder = 2;
    depth.visible = false;
    mesh.add(depth);
  }
  let own = material;
  return {
    mesh,
    /** The material for ghosts small enough to show their cells. */
    use(next: THREE.Material): void {
      own = next;
    },
    set(cells: readonly CellChange[], block: (change: CellChange) => number): void {
      mesh.geometry.dispose();
      mesh.visible = false;
      let count = 0;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -1, y1 = -1, z1 = -1;
      for (const change of cells) {
        if (block(change) === AIR) continue;
        count++;
        const x = change.i % grid.nx;
        const z = Math.floor(change.i / grid.nx) % grid.nz;
        const y = Math.floor(change.i / (grid.nx * grid.nz));
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      if (x1 < 0) return;
      const nx = x1 - x0 + 1;
      const ny = y1 - y0 + 1;
      const nz = z1 - z0 + 1;
      if (nx * ny * nz > MAX_VOLUME) return;
      const origin = { x: grid.origin.x + x0 * grid.cell, y: grid.origin.y + y0 * grid.cell, z: grid.origin.z + z0 * grid.cell };
      const part = createGrid("preview", grid.cell, origin, nx, ny, nz);
      for (const change of cells) {
        const id = block(change);
        if (id === AIR) continue;
        const x = (change.i % grid.nx) - x0;
        const z = (Math.floor(change.i / grid.nx) % grid.nz) - z0;
        const y = Math.floor(change.i / (grid.nx * grid.nz)) - y0;
        part.data[x + nx * (z + nz * y)] = id;
      }
      const data = meshGrid(part);
      if (!data) return;
      mesh.geometry = toGeometry(data);
      mesh.position.set(origin.x, origin.y, origin.z);
      const busy = !!calm && count > calm.over;
      if (busy) shadeByFacing(mesh.geometry, calm.tint);
      mesh.material = busy ? calm.material : own;
      if (depth) {
        depth.geometry = mesh.geometry;
        depth.visible = busy;
      }
      mesh.visible = true;
    },
    dispose(): void {
      mesh.geometry.dispose();
    },
  };
}

/** Soft squares on the ground under the terrain brush, each with a fine rim. */
function createBrush() {
  const fillPositions = new THREE.BufferAttribute(new Float32Array(MAX_SQUARES * 12), 3);
  const linePositions = new THREE.BufferAttribute(new Float32Array(MAX_SQUARES * 24), 3);
  fillPositions.setUsage(THREE.DynamicDrawUsage);
  linePositions.setUsage(THREE.DynamicDrawUsage);
  const index = new Uint16Array(MAX_SQUARES * 6);
  for (let n = 0; n < MAX_SQUARES; n++) index.set([0, 2, 1, 0, 3, 2].map((v) => v + n * 4), n * 6);
  const fillGeometry = new THREE.BufferGeometry().setAttribute("position", fillPositions);
  fillGeometry.setIndex(new THREE.BufferAttribute(index, 1));
  const lineGeometry = new THREE.BufferGeometry().setAttribute("position", linePositions);
  const fillMaterial = flat(CYAN, 0.3);
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0xd9fffb, transparent: true, opacity: 0.8, depthWrite: false, fog: false, toneMapped: false });
  const fill = new THREE.Mesh(fillGeometry, fillMaterial);
  const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
  fill.frustumCulled = lines.frustumCulled = false;
  fill.visible = lines.visible = false;
  fill.renderOrder = lines.renderOrder = 3;
  return {
    objects: [fill, lines],
    set(squares: BuildView["brush"]): void {
      const count = Math.min(squares.length, MAX_SQUARES);
      const f = fillPositions.array;
      const l = linePositions.array;
      for (let n = 0; n < count; n++) {
        const { x, z, size } = squares[n];
        const y = squares[n].y + 0.02;
        const x1 = x + size;
        const z1 = z + size;
        f.set([x, y, z, x1, y, z, x1, y, z1, x, y, z1], n * 12);
        const rim = y + 0.005;
        l.set([x, rim, z, x1, rim, z, x1, rim, z, x1, rim, z1, x1, rim, z1, x, rim, z1, x, rim, z1, x, rim, z], n * 24);
      }
      fillPositions.needsUpdate = true;
      linePositions.needsUpdate = true;
      fillGeometry.setDrawRange(0, count * 6);
      lineGeometry.setDrawRange(0, count * 8);
      fill.visible = lines.visible = count > 0;
    },
    dispose(): void {
      fillGeometry.dispose();
      lineGeometry.dispose();
      fillMaterial.dispose();
      lineMaterial.dispose();
    },
  };
}

/** Half metre guide lines that fade away from the pointer. Built once and moved. */
function createGuides() {
  const positions: number[] = [];
  const colors: number[] = [];
  const reach = GRID_HALF * GRID_STEP;
  const alpha = (x: number, z: number): number => Math.max(0, 1 - Math.hypot(x, z) / reach) * 0.55;
  const point = (x: number, z: number): void => {
    positions.push(x, 0, z);
    colors.push(1, 1, 1, alpha(x, z));
  };
  for (let a = -GRID_HALF; a <= GRID_HALF; a++)
    for (let b = -GRID_HALF; b < GRID_HALF; b++) {
      point(a * GRID_STEP, b * GRID_STEP);
      point(a * GRID_STEP, (b + 1) * GRID_STEP);
      point(b * GRID_STEP, a * GRID_STEP);
      point((b + 1) * GRID_STEP, a * GRID_STEP);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const lines = new THREE.LineSegments(geometry, material);
  lines.visible = false;
  lines.renderOrder = 1;
  return {
    lines,
    set(cursor: BuildView["cursor"]): void {
      lines.visible = !!cursor;
      if (cursor) lines.position.set(Math.round(cursor.x / GRID_STEP) * GRID_STEP, cursor.y + 0.012, Math.round(cursor.z / GRID_STEP) * GRID_STEP);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}

const MAX_PIECES = 400;

/** The mirror's line: a thin bright thread lying on the ground. */
function createMirrorLine() {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshBasicMaterial({ color: CYAN, fog: false, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, MAX_PIECES);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.renderOrder = 4;
  const matrix = new THREE.Matrix4();
  return {
    mesh,
    set(pieces: BuildView["mirror"]): void {
      mesh.count = Math.min(pieces.length, MAX_PIECES);
      for (let n = 0; n < mesh.count; n++) {
        const { x0, z0, x1, z1, y } = pieces[n];
        matrix.makeScale(x1 - x0 || 0.05, 0.02, z1 - z0 || 0.05).setPosition((x0 + x1) / 2, y + 0.02, (z0 + z1) / 2);
        mesh.setMatrixAt(n, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose(): void {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

export function createBuildPreview(grid: VoxelGrid) {
  const group = new THREE.Group();
  group.name = "build-preview";
  const ghostMaterial = createVoxelMaterial({ cell: grid.cell, ghost: true });
  const refusedMaterial = flat(CORAL, 0.45);
  const removeMaterial = flat(CORAL, 0.55);
  // A wash of blue under the ghost, so one piece in hand stands out from grass as well as sky.
  const washMaterial = flat(BLUE, 0.4);

  const plain = (opacity: number): THREE.MeshBasicMaterial =>
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, fog: false, toneMapped: false });
  const depthMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 });
  const largePlan = plain(0.42);
  // The rest of a blueprint is only a hint of the shape to come; the step in hand is what should be read.
  const shell = plain(0.24);
  const step = plain(0.82);
  const placing = createCellMesh(grid, ghostMaterial, { material: largePlan, depth: depthMaterial, tint: BLUEPRINT, over: BUSY_CELLS });
  const removing = createCellMesh(grid, removeMaterial);
  const rest = createCellMesh(grid, ghostMaterial, { material: shell, depth: depthMaterial, tint: BLUEPRINT, over: 0 });
  const next = createCellMesh(grid, ghostMaterial, { material: step, depth: depthMaterial, tint: NEXT, over: 0 });
  // The step in hand goes down first, so the faint shell lies over it without washing it out.
  next.mesh.renderOrder = 1.5;
  next.mesh.children[0].renderOrder = 1;
  const planOutline = createOutline(AMBER, 0.045);
  const selectOutline = createOutline(SELECT, 0.06);
  const brush = createBrush();
  const guides = createGuides();
  const mirror = createMirrorLine();
  let line: BuildView["mirror"] | null = null;
  const wash = new THREE.Mesh(placing.mesh.geometry, washMaterial);
  wash.renderOrder = 1;
  placing.mesh.add(wash);
  group.add(placing.mesh, removing.mesh, rest.mesh, next.mesh, planOutline.mesh, selectOutline.mesh, ...brush.objects, guides.lines, mirror.mesh);

  let version = -1;
  let ghosts = -1;
  let plan: BuildView["plan"] = null;
  let squares: BuildView["brush"] | null = null;

  return {
    group,
    update(view: BuildView): void {
      if (view.version === version) return;
      version = view.version;
      guides.set(view.cursor);
      if (view.mirror !== line) {
        line = view.mirror;
        mirror.set(line);
      }
      selectOutline.set(view.selection);
      if (view.brush !== squares) {
        squares = view.brush;
        brush.set(squares);
      }
      if (view.plan !== plan) {
        plan = view.plan;
        const changes = plan?.changes ?? [];
        placing.use(plan?.ok ? ghostMaterial : refusedMaterial);
        placing.set(changes, (change) => change.to);
        wash.geometry = placing.mesh.geometry;
        wash.visible = !!plan?.ok && placing.mesh.material === ghostMaterial;
        removing.set(changes, (change) => (change.to === AIR ? change.from : AIR));
        // The brush already shows where terrain tools act, so a box round them would only add noise.
        planOutline.set(plan && (!view.brush.length || !plan.changes.length) ? plan.box : null, plan?.ok ? AMBER : CORAL);
      }
      if (view.ghosts.version !== ghosts) {
        ghosts = view.ghosts.version;
        rest.set(view.ghosts.rest, (change) => change.to);
        next.set(view.ghosts.next, (change) => change.to);
      }
    },
    dispose(): void {
      for (const part of [placing, removing, rest, next, planOutline, selectOutline, brush, guides, mirror]) part.dispose();
      ghostMaterial.dispose();
      refusedMaterial.dispose();
      removeMaterial.dispose();
      washMaterial.dispose();
      depthMaterial.dispose();
      largePlan.dispose();
      shell.dispose();
      step.dispose();
      group.removeFromParent();
    },
  };
}
