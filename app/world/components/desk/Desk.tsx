"use client";

// Sitting at a study desk in Sylf World: the real Focus timer (FocusScreen: same engine, settlement and tools) drawn as
// light over the desk, with the world live behind it. Time away from the desk never counts.
import { useEffect, useRef, useState } from "react";
import { FocusRoomShellContext, type FocusRoomShellValue } from "@/app/focus/components/FocusSessionBar";
import FocusScreen from "@/app/focus/components/FocusScreen";
import type { FocusTimerBridgeEvent } from "@/app/focus/focus-screen-contract";
import { readActiveLocalStudySession } from "@/lib/active-study-session";
import { useFocusLowPowerPreference } from "@/lib/focus-low-power";
import type { WorldEngine } from "@/lib/world/contracts";
import { clock } from "@/lib/world/company/types";
import { useWorld } from "../../useWorld";
import { useDeskData, JUST_FOCUS, type DeskTarget } from "./data";
import { DeskStart } from "./DeskStart";
import { Hologram, StandUp } from "./Hologram";
import { HologramTimer } from "./HologramTimer";
import styles from "./desk.module.css";

/** The world is the backdrop, and this is an ordinary solo session (same stored timer as /focus). */
const SHELL: FocusRoomShellValue = { isRoom: false, roomId: null, suppressBackground: true };
const FOLD_MS = 240;
const DONE_MS = 5000;

type View =
  | { kind: "start" }
  /** `target` is null for a session found stored, whose name is looked up once the subjects arrive. */
  | { kind: "timer"; subjectId: string | null; questId: string | null; target: DeskTarget | null }
  | { kind: "done"; seconds: number };

function stored(userId: number): View {
  const session = readActiveLocalStudySession(userId, { includeRoom: false });
  return session ? { kind: "timer", subjectId: session.subjectId, questId: session.questId, target: null } : { kind: "start" };
}

export default function Desk({ engine, userId, title }: { engine: WorldEngine; userId: number; title: string }) {
  const [view, setView] = useState<View>(() => stored(userId));
  const [leaving, setLeaving] = useState(false);
  const data = useDeskData(userId);
  const reducedMotion = useWorld(engine, (s) => s.settings.reducedMotion);
  const lowQuality = useWorld(engine, (s) => s.settings.quality === "low");
  const lowPower = useFocusLowPowerPreference();
  const still = reducedMotion || lowQuality || lowPower;

  const pause = useRef<(() => void) | null>(null);
  const ended = useRef<number | null>(null);
  const fold = useRef<number | undefined>(undefined);
  const standing = useRef(false);

  useEffect(() => () => {
    window.clearTimeout(fold.current);
    engine.setStudy(null);
  }, [engine]);

  const done = view.kind === "done";
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setView({ kind: "start" }), DONE_MS);
    return () => window.clearTimeout(timer);
  }, [done]);

  const standUp = () => {
    if (leaving) return;
    standing.current = true;
    pause.current?.();
    engine.setStudy(null);
    setLeaving(true);
    fold.current = window.setTimeout(() => {
      engine.standUp();
      // If the world keeps them seated after all, the desk comes back.
      standing.current = false;
      setLeaving(false);
    }, still ? 0 : FOLD_MS);
  };

  const onTimerEvent = (event: FocusTimerBridgeEvent) => {
    if (event.type === "end") {
      ended.current = event.focusSeconds;
      engine.setStudy(null);
      return;
    }
    // Getting up: friends should not be told about the pause that goes with it.
    if (!standing.current) engine.setStudy({ phase: event.phase, paused: event.isPaused, seconds: event.focusSeconds, at: Date.now() });
  };

  const closed = () => {
    const seconds = ended.current;
    ended.current = null;
    engine.setStudy(null);
    data.reload();
    // No seconds: it was ended somewhere else.
    setView(seconds === null ? { kind: "start" } : { kind: "done", seconds });
  };

  const target = (): DeskTarget | undefined => {
    if (view.kind !== "timer") return undefined;
    if (view.target) return view.target;
    const quest = data.quests.find((item) => String(item.id) === view.questId);
    const subject = data.subjects.find((item) => String(item.id) === view.subjectId);
    return { subjectId: view.subjectId, questId: view.questId, subjectName: subject?.name ?? quest?.title ?? JUST_FOCUS.subjectName };
  };

  return (
    <div className={styles.root} role="region" aria-label="Study timer" data-still={still || undefined} data-leaving={leaving || undefined}>
      {view.kind === "timer" ? (
        <FocusRoomShellContext.Provider value={SHELL}>
          <FocusScreen
            embedded
            endRedirect={null}
            target={target()}
            pauseHandleRef={pause}
            onTimerEvent={onTimerEvent}
            onEnded={closed}
            renderEnded={() => <div className={styles.stage}><p className={styles.state} role="status">Saving</p></div>}
            renderTimer={(timer) => (
              <div className={styles.stage} data-focus-timer-shell="">
                <HologramTimer timer={timer} still={still} leaving={leaving} onStandUp={standUp} onClosed={() => setView({ kind: "start" })} />
              </div>
            )}
          />
        </FocusRoomShellContext.Provider>
      ) : (
        <div className={styles.stage}>
          <Hologram key={view.kind} still={still} leaving={leaving} wide={view.kind === "start"}>
            {view.kind === "start" ? (
              <DeskStart
                title={title}
                data={data}
                onStandUp={standUp}
                onStart={(next) => setView({ kind: "timer", subjectId: next.subjectId, questId: next.questId, target: next })}
              />
            ) : (
              <>
                <h2 className={styles.title} role="status">Session saved</h2>
                <div className={styles.digits}>{clock(view.seconds)}</div>
                <p className={styles.note}>studied. Your progress syncs on its own.</p>
                <div className={styles.controls}>
                  <button type="button" className={styles.primary} autoFocus onClick={() => setView({ kind: "start" })}>Study again</button>
                  <StandUp onStandUp={standUp} />
                </div>
              </>
            )}
          </Hologram>
        </div>
      )}
    </div>
  );
}
