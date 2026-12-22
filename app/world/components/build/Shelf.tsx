"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type WheelEvent } from "react";
import { Bookmark, Pin, Search, Trash2 } from "lucide-react";
import { Button, ChipGroup, Marker } from "@/app/components/aloft/ui";
import type { WorldEngine } from "@/lib/world/contracts";
import { missing } from "@/lib/world/economy";
import { CATEGORIES } from "@/lib/world/ui/build";
import { useWorld } from "../../useWorld";
import { Surface, Tip, Tool, useEscape } from "../kit";
import { heldId, type Item } from "./items";
import { Thumb } from "./Thumb";
import styles from "../../build.module.css";

type Group = "all" | "nature" | "furniture" | "world";
const GROUPS: { value: Group; label: string }[] = [
  { value: "all", label: "All" }, { value: "nature", label: "Nature" }, { value: "furniture", label: "Furniture" }, { value: "world", label: "Landmarks" },
];

interface ShelfProps {
  engine: WorldEngine;
  items: readonly Item[];
  pinned: boolean;
  /** Opened from the keyboard, which then starts in the search field. */
  keyboard: boolean;
  onPin: () => void;
  onClose: () => void;
  onPick: (id: string) => void;
  /** The card under the pointer or with focus, which a digit key sends to that slot. */
  onAim: (id: string | null) => void;
}

export function Shelf({ engine, items, pinned, keyboard, onPin, onClose, onPick, onAim }: ShelfProps) {
  const category = useWorld(engine, (s) => s.build.category);
  const held = useWorld(engine, (s) => heldId(s.build));
  const project = useWorld(engine, (s) => s.build.project?.blueprint);
  const bag = useWorld(engine, (s) => s.bag);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<Group>("all");
  // Deleting a design cannot be undone, so it takes a second press.
  const [doomed, setDoomed] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const label = CATEGORIES.find((entry) => entry.id === category)!.heading;
  useEscape(true, onClose);

  // From the keyboard, focus starts in the search field; a mouse leaves it where it was. Either way it is handed back.
  const [typing] = useState(keyboard);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const node = box.current!;
    if (typing) node.querySelector("input")!.focus({ preventScroll: true });
    return () => {
      onAim(null);
      if (node.contains(document.activeElement) && before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [typing, onAim]);

  const wanted = search.trim().toLowerCase();
  const found = items.filter((item) => (category !== "objects" || group === "all" || item.group === group) && item.label.toLowerCase().includes(wanted));
  const cards = () => [...row.current!.querySelectorAll<HTMLButtonElement>("[data-card]")];
  const stop = found.some((item) => item.id === held) ? held : found[0]?.id;

  const roam = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const all = cards();
    const at = all.indexOf(event.target as HTMLButtonElement);
    if (!step || at < 0) return;
    event.preventDefault();
    all[(at + step + all.length) % all.length].focus();
  };
  const searchKeys = (event: KeyboardEvent) => {
    if (event.key === "Enter" && found[0]) {
      event.preventDefault();
      onPick(found[0].id);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      cards()[0]?.focus();
    }
  };
  const wheel = (event: WheelEvent) => {
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) row.current!.scrollLeft += event.deltaY;
  };

  return (
    <Surface className={`${styles.chrome} ${styles.shelf}`} role="region" aria-label={label} ref={box} onWheel={wheel}>
      <div className={styles.shelfHead}>
        <label className={styles.search}>
          <Search size={14} aria-hidden="true" />
          <input type="search" aria-label={`Search ${label.toLowerCase()}`} placeholder="Search" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={searchKeys} />
        </label>
        {category === "objects" ? <ChipGroup<Group> label="Kind" className={styles.kinds} value={group} options={GROUPS} onChange={setGroup} /> : null}
        <span className={styles.hintText}><span><span data-instrument>1</span> to <span data-instrument>7</span> keeps a card</span></span>
        <Tool label={pinned ? "Unpin the shelf" : "Keep the shelf open"} icon={<Pin size={15} aria-hidden="true" />} pressed={pinned} onClick={onPin} />
      </div>
      <div className={styles.cards} ref={row} onKeyDown={roam} role="group" aria-label={`${label} to choose`}>
        {found.map((item) => {
          const active = item.id === held;
          const short = !!item.cost && Object.keys(missing(bag, item.cost)).length > 0;
          const building = category === "blueprints" && item.id === project;
          return (
            <span key={item.id} className={styles.cardCell} onPointerEnter={() => onAim(item.id)} onPointerLeave={() => onAim(null)}>
              <Tip label={item.note ?? item.label}>
                <button type="button" data-card className={styles.card} aria-pressed={active} tabIndex={item.id === stop ? 0 : -1} draggable
                  onDragStart={(event) => event.dataTransfer.setData("text/plain", item.id)}
                  onFocus={() => onAim(item.id)} onBlur={() => onAim(null)} onClick={() => onPick(item.id)}>
                  <span className={styles.cardPicture}>
                    {item.picture ? <Thumb id={item.picture.id} cells={item.picture.cells} /> : <Bookmark size={24} aria-hidden="true" />}
                  </span>
                  <span className={styles.cardName}>{item.label}</span>
                  {building ? <small className={styles.cardNote}>In progress</small> : short ? <small className={styles.cardNote} data-tone="caution">Short</small> : null}
                  {active ? <Marker className={styles.slotMark} /> : null}
                </button>
              </Tip>
              {!item.saved ? null : doomed === item.id ? (
                <Button size="small" className={styles.sure} autoFocus onBlur={() => setDoomed(null)} onClick={() => engine.deleteBlueprint(item.id)}>Delete for good?</Button>
              ) : (
                <Tool className={styles.forget} label={`Delete ${item.label}`} icon={<Trash2 size={13} aria-hidden="true" />} onClick={() => setDoomed(item.id)} />
              )}
            </span>
          );
        })}
        {!found.length ? <p className={styles.empty}>Nothing here is called that.</p> : null}
        {category === "blueprints" && !items.some((item) => item.saved) && !wanted ? (
          <p className={styles.empty}>Select something you built and save it as a design.</p>
        ) : null}
      </div>
    </Surface>
  );
}
