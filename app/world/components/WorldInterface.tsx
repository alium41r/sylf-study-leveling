"use client";

import { useCallback, useEffect, useEffectEvent, useState, useSyncExternalStore, type MouseEvent } from "react";
import type { WorldEngine } from "@/lib/world/contracts";
import type { WorldVersionInfo } from "@/lib/world/doc";
import { useWorld } from "../useWorld";
import { AudioRow } from "./AudioRow";
import { Controls } from "./Controls";
import { ExploreHud, type Panel } from "./ExploreHud";
import { Modal } from "./Modal";
import { JournalPanel, TravelPanel, WardrobePanel } from "./Panels";
import { ConflictCard } from "./SaveBadge";
import { Notice, Waiting } from "./Screens";
import { SettingsForm } from "./SettingsForm";
import { WorldDialog } from "./WorldDialog";
import { BuildHud } from "./build/BuildHud";
import { HistoryPanel } from "./build/HistoryPanel";
import styles from "../world.module.css";

export interface WorldHistory {
  list: () => Promise<WorldVersionInfo[] | null>;
  restore: (id: string) => Promise<boolean>;
}

interface WorldInterfaceProps {
  engine: WorldEngine;
  userKey: string;
  /** Where the running study session lives, or null. */
  session: string | null;
  history: WorldHistory;
  onHome: () => void;
  onGate: () => void;
  onStudy: () => void;
  onReload: () => void;
}

const subscribeVisibility = (listener: () => void) => {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
};

export function WorldInterface({ engine, userKey, session, history, onHome, onGate, onStudy, onReload }: WorldInterfaceProps) {
  const phase = useWorld(engine, (s) => s.phase);
  const progress = useWorld(engine, (s) => s.progress);
  const progressLabel = useWorld(engine, (s) => s.progressLabel);
  const error = useWorld(engine, (s) => s.error);
  const mode = useWorld(engine, (s) => s.mode);
  const dialog = useWorld(engine, (s) => s.dialog);
  const toast = useWorld(engine, (s) => s.toast);
  const save = useWorld(engine, (s) => s.save);
  const quality = useWorld(engine, (s) => s.settings.quality);
  const reduced = useWorld(engine, (s) => s.settings.reducedMotion);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [menu, setMenu] = useState(false);
  const [draftAsk, setDraftAsk] = useState<"leave" | "off" | null>(null);
  const hidden = useSyncExternalStore(subscribeVisibility, () => document.hidden, () => false);
  const ready = phase === "ready";

  // Settings and the wardrobe leave the world running, so their effect can be seen behind them.
  const paused = menu || !!dialog || !!draftAsk || hidden || panel === "travel" || panel === "journal" || panel === "history";
  useEffect(() => {
    if (ready) engine.setPaused(paused);
  }, [engine, paused, ready]);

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

  // One Escape closes one thing: the world's dialog, then a question, then a panel, then the menu.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!ready || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (dialog) engine.closeDialog();
      else if (draftAsk) setDraftAsk(null);
      else if (panel) setPanel(null);
      else setMenu((open) => !open);
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest?.("input, textarea, select, [contenteditable=true]") || dialog || menu || draftAsk) return;
    const key = event.key.toLowerCase();
    if (key === "b") {
      if (panel) return;
      if (mode === "build") leaveBuild();
      else build();
    } else if (mode === "explore" && (key === "m" || key === "j")) {
      const next = key === "m" ? "travel" : "journal";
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

  if (phase === "loading") return <div className={styles.cover}><Waiting label={progressLabel || "Loading"} progress={progress} /></div>;
  if (phase === "error") {
    return (
      <div className={styles.cover}>
        <Notice title="The world did not open" action={{ label: "Try again", run: onReload }}>{error ?? "Something went wrong while loading."}</Notice>
      </div>
    );
  }
  if (phase === "lost") {
    return (
      <div className={styles.cover}>
        <Notice title="The picture was interrupted" action={{ label: "Reload world", run: onReload }}>
          The browser took the graphics away for a moment. Your work is kept.
        </Notice>
      </div>
    );
  }

  const close = () => setPanel(null);
  return (
    <div className={styles.hud} data-quality={quality} data-still={reduced || undefined} onMouseDown={keepFocus}>
      {mode === "build" ? (
        <BuildHud engine={engine} onExit={leaveBuild} onDraft={toggleDraft} onSettings={() => setPanel("settings")} onHistory={() => setPanel("history")} />
      ) : (
        <ExploreHud engine={engine} userKey={userKey} onPanel={setPanel} onMenu={() => setMenu(true)} onBuild={build} />
      )}

      <div className={styles.toasts} aria-live="polite">
        {toast ? <p key={toast.id} data-tone={toast.tone}>{toast.text}</p> : null}
      </div>
      <ConflictCard engine={engine} />
      {session ? (
        <p className={styles.sessionNote} role="status">
          A study session is running. Time here does not count as study.
        </p>
      ) : null}

      {menu ? (
        <Modal title="Paused" onClose={() => setMenu(false)}>
          <div className={styles.menu}>
            <button type="button" className={styles.primary} data-autofocus onClick={() => setMenu(false)}>Resume</button>
            <button type="button" className={styles.button} onClick={() => setPanel("settings")}>Settings</button>
            <button type="button" className={styles.button} onClick={onGate}>Back to the gate</button>
            <button type="button" className={styles.button} onClick={onHome}>Leave to Home</button>
          </div>
          <AudioRow />
          <Controls />
        </Modal>
      ) : null}
      {panel === "travel" ? <TravelPanel engine={engine} onClose={close} /> : null}
      {panel === "journal" ? <JournalPanel engine={engine} onClose={close} /> : null}
      {panel === "wardrobe" ? <WardrobePanel engine={engine} onClose={close} /> : null}
      {panel === "settings" ? (
        <Modal title="Settings" onClose={close} side>
          <SettingsPane engine={engine} />
        </Modal>
      ) : null}
      {panel === "history" ? <HistoryPanel history={history} onClose={close} /> : null}
      {draftAsk ? <DraftAsk engine={engine} leaving={draftAsk === "leave"} onDecide={decide} onClose={() => setDraftAsk(null)} /> : null}
      {dialog ? <WorldDialog dialog={dialog} onClose={() => engine.closeDialog()} onStudy={onStudy} /> : null}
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
        <fieldset className={styles.choices}>
          <legend>Build camera</legend>
          <button type="button" className={styles.button} aria-pressed={camera === "orbit"} onClick={() => engine.setBuild({ camera: "orbit" })}>Orbit</button>
          <button type="button" className={styles.button} aria-pressed={camera === "fly"} onClick={() => engine.setBuild({ camera: "fly" })}>Fly</button>
          <button type="button" className={styles.button} onClick={() => engine.buildOp("reset-view")}>Reset view</button>
        </fieldset>
      ) : null}
      <AudioRow />
    </>
  );
}

function DraftAsk({ engine, leaving, onDecide, onClose }: { engine: WorldEngine; leaving: boolean; onDecide: (choice: "keep" | "discard") => void; onClose: () => void }) {
  const pending = useWorld(engine, (s) => s.build.pending);
  const short = pending && !pending.affordable;
  return (
    <Modal title={leaving ? "Keep your draft?" : "Keep these draft changes?"} onClose={onClose}>
      <p>Keeping them spends the materials. Discarding puts your island back as it was before the draft.</p>
      {short ? <p className={styles.invalid}>You do not have enough materials to keep this draft yet. Remove some of it, or discard it.</p> : null}
      <div className={styles.row}>
        <button type="button" className={styles.primary} disabled={!!short} data-autofocus={!short || undefined} onClick={() => onDecide("keep")}>Keep draft</button>
        <button type="button" className={styles.danger} onClick={() => onDecide("discard")}>Discard draft</button>
        <button type="button" className={styles.button} data-autofocus={short || undefined} onClick={onClose}>Keep building</button>
      </div>
    </Modal>
  );
}
