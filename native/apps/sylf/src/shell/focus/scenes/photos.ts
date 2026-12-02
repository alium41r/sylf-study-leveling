// Bundled Focus scene photography, intentionally isolated from `scenes/catalog.ts` so cold launch
// of Home (via `focus/preferences.ts`) never eagerly loads 640 KB of JPEG assets. Imported only by
// components inside the lazy `FocusEnvironment` chunk (`BuiltinScenes.tsx` and `SceneTab.tsx`).
import lakeArt from "../art/lake.jpg";
import cedarsArt from "../art/cedars.jpg";
import type { BuiltinSceneId } from "./catalog";

export const SCENE_PHOTOS: Partial<Record<BuiltinSceneId, number>> = {
  lake: lakeArt,
  cedars: cedarsArt,
};

export function scenePhotoSource(id: BuiltinSceneId): number | undefined {
  return SCENE_PHOTOS[id];
}
