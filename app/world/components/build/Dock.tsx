"use client";

import { useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from "react";
import { Box, Bookmark, Hammer, LayoutTemplate, Mountain, MousePointer2, Paintbrush, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import { Marker, Segmented } from "@/app/components/aloft/ui";
import type { BuildCategory, WorldEngine } from "@/lib/world/contracts";
import { CATEGORIES } from "@/lib/world/ui/build";
import type { Bar } from "@/lib/world/ui/hotbar";
import { useWorld } from "../../useWorld";
import { Surface, Tip, Tool } from "../kit";
import { heldId, type Item } from "./items";
import { Thumb } from "./Thumb";
import styles from "../../build.module.css";

const ICONS: Record<BuildCategory, typeof Box> = { build: Hammer, terrain: Mountain, objects: Box, blueprints: LayoutTemplate };

interface DockProps {
  engine: WorldEngine;
  bar: Bar;
  items: ReadonlyMap<string, Item>;
  visible: number;
  shelf: boolean;
  onShelf: (how: "keyboard" | "pointer") => void;
  onSlot: (index: number) => void;
  onAssign: (id: string, index: number) => void;
  onCategory: (category: BuildCategory) => void;
}

/** A click the keyboard made carries no click count. */
const howOf = (event: MouseEvent) => (event.detail === 0 ? "keyboard" : "pointer");

export function Dock({ engine, bar, items, visible, shelf, onShelf, onSlot, onAssign, onCategory }: DockProps) {
  const category = useWorld(engine, (s) => s.build.category);
  const action = useWorld(engine, (s) => s.build.action);
  const terrain = useWorld(engine, (s) => s.build.terrain);
  const held = useWorld(engine, (s) => heldId(s.build));
  const canUndo = useWorld(engine, (s) => s.build.canUndo);
  const canRedo = useWorld(engine, (s) => s.build.canRedo);
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLElement | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const grounding = category === "terrain";

  // One tab stop for the whole bar: the control last used, or the first.
  const controls = () => [...root.current!.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
  useLayoutEffect(() => {
    const all = controls();
    const stop = last.current && all.includes(last.current as HTMLButtonElement) ? last.current : all[0];
    for (const control of all) control.tabIndex = control === stop ? 0 : -1;
  });
  const roam = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step && event.key !== "Home" && event.key !== "End") return;
    const all = controls();
    const at = all.indexOf(event.target as HTMLButtonElement);
    if (at < 0) return;
    // Kept from the radio group inside, which would otherwise take the arrows for itself, and from the camera.
    event.preventDefault();
    event.stopPropagation();
    const next = event.key === "Home" ? all[0] : event.key === "End" ? all[all.length - 1] : all[(at + step + all.length) % all.length];
    for (const control of all) control.tabIndex = control === next ? 0 : -1;
    next.focus();
  };

  const drop = (event: DragEvent, index: number) => {
    event.preventDefault();
    setOver(null);
    const id = event.dataTransfer.getData("text/plain");
    if (items.has(id)) onAssign(id, index);
  };

  const removing = grounding ? action !== "select" && terrain === "remove" : action === "remove";
  const painting = grounding ? action !== "select" && terrain === "paint" : action === "paint";

  return (
    <Surface data-solid className={styles.dock} role="toolbar" aria-label="Build tools" aria-orientation="horizontal" ref={root}
      onKeyDownCapture={roam} onFocusCapture={(event) => { last.current = event.target as HTMLElement; }}>
      <Segmented<BuildCategory> label="Category" className={styles.categories} value={category} onChange={onCategory}
        options={CATEGORIES.map(({ id, label }, i) => {
          const Icon = ICONS[id];
          return {
            value: id,
            label,
            icon: (
              <Tip label={label} shortcut={`Shift ${i + 1}`}>
                <span className={styles.categoryIcon}><Icon size={18} aria-hidden="true" /></span>
              </Tip>
            ),
          };
        })} />
      <span className={styles.rule} aria-hidden="true" />
      <div className={styles.slots} role="group" aria-label="Hotbar">
        {bar.slots.slice(0, visible).map((id, i) => {
          const item = id ? items.get(id) : undefined;
          const active = !!item && item.id === held;
          return (
            <span key={i} className={styles.slotCell} data-over={over === i || undefined}
              onDragOver={(event) => { event.preventDefault(); setOver(i); }} onDragLeave={() => setOver(null)} onDrop={(event) => drop(event, i)}>
              <Tip label={item ? item.label : "Empty slot"} shortcut={`${i + 1}`}>
                <button type="button" className={styles.slot} data-empty={!item || undefined} aria-pressed={active}
                  aria-label={item ? `${item.label}, slot ${i + 1}` : `Empty slot ${i + 1}`} aria-keyshortcuts={`${i + 1}`}
                  onClick={(event) => (item ? onSlot(i) : onShelf(howOf(event)))}>
                  <span className={styles.picture}>
                    {item?.picture ? <Thumb id={item.picture.id} cells={item.picture.cells} /> : item ? <Bookmark size={20} aria-hidden="true" /> : null}
                  </span>
                  <span className={styles.digit} data-instrument aria-hidden="true">{i + 1}</span>
                  {active ? <Marker className={styles.slotMark} /> : null}
                </button>
              </Tip>
            </span>
          );
        })}
        <Tool label={shelf ? "Close the shelf" : "Open the shelf"} shortcut="C" icon={<Plus size={18} aria-hidden="true" />} aria-expanded={shelf} onClick={(event) => onShelf(howOf(event))} />
      </div>
      <span className={styles.rule} aria-hidden="true" />
      <div className={styles.group} role="group" aria-label="Tools">
        <Tool label="Select" shortcut="V" icon={<MousePointer2 size={17} aria-hidden="true" />} pressed={action === "select"}
          onClick={() => engine.setBuild({ action: action === "select" ? "place" : "select" })} />
        <Tool label="Remove" shortcut="X" icon={<Trash2 size={17} aria-hidden="true" />} pressed={removing}
          onClick={() => engine.setBuild(grounding ? { terrain: "remove", action: "place" } : { action: removing ? "place" : "remove" })} />
        <Tool label="Paint" icon={<Paintbrush size={17} aria-hidden="true" />} pressed={painting}
          onClick={() => engine.setBuild(grounding ? { terrain: "paint", action: "place" } : { action: painting ? "place" : "paint" })} />
      </div>
      <span className={styles.rule} aria-hidden="true" />
      <div className={styles.group} role="group" aria-label="History">
        <Tool label="Undo" shortcut="Ctrl/⌘ Z" icon={<Undo2 size={17} aria-hidden="true" />} disabled={!canUndo} onClick={() => engine.undo()} />
        <Tool label="Redo" shortcut="Shift Ctrl/⌘ Z" icon={<Redo2 size={17} aria-hidden="true" />} disabled={!canRedo} onClick={() => engine.redo()} />
      </div>
    </Surface>
  );
}
