/** What can be held in each category: the names, pictures and costs that the hotbar and the shelf share. */
import type { BuildCategory, BuildUi, PieceId, PropKind, WorldEngine } from "@/lib/world/contracts";
import { BLUEPRINTS, getBlueprint } from "@/lib/world/gen/blueprints";
import { pieceCells, PIECES } from "@/lib/world/gen/pieces";
import { PROP_DEFS, propModel } from "@/lib/world/props";
import { PIECE_IDS, TERRAIN_TOOLS } from "@/lib/world/ui/build";
import { terrainModel, type Cells } from "@/lib/world/ui/thumbs";

export interface Item {
  id: string;
  label: string;
  /** A key for the picture cache and a way to make the model. Saved designs have no picture. */
  picture: { id: string; cells: () => Cells | null } | null;
  group?: "nature" | "furniture" | "world";
  cost?: Partial<Record<"earth" | "timber" | "stone" | "lumen", number>>;
  note?: string;
  saved?: boolean;
}

// One model function per picture, so a memoised picture is not drawn again.
const models = new Map<string, () => Cells | null>();
function picture(id: string, make: () => Cells | null): NonNullable<Item["picture"]> {
  let cells = models.get(id);
  if (!cells) models.set(id, (cells = make));
  return { id, cells };
}

/** `block` colours the piece in hand; the others show what they would start as. */
export function itemsFor(category: BuildCategory, build: { piece: PieceId; block: number }, saved: readonly { id: string; name: string }[]): Item[] {
  if (category === "build") {
    return PIECE_IDS.map((piece) => {
      const block = piece === build.piece ? build.block : PIECES[piece].defaultBlock;
      return { id: piece, label: PIECES[piece].label, picture: picture(`piece:${piece}:${block}`, () => pieceCells(piece, block, PIECES[piece].size, 0)) };
    });
  }
  if (category === "terrain") {
    return TERRAIN_TOOLS.map((tool) => ({ id: tool.id, label: tool.label, note: tool.hint, picture: picture(`terrain:${tool.id}`, () => terrainModel(tool.id)) }));
  }
  if (category === "objects") {
    return Object.values(PROP_DEFS).filter((def) => def.cost).map((def) => ({
      id: def.kind, label: def.label, group: def.group, cost: def.cost ?? undefined, picture: picture(`prop:${def.kind}`, () => propModel(def.kind)),
    }));
  }
  return [
    ...BLUEPRINTS.map((entry) => ({ id: entry.id, label: entry.name, note: entry.summary, picture: picture(`blueprint:${entry.id}`, () => getBlueprint(entry.id)) })),
    ...saved.map((entry) => ({ id: entry.id, label: entry.name, picture: null, saved: true })),
  ];
}

/** The thing in hand, or null while removing or selecting. */
export function heldId(build: BuildUi): string | null {
  if (build.action === "select") return null;
  if (build.category === "terrain") return build.terrain;
  if (build.action === "remove") return null;
  if (build.category === "objects") return build.prop;
  if (build.category === "blueprints") return build.blueprint;
  return build.piece;
}

export function hold(engine: WorldEngine, id: string): void {
  const build = engine.getState().build;
  const { category } = build;
  if (category === "terrain") engine.setBuild({ terrain: id as BuildUi["terrain"], action: "place" });
  else if (category === "objects") engine.setBuild({ prop: id as PropKind, action: "place" });
  else if (category === "blueprints") engine.setBuild({ blueprint: id, action: "place" });
  else if (id === build.piece) engine.setBuild({ action: "place" });
  else {
    const piece = PIECES[id as PieceId];
    engine.setBuild({ piece: id as PieceId, block: piece.blocks.includes(build.block) && id === "block" ? build.block : piece.defaultBlock, size: piece.size, action: "place" });
  }
}
