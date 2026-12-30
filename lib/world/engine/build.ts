/**
 * Build Mode's hands and eyes: the pointer becomes rays into the home island, keys become the session's commands, and the
 * construction camera takes over from the follow camera and hands it back.
 */
import * as THREE from "three";
import { createBuildPreview } from "../build/preview";
import { createBuildSession, matchShortcut, type BuildSession } from "../build/session";
import { HOME, type Bag, type CellChange, type PropPlacement, type RayHit, type ScreenAnchor, type Vec3, type VoxelGrid, type WorldDoc, type WorldEngine } from "../contracts";
import type { WorldSound } from "../audio";
import { createBuildCamera } from "../play/buildCamera";
import type { CameraOptions } from "../play/camera";
import type { InputState, KeyPress } from "../play/input";
import { raycastGrids } from "../voxel/raycast";
import { lookedAt, wholeIsland } from "./subject";
import type { Viewport } from "./view";

interface BuilderOptions {
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  viewport: Viewport;
  camera: THREE.PerspectiveCamera;
  grid: VoxelGrid;
  base: Uint8Array;
  scenery: readonly PropPlacement[];
  doc: WorldDoc;
  allowance: Bag;
  input(): InputState | null;
  options: CameraOptions;
  onCells(changes: readonly CellChange[]): void;
  onProps(): void;
  onDoc(): void;
  onUi(): void;
  onRefuse(reason: string): void;
  onWarn(message: string): void;
  onFinished(blueprint: string): void;
  play(sound: WorldSound): void;
  gesture(): void;
}

const REACH = 200;
const CENTRE: Vec3 = { x: HOME.origin.x + (HOME.nx * HOME.cell) / 2, y: 2, z: 0 };

export function createBuilder(options: BuilderOptions) {
  const { canvas, camera, grid, viewport } = options;
  const grids = [grid];
  const view = createBuildCamera(camera, {
    min: HOME.origin,
    max: { x: HOME.origin.x + HOME.nx * HOME.cell, y: HOME.origin.y + HOME.ny * HOME.cell, z: HOME.origin.z + HOME.nz * HOME.cell },
    home: CENTRE,
  });
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const ray = { origin: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: -1 } };
  const near = new THREE.Vector3();
  const seen = new THREE.Matrix4();
  let hasCursor = false;
  let active = false;
  let blending = false;
  let pressing = false;
  let moved = false;
  let stale = true;

  const create = (doc: WorldDoc): BuildSession =>
    createBuildSession({
      grid,
      base: options.base,
      doc,
      allowance: options.allowance,
      scenery: options.scenery,
      onCells: options.onCells,
      onProps: options.onProps,
      onDoc: options.onDoc,
      onUi: options.onUi,
      onWarn: options.onWarn,
      onFinished: options.onFinished,
      onRefuse(reason) {
        options.play("invalid");
        options.onRefuse(reason);
      },
    });
  let session = create(options.doc);
  /** Where the person stood on entering, which "reset view" looks from again. */
  const stood = new THREE.Vector3();
  /** The project last seen, so a newly set out one can be brought into view. */
  let project: string | undefined;

  const revealProject = (): void => {
    const id = session.ui.project?.id;
    if (id === project) return;
    project = id;
    const box = session.view().projectBox;
    if (!id || !box) return;
    view.reveal(Array.from({ length: 8 }, (_, n) => ({ x: n & 1 ? box.x1 : box.x0, y: n & 2 ? box.y1 : box.y0, z: n & 4 ? box.z1 : box.z0 })), viewport.open);
  };
  const preview = createBuildPreview(grid);
  preview.group.visible = false;
  options.scene.add(preview.group);

  /** The cell under the pointer, and the ray that found it. */
  const cast = (x: number, y: number): RayHit | null => {
    const box = canvas.getBoundingClientRect();
    pointer.set((x / (box.width || 1)) * 2 - 1, 1 - (y / (box.height || 1)) * 2);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    Object.assign(ray.origin, { x: raycaster.ray.origin.x, y: raycaster.ray.origin.y, z: raycaster.ray.origin.z });
    Object.assign(ray.dir, { x: raycaster.ray.direction.x, y: raycaster.ray.direction.y, z: raycaster.ray.direction.z });
    return raycastGrids(grids, ray.origin, ray.dir, REACH);
  };
  const castAt = (event: PointerEvent): RayHit | null => {
    const box = canvas.getBoundingClientRect();
    return cast(event.clientX - box.left, event.clientY - box.top);
  };

  /** What a completed gesture sounded and looked like, judged by whether anything changed. */
  let changes = 0;
  const feedback = (act: () => void): void => {
    const before = changes;
    act();
    if (changes === before) return;
    const ui = session.ui;
    options.play(ui.action === "remove" ? "remove" : ui.action === "paint" ? "paint" : "place");
    options.gesture();
  };

  const down = (event: PointerEvent): void => {
    if (!active || event.button !== 0 || !options.input()) return;
    pressing = true;
    const hit = castAt(event);
    feedback(() => session.press(hit, ray));
  };
  const move = (event: PointerEvent): void => {
    if (!active || !pressing) return;
    // A second button means the person is steering the camera, not building.
    if (event.buttons & 6) {
      pressing = false;
      session.cancel();
      return;
    }
    moved = true;
  };
  const up = (event: PointerEvent): void => {
    if (!active || !pressing || event.button !== 0) return;
    pressing = false;
    if (moved) {
      const hit = castAt(event);
      session.drag(hit, ray);
      moved = false;
    }
    feedback(() => session.release());
  };
  const cancelled = (): void => {
    if (!pressing) return;
    pressing = false;
    session.cancel();
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", cancelled);

  const focus = (): void => {
    const box = session.focusBox();
    if (box) {
      view.focus({ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2, z: (box.z0 + box.z1) / 2 }, Math.max(2, Math.hypot(box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0) / 2));
    } else if (hasCursor) view.focus(near, 6);
  };

  return {
    get session(): BuildSession {
      return session;
    },
    /** Everything Build Mode draws over the island. */
    overlay: preview.group,
    /** Counts a change to cells or objects, for the sounds. */
    noteChange(): void {
      changes++;
      stale = true;
    },
    /** Starts again from another copy of the island. */
    reload(doc: WorldDoc): void {
      session = create(doc);
      stale = true;
    },
    enter(player: Vec3): void {
      active = true;
      stale = true;
      stood.set(player.x, player.y, player.z);
      project = session.ui.project?.id;
      view.enterFrom(camera, lookedAt(grid, options.base, camera) ?? wholeIsland(grid), stood, viewport.open);
      view.setMode(session.ui.camera);
      session.enter();
      preview.group.visible = true;
    },
    exit(draft?: "keep" | "discard"): boolean {
      if (!session.exit(draft)) return false;
      active = false;
      pressing = false;
      hasCursor = false;
      preview.group.visible = false;
      view.leaveTo(camera);
      blending = true;
      return true;
    },
    /** Finishes the glide back to the follow camera, after it has placed itself. */
    blendOut(dt: number): void {
      if (blending) blending = view.blendOut(dt, camera, options.options.reducedMotion);
    },
    /** `shifted` says the lens moved this frame, so what is under the pointer may have too. */
    update(dt: number, shifted: boolean): void {
      const input = options.input();
      if (!input) return;
      const { pointer: at } = input;
      revealProject();
      // Zooming towards the cursor works from the middle of the view, wherever the insets have put it.
      const { nx, ny } = at;
      at.nx += (2 * viewport.shift.x) / viewport.size.width;
      at.ny -= (2 * viewport.shift.y) / viewport.size.height;
      view.update(dt, input, options.options);
      at.nx = nx;
      at.ny = ny;
      camera.updateMatrixWorld();
      if (at.inside && (stale || shifted || moved || !seen.equals(camera.matrixWorld) || at.x !== pointer.x || at.y !== pointer.y)) {
        seen.copy(camera.matrixWorld);
        stale = false;
        const hit = cast(at.x, at.y);
        hasCursor = !!hit;
        if (hit) near.set(hit.point.x, hit.point.y, hit.point.z);
        if (pressing && moved) {
          moved = false;
          feedback(() => session.drag(hit, ray));
        } else session.hover(hit, ray);
        // `cast` stored the pointer in clip space; keep what was actually asked for.
        pointer.set(at.x, at.y);
      } else if (!at.inside && hasCursor) {
        hasCursor = false;
        session.hover(null);
      }
    },
    /** The uncovered area changed. */
    refit(): void {
      if (active) view.refit(viewport.open);
    },
    /** Where the thing in question is on the canvas. */
    anchor(what: "hover" | "selection" | "project"): ScreenAnchor | null {
      if (!active) return null;
      const drawn = session.view();
      const box = what === "hover" ? drawn.planBox : what === "selection" ? drawn.selection : drawn.projectBox;
      return box ? viewport.project(box) : null;
    },
    /** Draws what the tool in hand would do. Cheap when nothing changed. */
    draw(): void {
      if (active) preview.update(session.view());
    },
    /** Where edits are happening, so those pieces are rebuilt first. */
    cursor: (): THREE.Vector3 | null => (active && hasCursor ? near : null),
    op(name: Parameters<WorldEngine["buildOp"]>[0]): void {
      if (name === "focus") return focus();
      if (name === "reset-view") return view.frame(wholeIsland(grid), stood, viewport.open);
      feedback(() => session.op(name));
      if (name === "rotate") options.play("rotate");
      if (name === "next-step" || name === "build-all") options.play("step-complete");
      stale = true;
    },
    setBuild(patch: Parameters<WorldEngine["setBuild"]>[0]): void {
      session.setBuild(patch);
      view.setMode(session.ui.camera);
      stale = true;
    },
    onKey(press: KeyPress): boolean {
      // The digits, C and H belong to the interface.
      if (press.code.startsWith("Digit") || press.code === "KeyC" || press.code === "KeyH") return false;
      if (press.code === "KeyF" && !press.command) {
        focus();
        return true;
      }
      const key = press.code.startsWith("Key") ? press.code.slice(3) : press.code === "BracketLeft" ? "[" : press.code === "BracketRight" ? "]" : press.code;
      const command = matchShortcut({ key, ctrlKey: press.command, metaKey: false, shiftKey: press.shift });
      // Escape belongs to the interface, and Q flies down while the camera is free.
      if (!command || command.type === "cancel" || (command.type === "pick" && session.ui.camera === "fly")) return false;
      if (press.repeat && command.type !== "brush" && command.type !== "undo" && command.type !== "redo") return true;
      feedback(() => session.run(command));
      view.setMode(session.ui.camera);
      stale = true;
      return true;
    },
    /** A right click that was not a camera drag backs out of what is in hand. */
    back(): void {
      session.cancel();
      stale = true;
    },
    dispose(): void {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", cancelled);
      preview.dispose();
    },
  };
}

export type Builder = ReturnType<typeof createBuilder>;
