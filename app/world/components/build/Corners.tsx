"use client";

import { useRef, useState } from "react";
import { EyeOff, Focus, HelpCircle, History, LogOut, MoreHorizontal, RefreshCcw, RotateCw, Settings } from "lucide-react";
import { Button, Segmented, Toggle } from "@/app/components/aloft/ui";
import type { Bag, BuildUi, SaveState, WorldEngine } from "@/lib/world/contracts";
import { costLines } from "@/lib/world/ui/build";
import { useWorld } from "../../useWorld";
import { ResourceIcon } from "../Materials";
import { Popover, Surface, Tip, Tool } from "../kit";
import styles from "../../build.module.css";

// Words only when something needs a person's attention; otherwise the dot says enough.
const SAVE: Record<SaveState, { say: string; loud: boolean }> = {
  saved: { say: "Saved", loud: false }, saving: { say: "Saving", loud: false }, unsaved: { say: "Not saved yet", loud: false },
  device: { say: "Saved on this device", loud: true }, failed: { say: "Could not save", loud: true }, conflict: { say: "Changed in another tab", loud: true },
};

export function IslandCorner({ engine, onDraft }: { engine: WorldEngine; onDraft: () => void }) {
  const name = useWorld(engine, (s) => s.name);
  const draft = useWorld(engine, (s) => s.build.draft);
  const save = useWorld(engine, (s) => s.save);
  const { say, loud } = SAVE[save];
  return (
    // A save that failed stays in sight even while the rest of the interface steps back.
    <Surface className={`${styles.corner} ${styles.left} ${loud ? "" : styles.chrome}`}>
      <h1>{name}</h1>
      <span className={styles.draft}>
        <span aria-hidden="true">Draft</span>
        <Toggle label="Draft" value={draft} onChange={onDraft} />
      </span>
      <span className={styles.save} data-state={save}>
        <Tip label={say} side="bottom"><span className={styles.dot}><i aria-hidden="true" /></span></Tip>
        <span role="status" className={loud ? undefined : styles.srOnly}>{say}</span>
        {save === "failed" ? <Button size="small" variant="ghost" icon={<RefreshCcw aria-hidden="true" />} onClick={() => void engine.saveNow()}>Retry</Button> : null}
      </span>
    </Surface>
  );
}

interface EndProps {
  engine: WorldEngine;
  onExit: () => void;
  onSettings: () => void;
  onHistory: () => void;
  onHelp: () => void;
  onHide: () => void;
}

export function EndCorner({ engine, onExit, onSettings, onHistory, onHelp, onHide }: EndProps) {
  const pending = useWorld(engine, (s) => s.build.pending);
  const camera = useWorld(engine, (s) => s.build.camera);
  const cost = useDraftCost(engine);
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  const item = (label: string, icon: React.ReactNode, run: () => void, key?: string) => (
    <Button variant="ghost" icon={icon} aria-keyshortcuts={key} onClick={() => { close(); run(); }}>{label}</Button>
  );
  return (
    <Surface className={`${styles.corner} ${styles.right} ${styles.chrome}`} data-draft={pending ? "true" : undefined}>
      <Tool ref={more} label="More" side="bottom" icon={<MoreHorizontal size={18} aria-hidden="true" />} aria-expanded={open} onClick={() => setOpen(!open)} />
      {pending ? (
        <>
          {/* Armed only while it holds focus, so a mouse click takes it too. */}
          <Button size="small" variant="ghost" onClick={(event) => { if (sure) engine.buildOp("discard-draft"); else event.currentTarget.focus(); setSure(!sure); }} onBlur={() => setSure(false)}>
            {sure ? "Discard for good?" : "Discard"}
          </Button>
          <Button size="small" variant="emphasis" disabled={!pending.affordable} onClick={() => engine.buildOp("keep-draft")}>
            Keep draft
          </Button>
          <span className={styles.draftCost}>
            {!pending.affordable ? <span data-tone="caution">Short of materials</span> : cost.length ? cost.map(({ resource, label, need }) => (
              <span key={resource} title={label}><ResourceIcon resource={resource} size={13} /><b data-instrument>{need}</b><span className={styles.srOnly}> {label}</span></span>
            )) : <span><b data-instrument>{pending.cells}</b> changes</span>}
          </span>
        </>
      ) : (
        <Button size="small" variant="emphasis" onClick={onExit}>Done</Button>
      )}
      <Popover open={open} onClose={close} anchorRef={more} side="bottom" label="More" className={styles.menu}>
        <Segmented<BuildUi["camera"]> label="Camera" value={camera} options={[{ value: "orbit", label: "Orbit" }, { value: "fly", label: "Fly" }]} onChange={(next) => engine.setBuild({ camera: next })} />
        {item("Frame the work", <Focus aria-hidden="true" />, () => engine.buildOp("focus"), "F")}
        {item("Reset view", <RotateCw aria-hidden="true" />, () => engine.buildOp("reset-view"))}
        {item("History", <History aria-hidden="true" />, onHistory)}
        {item("Settings", <Settings aria-hidden="true" />, onSettings)}
        {item("Keys and help", <HelpCircle aria-hidden="true" />, onHelp, "?")}
        {item("Hide interface", <EyeOff aria-hidden="true" />, onHide, "H")}
        {pending ? item("Leave Build Mode", <LogOut aria-hidden="true" />, onExit, "B") : null}
      </Popover>
    </Surface>
  );
}

/** What the open draft has taken so far: what was left when it began, less what is left now. */
function useDraftCost(engine: WorldEngine) {
  const draft = useWorld(engine, (s) => s.build.draft);
  const bag = useWorld(engine, (s) => s.bag);
  const [before, setBefore] = useState<Bag>(bag);
  if (!draft && before !== bag) setBefore(bag);
  const spent = { earth: before.earth - bag.earth, timber: before.timber - bag.timber, stone: before.stone - bag.stone, lumen: before.lumen - bag.lumen };
  return draft ? costLines(spent, bag).filter((line) => line.need > 0) : [];
}
