"use client";

import { useEffect, useState } from "react";
import { readPersistedSession } from "@/app/canvas/components/tools/TimerTool";
import { studyBlock } from "@/lib/world/ui/session";

function read(userId: number | null, serverStartedAt: string | null | undefined): string | null {
  if (userId === null) return null;
  const session = readPersistedSession(userId);
  const local = session && { paused: session.snapshot.isPaused, updatedAt: session.snapshot.timestamp, subjectId: session.subjectId, questId: session.questId };
  return studyBlock(local, serverStartedAt, Date.now())?.href ?? null;
}

/** Where to go if a study session is running, otherwise null. Follows the timer as it changes in other tabs. */
export function useStudySession(userId: number | null, serverStartedAt: string | null | undefined): string | null {
  const [, setTick] = useState(0);
  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    const timer = setInterval(again, 4000);
    window.addEventListener("storage", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      window.removeEventListener("storage", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);
  return read(userId, serverStartedAt);
}
