"use client";

import { useEffect, useState } from "react";
import { readPersistedSession } from "@/app/canvas/components/tools/TimerTool";
import { LOCAL_TIMER_CHANGED_EVENT } from "@/lib/active-study-session";
import { openSession, type OpenSession } from "@/lib/world/ui/session";

function read(userId: number | null, serverStartedAt: string | null | undefined): OpenSession | null {
  if (userId === null) return null;
  const session = readPersistedSession(userId);
  const local = session && { paused: session.snapshot.isPaused, updatedAt: session.snapshot.timestamp, subjectId: session.subjectId, questId: session.questId };
  return openSession(local, serverStartedAt, Date.now());
}

/** The study session that is running, otherwise null. Follows the timer as it changes here and in other tabs. */
export function useStudySession(userId: number | null, serverStartedAt: string | null | undefined): OpenSession | null {
  const [, setTick] = useState(0);
  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    const timer = setInterval(again, 4000);
    window.addEventListener("storage", again);
    window.addEventListener(LOCAL_TIMER_CHANGED_EVENT, again);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      window.removeEventListener("storage", again);
      window.removeEventListener(LOCAL_TIMER_CHANGED_EVENT, again);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);
  return read(userId, serverStartedAt);
}
