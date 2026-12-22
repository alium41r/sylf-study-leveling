"use client";

import { useState } from "react";
import {
  Box, Copy, Focus, Hammer, History, LayoutTemplate, LogOut, Mountain, MousePointer2, Move, PanelLeft, Redo2, RotateCw, Settings,
  SlidersHorizontal, SquareDashed, Trash2, Undo2,
} from "lucide-react";
import type { BuildCategory, BuildUi, WorldEngine } from "@/lib/world/contracts";
import { CATEGORIES } from "@/lib/world/ui/build";
import { useWorld } from "../../useWorld";
import { SaveBadge } from "../SaveBadge";
import { Inspector } from "./Inspector";
import { Library } from "./Library";
import styles from "../../build.module.css";

const RAIL: Record<BuildCategory, typeof Box> = { build: Hammer, terrain: Mountain, objects: Box, blueprints: LayoutTemplate };

interface BuildHudProps {
  engine: WorldEngine;
  onExit: () => void;
  onDraft: () => void;
  onSettings: () => void;
  onHistory: () => void;
}

export function BuildHud({ engine, onExit, onDraft, onSettings, onHistory }: BuildHudProps) {
  const name = useWorld(engine, (s) => s.name);
  const category = useWorld(engine, (s) => s.build.category);
  const draft = useWorld(engine, (s) => s.build.draft);
  const canUndo = useWorld(engine, (s) => s.build.canUndo);
  const canRedo = useWorld(engine, (s) => s.build.canRedo);
  const [library, setLibrary] = useState(true);
  const [inspector, setInspector] = useState(true);
  const both = library || inspector;

  // `tip` is what appears on hover and focus: the name, then its key.
  const icon = (label: string, Icon: typeof Box, run: () => void, extra: { disabled?: boolean; keys?: string; key?: string } = {}) => (
    <button type="button" className={styles.key} aria-label={label} data-tip={extra.key ? `${label} (${extra.key})` : label}
      aria-keyshortcuts={extra.keys} disabled={extra.disabled} onClick={run}>
      <Icon size={19} aria-hidden="true" />
    </button>
  );

  return (
    <div className={styles.build}>
      <div className={styles.corner}>
        <button type="button" className={styles.key} aria-label={both ? "Hide panels" : "Show panels"} data-tip={both ? "Hide panels" : "Show panels"}
          aria-pressed={!both} onClick={() => { setLibrary(!both); setInspector(!both); }}>
          <PanelLeft size={19} aria-hidden="true" />
        </button>
      </div>
      <header className={styles.bar}>
        <div className={styles.barSide}>
          <h1>{name}</h1>
          <button type="button" className={styles.pill} data-draft={draft || undefined} aria-pressed={draft} onClick={onDraft}
            title={draft ? "Draft: try anything, then keep or discard it" : "Start a draft to try things for free"}>
            {draft ? <SquareDashed size={13} aria-hidden="true" /> : <Hammer size={13} aria-hidden="true" />}
            {draft ? "Draft" : "Building"}
          </button>
        </div>
        <div className={styles.barMiddle}>
          {icon("Undo", Undo2, () => engine.undo(), { disabled: !canUndo, keys: "Control+Z Meta+Z", key: "Ctrl/⌘ Z" })}
          {icon("Redo", Redo2, () => engine.redo(), { disabled: !canRedo, keys: "Control+Shift+Z Meta+Shift+Z", key: "Shift Ctrl/⌘ Z" })}
          <SaveBadge engine={engine} className={styles.barSave} />
        </div>
        <div className={styles.barEnd}>
          {icon("History", History, onHistory)}
          {icon("Leave Build Mode", LogOut, onExit, { keys: "B", key: "B" })}
          {icon("Settings", Settings, onSettings)}
        </div>
      </header>

      <nav className={styles.rail} aria-label="Build categories">
        {CATEGORIES.map((entry) => {
          const Icon = RAIL[entry.id];
          return (
            <button key={entry.id} type="button" aria-pressed={category === entry.id}
              onClick={() => {
                if (category === entry.id) setLibrary((open) => !open);
                else {
                  engine.setBuild({ category: entry.id, action: "place" });
                  setLibrary(true);
                  setInspector(true);
                }
              }}>
              <Icon size={21} aria-hidden="true" />
              <span>{entry.label}</span>
            </button>
          );
        })}
      </nav>

      {library ? <Library engine={engine} /> : null}
      {inspector ? (
        <Inspector engine={engine} onHide={() => setInspector(false)} />
      ) : (
        <button type="button" className={`${styles.key} ${styles.reveal}`} aria-label="Show inspector" title="Show inspector" onClick={() => setInspector(true)}>
          <SlidersHorizontal size={19} aria-hidden="true" />
        </button>
      )}
      <Strip engine={engine} />
    </div>
  );
}

function Strip({ engine }: { engine: WorldEngine }) {
  const action = useWorld(engine, (s) => s.build.action);
  const rot = useWorld(engine, (s) => s.build.rot);
  const selected = useWorld(engine, (s) => !!s.build.selection);
  const tool = (label: string, Icon: typeof Box, run: () => void, extra: { pressed?: boolean; disabled?: boolean; danger?: boolean; key?: string; keys?: string } = {}) => (
    <button type="button" className={styles.key} data-danger={extra.danger || undefined} aria-label={label} data-tip={extra.key ? `${label} (${extra.key})` : label}
      aria-keyshortcuts={extra.keys} aria-pressed={extra.pressed} disabled={extra.disabled} onClick={run}>
      <Icon size={21} aria-hidden="true" />
      <span aria-hidden="true">{label}</span>
    </button>
  );
  return (
    <div className={styles.strip} role="toolbar" aria-label="Editing tools">
      {tool("Select", MousePointer2, () => engine.setBuild({ action: "select" }), { pressed: action === "select", key: "V", keys: "V" })}
      {tool("Move", Move, () => engine.buildOp("move"), { disabled: !selected })}
      {tool("Rotate", RotateCw, () => (selected ? engine.buildOp("rotate") : engine.setBuild({ rot: ((rot + 1) % 4) as BuildUi["rot"] })), { key: "R", keys: "R" })}
      {tool("Duplicate", Copy, () => engine.buildOp("duplicate"), { disabled: !selected })}
      {tool("Remove", Trash2, () => (selected ? engine.buildOp("delete") : engine.setBuild({ action: "remove" })), { pressed: action === "remove", danger: true, key: "X", keys: "X" })}
      {tool("Frame", Focus, () => engine.buildOp("focus"), { key: "F", keys: "F" })}
    </div>
  );
}
