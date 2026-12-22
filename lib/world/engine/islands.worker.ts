/** Raises islands off the page's thread and hands the buffers over, without copying them. */
import type { IslandId } from "../contracts";
import { meshIsland } from "./islands";

// The project's types describe a page, whose postMessage has another shape.
const scope = self as unknown as { postMessage(message: unknown, transfer: ArrayBufferLike[]): void };

self.addEventListener("message", (event: MessageEvent<IslandId>) => {
  // Says the work has begun, so a slow machine is not mistaken for a broken worker.
  scope.postMessage({ id: event.data, started: true }, []);
  const made = meshIsland(event.data);
  const buffers = new Set<ArrayBufferLike>();
  for (const grid of made.build.grids) buffers.add(grid.data.buffer);
  for (const list of made.meshes) for (const [, data] of list) for (const array of Object.values(data)) if (ArrayBuffer.isView(array)) buffers.add(array.buffer);
  if (made.map) buffers.add(made.map.rgba.buffer);
  scope.postMessage({ id: event.data, ...made }, [...buffers]);
});
