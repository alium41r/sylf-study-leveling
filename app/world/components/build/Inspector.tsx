"use client";

import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { AlertCircle, Check, ChevronDown, Circle, Minus, Plus, RotateCw, Square } from "lucide-react";
import { BLOCKS, type BlockDef } from "@/lib/world/blocks";
import type { Bag, BuildUi, WorldEngine } from "@/lib/world/contracts";
import { DOC_LIMITS } from "@/lib/world/doc";
import { BLUEPRINTS, getBlueprint } from "@/lib/world/gen/blueprints";
import { PIECES } from "@/lib/world/gen/pieces";
import { PROP_DEFS } from "@/lib/world/props";
import { costLines, DIMENSION_LABEL, dimensionsOf, hex, materialsFor, metres, resourceLabel, TERRAIN_BLOCKS, TERRAIN_TOOLS, type Dimension } from "@/lib/world/ui/build";
import { useWorld } from "../../useWorld";
import { ResourceIcon } from "../Materials";
import { Thumb } from "./Thumb";
import styles from "../../build.module.css";

const SNAPS: readonly BuildUi["snap"][] = [1, 0.5, 0.25];
const PAINTS = new Set(["add", "raise", "paint", "islet", "terrace"]);

function Frame({ title, children, onHide }: { title: string; children: ReactNode; onHide: () => void }) {
  return (
    <section className={`${styles.panel} ${styles.inspector}`} aria-label={`Inspector: ${title}`}>
      <h2 className={styles.panelHead}>
        <span>Inspector: {title}</span>
        <button type="button" className={styles.hide} aria-label="Hide inspector" onClick={onHide}><Minus size={15} aria-hidden="true" /></button>
      </h2>
      <div className={styles.scroll}>{children}</div>
    </section>
  );
}

function Row({ label, children, stack }: { label: string; children: ReactNode; stack?: boolean }) {
  return (
    <div className={stack ? styles.stack : styles.row} role="group" aria-label={label}>
      <span>{label}</span>
      {children}
    </div>
  );
}

function Segments<T extends string | number>({ value, options, onPick }: { value: T; options: readonly { value: T; label: ReactNode; name?: string }[]; onPick: (value: T) => void }) {
  return (
    <span className={styles.segments}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} aria-label={option.name} onClick={() => onPick(option.value)}>{option.label}</button>
      ))}
    </span>
  );
}

function MaterialField({ label, value, options, onPick }: { label: string; value: number; options: readonly BlockDef[]; onPick: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const block = BLOCKS[value];
  return (
    <div className={styles.material}>
      <Row label={label}>
        <button type="button" className={styles.value} aria-expanded={open} onClick={() => setOpen(!open)}>
          <i style={{ background: hex(block?.color ?? 0) }} aria-hidden="true" />{block?.label ?? "Choose"}<ChevronDown size={14} aria-hidden="true" />
        </button>
      </Row>
      {open ? (
        <div className={styles.palette}>
          {options.map((option) => (
            <button key={option.id} type="button" aria-label={option.label} title={option.label} aria-pressed={option.id === value}
              style={{ background: hex(option.color) }} onClick={() => { onPick(option.id); setOpen(false); }}>
              {option.id === value ? <Check size={14} aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Rotation({ engine }: { engine: WorldEngine }) {
  const rot = useWorld(engine, (s) => s.build.rot);
  return (
    <Row label="Rotation">
      <button type="button" className={styles.value} aria-label={`Rotation ${rot * 90} degrees, rotate`} onClick={() => engine.setBuild({ rot: ((rot + 1) % 4) as BuildUi["rot"] })}>
        {rot * 90}°<RotateCw size={14} aria-hidden="true" />
      </button>
    </Row>
  );
}

function Precision({ engine }: { engine: WorldEngine }) {
  const snap = useWorld(engine, (s) => s.build.snap);
  return (
    <Row label="Precision" stack>
      <Segments value={snap} options={SNAPS.map((value) => ({ value, label: `${value} m` }))} onPick={(value) => engine.setBuild({ snap: value })} />
    </Row>
  );
}

/** What the next click would cost, and in words why it would not work. */
function Outcome({ engine, fixed }: { engine: WorldEngine; fixed?: Partial<Bag> | null }) {
  const hover = useWorld(engine, (s) => s.build.hover);
  const bag = useWorld(engine, (s) => s.bag);
  const lines = costLines(hover && Object.keys(hover.cost).length ? hover.cost : fixed ?? {}, bag);
  return (
    <div className={styles.outcome} aria-live="polite">
      {lines.length ? (
        <ul aria-label="Cost">
          {lines.map((line) => (
            <li key={line.resource}>
              <ResourceIcon resource={line.resource} />
              <span>{line.need < 0 ? `${-line.need} ${line.label} back` : `${line.need} ${line.label}`}</span>
              <span className={line.need > line.have ? styles.short : styles.muted}>you have {line.have.toLocaleString("en-GB")}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {hover && !hover.ok ? <p className={styles.invalid}><AlertCircle size={15} aria-hidden="true" />{hover.reason ?? "That does not fit there."}</p> : null}
    </div>
  );
}

export function Inspector({ engine, onHide }: { engine: WorldEngine; onHide: () => void }) {
  const category = useWorld(engine, (s) => s.build.category);
  const action = useWorld(engine, (s) => s.build.action);
  if (action === "select") return <SelectionInspector engine={engine} onHide={onHide} />;
  if (category === "terrain") return <TerrainInspector engine={engine} onHide={onHide} />;
  if (category === "objects") return <ObjectInspector engine={engine} onHide={onHide} />;
  if (category === "blueprints") return <BlueprintInspector engine={engine} onHide={onHide} />;
  return <PieceInspector engine={engine} onHide={onHide} />;
}

type Props = { engine: WorldEngine; onHide: () => void };

function PieceInspector({ engine, onHide }: Props) {
  const id = useWorld(engine, (s) => s.build.piece);
  const block = useWorld(engine, (s) => s.build.block);
  const action = useWorld(engine, (s) => s.build.action);
  const size = useWorld(engine, (s) => s.build.size);
  const piece = PIECES[id];
  const dims = dimensionsOf(id);
  const resize = (dim: Dimension, by: number) => engine.setBuild({ size: { ...size, [dim]: Math.max(piece.min[dim], Math.min(piece.max[dim], size[dim] + by)) } });
  if (action === "remove") {
    return (
      <Frame title="Remove" onHide={onHide}>
        <p className={styles.hint}>Click something you want gone. What it was made of comes back to you.</p>
        <Precision engine={engine} />
        <Outcome engine={engine} />
      </Frame>
    );
  }
  return (
    <Frame title={piece.label} onHide={onHide}>
      <Row label="Action">
        <Segments value={action} options={[{ value: "place", label: "Place" }, { value: "paint", label: "Paint" }]} onPick={(value) => engine.setBuild({ action: value })} />
      </Row>
      <MaterialField label="Material" value={block} options={materialsFor(id)} onPick={(next) => engine.setBuild({ block: next })} />
      {action === "place" && id !== "block" ? <Rotation engine={engine} /> : null}
      {action === "place" && dims.length ? (
        <Row label="Dimensions" stack>
          {dims.map((dim) => (
            <span key={dim} className={styles.stepper}>
              <span>{DIMENSION_LABEL[dim]}</span>
              <button type="button" aria-label={`Less ${DIMENSION_LABEL[dim].toLowerCase()}`} disabled={size[dim] <= piece.min[dim]} onClick={() => resize(dim, -1)}><Minus size={13} aria-hidden="true" /></button>
              <output>{metres(size[dim])}</output>
              <button type="button" aria-label={`More ${DIMENSION_LABEL[dim].toLowerCase()}`} disabled={size[dim] >= piece.max[dim]} onClick={() => resize(dim, 1)}><Plus size={13} aria-hidden="true" /></button>
            </span>
          ))}
        </Row>
      ) : null}
      <Precision engine={engine} />
      <Outcome engine={engine} />
    </Frame>
  );
}

function TerrainInspector({ engine, onHide }: Props) {
  const tool = useWorld(engine, (s) => s.build.terrain);
  const block = useWorld(engine, (s) => s.build.terrainBlock);
  const brush = useWorld(engine, (s) => s.build.brush);
  const shape = useWorld(engine, (s) => s.build.brushShape);
  const info = TERRAIN_TOOLS.find((entry) => entry.id === tool)!;
  return (
    <Frame title={`${info.label} brush`} onHide={onHide}>
      <p className={styles.hint}>{info.hint}</p>
      {PAINTS.has(tool) ? <MaterialField label="Terrain material" value={block} options={TERRAIN_BLOCKS} onPick={(next) => engine.setBuild({ terrainBlock: next })} /> : null}
      <Row label="Brush shape">
        <Segments value={shape} onPick={(value) => engine.setBuild({ brushShape: value })}
          options={[{ value: "square", name: "Square", label: <Square size={15} aria-hidden="true" /> }, { value: "round", name: "Round", label: <Circle size={15} aria-hidden="true" /> }]} />
      </Row>
      <label className={styles.stack}>
        <span>Brush size <em>{brush} m</em></span>
        <input type="range" min={0.5} max={6} step={0.5} value={brush} onChange={(event) => engine.setBuild({ brush: Number(event.target.value) })} />
      </label>
      <Precision engine={engine} />
      <Outcome engine={engine} />
    </Frame>
  );
}

function ObjectInspector({ engine, onHide }: Props) {
  const kind = useWorld(engine, (s) => s.build.prop);
  const def = PROP_DEFS[kind];
  return (
    <Frame title={def.label} onHide={onHide}>
      <Rotation engine={engine} />
      <Precision engine={engine} />
      <Outcome engine={engine} fixed={def.cost} />
    </Frame>
  );
}

function BlueprintInspector({ engine, onHide }: Props) {
  const project = useWorld(engine, (s) => s.build.project);
  const chosen = useWorld(engine, (s) => s.build.blueprint);
  const saved = useWorld(engine, (s) => s.savedBlueprints);
  const draft = useWorld(engine, (s) => s.build.draft);
  const builtin = BLUEPRINTS.find((entry) => (project ? entry.name === project.name : entry.id === chosen));
  const id = builtin?.id;
  const model = useCallback(() => (id ? getBlueprint(id) : null), [id]);
  const picture = id ? <div className={styles.preview}><Thumb id={`blueprint:${id}`} cells={model} /></div> : null;

  if (!project) {
    const design = builtin ?? saved.find((entry) => entry.id === chosen);
    return (
      <Frame title="Blueprint" onHide={onHide}>
        {design ? (
          <>
            {picture}
            <h3 className={styles.name}>{design.name}</h3>
            {builtin ? <p className={styles.hint}>{builtin.summary}</p> : null}
            <Rotation engine={engine} />
            <p className={styles.hint}>Click on your island to set out the plan. You build it step by step.</p>
            <Outcome engine={engine} />
          </>
        ) : (
          <p className={styles.hint}>Choose a blueprint to see its plan.</p>
        )}
      </Frame>
    );
  }
  const step = Math.min(project.step + 1, project.steps.length);
  const short = project.needs.filter(({ need, have }) => have < need).map(({ resource, need, have }) => `${need - Math.max(0, have)} ${resource}`);
  // A draft may be built beyond what there is: it only has to be paid for if it is kept.
  const blocked = !project.canBuild || (!draft && short.length > 0);
  return (
    <Frame title="Blueprint" onHide={onHide}>
      {picture}
      <h3 className={styles.name}>{project.name}</h3>
      <div className={styles.progressText}>
        <span>Step {step} of {project.steps.length}</span>
        <span className={styles.muted}>{Math.round(project.percent)}% done</span>
      </div>
      <div className={styles.progress} role="progressbar" aria-label="Blueprint progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(project.percent)}>
        <span style={{ width: `${project.percent}%` }} />
      </div>
      <p className={styles.hint}>Next: {project.steps[step - 1]}</p>
      <h4 className={styles.sub}>Materials checklist</h4>
      <ul className={styles.checklist}>
        {project.needs.map(({ resource, need, have }) => (
          <li key={resource}>
            <span className={styles.chip}><ResourceIcon resource={resource} size={20} /></span>
            <span>
              {resourceLabel(resource)}
              <small><b className={have >= need ? undefined : have > 0 ? styles.warn : styles.short}>{Math.min(have, need)}</b> / {need}</small>
            </span>
            {have >= need ? <Check size={18} aria-label="Ready" /> : <em className={have > 0 ? styles.warn : styles.short}>Needs {need - Math.max(0, have)}</em>}
          </li>
        ))}
      </ul>
      {draft ? (
        <p className={styles.hint}>This is a draft. The cost is only charged if you keep it.</p>
      ) : short.length ? (
        <p id="world-short" className={styles.shortNote}>Needs {new Intl.ListFormat("en-GB").format(short)}.</p>
      ) : !project.canBuild ? (
        <p className={styles.shortNote}>This step cannot be built here yet.</p>
      ) : null}
      <button type="button" className={styles.action} disabled={blocked} aria-describedby={!draft && short.length ? "world-short" : undefined} onClick={() => engine.buildOp("next-step")}>Build next step</button>
      <button type="button" className={styles.quiet} disabled={blocked} onClick={() => engine.buildOp("build-all")}>Build everything</button>
      <button type="button" className={styles.link} onClick={() => engine.buildOp("cancel-project")}>Cancel this plan</button>
    </Frame>
  );
}

function SelectionInspector({ engine, onHide }: Props) {
  const selection = useWorld(engine, (s) => s.build.selection);
  const bag = useWorld(engine, (s) => s.bag);
  const full = useWorld(engine, (s) => s.savedBlueprints.length >= DOC_LIMITS.blueprints);
  const [name, setName] = useState("");
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() && engine.saveBlueprint(name.trim())) setName("");
  };
  if (!selection) {
    return (
      <Frame title="Select" onHide={onHide}>
        <p className={styles.hint}>Click something on your island to select it. Then move, rotate, copy or remove it.</p>
      </Frame>
    );
  }
  return (
    <Frame title="Selection" onHide={onHide}>
      <h3 className={styles.name}>{selection.label}</h3>
      <p className={styles.hint}>{selection.cells ? `${selection.cells} cells` : null}{selection.cells && selection.props ? ", " : null}{selection.props ? `${selection.props} objects` : null}</p>
      {costLines(selection.cost, bag).length ? (
        <div className={styles.outcome}>
          <h4 className={styles.sub}>Made of</h4>
          <ul>
            {costLines(selection.cost, bag).map((line) => (
              <li key={line.resource}><ResourceIcon resource={line.resource} /><span>{line.need} {line.label}</span></li>
            ))}
          </ul>
        </div>
      ) : null}
      <form className={styles.stack} onSubmit={save}>
        <label>
          <span>Design name</span>
          <input value={name} maxLength={DOC_LIMITS.islandName} onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="submit" className={styles.quiet} disabled={!name.trim() || full}>Save as blueprint</button>
        {full ? <p className={styles.hint}>You have {DOC_LIMITS.blueprints} designs, which is the most. Delete one to save another.</p> : null}
      </form>
    </Frame>
  );
}
