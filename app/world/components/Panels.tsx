"use client";

import { useState, type FormEvent } from "react";
import { Button, CardGroup, Disclosure, Field, Segmented, TextField } from "@/app/components/aloft/ui";
import { BOOT_COLOURS, EYE_COLOURS, HAIR_COLOURS, HAIR_STYLES, SKIN_TONES, TRIM_COLOURS, TROUSER_COLOURS, TUNIC_COLOURS, type LookOption } from "@/lib/world/actors/looks";
import { ISLAND_NAMES, type AvatarLook, type IslandId, type WorldEngine } from "@/lib/world/contracts";
import { DOC_LIMITS } from "@/lib/world/doc";
import { ECHOES } from "@/lib/world/gen/echoes";
import { hex } from "@/lib/world/ui/build";
import { useWorld } from "../useWorld";
import { Sheet, Swatch } from "./kit";
import { Materials } from "./Materials";
import styles from "../world.module.css";

type PanelProps = { engine: WorldEngine; onClose: () => void };

const ORDER: readonly IslandId[] = ["dawnreach", "home", "library", "market"];

export function JournalPanel({ engine, onClose }: PanelProps) {
  const found = useWorld(engine, (s) => s.echoes);
  const guide = useWorld(engine, (s) => s.guide);
  const bag = useWorld(engine, (s) => s.bag);
  return (
    <Sheet title="Journal" side="right" onClose={onClose}>
      <Field label="Materials"><Materials bag={bag} label="Materials you have" /></Field>
      <Field label="Echoes" note={`${ECHOES.filter((echo) => found.includes(echo.id)).length} of ${ECHOES.length}`}>
        <ul className={styles.list}>
          {ECHOES.filter((echo) => found.includes(echo.id)).map((echo) => (
            <li key={echo.id}>
              <Disclosure title={echo.title}><p className={styles.story}>{echo.text}</p></Disclosure>
            </li>
          ))}
          {ORDER.map((id) => {
            const left = ECHOES.filter((echo) => echo.island === id && !found.includes(echo.id)).length;
            return left ? (
              <li key={id} className={styles.unfound}>
                <span data-instrument>{left}</span> still to find on {id === "home" ? "your island" : ISLAND_NAMES[id]}
              </li>
            ) : null;
          })}
        </ul>
      </Field>
      {guide.length ? (
        <Field label="First steps" note={`${guide.filter((step) => step.done).length} of ${guide.length}`}>
          <Steps guide={guide} />
        </Field>
      ) : null}
    </Sheet>
  );
}

export function Steps({ guide }: { guide: { id: string; label: string; hint: string; done: boolean }[] }) {
  return (
    <ul className={styles.steps}>
      {guide.map((step) => (
        <li key={step.id} data-done={step.done || undefined}>
          <span className={styles.box} aria-hidden="true">{step.done ? "✓" : ""}</span>
          <span>
            {step.label}<span className={styles.srOnly}>{step.done ? ", done" : ", not done"}</span>
            {step.done ? null : <small>{step.hint}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

type Tab = "looks" | "clothes" | "names";
const TABS: { value: Tab; label: string }[] = [{ value: "looks", label: "Looks" }, { value: "clothes", label: "Clothes" }, { value: "names", label: "Names" }];
const SWATCHES: Record<Exclude<Tab, "names">, readonly { key: keyof AvatarLook; label: string; options: readonly LookOption[] }[]> = {
  looks: [
    { key: "hair", label: "Hair colour", options: HAIR_COLOURS },
    { key: "eyes", label: "Eyes", options: EYE_COLOURS },
    { key: "skin", label: "Skin", options: SKIN_TONES },
  ],
  clothes: [
    { key: "tunic", label: "Tunic", options: TUNIC_COLOURS },
    { key: "trim", label: "Trim", options: TRIM_COLOURS },
    { key: "trousers", label: "Trousers", options: TROUSER_COLOURS },
    { key: "boots", label: "Boots", options: BOOT_COLOURS },
  ],
};

// Small block heads, one per hair style: the hair as rectangles over the face.
const HAIR: readonly string[] = [
  "M3 2h10v4H9v-1H5v4H3z M12 6h1v3h-1z",
  "M4 2h8v3H4z M3 4h1v3H3z M12 4h1v3h-1z",
  "M3 2h10v3H5v9H2V5h1z M11 5h3v9h-3z",
  "M6 0h4v2H6z M3 2h10v3H5v2H3z M11 5h2v2h-2z",
];

function Head({ style, hair, skin }: { style: number; hair: number; skin: number }) {
  return (
    <svg viewBox="0 0 16 16" width="44" height="44" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="4" y="4" width="8" height="9" fill={hex(skin)} />
      <path d="M6 8h1v2H6z M9 8h1v2H9z" fill="currentColor" />
      <path d={HAIR[style]} fill={hex(hair)} />
    </svg>
  );
}

export function WardrobePanel({ engine, onClose }: PanelProps) {
  const look = useWorld(engine, (s) => s.avatar);
  const dragon = useWorld(engine, (s) => s.dragon);
  const island = useWorld(engine, (s) => s.name);
  const [tab, setTab] = useState<Tab>("looks");
  return (
    <Sheet title="Wardrobe" side="right" onClose={onClose}>
      <Segmented className={styles.tabs} label="Wardrobe section" value={tab} options={TABS} onChange={setTab} />
      {tab === "looks" ? (
        <Field label="Hair style">
          <CardGroup
            label="Hair style"
            className={styles.heads}
            value={String(look.hairStyle)}
            options={HAIR_STYLES.map((option) => ({ value: String(option.value), label: option.label }))}
            onChange={(value) => engine.setAvatar({ ...look, hairStyle: Number(value) as AvatarLook["hairStyle"] })}
            render={(option) => (<><Head style={Number(option.value)} hair={look.hair} skin={look.skin} /><span>{option.label}</span></>)}
          />
        </Field>
      ) : null}
      {tab === "names" ? (
        <>
          <Rename label="Your dragon's name" value={dragon} max={DOC_LIMITS.dragonName} onSave={(value) => engine.rename({ dragon: value })} />
          <Rename label="Your island's name" value={island} max={DOC_LIMITS.islandName} onSave={(value) => engine.rename({ island: value })} />
        </>
      ) : (
        SWATCHES[tab].map(({ key, label, options }) => (
          <Field key={key} label={label} note={options.find((option) => option.value === look[key])?.label}>
            <div className={styles.swatches} role="group" aria-label={label}>
              {options.map((option) => (
                <Swatch key={option.value} color={hex(option.value)} label={`${label}: ${option.label}`} selected={look[key] === option.value}
                  onClick={() => engine.setAvatar({ ...look, [key]: option.value })} />
              ))}
            </div>
          </Field>
        ))
      )}
    </Sheet>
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
      <TextField label={label} value={draft} maxLength={max} onChange={setDraft} />
      <Button type="submit" disabled={!draft.trim() || draft.trim() === value}>Rename</Button>
    </form>
  );
}
