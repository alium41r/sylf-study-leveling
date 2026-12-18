"use client";

import { useCallback, useState } from "react";
import { apiFetch, fetchWithTimeout } from "@/lib/api-transport";
import { invalidateClientCache } from "@/lib/client-data-cache";
import { useStudyTogether } from "@/app/hooks/useStudyTogether";

/**
 * "Study together" from a friend row: find-or-create the DM quietly (no
 * navigation to the thread), then start the DM study room.
 */
export function useStudyWithFriend() {
  const { start } = useStudyTogether();
  const [pendingFriendId, setPendingFriendId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const studyWith = useCallback(
    async (friendId: number) => {
      if (pendingFriendId !== null) return;
      setPendingFriendId(friendId);
      setError(null);
      try {
        const res = await fetchWithTimeout(apiFetch as typeof fetch, "/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participantIds: [friendId] }),
        });
        const data = (await res.json().catch(() => null)) as { id?: number; error?: string } | null;
        if (!res.ok || typeof data?.id !== "number") {
          throw new Error(data?.error || "Could not open a chat with that friend");
        }
        invalidateClientCache("/api/conversations");
        await start({ kind: "dm", conversationId: data.id });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not start studying together");
      } finally {
        setPendingFriendId(null);
      }
    },
    [pendingFriendId, start]
  );

  return { studyWith, pendingFriendId, error, clearError: () => setError(null) };
}
