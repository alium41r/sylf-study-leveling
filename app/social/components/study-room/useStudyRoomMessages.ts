"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePostgresChanges } from "@/app/hooks/usePostgresChanges";
import type { FocusPartyMemberView } from "@/lib/focus-party-types";
import { fetchRoomMessages, sendRoomMessage } from "@/lib/study-rooms/client";
import { advanceCursor, maxRealId, mergeRoomMessages } from "./roomMessageMerge";
import {
  MAX_ROOM_MESSAGE_LENGTH,
  type StudyRoomMessageSender,
  type StudyRoomMessageView,
} from "@/lib/study-rooms/contracts";

export interface StudyRoomChatUser {
  id: number;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface UseStudyRoomMessagesResult {
  messages: StudyRoomMessageView[];
  send: (content: string) => Promise<boolean>;
  sending: boolean;
  error: string | null;
  /** Messages from other people newer than the last markSeen(). */
  unreadCount: number;
  markSeen: () => void;
}

const POLL_DISCONNECTED_MS = 5_000;
const POLL_CONNECTED_MS = 30_000;
const FULL_REFETCH_MS = 30_000;

function isHidden(): boolean {
  return typeof document !== "undefined" && (document.hidden === true || document.visibilityState === "hidden");
}

export function useStudyRoomMessages(
  partyId: number,
  currentUser: StudyRoomChatUser,
  members: readonly FocusPartyMemberView[],
  options: { enabled?: boolean } = {},
): UseStudyRoomMessagesResult {
  const enabled = options.enabled !== false;
  const [messages, setMessages] = useState<StudyRoomMessageView[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seenId, setSeenId] = useState(0);

  // Polling cursor: advanced ONLY from fetched pages so `?after=` never skips
  // messages that realtime/send delivered out of order.
  const cursorRef = useRef(0);
  const maxSeenRef = useRef(0);
  const tempIdRef = useRef(0);
  const genRef = useRef(0);
  const membersRef = useRef(members);
  const userRef = useRef(currentUser);
  const loadedRef = useRef(false);
  useEffect(() => {
    membersRef.current = members;
    userRef.current = currentUser;
  });

  /** Merge-only: never moves the polling cursor. */
  const merge = useCallback((incoming: StudyRoomMessageView[]) => {
    if (incoming.length === 0) return;
    maxSeenRef.current = Math.max(maxSeenRef.current, maxRealId(incoming));
    setMessages((prev) => mergeRoomMessages(prev, incoming));
  }, []);

  const fetchNew = useCallback(async (): Promise<void> => {
    if (!loadedRef.current) return;
    const gen = genRef.current;
    try {
      const { messages: fresh } = await fetchRoomMessages(partyId, cursorRef.current || undefined);
      if (gen !== genRef.current) return;
      cursorRef.current = advanceCursor(cursorRef.current, fresh);
      merge(fresh);
    } catch {
      // Polling is best effort; the next tick retries.
    }
  }, [partyId, merge]);

  /** Safety net: refetch the latest page and merge (never replace). */
  const refetchAll = useCallback(async (): Promise<void> => {
    if (!loadedRef.current) return;
    const gen = genRef.current;
    try {
      const { messages: latest } = await fetchRoomMessages(partyId);
      if (gen !== genRef.current) return;
      merge(latest);
    } catch {
      // Best effort.
    }
  }, [partyId, merge]);

  // Initial load, reset when the room changes.
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    genRef.current += 1;
    const gen = genRef.current;
    loadedRef.current = false;
    cursorRef.current = 0;
    maxSeenRef.current = 0;
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      setMessages([]);
      setSeenId(0);
      setError(null);
    });
    fetchRoomMessages(partyId, undefined, { signal: controller.signal })
      .then(({ messages: initial }) => {
        if (controller.signal.aborted || gen !== genRef.current) return;
        loadedRef.current = true;
        const maxId = maxRealId(initial);
        cursorRef.current = advanceCursor(0, initial);
        maxSeenRef.current = Math.max(maxSeenRef.current, maxId);
        setSeenId(maxId);
        setMessages((prev) => mergeRoomMessages(prev, initial));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        loadedRef.current = true;
        setError("Couldn't load chat");
      });
    return () => controller.abort();
  }, [partyId, enabled]);

  const { connected: pushConnected } = usePostgresChanges(
    enabled ? [{ event: "INSERT", table: "FocusPartyMessage", filter: `partyId=eq.${partyId}` }] : [],
    (payload) => {
      const row = payload.new as {
        id?: number;
        senderId?: number;
        content?: string;
        createdAt?: string;
      } | null;
      if (!row || typeof row.id !== "number" || typeof row.senderId !== "number") return;
      const senderId = row.senderId;
      let sender: StudyRoomMessageSender | null = null;
      if (senderId === userRef.current.id) {
        sender = userRef.current;
      } else {
        const member = membersRef.current.find((m) => m.userId === senderId);
        if (member) {
          sender = { id: member.userId, username: member.username, name: member.name, avatarUrl: member.avatarUrl };
        }
      }
      // Unknown sender (e.g. just joined): refetch instead of showing "Unknown".
      if (!sender) {
        void fetchNew();
        return;
      }
      merge([
        {
          id: row.id,
          partyId,
          senderId,
          content: row.content ?? "",
          createdAt: row.createdAt ?? new Date().toISOString(),
          sender,
        },
      ]);
    },
    { coalesceMs: 0 },
  );

  // Polling fallback: fast when push is down, slow safety net when up; paused when hidden.
  useEffect(() => {
    if (!enabled) return;
    const delay = pushConnected ? POLL_CONNECTED_MS : POLL_DISCONNECTED_MS;
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      if (timer !== null || isHidden()) return;
      timer = setInterval(() => {
        if (isHidden()) stop();
        else void fetchNew();
      }, delay);
    };
    const onVisibility = () => {
      if (isHidden()) {
        stop();
      } else {
        void fetchNew();
        start();
      }
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, pushConnected, fetchNew]);

  // Slow full refetch while visible; merges, so it can only add what was missed.
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      if (!isHidden()) void refetchAll();
    }, FULL_REFETCH_MS);
    return () => clearInterval(timer);
  }, [enabled, refetchAll]);

  const send = useCallback(
    async (raw: string): Promise<boolean> => {
      const content = raw.trim().slice(0, MAX_ROOM_MESSAGE_LENGTH);
      if (!content) return false;
      const user = userRef.current;
      const gen = genRef.current;
      const tempId = -(tempIdRef.current += 1);
      const optimistic: StudyRoomMessageView = {
        id: tempId,
        partyId,
        senderId: user.id,
        content,
        createdAt: new Date().toISOString(),
        sender: { id: user.id, username: user.username, name: user.name, avatarUrl: user.avatarUrl },
      };
      setError(null);
      setSending(true);
      setMessages((prev) => mergeRoomMessages(prev, [optimistic]));
      try {
        const { message } = await sendRoomMessage(partyId, content);
        if (gen !== genRef.current) return true;
        maxSeenRef.current = Math.max(maxSeenRef.current, message.id);
        // Drop only this send's own temp row; do not touch other pending rows.
        setMessages((prev) =>
          mergeRoomMessages(
            prev.filter((m) => m.id !== tempId),
            [message],
            { reconcileOptimistic: false },
          ),
        );
        setSeenId((prev) => Math.max(prev, message.id));
        return true;
      } catch (err) {
        if (gen !== genRef.current) return false;
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setError(err instanceof Error ? err.message : "Message not sent");
        return false;
      } finally {
        setSending(false);
      }
    },
    [partyId],
  );

  const markSeen = useCallback(() => {
    setSeenId((prev) => Math.max(prev, maxSeenRef.current));
  }, []);

  const unreadCount = useMemo(
    () => messages.filter((m) => m.id > seenId && m.senderId !== currentUser.id).length,
    [messages, seenId, currentUser.id],
  );

  return { messages, send, sending, error, unreadCount, markSeen };
}
