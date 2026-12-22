"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, ChevronDown, Hammer, Map as MapIcon, Menu, Shirt, X } from "lucide-react";
import { Button, Marker } from "@/app/components/aloft/ui";
import { ISLAND_NAMES, type Bag, type WorldEngine } from "@/lib/world/contracts";
import { readStored, store } from "../preferences";
import { useWorld } from "../useWorld";
import { Key, Surface, Tool } from "./kit";
import { Materials } from "./Materials";
import { Steps } from "./Panels";
import { SaveBadge } from "./SaveBadge";
import { SessionNote, ToastPill } from "./Toast";
import styles from "../world.module.css";

export type Panel = "travel" | "journal" | "wardrobe" | "settings" | "history";

interface ExploreHudProps {
  engine: WorldEngine;
  userKey: string;
  /** Where the running study session lives, or null. */
  session: string | null;
  onPanel: (panel: Panel) => void;
  onMenu: () => void;
  onBuild: () => void;
  /** A panel or dialog is open, so there is nothing to walk up to and press. */
  covered: boolean;
}

/** The tools step back when the mouse has been still this long. */
const REST_MS = 4000;

export function ExploreHud({ engine, userKey, session, onPanel, onMenu, onBuild, covered }: ExploreHudProps) {
  const island = useWorld(engine, (s) => s.island);
  const name = useWorld(engine, (s) => s.name);
  const near = useWorld(engine, (s) => s.prompt);
  const prompt = covered ? null : near;
  const save = useWorld(engine, (s) => s.save);
  const toast = useWorld(engine, (s) => s.toast);
  const bag = useWorld(engine, (s) => s.bag);
  const guide = useWorld(engine, (s) => s.guide);
  const cluster = useRef<HTMLDivElement>(null);
  const stepsKey = `sylf:world:${userKey}:steps-hidden`;
  const [hidden, setHidden] = useState(() => readStored(stepsKey) === "1");
  const [open, setOpen] = useState(false);
  const next = guide.find((step) => !step.done);

  // At most two things speak at once, most pressing first. A save problem also gets a few seconds to itself.
  const problem = save === "device" || save === "failed" || save === "conflict";
  const held = useMoment(problem ? save : null, 4000, (fresh) => fresh);
  let room = 2 - (problem ? 1 : 0) - (session ? 1 : 0) - (prompt ? 1 : 0);
  const take = (wanted: boolean) => wanted && !held && room-- > 0;
  const stepsOpen = take(open && !hidden && !!next);
  const saying = useMoment(toast?.id ?? null, 5000, take);
  const changed = useChanged(spell(bag), take);
  const arriving = useMoment(island, 3000, take);
  const stepsShown = stepsOpen || take(!open && !hidden && !!next);

  // Set on the node, so a moving mouse never renders anything.
  useEffect(() => {
    let timer = 0;
    const wake = () => {
      cluster.current?.removeAttribute("data-rest");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => cluster.current?.setAttribute("data-rest", ""), REST_MS);
    };
    wake();
    window.addEventListener("pointermove", wake);
    return () => {
      window.removeEventListener("pointermove", wake);
      window.clearTimeout(timer);
    };
  }, []);

  const tool = (label: string, key: string | undefined, Icon: typeof BookOpen, run: () => void) => (
    <Tool label={label} shortcut={key} side="bottom" icon={<Icon size={19} aria-hidden="true" />} onClick={run} />
  );
  return (
    <>
      <div className={styles.topLeft} aria-live="polite">
        {arriving && island ? (
          <Surface as="p" key={island} className={styles.arrival}><Marker />{island === "home" ? name : ISLAND_NAMES[island]}</Surface>
        ) : null}
      </div>
      <div className={styles.notes}>
        {session ? <SessionNote /> : null}
        <div aria-live="polite">{toast && saying ? <ToastPill key={toast.id} text={toast.text} tone={toast.tone} /> : null}</div>
      </div>
      <div className={styles.topRight}>
        <div ref={cluster} className={styles.cluster}>
          {island === "home" ? (
            <Button variant="emphasis" icon={<Hammer aria-hidden="true" />} aria-label="Build" aria-keyshortcuts="B" onClick={onBuild}>
              Build<span className={styles.onFill} aria-hidden="true">B</span>
            </Button>
          ) : null}
          <Surface as="nav" className={styles.tools} aria-label="World tools">
            {tool("Map", "M", MapIcon, () => onPanel("travel"))}
            {tool("Journal", "J", BookOpen, () => onPanel("journal"))}
            {tool("Wardrobe", undefined, Shirt, () => onPanel("wardrobe"))}
            {tool("Menu", "Esc", Menu, onMenu)}
          </Surface>
        </div>
        {/* A conflict has its own card, which says it better. */}
        {save === "conflict" ? null : <SaveBadge engine={engine} />}
        {stepsShown && next ? (
          <Surface as="section" className={styles.firstSteps} aria-label="First steps">
            <header>
              <Button variant="ghost" size="small" aria-expanded={open} onClick={() => setOpen(!open)}>
                <span className={styles.srOnly}>First steps: </span>
                <Marker />
                <span className={styles.stepNow}>{next.label}</span>
                <span data-instrument>{guide.filter((step) => step.done).length}/{guide.length}</span>
                <ChevronDown size={14} aria-hidden="true" data-flip={open || undefined} />
              </Button>
              <Tool label="Hide first steps" side="left" icon={<X size={15} aria-hidden="true" />} onClick={() => { store(stepsKey, "1"); setHidden(true); }} />
            </header>
            {open ? <Steps guide={guide} /> : null}
          </Surface>
        ) : null}
      </div>
      <div className={styles.bottomCentre}>
        {changed ? (
          <Surface className={styles.changed} data-solid>
            <Materials bag={bag} label="Materials you have" />
          </Surface>
        ) : null}
        <div aria-live="polite">
          {prompt ? (
            <Surface key={prompt.id} className={styles.prompt}>
              <Button variant="ghost" onClick={() => engine.interact()}>
                <Key>E</Key>{prompt.text}
              </Button>
            </Surface>
          ) : null}
        </div>
      </div>
    </>
  );
}

/**
 * True while `key` is new and there is room for it. Its time only runs while it is on screen, and `take` is asked only for
 * something still worth showing, so a spent message never holds a place.
 */
function useMoment(key: string | number | null, ms: number, take: (fresh: boolean) => boolean): boolean {
  const [over, setOver] = useState<string | number | null>(null);
  if (key === null && over !== null) setOver(null);
  const showing = take(key !== null && over !== key);
  useEffect(() => {
    if (!showing) return;
    const timer = window.setTimeout(() => setOver(key), ms);
    return () => window.clearTimeout(timer);
  }, [showing, key, ms]);
  return showing;
}

const spell = (bag: Bag) => `${bag.earth},${bag.timber},${bag.stone},${bag.lumen}`;

/** Materials stay out of the way, and show themselves only when they change. */
function useChanged(now: string, take: (fresh: boolean) => boolean): boolean {
  const [first] = useState(now);
  const [moved, setMoved] = useState(false);
  if (!moved && now !== first) setMoved(true);
  return useMoment(moved ? now : null, 4000, take);
}
