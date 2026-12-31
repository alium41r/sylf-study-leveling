"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Keyboard, Settings } from "lucide-react";
import { Button, Callout } from "@/app/components/aloft/ui";
import { clearBackup, readBackup, reconcile, writeBackup } from "@/lib/world/client";
import type { WorldLoad, WorldSettings } from "@/lib/world/contracts";
import { balance, bill } from "@/lib/world/economy";
import type { OpenSession } from "@/lib/world/ui/session";
import { Controls } from "./Controls";
import { Sheet, Surface } from "./kit";
import { Materials } from "./Materials";
import { SettingsForm } from "./SettingsForm";
import { Stage } from "./Stage";
import styles from "../world.module.css";

interface GateProps {
  load: WorldLoad;
  /** Names this person's copy on this device. */
  userKey: string;
  /** The server cannot hold the island just now. */
  deviceOnly: boolean;
  /** The running study session, or null. */
  session: OpenSession | null;
  settings: WorldSettings;
  onSettings: (settings: WorldSettings) => void;
  /** Opens the world, at a desk when asked. */
  onEnter: (atDesk?: boolean) => void;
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

  return (
    <Stage still={settings.reducedMotion}>
      <Surface as="main" className={styles.card}>
        <div>
          <h1 className={styles.wordmark}>Sylf World</h1>
          <p className={styles.muted}>A quiet archipelago that grows with your study.</p>
        </div>
        <div className={styles.standing}>
          <p>{load.player.name}, Level <span data-instrument>{load.player.level}</span>, {load.player.rank}</p>
          <Materials bag={bag} label="Your materials" />
        </div>
        {deviceOnly ? <Callout tone="caution" title="Saving to your account is not available right now">Your work is kept on this device.</Callout> : null}
        {session && !session.here ? (
          <>
            <Callout title="A study session is running on another device">Pause or finish it there first, so its time is counted once.</Callout>
            <Link href={session.href} className={styles.linkEmphasis}>Go to your session</Link>
          </>
        ) : versions.use === "choose" ? (
          <Button variant="emphasis" onClick={() => setAsking(true)}>Choose a version</Button>
        ) : session ? (
          <>
            <p>Your timer is running. Take a desk and it carries on in front of you.</p>
            <Button variant="emphasis" onClick={() => onEnter(true)}>Take your desk</Button>
          </>
        ) : (
          <Button variant="emphasis" onClick={() => onEnter()}>Enter</Button>
        )}
        <nav className={styles.gateLinks} aria-label="World gate">
          <Button variant="ghost" size="small" icon={<Keyboard aria-hidden="true" />} onClick={() => setOpen("controls")}>Controls</Button>
          <Button variant="ghost" size="small" icon={<Settings aria-hidden="true" />} onClick={() => setOpen("settings")}>Settings</Button>
          <Link href="/dashboard" className={styles.linkQuiet}><ArrowLeft size={16} aria-hidden="true" />Home</Link>
        </nav>
      </Surface>
      {asking && (!session || session.here) ? (
        <Sheet title="Two versions of your island" onClose={() => setAsking(false)}>
          <p>This device has changes that were never saved to your account, and your account has newer work. Choose which one to carry on with.</p>
          <div className={styles.stack}>
            <Button variant="emphasis" data-autofocus onClick={() => choose("device")}>Use this device&apos;s version</Button>
            <Button onClick={() => choose("account")}>Use my account&apos;s version</Button>
          </div>
          <p className={styles.muted}>Using your account&apos;s version removes the unsaved changes on this device.</p>
        </Sheet>
      ) : null}
      {open === "controls" ? (
        <Sheet title="Controls" side="right" onClose={() => setOpen(null)}><Controls /></Sheet>
      ) : null}
      {open === "settings" ? (
        <Sheet title="Settings" side="right" onClose={() => setOpen(null)}>
          <SettingsForm settings={settings} onChange={(patch) => onSettings({ ...settings, ...patch })} />
        </Sheet>
      ) : null}
    </Stage>
  );
}
