/**
 * The map's pictures. Nothing is painted until it is asked for, apart from what the worker sends along, and an edit only
 * repaints the box round what changed.
 */
import type { IslandBuild, IslandId, PlacedProp, VoxelGrid } from "../contracts";
import { drawMap, redrawMap, type IslandPicture, type MapBox } from "../ui/topdown";

/** Metres round a thing's foot that its picture and shadow can reach. */
const PROP_REACH = 6;

export function createMaps(source: (island: IslandId) => IslandBuild | null) {
  const pictures = new Map<IslandId, IslandPicture>();
  /** Home is the only island that changes: the box still to be repainted. */
  let dirty: MapBox | null = null;
  let stale = false;
  let version = 0;
  let props = new Map<string, PlacedProp>();

  const grow = (x0: number, z0: number, x1: number, z1: number): void => {
    if (!dirty) dirty = { x0, z0, x1, z1 };
    else {
      dirty.x0 = Math.min(dirty.x0, x0);
      dirty.z0 = Math.min(dirty.z0, z0);
      dirty.x1 = Math.max(dirty.x1, x1);
      dirty.z1 = Math.max(dirty.z1, z1);
    }
  };
  const around = (prop: PlacedProp): void => grow(prop.x - PROP_REACH, prop.z - PROP_REACH, prop.x + PROP_REACH, prop.z + PROP_REACH);
  const moved = (a: PlacedProp, b: PlacedProp): boolean => a.x !== b.x || a.y !== b.y || a.z !== b.z || a.rot !== b.rot || a.kind !== b.kind;

  return {
    /** A picture painted elsewhere. */
    keep(island: IslandId, picture: IslandPicture): void {
      pictures.set(island, picture);
    },
    cell(grid: VoxelGrid, index: number): void {
      const x = grid.origin.x + (index % grid.nx) * grid.cell;
      const z = grid.origin.z + (Math.floor(index / grid.nx) % grid.nz) * grid.cell;
      grow(x, z, x + grid.cell, z + grid.cell);
    },
    /** The objects now standing on home. */
    props(next: readonly PlacedProp[]): void {
      const now = new Map(next.map((prop) => [prop.id, prop]));
      for (const [id, prop] of now) {
        const old = props.get(id);
        if (old && !moved(old, prop)) continue;
        around(prop);
        if (old) around(old);
      }
      for (const [id, prop] of props) if (!now.has(id)) around(prop);
      props = new Map(next.map((prop) => [prop.id, { ...prop }]));
    },
    /** Home was replaced wholesale. */
    redraw(): void {
      stale = true;
    },
    of(island: IslandId): IslandPicture | null {
      const build = source(island);
      if (!build) return null;
      let picture = pictures.get(island) ?? null;
      if (island === "home") {
        if (!picture || stale) picture = drawMap(build, ++version);
        else if (dirty) {
          picture = redrawMap(picture, build, dirty);
          version = picture.version;
        }
        dirty = null;
        stale = false;
      } else picture ??= drawMap(build);
      pictures.set(island, picture);
      return picture;
    },
    dispose(): void {
      pictures.clear();
      props.clear();
      dirty = null;
    },
  };
}
