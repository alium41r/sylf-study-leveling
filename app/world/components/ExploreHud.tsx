"use client";

import { useState } from "react";
import { BookOpen, Check, Hammer, LogOut, Map as MapIcon, Settings, Shirt, X } from "lucide-react";
import { ISLAND_NAMES, type WorldEngine } from "@/lib/world/contracts";
import { readStored, store } from "../preferences";
import { useWorld } from "../useWorld";
import { Materials } from "./Materials";
import { SaveBadge } from "./SaveBadge";
import styles from "../world.module.css";

export type Panel = "travel" | "journal" | "wardrobe" | "settings" | "history";

interface ExploreHudProps {
  engine: WorldEngine;
  userKey: string;
  onPanel: (panel: Panel) => void;
  onMenu: () => void;
  onBuild: () => void;
}

export function ExploreHud({ engine, userKey, onPanel, onMenu, onBuild }: ExploreHudProps) {
  const island = useWorld(engine, (s) => s.island);
  const name = useWorld(engine, (s) => s.name);
  const prompt = useWorld(engine, (s) => s.prompt);
  const bag = useWorld(engine, (s) => s.bag);
  const tool = (label: string, key: string | null, Icon: typeof BookOpen, run: () => void) => (
    <button type="button" className={styles.tool} onClick={run} aria-label={label} aria-keyshortcuts={key ?? undefined}>
      <Icon size={19} aria-hidden="true" />
      <span aria-hidden="true">{label}{key ? <kbd>{key}</kbd> : null}</span>
    </button>
  );
  return (
    <>
      <div className={styles.topLeft}>
        <button type="button" className={styles.tool} onClick={onMenu} aria-label="Leave or open the menu" aria-keyshortcuts="Escape">
          <LogOut size={18} aria-hidden="true" className={styles.flip} />
          <span aria-hidden="true">Menu<kbd>Esc</kbd></span>
        </button>
        <div aria-live="polite">
          {island ? <p key={island} className={styles.island}>{island === "home" ? name : ISLAND_NAMES[island]}</p> : null}
        </div>
      </div>
      <nav className={styles.topRight} aria-label="World tools">
        {tool("Map", "M", MapIcon, () => onPanel("travel"))}
        {tool("Journal", "J", BookOpen, () => onPanel("journal"))}
        {tool("Wardrobe", null, Shirt, () => onPanel("wardrobe"))}
        {tool("Settings", null, Settings, () => onPanel("settings"))}
        {island === "home" ? tool("Build", "B", Hammer, onBuild) : null}
      </nav>
      <FirstSteps engine={engine} userKey={userKey} />
      <div className={styles.bottomCentre} aria-live="polite">
        {prompt ? (
          <button type="button" className={styles.prompt} onClick={() => engine.interact()}>
            <kbd>E</kbd>{prompt.text}
          </button>
        ) : null}
      </div>
      <div className={styles.bottomLeft}>
        <Materials bag={bag} label="Materials you have" />
        <SaveBadge engine={engine} />
      </div>
    </>
  );
}

function FirstSteps({ engine, userKey }: { engine: WorldEngine; userKey: string }) {
  const guide = useWorld(engine, (s) => s.guide);
  const key = `sylf:world:${userKey}:steps-hidden`;
  const [hidden, setHidden] = useState(() => readStored(key) === "1");
  const left = guide.filter((step) => !step.done);
  if (hidden || !left.length) return null;
  const done = guide.length - left.length;
  return (
    <section className={styles.steps} aria-label="First steps">
      <header>
        <h2>First steps <span className={styles.muted}>{done} of {guide.length}</span></h2>
        <button type="button" className={styles.icon} aria-label="Hide first steps" onClick={() => { store(key, "1"); setHidden(true); }}>
          <X size={15} aria-hidden="true" />
        </button>
      </header>
      <ul>
        {left.slice(0, 3).map((step, i) => (
          <li key={step.id}>
            <span className={styles.box}>{step.done ? <Check size={12} aria-hidden="true" /> : null}</span>
            <span>{step.label}{i === 0 ? <small>{step.hint}</small> : null}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
