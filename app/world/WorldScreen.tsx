"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/components/AuthProvider";
import { loadWorld, type LoadOutcome } from "@/lib/world/client";
import type { WorldSettings } from "@/lib/world/contracts";
import { useDevice } from "./useDevice";
import { useStudySession } from "./useStudySession";
import { readSettings, writeSettings } from "./preferences";
import { Gate } from "./components/Gate";
import { Unsupported } from "./components/Unsupported";
import { Notice, Waiting } from "./components/Screens";
import PlayView from "./components/PlayView";
import styles from "./world.module.css";

export default function WorldScreen() {
  const access = useDevice();
  const router = useRouter();
  const { user, isLoading, refreshStats } = useAuth();
  const userId = user?.id ?? null;
  const session = useStudySession(userId, user?.activeSessionStartedAt);
  const [playing, setPlaying] = useState<"walk" | "desk" | null>(null);
  const [settings, setSettings] = useState<WorldSettings | null>(null);
  const [outcome, setOutcome] = useState<LoadOutcome | null>(null);
  const [attempt, setAttempt] = useState(0);
  const capable = access === "ok";

  useEffect(() => {
    if (!isLoading && !user && access === "ok") router.replace("/login");
  }, [access, isLoading, user, router]);

  useEffect(() => {
    if (userId !== null) void refreshStats();
  }, [userId, refreshStats]);

  // The island is read on the gate, and again each time the person comes back to it.
  const wanted = capable && userId !== null && !playing;
  useEffect(() => {
    if (!wanted) return;
    let stale = false;
    void loadWorld().then((next) => {
      if (stale) return;
      setSettings((current) => current ?? readSettings());
      setOutcome(next);
      if (next.status === "unauthorised") router.replace("/login");
    });
    return () => {
      stale = true;
    };
  }, [wanted, attempt, router]);

  const change = useCallback((next: WorldSettings) => {
    setSettings(next);
    writeSettings(next);
  }, []);
  const toGate = useCallback(() => {
    setOutcome(null);
    setSettings(null);
    setPlaying(null);
  }, []);

  if (access === null) return <div className={styles.screen} />;
  if (playing && outcome?.load && settings && userId !== null) {
    return (
      <div className={styles.screen}>
        <PlayView load={outcome.load} userKey={String(userId)} settings={settings} atDesk={playing === "desk"} elsewhere={!!session && !session.here} onGate={toGate} />
        {access === "small" ? <Unsupported reason="small" /> : null}
      </div>
    );
  }
  if (access !== "ok") return <Unsupported reason={access} />;
  if (!outcome || !settings || outcome.status === "unauthorised") return <Waiting label="Opening the gate" />;
  if (!outcome.load) {
    return (
      <Notice title="Your island could not be loaded" action={{ label: "Try again", run: () => { setOutcome(null); setAttempt((n) => n + 1); } }}>
        {outcome.status === "offline" ? "Sylf could not be reached. Check your connection." : "Sylf World is not answering just now."}
      </Notice>
    );
  }
  return (
    <Gate
      load={outcome.load}
      userKey={String(userId)}
      deviceOnly={outcome.status !== "loaded"}
      session={session}
      settings={settings}
      onSettings={change}
      onEnter={(atDesk) => setPlaying(atDesk ? "desk" : "walk")}
    />
  );
}
