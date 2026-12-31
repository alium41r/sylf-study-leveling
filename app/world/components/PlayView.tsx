"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { loadHistory, loadWorld, restoreHistory } from "@/lib/world/client";
import type { WorldEngine, WorldLoad, WorldSettings } from "@/lib/world/contracts";
import { loadEngine } from "../loadEngine";
import { writeSettings } from "../preferences";
import { Notice, Waiting } from "./Screens";
import { WorldInterface, type WorldHistory } from "./WorldInterface";
import styles from "../world.module.css";

interface PlayViewProps {
  load: WorldLoad;
  userKey: string;
  settings: WorldSettings;
  /** Go straight to a desk, where a running session carries on. */
  atDesk: boolean;
  /** A study session is running on another device. */
  elsewhere: boolean;
  onGate: () => void;
}

export default function PlayView({ load: first, userKey, settings, atDesk, elsewhere, onGate }: PlayViewProps) {
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState({ load: first, attempt: 0 });
  const [started, setStarted] = useState<{ engine: WorldEngine; attempt: number } | null>(null);
  const [failed, setFailed] = useState<number | null>(null);
  const latest = useRef(settings);
  const engine = started && started.attempt === run.attempt ? started.engine : null;

  useEffect(() => {
    let cancelled = false;
    let made: WorldEngine | null = null;
    let unsubscribe = () => {};
    // A fresh canvas each time: a disposed engine may have given up the old one's graphics context.
    const canvas = document.createElement("canvas");
    canvas.tabIndex = -1;
    canvas.setAttribute("aria-label", "Sylf World");
    host.current!.append(canvas);
    void (async () => {
      try {
        const create = await loadEngine();
        if (cancelled) return;
        made = create(canvas, { load: run.load, settings: latest.current, userKey });
        let saved = made.getState().settings;
        unsubscribe = made.subscribe(() => {
          const next = made!.getState().settings;
          if (next === saved) return;
          saved = latest.current = next;
          writeSettings(next);
        });
        setStarted({ engine: made, attempt: run.attempt });
        await made.start();
      } catch {
        if (!cancelled) setFailed(run.attempt);
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe();
      made?.dispose();
      canvas.remove();
    };
  }, [run, userKey]);

  /** Reads the island again and builds the world afresh. */
  const reload = useCallback(async () => {
    const next = await loadWorld();
    setStarted(null);
    setRun((current) => ({ load: next.load ?? current.load, attempt: current.attempt + 1 }));
  }, []);

  const leave = useCallback(
    async (then: () => void) => {
      // A failed save is already held on this device, so leaving never waits on it for long.
      await Promise.race([engine?.saveNow().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 2500))]);
      then();
    },
    [engine],
  );

  const history: WorldHistory = {
    list: async () => {
      const outcome = await loadHistory();
      return outcome.status === "loaded" ? outcome.versions : null;
    },
    restore: async (id) => {
      if (!engine) return false;
      await engine.saveNow();
      if (engine.getState().save !== "saved") return false;
      const current = await loadWorld();
      if (current.status !== "loaded") return false;
      const outcome = await restoreHistory(id, current.load.revision);
      if (outcome.status !== "saved") return false;
      await reload();
      return true;
    },
  };

  return (
    <>
      <div ref={host} className={styles.canvasHost} />
      {failed === run.attempt ? (
        <Notice title="The world did not open" action={{ label: "Try again", run: () => { setFailed(null); void reload(); } }}>
          The 3D part of Sylf World could not be started. Check your connection, then try again.
        </Notice>
      ) : !engine ? (
        <Waiting label="Getting ready" />
      ) : (
        <WorldInterface
          key={run.attempt}
          engine={engine}
          userKey={userKey}
          playerName={run.load.player.name}
          atDesk={atDesk && run.attempt === 0}
          elsewhere={elsewhere}
          history={history}
          onHome={() => void leave(() => router.push("/dashboard"))}
          onGate={() => void leave(onGate)}
          onReload={() => void reload()}
        />
      )}
    </>
  );
}
