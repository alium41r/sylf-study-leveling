"use client";

import { useCallback } from "react";
import { ArrowDown, ArrowUp, Bookmark, Minus, Plus, Trash2 } from "lucide-react";
import type { Bag, PieceId, PropKind, WorldEngine } from "@/lib/world/contracts";
import { missing } from "@/lib/world/economy";
import { BLUEPRINTS, getBlueprint } from "@/lib/world/gen/blueprints";
import { pieceCells, PIECES } from "@/lib/world/gen/pieces";
import { PROP_DEFS, propModel } from "@/lib/world/props";
import { CATEGORIES, PIECE_IDS, TERRAIN_TOOLS } from "@/lib/world/ui/build";
import { terrainModel, type Cells } from "@/lib/world/ui/thumbs";
import { useWorld } from "../../useWorld";
import { Thumb } from "./Thumb";
import styles from "../../build.module.css";

// What the brush does, marked over its picture.
const MARKS: Record<string, typeof Plus> = { raise: ArrowUp, lower: ArrowDown, add: Plus, remove: Minus };

const OBJECTS = Object.values(PROP_DEFS).filter((def) => def.cost);
const GROUPS = [{ id: "nature", label: "Nature" }, { id: "furniture", label: "Furniture and decoration" }, { id: "world", label: "Landmarks" }] as const;

function Card({ id, label, selected, onPick, model, short, tag, mark: Mark }: {
  mark?: typeof Plus; id: string; label: string; selected: boolean; onPick: () => void; model: () => Cells | null; short?: boolean; tag?: string;
}) {
  return (
    <button type="button" className={styles.card} aria-pressed={selected} onClick={onPick}>
      <span className={styles.picture}><Thumb id={id} cells={model} /></span>
      {Mark ? <Mark className={styles.mark} size={22} strokeWidth={3} aria-hidden="true" /> : null}
      <span className={styles.cardName}>{label}</span>
      {tag ? <span className={styles.tag}>{tag}</span> : null}
      {short ? <span className={styles.dot} title="Not enough materials"><span className={styles.srOnly}>, not enough materials</span></span> : null}
    </button>
  );
}

function PieceCard({ piece, block, selected, onPick }: { piece: PieceId; block: number; selected: boolean; onPick: () => void }) {
  const model = useCallback(() => pieceCells(piece, block, PIECES[piece].size, 0), [piece, block]);
  return <Card id={`piece:${piece}:${block}`} label={PIECES[piece].label} selected={selected} onPick={onPick} model={model} />;
}

function ToolCard({ tool, label, selected, onPick }: { tool: string; label: string; selected: boolean; onPick: () => void }) {
  const model = useCallback(() => terrainModel(tool), [tool]);
  return <Card id={`terrain:${tool}`} label={label} selected={selected} onPick={onPick} model={model} mark={MARKS[tool]} />;
}

function ObjectCard({ kind, bag, selected, onPick }: { kind: PropKind; bag: Bag; selected: boolean; onPick: () => void }) {
  const model = useCallback(() => propModel(kind), [kind]);
  const def = PROP_DEFS[kind];
  return <Card id={`prop:${kind}`} label={def.label} selected={selected} onPick={onPick} model={model} short={Object.keys(missing(bag, def.cost ?? {})).length > 0} />;
}

function BlueprintCard({ id, name, selected, building, onPick }: { id: string; name: string; selected: boolean; building: boolean; onPick: () => void }) {
  const model = useCallback(() => getBlueprint(id), [id]);
  return <Card id={`blueprint:${id}`} label={name} selected={selected} onPick={onPick} model={model} tag={building ? "In progress" : undefined} />;
}

export function Library({ engine }: { engine: WorldEngine }) {
  const category = useWorld(engine, (s) => s.build.category);
  const heading = CATEGORIES.find((entry) => entry.id === category)!.heading;
  return (
    <section className={`${styles.panel} ${styles.library}`} aria-label={heading}>
      <h2 className={styles.panelHead}>{heading}</h2>
      <div className={styles.scroll}>
        {category === "build" ? <Pieces engine={engine} /> : null}
        {category === "terrain" ? <Terrain engine={engine} /> : null}
        {category === "objects" ? <Objects engine={engine} /> : null}
        {category === "blueprints" ? <Blueprints engine={engine} /> : null}
      </div>
    </section>
  );
}

function Pieces({ engine }: { engine: WorldEngine }) {
  const current = useWorld(engine, (s) => s.build.piece);
  const block = useWorld(engine, (s) => s.build.block);
  return (
    <div className={styles.grid}>
      {PIECE_IDS.map((piece) => (
        <PieceCard key={piece} piece={piece} block={piece === current ? block : PIECES[piece].defaultBlock} selected={piece === current}
          onPick={() => engine.setBuild(piece === current ? { action: "place" } : { piece, block: PIECES[piece].defaultBlock, size: PIECES[piece].size, action: "place" })} />
      ))}
    </div>
  );
}

function Terrain({ engine }: { engine: WorldEngine }) {
  const current = useWorld(engine, (s) => s.build.terrain);
  return (
    <div className={styles.grid}>
      {TERRAIN_TOOLS.map((tool) => (
        <ToolCard key={tool.id} tool={tool.id} label={tool.label} selected={tool.id === current} onPick={() => engine.setBuild({ terrain: tool.id, action: "place" })} />
      ))}
    </div>
  );
}

function Objects({ engine }: { engine: WorldEngine }) {
  const current = useWorld(engine, (s) => s.build.prop);
  const bag = useWorld(engine, (s) => s.bag);
  return (
    <>
      {GROUPS.map((group) => (
        <div key={group.id}>
          <h3 className={styles.group}>{group.label}</h3>
          <div className={styles.grid}>
            {OBJECTS.filter((def) => def.group === group.id).map((def) => (
              <ObjectCard key={def.kind} kind={def.kind} bag={bag} selected={def.kind === current} onPick={() => engine.setBuild({ prop: def.kind, action: "place" })} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

function Blueprints({ engine }: { engine: WorldEngine }) {
  const current = useWorld(engine, (s) => s.build.blueprint);
  const building = useWorld(engine, (s) => s.build.project?.name);
  const saved = useWorld(engine, (s) => s.savedBlueprints);
  const pick = (id: string) => engine.setBuild({ blueprint: id, action: "place" });
  return (
    <>
      <div className={styles.grid}>
        {BLUEPRINTS.map((entry) => (
          <BlueprintCard key={entry.id} id={entry.id} name={entry.name} selected={entry.id === current} building={entry.name === building} onPick={() => pick(entry.id)} />
        ))}
      </div>
      <h3 className={styles.group}>Your designs</h3>
      {saved.length ? (
        <ul className={styles.saved}>
          {saved.map((entry) => (
            <li key={entry.id}>
              <button type="button" className={styles.savedPick} aria-pressed={entry.id === current} onClick={() => pick(entry.id)}>
                <Bookmark size={15} aria-hidden="true" />{entry.name}
              </button>
              <button type="button" className={styles.savedDelete} aria-label={`Delete ${entry.name}`} onClick={() => engine.deleteBlueprint(entry.id)}>
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.hint}>Select something you built and save it as a design.</p>
      )}
    </>
  );
}
