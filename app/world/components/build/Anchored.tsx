"use client";

import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Copy, Move, RotateCw, Save, Trash2 } from "lucide-react";
import { Button, ProgressBar, TextField } from "@/app/components/aloft/ui";
import type { WorldEngine } from "@/lib/world/contracts";
import { DOC_LIMITS } from "@/lib/world/doc";
import { costLines, LAYOUT, placeBar, placeCard, resourceLabel, type Area } from "@/lib/world/ui/build";
import { useWorld } from "../../useWorld";
import { Popover, Surface, Tool } from "../kit";
import { ResourceIcon } from "../Materials";
import styles from "../../build.module.css";

const FAST = 22;
const CALM_FRAMES = 6;

const freeArea = (): Area => ({
  left: LAYOUT.edge,
  top: LAYOUT.edge + LAYOUT.cornerLeft.height + LAYOUT.gap,
  right: window.innerWidth - LAYOUT.edge,
  bottom: window.innerHeight - LAYOUT.edge - LAYOUT.dock.height - LAYOUT.line.height - LAYOUT.gap * 2,
});

/**
 * Keeps one box beside one thing in the world. It moves by transform from a single frame loop that only runs while the box
 * exists, and hides while the camera is swinging fast.
 */
function useAnchor(engine: WorldEngine, what: "selection" | "project", box: RefObject<HTMLDivElement | null>, pill?: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    let frame = 0;
    let calm = CALM_FRAMES;
    let last: { x: number; y: number } | null = null;
    let side: "left" | "right" = "right";
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const node = box.current;
      if (!node) return;
      const at = engine.anchor(what);
      if (at) {
        const size = { width: node.offsetWidth, height: node.offsetHeight };
        const spot = what === "selection" ? placeBar(at, size, freeArea()) : placeCard(at, size, freeArea());
        node.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
        calm = last && Math.hypot(at.x - last.x, at.top - last.y) > FAST ? 0 : calm + 1;
        last = { x: at.x, y: at.top };
        side = at.x < window.innerWidth / 2 ? "left" : "right";
      } else last = null;
      node.dataset.gone = !at ? "true" : "";
      node.dataset.moving = calm < CALM_FRAMES ? "true" : "";
      if (pill?.current) {
        pill.current.dataset.gone = at ? "true" : "";
        pill.current.dataset.side = side;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [engine, what, box, pill]);
}

export function SelectionBar({ engine }: { engine: WorldEngine }) {
  const selection = useWorld(engine, (s) => s.build.selection);
  return selection ? <Selected engine={engine} /> : null;
}

function Selected({ engine }: { engine: WorldEngine }) {
  const selection = useWorld(engine, (s) => s.build.selection)!;
  const box = useRef<HTMLDivElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const [saving, setSaving] = useState(false);
  useAnchor(engine, "selection", box);
  // Cells are the grid's quarter metre pieces, which mean nothing to a person. Objects and materials do.
  const objects = selection.props ? `${selection.props} ${selection.props === 1 ? "object" : "objects"}` : null;
  const made = Object.entries(selection.cost).filter(([, n]) => n).map(([id, n]) => `${n} ${resourceLabel(id as keyof typeof selection.cost).toLowerCase()}`).join(", ");
  const detail = [objects, made].filter(Boolean).join(" · ");

  return (
    <div ref={box} className={`${styles.anchored} ${styles.chrome}`} data-gone="true">
      <Surface data-solid className={styles.selection} role="toolbar" aria-label="Selection">
        <span className={styles.selectionName}>
          <strong>{selection.label}</strong>
          {detail ? <small data-instrument>{detail}</small> : null}
        </span>
        <Tool label="Move" icon={<Move size={16} aria-hidden="true" />} onClick={() => engine.buildOp("move")} />
        <Tool label="Rotate" shortcut="R" icon={<RotateCw size={16} aria-hidden="true" />} onClick={() => engine.buildOp("rotate")} />
        <Tool label="Duplicate" icon={<Copy size={16} aria-hidden="true" />} onClick={() => engine.buildOp("duplicate")} />
        <Tool ref={saveButton} label="Save as design" icon={<Save size={16} aria-hidden="true" />} aria-expanded={saving} onClick={() => setSaving(!saving)} />
        <Tool label="Remove selection" shortcut="Del" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => engine.buildOp("delete")} />
      </Surface>
      <Popover open={saving} onClose={() => setSaving(false)} anchorRef={saveButton} label="Save as design" className={styles.pop}>
        <SaveDesign engine={engine} onDone={() => setSaving(false)} />
      </Popover>
    </div>
  );
}

function SaveDesign({ engine, onDone }: { engine: WorldEngine; onDone: () => void }) {
  const full = useWorld(engine, (s) => s.savedBlueprints.length >= DOC_LIMITS.blueprints);
  const [name, setName] = useState("");
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() && engine.saveBlueprint(name.trim())) onDone();
  };
  return (
    <form className={styles.form} onSubmit={save}>
      <TextField label="Design name" value={name} onChange={setName} maxLength={DOC_LIMITS.islandName} autoFocus />
      <Button type="submit" variant="emphasis" size="small" disabled={!name.trim() || full}>Save design</Button>
      {full ? <p>You have {DOC_LIMITS.blueprints} designs, which is the most. Delete one to save another.</p> : null}
    </form>
  );
}

export function ProjectCard({ engine }: { engine: WorldEngine }) {
  const exists = useWorld(engine, (s) => !!s.build.project && !s.build.selection);
  return exists ? <Card engine={engine} /> : null;
}

const listed = (parts: string[]) => new Intl.ListFormat("en-GB").format(parts);

function Card({ engine }: { engine: WorldEngine }) {
  const project = useWorld(engine, (s) => s.build.project)!;
  const draft = useWorld(engine, (s) => s.build.draft);
  const box = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useAnchor(engine, "project", box, pill);

  const count = project.steps.length;
  const done = project.step >= count;
  const at = Math.min(project.step + 1, count);
  const step = project.steps[at - 1];
  const short = project.needs.filter(({ need, have }) => have < need).map(({ resource, need, have }) => `${need - Math.max(0, have)} ${resource}`);
  // A draft may be built beyond what there is: it only has to be paid for if it is kept.
  const blocked = !project.canBuild || (!draft && short.length > 0);
  const price = costLines(Object.fromEntries(project.needs.map(({ resource, need }) => [resource, need])), { earth: 0, timber: 0, stone: 0, lumen: 0 });

  return (
    <>
      <div ref={box} className={`${styles.anchored} ${styles.chrome}`} data-gone="true">
        <Surface data-solid className={styles.project} role="group" aria-label={`Plan: ${project.name}`}>
          <h2>{project.name}</h2>
          <ProgressBar value={project.percent / 100} label={done ? "All steps built" : `${step}, ${at} of ${count}`} showValue />
          {done ? null : (
            <>
              <Button variant="emphasis" disabled={blocked} aria-describedby={!draft && short.length ? "world-short" : undefined} onClick={() => engine.buildOp("next-step")}>
                Build {step.toLowerCase()}
              </Button>
              {price.length ? (
                <p className={styles.price}>
                  {price.map(({ resource, label, need }) => (
                    <span key={resource}><ResourceIcon resource={resource} size={13} /><b data-instrument>{need}</b> {label.toLowerCase()}</span>
                  ))}
                </p>
              ) : null}
              {draft ? <p className={styles.note}>Draft: only charged if you keep it.</p>
                : short.length ? <p id="world-short" className={styles.note} data-tone="caution">Needs {listed(short)}.</p>
                : !project.canBuild ? <p className={styles.note} data-tone="caution">This step cannot be built here yet.</p> : null}
            </>
          )}
          <div className={styles.more}>
            <Button size="small" variant="ghost" className={styles.moreToggle} icon={<ChevronDown aria-hidden="true" />} aria-expanded={open} onClick={() => setOpen(!open)}>
              {done ? "Plan" : "Materials and more"}
            </Button>
            {open ? (
              <>
                <ul className={styles.checklist} aria-label="Materials checklist">
                  {project.needs.map(({ resource, need, have }) => (
                    <li key={resource}>
                      <ResourceIcon resource={resource} size={14} />
                      <span>{resourceLabel(resource)}</span>
                      <b data-instrument>{Math.max(0, Math.min(have, need))} / {need}</b>
                      {have >= need ? <Check size={14} aria-label="Ready" /> : <em>Needs {need - Math.max(0, have)}</em>}
                    </li>
                  ))}
                </ul>
                {done ? null : <Button size="small" disabled={blocked} onClick={() => engine.buildOp("build-all")}>Build everything</Button>}
                <Button size="small" variant="ghost" onClick={() => engine.buildOp("cancel-project")}>{done ? "Clear plan" : "Cancel plan"}</Button>
              </>
            ) : null}
          </div>
        </Surface>
      </div>
      <div ref={pill} className={`${styles.docked} ${styles.chrome}`} data-gone="true" data-side="right">
        <Surface data-solid className={styles.pill}>
          <button type="button" className={styles.value} aria-label={`Show ${project.name}`} onClick={() => engine.buildOp("focus")}>
            <ArrowLeft className={styles.toLeft} size={15} aria-hidden="true" />{project.name}<ArrowRight className={styles.toRight} size={15} aria-hidden="true" />
          </button>
        </Surface>
      </div>
    </>
  );
}
