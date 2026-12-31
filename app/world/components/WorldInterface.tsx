"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { Button, Callout, Disclosure, Segmented } from "@/app/components/aloft/ui";
import { useAuth } from "@/app/components/AuthProvider";
import { useLevelUp } from "@/app/components/LevelUpProvider";
import type { WorldEngine, WorldPaid } from "@/lib/world/contracts";
import type { WorldVersionInfo } from "@/lib/world/doc";
import { useCompany } from "../useCompany";
import { useWorld } from "../useWorld";
import { AudioRow } from "./AudioRow";
import { Book } from "./Book";
import { Controls } from "./Controls";
import { Camera } from "./Camera";
import { Dialogue } from "./Dialogue";
import { ExploreHud, type Panel } from "./ExploreHud";
import { FriendsPanel } from "./FriendsPanel";
import { Sheet } from "./kit";
import { TravelPanel } from "./MapPanel";
import { Locker } from "./Locker";
import { Market } from "./Market";
import { PetCard } from "./PetCard";
import { Reward, type Payment } from "./Reward";
import { ConflictCard } from "./SaveBadge";
import { Notice, Waiting } from "./Screens";
import { SettingsForm } from "./SettingsForm";
import { Picture } from "./Stage";
import { SessionNote, Toast } from "./Toast";
import { WorldDialog } from "./WorldDialog";
import { BuildHud } from "./build/BuildHud";
import { useRefusalEcho } from "./build/CursorChip";
import { HistoryPanel } from "./HistoryPanel";
import styles from "../world.module.css";

/** The timer and its tools arrive only when somebody sits down to study. */
const Desk = dynamic(() => import("./desk/Desk"), { ssr: false });

export interface WorldHistory {
  list: () => Promise<WorldVersionInfo[] | null>;
  restore: (id: string) => Promise<boolean>;
}

interface WorldInterfaceProps {
  engine: WorldEngine;
  userKey: string;
  /** The person's own name, as the book writes it. */
  playerName: string;
  /** Go straight to a desk, where a running session carries on. */
  atDesk?: boolean;
  /** A study session is running on another device, so walking about here is not study. */
  elsewhere: boolean;
  history: WorldHistory;
  onHome: () => void;
  onGate: () => void;
  onReload: () => void;
}

/** A right panel and its margins, in CSS pixels. The Market's is wider, as its stylesheet says. */
const PANEL_ROOM = 432;
const marketRoom = () => Math.round(Math.min(760, window.innerWidth * 0.6)) + 32;
const KEYS: Record<string, Panel> = { m: "travel", j: "book", k: "market", l: "locker", f: "friends" };

const subscribeVisibility = (listener: () => void) => {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
};

export function WorldInterface({ engine, userKey, playerName, atDesk = false, elsewhere, history, onHome, onGate, onReload }: WorldInterfaceProps) {
  const phase = useWorld(engine, (s) => s.phase);
  const progress = useWorld(engine, (s) => s.progress);
  const progressLabel = useWorld(engine, (s) => s.progressLabel);
  const error = useWorld(engine, (s) => s.error);
  const mode = useWorld(engine, (s) => s.mode);
  const dialog = useWorld(engine, (s) => s.dialog);
  const toast = useWorld(engine, (s) => s.toast);
  const refused = useRefusalEcho(engine);
  const save = useWorld(engine, (s) => s.save);
  const quality = useWorld(engine, (s) => s.settings.quality);
  const reduced = useWorld(engine, (s) => s.settings.reducedMotion);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [menu, setMenu] = useState(false);
  const [draftAsk, setDraftAsk] = useState<"leave" | "off" | null>(null);
  const hidden = useSyncExternalStore(subscribeVisibility, () => document.hidden, () => false);
  const scene = useWorld(engine, (s) => s.scene ?? null);
  const desk = useWorld(engine, (s) => (s.mode === "explore" && !s.scene ? (s.desk ?? null) : null));
  const asked = useWorld(engine, (s) => s.panelRequest ?? null);
  const petCard = useWorld(engine, (s) => s.petCard ?? false);
  const [payment, setPayment] = useState<Payment | null>(null);
  const hasCamera = useWorld(engine, (s) => s.story?.owned.includes("good:camera") ?? false);
  const [camera, setCamera] = useState(false);
  const { refreshStats } = useAuth();
  const celebrating = useLevelUp().isLevelUpVisible;
  const ready = phase === "ready";
  // The gate's picture stays over the first frames and dissolves into them, so there is never a blank one.
  const [veil, setVeil] = useState(!ready);

  const company = useCompany(engine, Number(userKey), ready);

  // Whoever arrives with their timer running goes to a desk, once.
  const sent = useRef(!atDesk);
  useEffect(() => {
    if (sent.current || !ready || scene) return;
    sent.current = true;
    engine.takeDesk();
  }, [engine, ready, scene]);

  // Settings, the Market and the Locker leave the world running, so what changes can be seen beside them.
  const paused = menu || !!dialog || !!draftAsk || hidden || celebrating || panel === "travel" || panel === "book" || panel === "history";
  useEffect(() => {
    if (ready) engine.setPaused(paused);
  }, [engine, paused, ready]);

  // A panel on the right asks the camera to hold its subject in the room that is left. Build Mode sets its own room.
  // The map and the Book are in the middle, so there is nothing to make room beside.
  const beside = panel !== null && panel !== "travel" && panel !== "book" && !scene && mode === "explore";
  const market = panel === "market";
  useEffect(() => {
    if (!ready || !beside) return;
    engine.setInsets({ top: 0, right: market ? marketRoom() : PANEL_ROOM, bottom: 0, left: 0 });
    return () => engine.setInsets({ top: 0, right: 0, bottom: 0, left: 0 });
  }, [engine, ready, beside, market]);

  // The merchant, the chest and Sylvie ask for their places.
  const [heard, setHeard] = useState<typeof asked>(null);
  if (asked !== heard) {
    setHeard(asked);
    if (asked) {
      setPanel(asked);
      setMenu(false);
    }
  }
  useEffect(() => {
    if (asked) engine.clearPanelRequest();
  }, [engine, asked]);

  // A link from the rest of Sylf opens straight into the Market or the Locker, once.
  const [link] = useState(() => {
    const query = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    return { open: query.get("open"), item: query.get("item") };
  });
  const linked = link.open;
  const [wanted, setWanted] = useState(link.item);
  const [followed, setFollowed] = useState(false);
  if (ready && !scene && !followed) {
    setFollowed(true);
    if (linked === "market" || linked === "locker") setPanel(linked);
  }
  useEffect(() => {
    if (followed && linked) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [followed, linked]);

  // A level or rank gained is celebrated by Sylf itself, once the story has finished speaking.
  const owed = !!payment && !scene && (payment.paid.levelsGained > 0 || payment.paid.didRankUp);
  useEffect(() => {
    if (owed) void refreshStats();
  }, [owed, payment?.id, refreshStats]);
  const onPaid = useCallback((title: string, paid: WorldPaid) => setPayment((last) => ({ title, paid, id: (last?.id ?? 0) + 1 })), []);

  useEffect(() => {
    if (save !== "unsaved" && save !== "failed") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [save]);

  const build = useCallback(() => {
    if (engine.getState().island === "home") engine.enterBuild();
  }, [engine]);
  const leaveBuild = useCallback(() => {
    if (engine.getState().build.pending || !engine.exitBuild()) setDraftAsk("leave");
  }, [engine]);
  const toggleDraft = useCallback(() => {
    const { draft, pending } = engine.getState().build;
    if (draft && pending) setDraftAsk("off");
    else engine.setBuild({ draft: !draft });
  }, [engine]);

  const decide = (choice: "keep" | "discard") => {
    if (draftAsk === "leave") {
      if (!engine.exitBuild(choice)) return;
    } else {
      engine.buildOp(choice === "keep" ? "keep-draft" : "discard-draft");
      engine.setBuild({ draft: false });
    }
    setDraftAsk(null);
  };

  // Sheets and popovers take Escape for themselves, newest first. With none open, it opens the menu.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!ready || scene || camera || celebrating || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape") {
      if (event.defaultPrevented || dialog) return;
      event.preventDefault();
      setMenu(true);
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest?.("input, textarea, select, [contenteditable=true]") || dialog || menu || draftAsk) return;
    // The timer has the keys while someone studies.
    if (desk) return;
    const key = event.key.toLowerCase();
    if (key === "t" && mode === "explore" && !panel) {
      event.preventDefault();
      engine.takeDesk();
      return;
    }
    if (key === "p" && hasCamera && mode === "explore" && !panel) {
      event.preventDefault();
      setCamera(true);
    } else if (key === "b") {
      if (panel) return;
      if (mode === "build") leaveBuild();
      else build();
    } else if (mode === "explore" && Object.hasOwn(KEYS, key)) {
      const next = KEYS[key];
      setPanel((open) => (open === next ? null : open ?? next));
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // Clicking a control with the mouse leaves focus on the world, so Space still jumps.
  const keepFocus = (event: MouseEvent) => {
    const button = (event.target as HTMLElement).closest("button");
    if (button && !button.closest('[role="dialog"]')) event.preventDefault();
  };

  if (phase === "loading") return <Waiting label={progressLabel || "Loading"} progress={progress} />;
  if (phase === "error") {
    return <Notice title="The world did not open" action={{ label: "Try again", run: onReload }}>{error ?? "Something went wrong while loading."}</Notice>;
  }
  if (phase === "lost") {
    return (
      <Notice title="The picture was interrupted" action={{ label: "Reload world", run: onReload }}>
        The browser took the graphics away for a moment. Your work is kept.
      </Notice>
    );
  }

  const close = () => {
    setPanel(null);
    setWanted(null);
  };
  return (
    <div className={styles.hud} data-world-root data-quality={quality} data-still={reduced || undefined} onMouseDown={keepFocus}>
      {veil ? <div className={styles.veil} onAnimationEnd={() => setVeil(false)}><Picture /></div> : null}
      {mode === "build" ? (
        <BuildHud engine={engine} userKey={userKey} onExit={leaveBuild} onDraft={toggleDraft} onSettings={() => setPanel("settings")} onHistory={() => setPanel("history")} onMarket={(sku) => { setWanted(sku); setPanel("market"); }} />
      ) : (
        scene || camera || desk ? null : (
          <ExploreHud engine={engine} userKey={userKey} playerName={playerName} elsewhere={elsewhere} onPanel={setPanel} onCamera={hasCamera ? () => setCamera(true) : undefined} onMenu={() => setMenu(true)} onBuild={build} covered={panel !== null || menu || !!dialog || petCard} />
        )
      )}

      {/* While exploring, the HUD ranks these against everything else it has to say. */}
      {mode === "build" ? (
        <div className={styles.notes}>
          {elsewhere ? <SessionNote /> : null}
          <div aria-live="polite">{toast && toast.id !== refused ? <Toast key={toast.id} text={toast.text} tone={toast.tone} /> : null}</div>
        </div>
      ) : null}
      {desk ? <Desk key={desk.id} engine={engine} userId={Number(userKey)} title={desk.title} /> : null}
      <div className={styles.conflictHost}><ConflictCard engine={engine} /></div>

      {/* Kept mounted under Settings, so closing it comes back here and focus still has its way home. */}
      {menu && !scene ? (
        <div hidden={panel !== null}>
          <Sheet title="Paused" onClose={() => setMenu(false)}>
            <div className={styles.stack}>
              <Button variant="emphasis" data-autofocus onClick={() => setMenu(false)}>Resume</Button>
              <Button onClick={() => setPanel("settings")}>Settings</Button>
              <Button onClick={onGate}>Back to the gate</Button>
              <Button onClick={onHome}>Leave to Home</Button>
            </div>
            <AudioRow />
            <Disclosure title="Controls"><Controls /></Disclosure>
          </Sheet>
        </div>
      ) : null}
      {/* The story has the screen to itself while it is told. */}
      {scene ? <Dialogue engine={engine} scene={scene} /> : camera ? <Camera engine={engine} onClose={() => setCamera(false)} /> : (
        <>
          {panel === "travel" ? <TravelPanel engine={engine} onClose={close} /> : null}
          {panel === "book" ? <Book engine={engine} playerName={playerName} onClose={close} onPaid={onPaid} /> : null}
          {panel === "market" ? <Market engine={engine} playerName={playerName} item={wanted} onClose={close} onPaid={onPaid} /> : null}
          {panel === "locker" ? <Locker engine={engine} playerName={playerName} onClose={close} onPlace={setPanel} /> : null}
          {panel === "friends" ? <FriendsPanel engine={engine} status={company} onClose={close} /> : null}
          {panel === "settings" ? (
            <Sheet title="Settings" side="right" onClose={close}>
              <SettingsPane engine={engine} />
            </Sheet>
          ) : null}
          {panel === "history" ? <HistoryPanel history={history} onClose={close} /> : null}
          {petCard && !panel && !menu && !dialog && mode === "explore" ? <PetCard engine={engine} /> : null}
          {payment && !celebrating ? <Reward key={payment.id} payment={payment} onClose={() => setPayment(null)} /> : null}
        </>
      )}
      {draftAsk ? <DraftAsk engine={engine} leaving={draftAsk === "leave"} onDecide={decide} onClose={() => setDraftAsk(null)} /> : null}
      {dialog ? <WorldDialog dialog={dialog} onClose={() => engine.closeDialog()} /> : null}
    </div>
  );
}

function SettingsPane({ engine }: { engine: WorldEngine }) {
  const settings = useWorld(engine, (s) => s.settings);
  const building = useWorld(engine, (s) => s.mode === "build");
  const camera = useWorld(engine, (s) => s.build.camera);
  return (
    <>
      <SettingsForm settings={settings} onChange={(patch) => engine.setSettings(patch)} />
      {building ? (
        <div className={styles.form}>
          <Segmented label="Build camera" value={camera} options={[{ value: "orbit", label: "Orbit" }, { value: "fly", label: "Fly" }]} onChange={(next) => engine.setBuild({ camera: next })} />
          <Button onClick={() => engine.buildOp("reset-view")}>Reset view</Button>
        </div>
      ) : null}
      <AudioRow />
    </>
  );
}

function DraftAsk({ engine, leaving, onDecide, onClose }: { engine: WorldEngine; leaving: boolean; onDecide: (choice: "keep" | "discard") => void; onClose: () => void }) {
  const pending = useWorld(engine, (s) => s.build.pending);
  const short = pending && !pending.affordable;
  return (
    <Sheet title={leaving ? "Keep your draft?" : "Keep these draft changes?"} onClose={onClose}>
      <p>Keeping them spends the materials. Discarding puts your island back as it was before the draft.</p>
      {short ? <Callout tone="caution" title="Not enough materials yet">You do not have enough materials to keep this draft yet. Remove some of it, or discard it.</Callout> : null}
      <div className={styles.stack}>
        <Button variant="emphasis" disabled={!!short} data-autofocus={!short || undefined} onClick={() => onDecide("keep")}>Keep draft</Button>
        <Button onClick={() => onDecide("discard")}>Discard draft</Button>
        <Button variant="ghost" data-autofocus={short || undefined} onClick={onClose}>Keep building</Button>
      </div>
    </Sheet>
  );
}
