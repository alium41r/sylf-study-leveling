"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { joinStudyRoom } from "@/lib/study-rooms/client";
import { studyRoomHref, studyRoomScopeKey, type StudyRoomScope } from "@/lib/study-rooms/contracts";

export interface UseStudyTogether {
  /** Find-or-create the room for a scope, join it and open the room screen. Resolves to the error message, or null on success. */
  start: (scope: StudyRoomScope) => Promise<string | null>;
  /** Scope key of the join in flight, or null. */
  pendingKey: string | null;
  /** Last failure message (callers surface it in their own toast). */
  error: string | null;
}

export function useStudyTogether(): UseStudyTogether {
  const router = useRouter();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const start = useCallback(
    async (scope: StudyRoomScope) => {
      if (inFlight.current) return null;
      inFlight.current = true;
      setPendingKey(studyRoomScopeKey(scope));
      setError(null);
      try {
        const { partyId } = await joinStudyRoom(scope);
        router.push(studyRoomHref(partyId));
        return null;
      } catch (err) {
        const message = err instanceof Error && err.message ? err.message : "Could not start studying together";
        setError(message);
        return message;
      } finally {
        inFlight.current = false;
        setPendingKey(null);
      }
    },
    [router],
  );

  return { start, pendingKey, error };
}
