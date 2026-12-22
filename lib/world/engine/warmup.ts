/**
 * Draws the world a few things at a time behind the loading screen, so shaders are built and buffers uploaded in small
 * tasks instead of one long one on the first frame.
 */
import type { Camera, Material, Mesh, Object3D, Scene, WebGLRenderer } from "three";

/** How many meshes that need nothing new are uploaded in one step. */
const BATCH = 8;
/** Steps share a task until it has run this long, in milliseconds. */
const SLICE_MS = 24;
/** While playing, this many off screen meshes are uploaded each frame. */
const PER_FRAME = 2;

const isMesh = (object: Object3D): object is Mesh => (object as Mesh).isMesh === true;

/** `pause` yields between steps and says whether to carry on. */
export async function warmUp(renderer: WebGLRenderer, scene: Scene, camera: Camera, pause: () => Promise<boolean>): Promise<void> {
  const hidden: Mesh[] = [];
  scene.traverseVisible((object) => {
    if (isMesh(object)) hidden.push(object);
  });
  // Lights stay as they are: changing how many there are would change every program.
  for (const mesh of hidden) mesh.visible = false;
  const seen = new Set<Material>();
  const steps: Mesh[][] = [];
  const rest: Mesh[] = [];
  // Each material's first mesh goes alone, since that is where its programs are built.
  for (const mesh of hidden) {
    const materials = [mesh.material].flat();
    if (materials.every((material) => seen.has(material))) rest.push(mesh);
    else steps.push([mesh]);
    for (const material of materials) seen.add(material);
  }
  for (let i = 0; i < rest.length; i += BATCH) steps.push(rest.slice(i, i + BATCH));
  try {
    let since = performance.now();
    for (const step of steps) {
      // Drawn even when out of view, so that turning round later uploads nothing.
      const culled = step.map((mesh) => mesh.frustumCulled);
      for (const mesh of step) {
        mesh.visible = true;
        mesh.frustumCulled = false;
      }
      renderer.render(scene, camera);
      step.forEach((mesh, i) => (mesh.frustumCulled = culled[i]));
      if (performance.now() - since < SLICE_MS) continue;
      if (!(await pause())) return;
      since = performance.now();
    }
  } finally {
    for (const mesh of hidden) mesh.visible = true;
  }
}

/**
 * For what arrives during play: a few meshes a frame are drawn even though out of view, so that looking that way for the
 * first time does not stop to upload a whole island.
 */
export function createUploader() {
  const queue: Mesh[] = [];
  let forced: Mesh[] = [];
  return {
    add(objects: readonly Object3D[]): void {
      for (const object of objects) object.traverse((child) => isMesh(child) && child.frustumCulled && queue.push(child));
    },
    /** Once per frame, before drawing. */
    step(): void {
      for (const mesh of forced) mesh.frustumCulled = true;
      forced = queue.splice(0, PER_FRAME);
      for (const mesh of forced) mesh.frustumCulled = false;
    },
  };
}
