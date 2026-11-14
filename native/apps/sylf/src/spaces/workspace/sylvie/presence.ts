// Moving Sylvie between her window and the canvas. Both are the same conversation; only `presence` in the window's tool state changes,
// and at most one Sylvie is on the canvas at a time (`presencePatches`).
import { presencePatches, type WorkspaceModel } from "@sylf/spaces";

export function putSylvieOnCanvas(model: WorkspaceModel, id: string) {
  for (const patch of presencePatches(model.state(), id, "canvas")) model.patchTool(patch.id, { presence: patch.presence });
}

/** Back to her window, shown where it was. */
export function putSylvieInWindow(model: WorkspaceModel, id: string) {
  model.patchTool(id, { presence: "window" });
  model.restore(id);
}
