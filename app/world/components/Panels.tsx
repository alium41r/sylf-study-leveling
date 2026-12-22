"use client";

import { useState, type FormEvent } from "react";
import { Check, LifeBuoy } from "lucide-react";
import { BOOT_COLOURS, EYE_COLOURS, HAIR_COLOURS, HAIR_STYLES, SKIN_TONES, TRIM_COLOURS, TROUSER_COLOURS, TUNIC_COLOURS, type LookOption } from "@/lib/world/actors/looks";
import { ISLAND_NAMES, type AvatarLook, type IslandId, type WorldEngine } from "@/lib/world/contracts";
import { DOC_LIMITS } from "@/lib/world/doc";
import { ECHOES } from "@/lib/world/gen/echoes";
import { hex } from "@/lib/world/ui/build";
import { useWorld } from "../useWorld";
import { Modal } from "./Modal";
import styles from "../world.module.css";

type PanelProps = { engine: WorldEngine; onClose: () => void };

// Where the four islands sit, seen from above, in world metres (north is up).
const MAP: Record<IslandId, { x: number; z: number; points: string }> = {
  dawnreach: { x: 0, z: 0, points: "-30,-22 -14,-32 8,-34 24,-26 37,-12 36,10 25,26 6,33 -18,30 -34,18 -38,-4" },
  home: { x: -82, z: 0, points: "-102,-12 -90,-20 -72,-16 -60,-3 -60,3 -70,16 -88,20 -102,10" },
  library: { x: -26, z: 70, points: "-42,64 -34,55 -20,54 -11,63 -12,77 -24,86 -38,81" },
  market: { x: 28, z: 66, points: "13,62 20,53 35,51 43,61 41,75 30,81 18,76" },
};
const ORDER: readonly IslandId[] = ["dawnreach", "home", "library", "market"];

export function TravelPanel({ engine, onClose }: PanelProps) {
  const island = useWorld(engine, (s) => s.island);
  const name = useWorld(engine, (s) => s.name);
  const label = (id: IslandId) => (id === "home" ? name : ISLAND_NAMES[id]);
  const go = (id: IslandId) => {
    engine.travel(id);
    onClose();
  };
  return (
    <Modal title="Map" onClose={onClose}>
      <svg className={styles.map} viewBox="-108 -40 160 134" aria-hidden="true">
        <path d="M-62 0H-36" className={styles.bridge} />
        <path d="M-22 30V55M22 29V52" className={styles.stairs} />
        {ORDER.map((id) => (
          <g key={id} className={styles.isle} data-here={id === island || undefined} onClick={() => go(id)}>
            <polygon points={MAP[id].points} />
            <text x={MAP[id].x} y={MAP[id].z + 2}>{label(id)}</text>
          </g>
        ))}
      </svg>
      <ul className={styles.travel}>
        {ORDER.map((id) => (
          <li key={id}>
            <button type="button" className={styles.button} data-autofocus={id === "dawnreach" || undefined} onClick={() => go(id)}>
              {label(id)}{id === island ? <small>You are here</small> : null}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={styles.button} onClick={() => { engine.unstick(); onClose(); }}>
        <LifeBuoy size={16} aria-hidden="true" />I am stuck
      </button>
      <p className={styles.muted}>Takes you to safe ground. Nothing you built changes.</p>
    </Modal>
  );
}

export function JournalPanel({ engine, onClose }: PanelProps) {
  const found = useWorld(engine, (s) => s.echoes);
  const guide = useWorld(engine, (s) => s.guide);
  return (
    <Modal title="Journal" onClose={onClose}>
      <h3>Echoes, {ECHOES.filter((echo) => found.includes(echo.id)).length} of {ECHOES.length}</h3>
      <ul className={styles.echoes}>
        {ECHOES.map((echo) =>
          found.includes(echo.id) ? (
            <li key={echo.id}>
              <details><summary>{echo.title}</summary><p>{echo.text}</p></details>
            </li>
          ) : (
            <li key={echo.id} className={styles.muted}>Not found yet, somewhere on {ISLAND_NAMES[echo.island]}</li>
          ),
        )}
      </ul>
      <h3>Guide</h3>
      <ul className={styles.guide}>
        {guide.map((step) => (
          <li key={step.id}>
            <span className={styles.box} data-done={step.done || undefined}>{step.done ? <Check size={12} aria-hidden="true" /> : null}</span>
            <span>{step.label}<span className={styles.srOnly}>{step.done ? ", done" : ", not done"}</span><small>{step.hint}</small></span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

const SWATCHES: readonly { key: keyof AvatarLook; label: string; options: readonly LookOption[] }[] = [
  { key: "skin", label: "Skin", options: SKIN_TONES },
  { key: "hair", label: "Hair colour", options: HAIR_COLOURS },
  { key: "tunic", label: "Tunic", options: TUNIC_COLOURS },
  { key: "trim", label: "Trim", options: TRIM_COLOURS },
  { key: "trousers", label: "Trousers", options: TROUSER_COLOURS },
  { key: "boots", label: "Boots", options: BOOT_COLOURS },
  { key: "eyes", label: "Eyes", options: EYE_COLOURS },
];

export function WardrobePanel({ engine, onClose }: PanelProps) {
  const look = useWorld(engine, (s) => s.avatar);
  const dragon = useWorld(engine, (s) => s.dragon);
  const island = useWorld(engine, (s) => s.name);
  return (
    <Modal title="Wardrobe" onClose={onClose} side>
      <fieldset className={styles.choices}>
        <legend>Hair style</legend>
        {HAIR_STYLES.map((option) => (
          <button key={option.value} type="button" className={styles.button} aria-pressed={look.hairStyle === option.value}
            onClick={() => engine.setAvatar({ ...look, hairStyle: option.value as AvatarLook["hairStyle"] })}>
            {option.label}
          </button>
        ))}
      </fieldset>
      {SWATCHES.map(({ key, label, options }) => (
        <fieldset key={key} className={styles.swatches}>
          <legend>{label}: <span className={styles.muted}>{options.find((option) => option.value === look[key])?.label}</span></legend>
          {options.map((option) => (
            <button key={option.value} type="button" aria-label={`${label}: ${option.label}`} title={option.label} aria-pressed={look[key] === option.value}
              style={{ background: hex(option.value) }} onClick={() => engine.setAvatar({ ...look, [key]: option.value })}>
              {look[key] === option.value ? <Check size={14} aria-hidden="true" /> : null}
            </button>
          ))}
        </fieldset>
      ))}
      <Rename label="Your dragon's name" value={dragon} max={DOC_LIMITS.dragonName} onSave={(value) => engine.rename({ dragon: value })} />
      <Rename label="Your island's name" value={island} max={DOC_LIMITS.islandName} onSave={(value) => engine.rename({ island: value })} />
    </Modal>
  );
}

function Rename({ label, value, max, onSave }: { label: string; value: string; max: number; onSave: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim()) onSave(draft.trim());
  };
  return (
    <form className={styles.rename} onSubmit={submit}>
      <label>
        <span>{label}</span>
        <input value={draft} maxLength={max} onChange={(event) => setDraft(event.target.value)} />
      </label>
      <button type="submit" className={styles.button} disabled={!draft.trim() || draft.trim() === value}>Rename</button>
    </form>
  );
}
