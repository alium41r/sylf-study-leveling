"use client";

import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Button, CardGroup, Disclosure, ChipGroup, Field, TextField } from "@/app/components/aloft/ui";
import { BOOT_COLOURS, EYE_COLOURS, HAIR_COLOURS, HAIR_STYLES, SKIN_TONES, TRIM_COLOURS, TROUSER_COLOURS, TUNIC_COLOURS, type LookOption } from "@/lib/world/actors/looks";
import { ISLAND_NAMES, type AvatarLook, type WearSlot, type WorldEngine, type WorldPlace } from "@/lib/world/contracts";
import { DOC_LIMITS } from "@/lib/world/doc";
import { MARKET, maxQuantityOf, WEARABLES } from "@/lib/world/market/catalog";
import { CHAPTERS } from "@/lib/world/story/chapters";
import { fill } from "@/lib/world/story/progress";
import { hex } from "@/lib/world/ui/build";
import { useWorld } from "../useWorld";
import { Art } from "./Art";
import { Candle } from "./Candle";
import { rankPages } from "./Book";
import { Sheet, Swatch, Tool } from "./kit";
import styles from "../story.module.css";

type Tab = "you" | "pet" | "supplies" | "keepsakes" | "designs";
const TABS: { value: Tab; label: string }[] = [{ value: "you", label: "You" }, { value: "pet", label: "Pet" }, { value: "supplies", label: "Supplies" }, { value: "keepsakes", label: "Keepsakes" }, { value: "designs", label: "Designs" }];
const SLOTS: readonly { slot: WearSlot; label: string }[] = [{ slot: "head", label: "Head" }, { slot: "neck", label: "Neck" }, { slot: "back", label: "Back" }, { slot: "glider", label: "Glider" }, { slot: "trail", label: "Trail" }];
const COLOURS: readonly { key: keyof AvatarLook; label: string; options: readonly LookOption[] }[] = [
  { key: "tunic", label: "Tunic", options: TUNIC_COLOURS },
  { key: "trim", label: "Trim", options: TRIM_COLOURS },
  { key: "trousers", label: "Trousers", options: TROUSER_COLOURS },
  { key: "boots", label: "Boots", options: BOOT_COLOURS },
  { key: "hair", label: "Hair colour", options: HAIR_COLOURS },
  { key: "eyes", label: "Eyes", options: EYE_COLOURS },
  { key: "skin", label: "Skin", options: SKIN_TONES },
];

interface LockerProps { engine: WorldEngine; playerName: string; onClose: () => void; onPlace: (place: WorldPlace) => void }

/** What you own, with yourself standing beside it in the world. */
export function Locker({ engine, playerName, onClose, onPlace }: LockerProps) {
  const [tab, setTab] = useState<Tab>("you");
  return (
    <Sheet title="Locker" side="right" onClose={onClose} className={styles.locker}>
      <ChipGroup className={styles.tabs} label="Part of the locker" value={tab} options={TABS} onChange={setTab} />
      {tab === "you" ? <You engine={engine} onMarket={() => onPlace("market")} />
        : tab === "pet" ? <PetTab engine={engine} onMarket={() => onPlace("market")} />
        : tab === "supplies" ? <Supplies engine={engine} onMarket={() => onPlace("market")} />
        : tab === "keepsakes" ? <Keepsakes engine={engine} playerName={playerName} />
        : <Designs engine={engine} />}
    </Sheet>
  );
}

// Small block heads, one per hair style: the hair as rectangles over the face.
const HAIR: readonly string[] = [
  "M3 2h10v4H9v-1H5v4H3z M12 6h1v3h-1z",
  "M4 2h8v3H4z M3 4h1v3H3z M12 4h1v3h-1z",
  "M3 2h10v3H5v9H2V5h1z M11 5h3v9h-3z",
  "M6 0h4v2H6z M3 2h10v3H5v2H3z M11 5h2v2h-2z",
];

function Head({ style, hair, skin }: { style: number; hair: number; skin: number }) {
  return (
    <svg viewBox="0 0 16 16" width="40" height="40" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="4" y="4" width="8" height="9" fill={hex(skin)} />
      <path d="M6 8h1v2H6z M9 8h1v2H9z" fill="currentColor" />
      <path d={HAIR[style]} fill={hex(hair)} />
    </svg>
  );
}

function You({ engine, onMarket }: { engine: WorldEngine; onMarket: () => void }) {
  const look = useWorld(engine, (s) => s.avatar);
  const wear = useWorld(engine, (s) => s.wear);
  const owned = useWorld(engine, (s) => s.story.owned);
  const sold = new Set(MARKET.map((item) => item.sku));
  return (
    <>
      {SLOTS.map(({ slot, label }) => {
        const all = WEARABLES.filter((item) => item.slot === slot);
        const mine = all.filter((item) => owned.includes(item.id));
        const rest = all.filter((item) => !owned.includes(item.id));
        return (
          <Field key={slot} label={label} note={WEARABLES.find((item) => item.id === wear[slot])?.name ?? "Nothing"}>
            <ul className={styles.slot} aria-label={label}>
              {mine.map((item) => (
                <li key={item.id}>
                  <button type="button" aria-pressed={wear[slot] === item.id} aria-label={item.name} title={item.name}
                    onClick={() => engine.setWear(slot, wear[slot] === item.id ? null : item.id)}>
                    <Art sku={item.id} />
                  </button>
                </li>
              ))}
              {rest.map((item) => {
                const where = sold.has(item.id) ? "In the Market" : "Not found yet";
                return (
                  <li key={item.id}>
                    <span className={styles.silhouette} role="img" aria-label={`${sold.has(item.id) ? item.name : "Something"}: ${where}`} title={sold.has(item.id) ? `${item.name}: ${where}` : where}>
                      <Art sku={item.id} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </Field>
        );
      })}
      <Button size="small" variant="ghost" onClick={onMarket}>See the clothes in the Market</Button>
      <Disclosure title="Face, hair and colours">
        <div className={styles.looks}>
          <Field label="Hair style">
            <CardGroup label="Hair style" className={styles.heads} value={String(look.hairStyle)}
              options={HAIR_STYLES.map((option) => ({ value: String(option.value), label: option.label }))}
              onChange={(value) => engine.setAvatar({ ...look, hairStyle: Number(value) as AvatarLook["hairStyle"] })}
              render={(option) => (<><Head style={Number(option.value)} hair={look.hair} skin={look.skin} /><span>{option.label}</span></>)} />
          </Field>
          {COLOURS.map(({ key, label, options }) => (
            <Field key={key} label={label} note={options.find((option) => option.value === look[key])?.label}>
              <div className={styles.swatches} role="group" aria-label={label}>
                {options.map((option) => (
                  <Swatch key={option.value} color={hex(option.value)} label={`${label}: ${option.label}`} selected={look[key] === option.value}
                    onClick={() => engine.setAvatar({ ...look, [key]: option.value })} />
                ))}
              </div>
            </Field>
          ))}
        </div>
      </Disclosure>
    </>
  );
}

function PetTab({ engine, onMarket }: { engine: WorldEngine; onMarket: () => void }) {
  const pet = useWorld(engine, (s) => s.pet);
  const island = useWorld(engine, (s) => s.name);
  const owned = useWorld(engine, (s) => s.story.owned);
  const things = MARKET.filter((item) => item.group === "pet");
  const where = pet.at ? (pet.at.island === "home" ? "your island" : ISLAND_NAMES[pet.at.island]) : null;
  return (
    <>
      <p className={styles.doing}>
        {pet.name} is {pet.mode === "follow" ? "with you" : pet.mode === "sit" ? `sitting and waiting${where ? ` on ${where}` : ""}` : "at home, about their own day"}.
      </p>
      <div className={styles.orders}>
        <Button variant={pet.mode === "follow" ? "default" : "emphasis"} disabled={pet.mode === "follow"} onClick={() => engine.tellPet("call")}>Come here</Button>
        <Button disabled={pet.mode === "sit"} onClick={() => engine.tellPet("sit")}>Sit</Button>
        <Button disabled={pet.mode === "home"} onClick={() => engine.tellPet("home")}>Send home</Button>
      </div>
      <Field label="Their things">
        <ul className={styles.slot} aria-label="Pet things">
          {things.map((item) => (
            <li key={item.sku}>
              {owned.includes(item.sku) ? (
                <button type="button" aria-pressed={pet.wear.includes(item.sku)} aria-label={item.name} title={item.name} onClick={() => engine.setPetWear(item.sku, !pet.wear.includes(item.sku))}>
                  <Art sku={item.sku} />
                </button>
              ) : (
                <span className={styles.silhouette} role="img" aria-label={`${item.name}: In the Market`} title={`${item.name}: In the Market`}><Art sku={item.sku} /></span>
              )}
            </li>
          ))}
        </ul>
      </Field>
      <Button size="small" variant="ghost" onClick={onMarket}>Visit the Market</Button>
      <Rename label="Your pet's name" value={pet.name} max={DOC_LIMITS.dragonName} onSave={(value) => engine.rename({ pet: value })} />
      <Rename label="Your island's name" value={island} max={DOC_LIMITS.islandName} onSave={(value) => engine.rename({ island: value })} />
    </>
  );
}

function Supplies({ engine, onMarket }: { engine: WorldEngine; onMarket: () => void }) {
  const stock = useWorld(engine, (s) => s.story.stock);
  return (
    <>
      <ul className={styles.keeps}>
        {MARKET.filter((item) => item.gives.supply).map((item) => (
          <li key={item.sku}>
            <span className={styles.keepsakeArt}><Art sku={item.sku} /></span>
            <span><b>{item.name}</b><small><span data-instrument>{stock?.[item.gives.supply!] ?? 0}</span> of <span data-instrument>{maxQuantityOf(item)}</span>. {item.where}.</small></span>
          </li>
        ))}
      </ul>
      <Candle engine={engine} />
      <Button size="small" variant="ghost" onClick={onMarket}>Get more in the Market</Button>
    </>
  );
}

function Keepsakes({ engine, playerName }: { engine: WorldEngine; playerName: string }) {
  const progress = useWorld(engine, (s) => s.story);
  const pet = useWorld(engine, (s) => s.pet.name);
  const words = { name: playerName, pet, promise: "" };
  const mine = [...CHAPTERS.filter((chapter) => chapter.number < progress.chapter), ...rankPages(progress)].map((entry) => entry.keepsake);
  const waiting = CHAPTERS.length - Math.min(CHAPTERS.length, progress.chapter - 1);
  return (
    <>
      {mine.length ? null : <p className={styles.blank}>Each chapter leaves you something to keep.</p>}
      <ul className={styles.keeps}>
        {mine.map((keepsake) => (
          <li key={keepsake.id}>
            <span className={styles.keepsakeArt}><Art sku={keepsake.id} /></span>
            <span><b>{keepsake.name}</b><small>{fill(keepsake.text, words)}</small></span>
          </li>
        ))}
        {Array.from({ length: waiting }, (_, i) => (
          <li key={i} data-unfound=""><span className={styles.keepsakeArt} /><span><small>Not found yet</small></span></li>
        ))}
      </ul>
    </>
  );
}

function Designs({ engine }: { engine: WorldEngine }) {
  const saved = useWorld(engine, (s) => s.savedBlueprints);
  const [asking, setAsking] = useState<string | null>(null);
  if (!saved.length) return <p className={styles.blank}>Nothing saved yet. In Build Mode, select something you made and save it as a design.</p>;
  return (
    <ul className={styles.designs}>
      {saved.map((design) => (
        <li key={design.id}>
          <span>{design.name}</span>
          {asking === design.id ? (
            <>
              <Button size="small" variant="solid" onClick={() => { engine.deleteBlueprint(design.id); setAsking(null); }}>Delete it</Button>
              <Button size="small" variant="ghost" onClick={() => setAsking(null)}>Keep</Button>
            </>
          ) : <Tool label={`Delete ${design.name}`} side="left" icon={<Trash2 size={15} aria-hidden="true" />} onClick={() => setAsking(design.id)} />}
        </li>
      ))}
    </ul>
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
