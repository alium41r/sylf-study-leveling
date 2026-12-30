"use client";

import { Fragment, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ChevronUp, Circle, FlipHorizontal2, LayoutTemplate, Lock, Minus, PaintRoller, Plus, RotateCw, Square } from "lucide-react";
import { Button, ChipGroup, Segmented, Slider } from "@/app/components/aloft/ui";
import { BLOCKS, type BlockDef } from "@/lib/world/blocks";
import type { BuildUi, WorldEngine } from "@/lib/world/contracts";
import { BLUEPRINTS } from "@/lib/world/gen/blueprints";
import { PIECES } from "@/lib/world/gen/pieces";
import { PROP_DEFS } from "@/lib/world/props";
import { SETS } from "@/lib/world/ui/sets";
import { costLines, DIMENSION_LABEL, dimensionsOf, hex, lineFields, materialsFor, metres, TERRAIN_BLOCKS, type Dimension } from "@/lib/world/ui/build";
import { useWorld } from "../../useWorld";
import { Popover, Surface, Swatch, Tool } from "../kit";
import styles from "../../build.module.css";
import { goodOf, useOwned } from "./goods";

type Field = "material" | "ground" | "size" | "snap" | "brush" | "mirror";
const SNAPS = ["1", "0.5", "0.25"] as const;

/** The slim line over the dock: only what the tool in hand can change, each value changed where it is shown. */
export function Line({ engine, onShelf, onMarket }: { engine: WorldEngine; onShelf: (how: "keyboard" | "pointer") => void; onMarket: (sku: string) => void }) {
  const build = useWorld(engine, (s) => s.build);
  const saved = useWorld(engine, (s) => s.savedBlueprints);
  const [open, setOpen] = useState<Field | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const owned = useOwned(engine);
  const fields = lineFields(build);
  if (!fields.length) return null;
  const builds = build.category === "build" || build.category === "objects";
  const roller = builds && build.action === "paint" && owned.includes("tool:roller");
  const mirrored = builds && owned.includes("tool:mirror");
  // A field that has gone from the line takes its popover with it.
  const shown = open && (open === "mirror" ? mirrored : (fields as string[]).includes(open)) ? open : null;

  const toggle = (field: Field) => (event: MouseEvent<HTMLButtonElement>) => {
    anchor.current = event.currentTarget;
    setOpen(shown === field ? null : field);
  };
  const value = (field: Field, label: string, children: ReactNode) => (
    <button type="button" className={styles.value} aria-label={label} aria-haspopup="dialog" aria-expanded={shown === field} onClick={toggle(field)}>
      {children}
      <ChevronUp className={styles.opens} size={11} aria-hidden="true" />
    </button>
  );

  const { piece, rot, size, brush, brushShape, snap } = build;
  const material = (field: "material" | "ground") => {
    const block = BLOCKS[field === "ground" ? build.terrainBlock : build.block];
    return value(field, `${field === "ground" ? "Ground" : "Material"}: ${block?.label ?? "choose"}`, (
      <><i className={styles.chipColor} style={{ background: hex(block?.color ?? 0) }} aria-hidden="true" />{block?.label ?? "Choose"}</>
    ));
  };
  const design = BLUEPRINTS.find((entry) => entry.id === build.blueprint) ?? saved.find((entry) => entry.id === build.blueprint);

  return (
    <Surface className={`${styles.chrome} ${styles.line}`} role="group" aria-label="Tool options" data-tools={roller || mirrored || undefined}>
      {fields.map((field) => {
        if (field === "material" || field === "ground") return <span key={field}>{material(field)}</span>;
        if (field === "size") {
          const sides = dimensionsOf(piece);
          return <span key={field}>{value("size", `Size: ${sides.map((side) => `${DIMENSION_LABEL[side].toLowerCase()} ${metres(size[side])}`).join(", ")}`, (
            <span data-instrument>{sides.map((side) => size[side] / 2).join(" × ")} m</span>
          ))}</span>;
        }
        if (field === "rotation") {
          return (
            <button key={field} type="button" className={styles.value} aria-label={`Rotation ${rot * 90} degrees, rotate`} aria-keyshortcuts="R"
              onClick={() => engine.setBuild({ rot: ((rot + 1) % 4) as BuildUi["rot"] })}>
              <RotateCw size={14} aria-hidden="true" /><span data-instrument>{rot * 90}°</span>
            </button>
          );
        }
        if (field === "snap") return <span key={field}>{value("snap", `Snap ${snap} m`, <>Snap <span data-instrument>{snap} m</span></>)}</span>;
        if (field === "brush") return <span key={field}>{value("brush", `Brush size ${brush} m`, <>Brush <span data-instrument>{brush} m</span></>)}</span>;
        if (field === "shape") {
          const round = brushShape === "round";
          return (
            <button key={field} type="button" className={styles.value} aria-label={`Brush shape ${round ? "round" : "square"}, change`}
              onClick={() => engine.setBuild({ brushShape: round ? "square" : "round" })}>
              {round ? <Circle size={14} aria-hidden="true" /> : <Square size={14} aria-hidden="true" />}{round ? "Round" : "Square"}
            </button>
          );
        }
        if (field === "design") {
          return (
            <button key={field} type="button" className={styles.value} onClick={(event) => onShelf(event.detail === 0 ? "keyboard" : "pointer")}>
              <LayoutTemplate size={14} aria-hidden="true" />{design?.name ?? "Choose a design"}
            </button>
          );
        }
        return (
          <Fragment key={field}>
            {roller ? (
              <button type="button" className={styles.value} aria-label="Paint the whole face" aria-pressed={!!build.roller} onClick={() => engine.setBuild({ roller: !build.roller })}>
                <PaintRoller size={14} aria-hidden="true" />{build.roller ? "Whole face" : "Roller"}
              </button>
            ) : null}
            {mirrored ? value("mirror", `Mirror: ${build.mirror ? AXES[build.mirror.axis].toLowerCase() : "off"}`, (
              <><FlipHorizontal2 size={14} aria-hidden="true" />{build.placingMirror ? "Click the island" : build.mirror ? "On" : null}</>
            )) : null}
            <Cost engine={engine} />
          </Fragment>
        );
      })}

      <Popover open={!!shown} onClose={() => setOpen(null)} anchorRef={anchor} label={shown ? TITLES[shown] : ""} className={styles.pop}>
        {shown === "material" || shown === "ground" ? (
          <Swatches options={shown === "ground" ? TERRAIN_BLOCKS : build.action === "paint" || piece === "block" ? materialsFor("block", owned) : materialsFor(piece, owned)}
            value={shown === "ground" ? build.terrainBlock : build.block}
            onPick={(id) => { engine.setBuild(shown === "ground" ? { terrainBlock: id } : { block: id }); setOpen(null); }} />
        ) : null}
        {shown === "material" ? (
          <ul className={styles.sold}>
            {SETS.filter((set) => !owned.includes(set.sku)).map((set) => {
              const good = goodOf(set.sku);
              return (
                <li key={set.sku}>
                  <button type="button" onClick={() => { setOpen(null); onMarket(set.sku); }}>
                    <Lock size={12} aria-hidden="true" /><span>{good.name}</span><small>In the Market</small>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        {shown === "mirror" ? <MirrorChoice engine={engine} onDone={() => setOpen(null)} /> : null}
        {shown === "size" ? <Sizes engine={engine} /> : null}
        {shown === "snap" ? (
          <Segmented<(typeof SNAPS)[number]> label="Snap" value={String(snap) as (typeof SNAPS)[number]} options={SNAPS.map((v) => ({ value: v, label: `${v} m` }))}
            onChange={(v) => engine.setBuild({ snap: Number(v) as BuildUi["snap"] })} />
        ) : null}
        {shown === "brush" ? (
          <div className={styles.popSlider}>
            <Slider label="Brush size" value={brush} min={0.5} max={6} step={0.5} format={(v) => `${v} m`}
              onPreview={(v) => engine.setBuild({ brush: v })} onCommit={(v) => engine.setBuild({ brush: v })} />
          </div>
        ) : null}
      </Popover>
    </Surface>
  );
}

const TITLES: Record<Field, string> = { material: "Material", ground: "Ground material", size: "Size", snap: "Snap", brush: "Brush size", mirror: "Mirror" };
const AXES = { x: "East to west", z: "North to south" } as const;

function MirrorChoice({ engine, onDone }: { engine: WorldEngine; onDone: () => void }) {
  const mirror = useWorld(engine, (s) => s.build.mirror);
  const snap = useWorld(engine, (s) => s.build.snap);
  // The line is held in half cells, so one snapping step of 0.25 m cells moves it by two.
  const nudge = (by: number) => mirror && engine.setBuild({ mirror: { axis: mirror.axis, at: Math.max(0, mirror.at + by * 2 * Math.round(snap / 0.25)) } });
  return (
    <div className={styles.form}>
      <ChipGroup<"off" | "x" | "z"> label="Mirror" value={mirror?.axis ?? "off"}
        options={[{ value: "off", label: "Off" }, { value: "x", label: AXES.x }, { value: "z", label: AXES.z }]}
        onChange={(axis) => engine.setBuild({ mirror: axis === "off" ? null : { axis, at: -1 } })} />
      {mirror ? (
        <div className={styles.row} role="group" aria-label="The mirror line">
          <Tool label="Move the line back" icon={<Minus size={14} aria-hidden="true" />} onClick={() => nudge(-1)} />
          <Tool label="Move the line on" icon={<Plus size={14} aria-hidden="true" />} onClick={() => nudge(1)} />
          <Button size="small" onClick={() => { engine.setBuild({ placingMirror: true }); onDone(); }}>Set on the island</Button>
        </div>
      ) : null}
    </div>
  );
}

function Swatches({ options, value, onPick }: { options: readonly BlockDef[]; value: number; onPick: (id: number) => void }) {
  return (
    <div className={styles.swatches}>
      {options.map((option) => <Swatch key={option.id} color={hex(option.color)} label={option.label} selected={option.id === value} onClick={() => onPick(option.id)} />)}
    </div>
  );
}

function Sizes({ engine }: { engine: WorldEngine }) {
  const id = useWorld(engine, (s) => s.build.piece);
  const size = useWorld(engine, (s) => s.build.size);
  const piece = PIECES[id];
  const resize = (side: Dimension, by: number) => engine.setBuild({ size: { ...size, [side]: Math.max(piece.min[side], Math.min(piece.max[side], size[side] + by)) } });
  return (
    <div className={styles.sizes}>
      {dimensionsOf(id).map((side) => (
        <div key={side} role="group" aria-label={DIMENSION_LABEL[side]}>
          <span>{DIMENSION_LABEL[side]}</span>
          <Tool label={`Less ${DIMENSION_LABEL[side].toLowerCase()}`} icon={<Minus size={14} aria-hidden="true" />} disabled={size[side] <= piece.min[side]} onClick={() => resize(side, -1)} />
          <output data-instrument>{metres(size[side])}</output>
          <Tool label={`More ${DIMENSION_LABEL[side].toLowerCase()}`} icon={<Plus size={14} aria-hidden="true" />} disabled={size[side] >= piece.max[side]} onClick={() => resize(side, 1)} />
        </div>
      ))}
    </div>
  );
}

/** What the next click would cost and what is left, with words when it does not reach. */
function Cost({ engine }: { engine: WorldEngine }) {
  const hover = useWorld(engine, (s) => s.build.hover);
  const bag = useWorld(engine, (s) => s.bag);
  const draft = useWorld(engine, (s) => s.build.draft);
  const prop = useWorld(engine, (s) => (s.build.category === "objects" && s.build.action === "place" ? s.build.prop : null));
  const lines = costLines(hover && Object.keys(hover.cost).length ? hover.cost : (prop && PROP_DEFS[prop].cost) || {}, bag);
  if (!lines.length) return null;
  return (
    <span className={styles.cost} role="group" aria-label="Cost">
      {lines.map(({ resource, label, need, have }) => {
        const short = need > have;
        return (
          <span key={resource} data-tone={short ? (draft ? "caution" : "critical") : undefined}>
            <b data-instrument>{Math.abs(need).toLocaleString("en-GB")}</b> {label.toLowerCase()}{need < 0 ? " back" : ""}
            <small>{short ? <><b data-instrument>{(need - have).toLocaleString("en-GB")}</b> short</> : <><b data-instrument>{have.toLocaleString("en-GB")}</b> left</>}</small>
          </span>
        );
      })}
    </span>
  );
}
