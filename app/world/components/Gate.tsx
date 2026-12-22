"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Keyboard, Settings } from "lucide-react";
import { clearBackup, readBackup, reconcile, writeBackup } from "@/lib/world/client";
import type { WorldLoad, WorldSettings } from "@/lib/world/contracts";
import { balance, bill } from "@/lib/world/economy";
import { Controls } from "./Controls";
import { Materials } from "./Materials";
import { Modal } from "./Modal";
import { SettingsForm } from "./SettingsForm";
import styles from "../world.module.css";

// The painted view, over a plain sunset for when it has not arrived.
const PICTURE = "url(/world/gate.webp), linear-gradient(180deg, #8f86b4 0%, #e3a8a4 42%, #f7c79a 68%, #c98d80 100%)";

interface GateProps {
  load: WorldLoad;
  /** Names this person's copy on this device. */
  userKey: string;
  /** The server cannot hold the island just now. */
  deviceOnly: boolean;
  /** Where the running study session lives, or null. */
  session: string | null;
  settings: WorldSettings;
  onSettings: (settings: WorldSettings) => void;
  onEnter: () => void;
}

export function Gate({ load, userKey, deviceOnly, session, settings, onSettings, onEnter }: GateProps) {
  const [open, setOpen] = useState<"controls" | "settings" | null>(null);
  const [versions, setVersions] = useState(() => reconcile(load, readBackup(userKey)));
  const [asking, setAsking] = useState(versions.use === "choose");
  const doc = versions.use === "device" ? versions.doc : load.doc;
  const bag = doc ? balance(load.allowance, bill(doc)) : load.allowance;

  // Either choice is recorded in the device copy, which is what the world opens with.
  const choose = (choice: "device" | "account") => {
    if (versions.use !== "choose") return;
    if (choice === "device") writeBackup(userKey, versions.device, load.revision);
    else clearBackup(userKey);
    setVersions(reconcile(load, readBackup(userKey)));
    setAsking(false);
  };

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return (
    <div className={`${styles.screen} ${styles.gate}`} style={{ backgroundImage: PICTURE }} data-scroll>
      <main className={styles.gateCard}>
        <h1 className={styles.wordmark}>Sylf World</h1>
        <p className={styles.lede}>A quiet archipelago that grows with your study.</p>
        <p className={styles.who}>
          <strong>{load.player.name}</strong>
          <span>Level {load.player.level}, {load.player.rank}</span>
        </p>
        <Materials bag={bag} label="Your materials" />
        {session ? (
          <>
            <Link href={session} className={styles.primary} data-big>Go to your session</Link>
            <p className={styles.note}>World waits until your session is paused or finished, because time here never counts as study.</p>
          </>
        ) : versions.use === "choose" ? (
          <button type="button" className={styles.primary} data-big onClick={() => setAsking(true)}>Choose a version</button>
        ) : (
          <button type="button" className={styles.primary} data-big onClick={onEnter}>Enter</button>
        )}
        {deviceOnly ? <p className={styles.note}>Saving to your account is not available right now. Your work is kept on this device.</p> : null}
        <nav className={styles.gateLinks} aria-label="World gate">
          <button type="button" onClick={() => setOpen("controls")}><Keyboard size={16} aria-hidden="true" />Controls</button>
          <button type="button" onClick={() => setOpen("settings")}><Settings size={16} aria-hidden="true" />Settings</button>
          <Link href="/dashboard"><ArrowLeft size={16} aria-hidden="true" />Home</Link>
        </nav>
      </main>
      {asking && !session ? (
        <Modal title="Two versions of your island" onClose={() => setAsking(false)}>
          <p>This device has changes that were never saved to your account, and your account has newer work. Choose which one to carry on with.</p>
          <div className={styles.row}>
            <button type="button" className={styles.primary} data-autofocus onClick={() => choose("device")}>Use this device&apos;s version</button>
            <button type="button" className={styles.button} onClick={() => choose("account")}>Use my account&apos;s version</button>
          </div>
          <p className={styles.muted}>Using your account&apos;s version removes the unsaved changes on this device.</p>
        </Modal>
      ) : null}
      {open === "controls" ? (
        <Modal title="Controls" onClose={() => setOpen(null)}><Controls /></Modal>
      ) : null}
      {open === "settings" ? (
        <Modal title="Settings" onClose={() => setOpen(null)}>
          <SettingsForm settings={settings} onChange={(patch) => onSettings({ ...settings, ...patch })} />
        </Modal>
      ) : null}
    </div>
  );
}
