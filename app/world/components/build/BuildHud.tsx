"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button, Callout } from "@/app/components/aloft/ui";
import type { BuildCategory, WorldEngine } from "@/lib/world/contracts";
import { BLUEPRINTS } from "@/lib/world/gen/blueprints";
import { CATEGORIES, createQuiet, LAYOUT } from "@/lib/world/ui/build";
import { assign, choose, loadHotbar, NARROW_SLOTS, saveHotbar, SLOTS, touch, type Bar, type Hotbar } from "@/lib/world/ui/hotbar";
import { useWorld } from "../../useWorld";
import { Surface } from "../kit";
import { ProjectCard, SelectionBar } from "./Anchored";
import { EndCorner, IslandCorner } from "./Corners";
import { CursorChip } from "./CursorChip";
import { Dock } from "./Dock";
import { Help } from "./Help";
import { Hint } from "./Hint";
import { hold, itemsFor } from "./items";
import { Line } from "./Line";
import { Shelf } from "./Shelf";
import styles from "../../build.module.css";

interface BuildHudProps {
  engine: WorldEngine;
  userKey: string;
  onExit: () => void;
  onDraft: () => void;
  onSettings: () => void;
  onHistory: () => void;
  /** Opens the Market at something sold there. */
  onMarket: (sku: string) => void;
}

const store = () => window.localStorage;
const WIDE = "(min-width: 1200px)";

function useSlotCount() {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia?.(WIDE);
      media?.addEventListener("change", listener);
      return () => media?.removeEventListener("change", listener);
    },
    () => (window.matchMedia?.(WIDE).matches === false ? NARROW_SLOTS : SLOTS),
    () => SLOTS,
  );
}

export function BuildHud({ engine, userKey, onExit, onDraft, onSettings, onHistory, onMarket }: BuildHudProps) {
  const build = useWorld(engine, (s) => s.build);
  const saved = useWorld(engine, (s) => s.savedBlueprints);
  const visible = useSlotCount();
  // How the shelf was opened decides where focus goes.
  const [opened, setOpened] = useState<"keyboard" | "pointer" | null>(null);
  const shelf = opened !== null;
  const [pinned, setPinned] = useState(false);
  const [help, setHelp] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [hotbar, setHotbar] = useState<Hotbar>(() => loadHotbar(store, userKey, BLUEPRINTS.map((entry) => entry.id)));
  const aimed = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const { category, piece, block, camera } = build;

  const list = useMemo(() => itemsFor(category, { piece, block }, saved), [category, piece, block, saved]);
  const items = useMemo(() => new Map(list.map((item) => [item.id, item])), [list]);
  // A slot whose design has gone is free again.
  const bar: Bar = useMemo(() => ({ ...hotbar[category], slots: hotbar[category].slots.map((id) => (id && items.has(id) ? id : null)) }), [hotbar, category, items]);

  useEffect(() => saveHotbar(store, userKey, hotbar), [userKey, hotbar]);
  const change = (next: Bar) => setHotbar((all) => ({ ...all, [category]: next }));

  const slot = (index: number) => {
    const id = bar.slots[index];
    if (!id) return;
    change(touch(bar, index));
    hold(engine, id);
  };
  const pick = (id: string) => {
    change(choose(bar, id, visible));
    hold(engine, id);
    if (!pinned) setOpened(null);
  };
  const pickCategory = (next: BuildCategory) => engine.setBuild({ category: next, action: "place" });
  const aim = useCallback((id: string | null) => {
    aimed.current = id;
  }, []);
  const closeShelf = useCallback(() => setOpened(null), []);
  // A click with no pointer behind it came from a key.
  const toggleShelf = (how: "keyboard" | "pointer") => setOpened((open) => (open ? null : how));

  // The interface owns the digits, C, H and the help key.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    const target = event.target as HTMLElement | null;
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1];
    // Over a card, a digit keeps it at hand, even with the search field focused.
    if (digit && shelf && aimed.current && !event.shiftKey && Number(digit) <= visible) {
      event.preventDefault();
      change(assign(bar, aimed.current, Number(digit) - 1));
      return;
    }
    if (target?.closest?.("input, textarea, select, [contenteditable=true]")) return;
    const key = event.key.toLowerCase();
    if (digit) {
      const n = Number(digit) - 1;
      if (event.shiftKey) {
        if (n >= CATEGORIES.length) return;
        pickCategory(CATEGORIES[n].id);
      } else if (n >= visible) return;
      else slot(n);
    } else if (key === "c") toggleShelf("keyboard");
    else if (key === "h") {
      setHidden((now) => !now);
      setOpened(null);
    } else if (key === "?") setHelp(true);
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // A panel or dialog over Build Mode has the keyboard, even once focus has slipped out of it. This runs before the
  // world's own listener. Keys typed inside the panel are left alone: the world already ignores those.
  useEffect(() => {
    const hold = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Tab" || !document.querySelector('[aria-modal="true"]')) return;
      if (!(event.target as Element).closest?.('[aria-modal="true"]')) event.stopPropagation();
    };
    window.addEventListener("keydown", hold, true);
    return () => window.removeEventListener("keydown", hold, true);
  }, []);

  useQuietHands(root, camera === "fly");

  // The camera centres its subject in what the chrome leaves free.
  useLayoutEffect(() => {
    const bottom = LAYOUT.edge + LAYOUT.dock.height + LAYOUT.gap + LAYOUT.line.height + (shelf ? LAYOUT.shelf.height : 0);
    engine.setInsets(hidden ? { top: 0, right: 0, bottom: 0, left: 0 } : { top: LAYOUT.edge + LAYOUT.cornerLeft.height, right: 0, bottom, left: 0 });
  }, [engine, shelf, hidden]);
  useEffect(() => () => engine.setInsets({ top: 0, right: 0, bottom: 0, left: 0 }), [engine]);

  return (
    <div ref={root} className={styles.build} data-hidden={hidden || undefined} style={LAYOUT_VARS}>
      <IslandCorner engine={engine} onDraft={onDraft} />
      <EndCorner engine={engine} onExit={onExit} onSettings={onSettings} onHistory={onHistory} onHelp={() => setHelp(true)} onHide={() => { setHidden(true); setOpened(null); }} />

      <SelectionBar engine={engine} />
      <ProjectCard engine={engine} />

      <div className={styles.bottom}>
        {build.resumable ? (
          <Surface data-solid className={`${styles.chrome} ${styles.resume}`}>
            <Callout title="You left a draft here">
              <span className={styles.row}>
                <Button size="small" variant="emphasis" onClick={() => engine.buildOp("resume-draft")}>Continue</Button>
                <Button size="small" variant="ghost" onClick={() => engine.buildOp("drop-draft")}>Discard</Button>
              </span>
            </Callout>
          </Surface>
        ) : null}
        {/* Stays mounted while out of sight, so it can tell when what it says has been done. */}
        <Hint userKey={userKey} build={build} shelf={shelf} away={hidden || !!build.resumable} />
        {shelf ? (
          <Shelf engine={engine} items={list} pinned={pinned} keyboard={opened === "keyboard"} onPin={() => setPinned(!pinned)} onClose={closeShelf} onPick={pick} onAim={aim} onMarket={(sku) => { setOpened(null); onMarket(sku); }} />
        ) : build.resumable ? null : <Line engine={engine} onShelf={setOpened} onMarket={onMarket} />}
        <div className={styles.chrome}>
          <Dock engine={engine} bar={bar} items={items} visible={visible} shelf={shelf} onShelf={toggleShelf}
            onSlot={slot} onAssign={(id, index) => change(assign(bar, id, index))} onCategory={pickCategory} />
        </div>
      </div>

      <CursorChip engine={engine} />
      {hidden ? <Surface data-solid className={styles.hiddenNote} role="status">Press H to bring the tools back</Surface> : null}
      {help ? <Help onClose={() => setHelp(false)} /> : null}
    </div>
  );
}

const LAYOUT_VARS = {
  "--edge": `${LAYOUT.edge}px`, "--gap": `${LAYOUT.gap}px`,
  "--dock-w": `${LAYOUT.dock.width}px`, "--dock-h": `${LAYOUT.dock.height}px`,
  "--line-w": `${LAYOUT.line.width}px`, "--line-h": `${LAYOUT.line.height}px`,
  "--corner-h": `${LAYOUT.cornerLeft.height}px`, "--left-w": `${LAYOUT.cornerLeft.width}px`, "--right-w": `${LAYOUT.cornerRight.width}px`,
  "--shelf-w": `${LAYOUT.shelf.width}px`, "--shelf-h": `${LAYOUT.shelf.height}px`,
} as React.CSSProperties;

/** While the hands are on the world, the chrome steps out of the way. Set straight on the node: no render. */
function useQuietHands(root: React.RefObject<HTMLDivElement | null>, flying: boolean) {
  useEffect(() => {
    const quiet = createQuiet((now) => {
      if (root.current) root.current.dataset.quiet = now ? "true" : "";
    });
    const down = (event: PointerEvent) => {
      if (event.target instanceof HTMLCanvasElement) quiet.press(event.clientX, event.clientY);
    };
    const move = (event: PointerEvent) => quiet.move(event.clientX, event.clientY);
    const up = () => quiet.release();
    // Leaving the window lets go of everything. Focus moving between controls does not.
    const away = (event: FocusEvent) => {
      if (event.target === window) quiet.release();
    };
    const keyDown = (event: KeyboardEvent) => {
      if (flying && !event.ctrlKey && !event.metaKey && !(event.target as HTMLElement).closest?.("input, textarea, [role=toolbar]")) quiet.fly(event.code, true);
    };
    const keyUp = (event: KeyboardEvent) => quiet.fly(event.code, false);
    const listeners = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["blur", away], ["keydown", keyDown], ["keyup", keyUp]] as const;
    for (const [type, listener] of listeners) window.addEventListener(type, listener as EventListener, true);
    return () => {
      for (const [type, listener] of listeners) window.removeEventListener(type, listener as EventListener, true);
      quiet.dispose();
    };
  }, [root, flying]);
}
