"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import { useRouter } from "next/navigation";
import { ChatHeader, type ConversationDetail } from "./ChatHeader";
import {
  MessageItem,
  type ChatMessage,
  type PinnedMessageRecord,
  PINS_UPDATED_EVENT,
  readPinnedMessages,
  togglePinnedMessage,
  writePinnedMessages,
} from "./MessageItem";
import { ChatInputBar } from "./ChatInputBar";
import { ChatDetailsDrawer } from "./ChatDetailsDrawer";
import { ChatEmptyState } from "./ChatEmptyState";
import { AlertCircle, ArrowDown, ChevronDown, ChevronUp, Pin, X } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { MOTION_DURATION, MOTION_EASE, MOTION_SPRING } from "@/lib/motion";
import { fetchCachedJSON, invalidateClientCache } from "@/lib/client-data-cache";
import { apiFetch } from "@/lib/api-transport";
import { usePostgresChanges } from "@/app/hooks/usePostgresChanges";
import { lockPageScroll } from "@/lib/scroll-lock";

export interface ChatThreadPanelProps {
  conversationId: string;
  embedded?: boolean;
  onBack?: () => void;
  onToggleSidePanel?: () => void;
  onConversationRead?: (id: number) => void;
}

async function serverErrorMessage(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
  return typeof data?.error === "string" && data.error.trim() ? data.error : fallback;
}

export function ChatThreadPanel(props: ChatThreadPanelProps) {
  // Keying by conversationId cleanly resets state & scroll refs when switching threads.
  return <ChatThreadPanelInner key={props.conversationId} {...props} />;
}

function ChatThreadPanelInner({
  conversationId,
  embedded = false,
  onBack,
  onToggleSidePanel,
  onConversationRead,
}: ChatThreadPanelProps) {
  const { user, isLoading } = useAuth();
  const { openProfile } = useProfileModal();
  const router = useRouter();

  const [conversation, setConversation] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  // In-Chat Search
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Reply & Pinned Messages
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const pinScopeKey = `dm:${conversationId}`;
  const [pinnedMessages, setPinnedMessages] = useState<PinnedMessageRecord[]>(() =>
    readPinnedMessages(pinScopeKey)
  );
  const [pinsExpanded, setPinsExpanded] = useState(false);

  // Scroll-to-Bottom Pill State
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [unreadWhileScrolled, setUnreadWhileScrolled] = useState(0);
  const prevMsgCountRef = useRef(0);
  const reducedMotion = useReducedMotion() ?? false;
  const [initialMessageIds, setInitialMessageIds] = useState<Set<number>>(() => new Set());

  // Smart Scrolling Refs
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const hasInitialScrolledRef = useRef(false);
  const hasInitialLoadedRef = useRef(false);
  const justSentMessageRef = useRef(false);
  const lastServerIdRef = useRef(0);
  const readNotifiedRef = useRef(false);

  const onConversationReadRef = useRef(onConversationRead);
  const onBackRef = useRef(onBack);
  const routerRef = useRef(router);

  useEffect(() => {
    onConversationReadRef.current = onConversationRead;
    onBackRef.current = onBack;
    routerRef.current = router;
  });

  // Auto-dismiss error toast
  useEffect(() => {
    if (!errorToast) return;
    const t = setTimeout(() => setErrorToast(null), 4000);
    return () => clearTimeout(t);
  }, [errorToast]);

  // Sync pinned messages across components (ChatDetailsDrawer / ContextualSidePanel)
  useEffect(() => {
    const syncPins = () => setPinnedMessages(readPinnedMessages(pinScopeKey));
    syncPins();
    const handleCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ scopeKey?: string }>).detail;
      if (!detail?.scopeKey || detail.scopeKey === pinScopeKey) {
        syncPins();
      }
    };
    window.addEventListener(PINS_UPDATED_EVENT, handleCustom);
    window.addEventListener("storage", syncPins);
    return () => {
      window.removeEventListener(PINS_UPDATED_EVENT, handleCustom);
      window.removeEventListener("storage", syncPins);
    };
  }, [pinScopeKey]);

  const pinnedIdSet = useMemo(
    () => new Set(pinnedMessages.map((p) => String(p.id))),
    [pinnedMessages]
  );

  const handleTogglePin = useCallback(
    (msg: ChatMessage) => {
      const next = togglePinnedMessage(pinScopeKey, {
        id: String(msg.id),
        authorName: msg.sender.name || msg.sender.username,
        content: msg.content,
        createdAt: msg.createdAt,
      });
      setPinnedMessages(next);
    },
    [pinScopeKey]
  );

  const handleUnpinById = useCallback(
    (id: string) => {
      const next = pinnedMessages.filter((p) => String(p.id) !== String(id));
      writePinnedMessages(pinScopeKey, next);
      setPinnedMessages(next);
    },
    [pinScopeKey, pinnedMessages]
  );

  /** Merge server messages in, preserving pending optimistic bubbles. */
  const mergeServerMessages = useCallback((incoming: ChatMessage[]) => {
    if (!incoming || incoming.length === 0) return;
    setMessages((prev) => {
      const pendingOptimistic = prev.filter((m) => m.isOptimistic);
      const byId = new Map<number, ChatMessage>();
      for (const m of prev) {
        if (!m.isOptimistic) byId.set(m.id, m);
      }
      for (const m of incoming) {
        byId.set(m.id, m);
        if (m.id > lastServerIdRef.current) lastServerIdRef.current = m.id;
      }
      const sorted = Array.from(byId.values()).sort((a, b) => a.id - b.id);
      return [...sorted, ...pendingOptimistic];
    });
  }, []);

  // ─── Realtime push: new messages arrive via postgres_changes ──
  const conversationRef = useRef<ConversationDetail | null>(null);
  const fetchChatRef = useRef<(silent?: boolean, refresh?: boolean) => Promise<void>>(
    async () => {}
  );
  const mergeRef = useRef(mergeServerMessages);
  useEffect(() => {
    conversationRef.current = conversation;
    mergeRef.current = mergeServerMessages;
  });

  const { connected: pushConnected } = usePostgresChanges(
    [{ event: "INSERT", table: "Message", filter: `conversationId=eq.${conversationId}` }],
    (payload) => {
      const row = payload.new as {
        id?: number;
        content?: string;
        createdAt?: string;
        senderId?: number;
      } | null;
      if (!row || typeof row.id !== "number" || typeof row.senderId !== "number") return;
      const senderProfile = conversationRef.current?.participants?.find(
        (p) => p.id === row.senderId
      );
      const msg: ChatMessage = {
        id: row.id,
        content: row.content ?? "",
        createdAt: row.createdAt ?? new Date().toISOString(),
        senderId: row.senderId,
        sender: senderProfile
          ? {
              id: senderProfile.id,
              name: senderProfile.name,
              username: senderProfile.username,
              hunterRank: senderProfile.hunterRank,
              level: senderProfile.level,
              avatarUrl: senderProfile.avatarUrl,
              activeAvatar: senderProfile.activeAvatar,
            }
          : { id: row.senderId, name: null, username: "Unknown", hunterRank: "E" },
        isOptimistic: false,
      };
      mergeRef.current([msg]);
      // Unknown sender (e.g. a freshly added group member): refresh participants.
      if (!senderProfile) void fetchChatRef.current(true, true);
      const numericId = Number(conversationId);
      if (Number.isFinite(numericId)) {
        onConversationReadRef.current?.(numericId);
      }
    },
    { coalesceMs: 0 }
  );

  // Prevent outer body rubber-banding on standalone chat page (skipped when embedded in /social)
  useEffect(() => {
    if (embedded) return;
    return lockPageScroll();
  }, [embedded]);

  const notifyReadOnce = useCallback(() => {
    if (readNotifiedRef.current) return;
    const numericId = Number(conversationId);
    if (Number.isFinite(numericId)) {
      readNotifiedRef.current = true;
      onConversationReadRef.current?.(numericId);
    }
  }, [conversationId]);

  const userId = user?.id ?? null;

  // Full load: conversation detail + recent messages
  const fetchChat = useCallback(
    async (silent = false, refresh = false) => {
      if (!userId) return;
      try {
        const url = `/api/conversations/${conversationId}${refresh ? "?refresh=1" : ""}`;
        const apply = (
          data: {
            conversation: ConversationDetail;
            messages: ChatMessage[];
            hasMore?: boolean;
          } | null
        ) => {
          if (data && data.conversation) {
            setUnavailable(false);
            setConversation(data.conversation);
            if (typeof data.hasMore === "boolean") setHasMore(data.hasMore);
            if (!hasInitialLoadedRef.current) {
              hasInitialLoadedRef.current = true;
              setInitialMessageIds(new Set((data.messages || []).map((m) => m.id)));
            }
            mergeServerMessages(data.messages || []);
            notifyReadOnce();
          }
        };
        const data = await fetchCachedJSON<{
          conversation: ConversationDetail;
          messages: ChatMessage[];
          hasMore?: boolean;
        }>(url, {}, { ttlMs: 3000, staleMs: 45000, onUpdate: apply });
        if (data && data.conversation) {
          apply(data);
        } else if (!silent) {
          if (embedded) {
            setUnavailable(true);
          } else {
            routerRef.current.push("/social");
          }
        }
      } catch (err) {
        console.error("Failed to fetch chat", err);
      }
    },
    [userId, conversationId, mergeServerMessages, notifyReadOnce, embedded]
  );

  useEffect(() => {
    fetchChatRef.current = fetchChat;
  });

  // Load older message page via cursor (`?before=<oldestId>`)
  const handleLoadOlderMessages = async () => {
    if (isLoadingOlder || !hasMore) return;
    const oldestNonOptimistic = messages.find((m) => !m.isOptimistic && m.id > 0);
    if (!oldestNonOptimistic) return;
    setIsLoadingOlder(true);
    try {
      const res = await apiFetch(
        `/api/conversations/${conversationId}?before=${oldestNonOptimistic.id}`,
        { credentials: "include" }
      );
      if (res.ok) {
        const data = await res.json();
        setHasMore(Boolean(data.hasMore));
        const older: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
        if (older.length > 0) {
          setInitialMessageIds((prev) => {
            const next = new Set(prev);
            for (const m of older) next.add(m.id);
            return next;
          });
        }
        mergeServerMessages(older);
      }
    } catch (err) {
      console.error("Failed to load older messages", err);
    } finally {
      setIsLoadingOlder(false);
    }
  };

  const resetPollingBackoffRef = useRef<(() => void) | null>(null);

  // Lightweight incremental poll — only fetches messages newer than we have.
  const fetchNewMessages = useCallback(async (): Promise<boolean> => {
    if (!hasInitialLoadedRef.current) return false;
    if (
      typeof document !== "undefined" &&
      (document.hidden === true || document.visibilityState === "hidden")
    ) {
      return false;
    }
    try {
      const res = await apiFetch(
        `/api/conversations/${conversationId}/messages?after=${lastServerIdRef.current}`,
        { credentials: "include" }
      );
      if (res.ok) {
        const data = await res.json();
        const incoming: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
        if (incoming.length > 0) {
          mergeServerMessages(incoming);
          const numericId = Number(conversationId);
          if (Number.isFinite(numericId)) {
            onConversationReadRef.current?.(numericId);
          }
          return true;
        }
      }
    } catch (err) {
      console.error("Failed to poll messages", err);
    }
    return false;
  }, [conversationId, mergeServerMessages]);

  useEffect(() => {
    if (!user?.id) return;

    let cancelled = false;
    let lightTimer: ReturnType<typeof setTimeout> | null = null;
    let refreshTimer: ReturnType<typeof setInterval> | null = null;
    let backoffIndex = 0;
    const BACKOFF_STEPS_MS = [3000, 5000, 10000] as const;

    const isHidden = () =>
      typeof document !== "undefined" &&
      (document.hidden === true || document.visibilityState === "hidden");

    const stopTimers = () => {
      if (lightTimer !== null) {
        clearTimeout(lightTimer);
        lightTimer = null;
      }
      if (refreshTimer !== null) {
        clearInterval(refreshTimer);
        refreshTimer = null;
      }
    };

    const scheduleLightPoll = () => {
      if (cancelled || isHidden()) return;
      if (lightTimer !== null) {
        clearTimeout(lightTimer);
        lightTimer = null;
      }
      const delayMs = pushConnected
        ? 15_000
        : BACKOFF_STEPS_MS[Math.min(backoffIndex, BACKOFF_STEPS_MS.length - 1)];
      lightTimer = setTimeout(() => {
        lightTimer = null;
        if (cancelled || isHidden()) return;
        void fetchNewMessages().then((received) => {
          if (cancelled || isHidden()) return;
          if (!pushConnected) {
            backoffIndex = received
              ? 0
              : Math.min(backoffIndex + 1, BACKOFF_STEPS_MS.length - 1);
          }
          scheduleLightPoll();
        });
      }, delayMs);
    };

    const startTimers = () => {
      if (cancelled || isHidden()) return;
      scheduleLightPoll();
      if (refreshTimer === null) {
        refreshTimer = setInterval(() => {
          if (isHidden()) {
            stopTimers();
            return;
          }
          void fetchChat(true, true);
        }, pushConnected ? 60_000 : 30_000);
      }
    };

    resetPollingBackoffRef.current = () => {
      backoffIndex = 0;
      if (!cancelled && !isHidden()) {
        scheduleLightPoll();
      }
    };

    queueMicrotask(() => {
      if (cancelled) return;
      void fetchChat();
      if (!isHidden()) {
        startTimers();
      }
    });

    const handleVisibilityChange = () => {
      if (isHidden()) {
        stopTimers();
        return;
      }
      backoffIndex = 0;
      void fetchNewMessages();
      startTimers();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      cancelled = true;
      resetPollingBackoffRef.current = null;
      stopTimers();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [user?.id, conversationId, pushConnected, fetchChat, fetchNewMessages]);

  // Track if user is near bottom of scroll window (within 100px) & scrolled up (> 160px)
  const handleScroll = () => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    isNearBottomRef.current = distanceFromBottom <= 100;
    const scrolledFarUp = distanceFromBottom > 160;
    setIsScrolledUp(scrolledFarUp);
    if (!scrolledFarUp) {
      setUnreadWhileScrolled(0);
    }
  };

  const scrollToLatest = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    if (typeof el.scrollTo === "function") {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    setUnreadWhileScrolled(0);
    setIsScrolledUp(false);
  };

  // Smart Scroll Anchoring (container-only scroll so ancestor /social layout never shifts)
  useEffect(() => {
    if (messages.length === 0) return;
    const el = messagesContainerRef.current;
    if (!el) return;

    const scrollContainerToBottom = (behavior: ScrollBehavior) => {
      if (typeof el.scrollTo === "function") {
        el.scrollTo({ top: el.scrollHeight, behavior });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    };

    const delta = messages.length - prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;

    if (!hasInitialScrolledRef.current) {
      scrollContainerToBottom("auto");
      hasInitialScrolledRef.current = true;
    } else if (justSentMessageRef.current || isNearBottomRef.current) {
      scrollContainerToBottom("smooth");
      justSentMessageRef.current = false;
      setUnreadWhileScrolled(0);
    } else if (delta > 0) {
      setUnreadWhileScrolled((prev) => prev + delta);
    }
  }, [messages]);

  // Send Message with Optimistic Delivery
  const handleSendMessage = async (rawContent: string) => {
    if (!rawContent.trim() || isSending || !user) return;

    let content = rawContent.trim();
    if (replyingTo) {
      const replyAuthor = replyingTo.sender.name || replyingTo.sender.username;
      const snippet = replyingTo.content.replace(/\s+/g, " ").trim().slice(0, 80);
      content = `> **${replyAuthor}:** ${snippet}\n\n${content}`;
      setReplyingTo(null);
    }

    const tempId = -Date.now();
    const optimisticMsg: ChatMessage = {
      id: tempId,
      content,
      createdAt: new Date().toISOString(),
      senderId: user.id,
      sender: {
        id: user.id,
        name: user.name,
        username: user.username,
        hunterRank: user.hunterRank || "E",
        level: user.level,
        avatarUrl: user.avatarUrl,
        activeAvatar: user.activeAvatar,
      },
      isOptimistic: true,
    };

    justSentMessageRef.current = true;
    setMessages((prev) => [...prev, optimisticMsg]);
    setIsSending(true);

    try {
      const res = await apiFetch(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ content }),
      });

      if (!res.ok) {
        throw new Error("Failed to deliver message");
      }

      const realMsg = await res.json();
      if (realMsg.id > lastServerIdRef.current) lastServerIdRef.current = realMsg.id;
      setInitialMessageIds((prev) => {
        const next = new Set(prev);
        next.add(realMsg.id);
        return next;
      });
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      mergeServerMessages([realMsg]);
      resetPollingBackoffRef.current?.();
      invalidateClientCache(`/api/conversations/${conversationId}`);
      invalidateClientCache("/api/conversations");
    } catch (err: unknown) {
      console.error("Send message error:", err);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setErrorToast("Failed to send message. Please try again.");
    } finally {
      setIsSending(false);
    }
  };

  // Edit Message with Targeted Optimistic Rollback
  const handleEditMessage = useCallback(
    async (messageId: number, newContent: string) => {
      let previousContent: string | undefined;

      setMessages((prev) =>
        prev.map((m) => {
          if (m.id === messageId) {
            previousContent = m.content;
            return { ...m, content: newContent };
          }
          return m;
        })
      );

      try {
        const res = await apiFetch(`/api/conversations/${conversationId}/messages/${messageId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ content: newContent }),
        });

        if (!res.ok) {
          throw new Error("Failed to edit message");
        }

        const updatedMsg = await res.json();
        setMessages((prev) => prev.map((m) => (m.id === messageId ? updatedMsg : m)));
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
      } catch (err: unknown) {
        console.error("Edit message error:", err);
        if (previousContent !== undefined) {
          const restored = previousContent;
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, content: restored } : m))
          );
        }
        setErrorToast("Unable to edit message. Reverting changes.");
      }
    },
    [conversationId]
  );

  // Delete Message with Targeted Optimistic Rollback
  const handleDeleteMessage = useCallback(
    async (messageId: number) => {
      let deletedMessage: ChatMessage | undefined;

      setMessages((prev) => {
        deletedMessage = prev.find((m) => m.id === messageId);
        return prev.filter((m) => m.id !== messageId);
      });

      try {
        const res = await apiFetch(`/api/conversations/${conversationId}/messages/${messageId}`, {
          method: "DELETE",
        });

        if (!res.ok) {
          throw new Error("Failed to delete message");
        }
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
      } catch (err: unknown) {
        console.error("Delete message error:", err);
        if (deletedMessage) {
          const restored = deletedMessage;
          setMessages((prev) => {
            if (prev.some((m) => m.id === restored.id)) return prev;
            const pendingOptimistic = prev.filter((m) => m.isOptimistic);
            const serverMsgs = [...prev.filter((m) => !m.isOptimistic), restored].sort(
              (a, b) => a.id - b.id
            );
            return [...serverMsgs, ...pendingOptimistic];
          });
        }
        setErrorToast("Unable to delete message. Reverting.");
      }
    },
    [conversationId]
  );

  // Group Management Actions
  const handleAddMember = async (memberId: number) => {
    try {
      const res = await apiFetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ addMemberIds: [memberId] }),
      });
      if (res.ok) {
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
        void fetchChat(true);
      } else {
        setErrorToast(await serverErrorMessage(res, "Failed to add member to group."));
      }
    } catch {
      setErrorToast("Network error adding member.");
    }
  };

  const handleRemoveMember = async (memberId: number) => {
    try {
      const res = await apiFetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ removeMemberIds: [memberId] }),
      });
      if (res.ok) {
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
        void fetchChat(true);
      } else {
        setErrorToast(await serverErrorMessage(res, "Failed to remove member."));
      }
    } catch {
      setErrorToast("Network error removing member.");
    }
  };

  const handleUpdateGroupName = async (name: string) => {
    try {
      const res = await apiFetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
      });
      if (res.ok) {
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
        void fetchChat(true);
      } else {
        setErrorToast(await serverErrorMessage(res, "Failed to rename group."));
      }
    } catch {
      setErrorToast("Network error renaming group.");
    }
  };

  const handleUpdateGroupAvatar = async (avatarUrl: string | null) => {
    setConversation((prev) => (prev ? { ...prev, avatarUrl } : prev));
    try {
      const res = await apiFetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ avatarUrl }),
      });
      if (res.ok) {
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
        const data = await res.json().catch(() => ({}));
        if (data.conversation?.avatarUrl !== undefined) {
          setConversation((prev) =>
            prev ? { ...prev, avatarUrl: data.conversation.avatarUrl } : prev
          );
        }
        await fetchChat(true);
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorToast(errData.error || "Failed to update group image.");
        await fetchChat(true);
      }
    } catch {
      setErrorToast("Network error updating group image.");
      await fetchChat(true);
    }
  };

  const handleLeaveGroup = async () => {
    if (!user) return;
    try {
      const res = await apiFetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ removeMemberIds: [user.id] }),
      });
      if (res.ok) {
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
        if (embedded) {
          onBackRef.current?.();
        } else {
          router.push("/social");
        }
      } else {
        setErrorToast(await serverErrorMessage(res, "Failed to leave group."));
      }
    } catch {
      setErrorToast("Network error leaving group.");
    }
  };

  const filteredMessages = useMemo(() => {
    if (!searchQuery.trim()) return messages;
    const q = searchQuery.toLowerCase();
    return messages.filter((m) => m.content.toLowerCase().includes(q));
  }, [messages, searchQuery]);

  // Smoothly keep latest messages visible above the composer when mobile keyboard opens
  useEffect(() => {
    const onKeyboardChange = (e: Event) => {
      const detail = (e as CustomEvent<{ isOpen?: boolean }>).detail;
      if (!detail?.isOpen) return;
      const el = messagesContainerRef.current;
      if (!el || !isNearBottomRef.current) return;
      requestAnimationFrame(() => {
        el.scrollTo({
          top: el.scrollHeight,
          behavior: reducedMotion ? "auto" : "smooth",
        });
      });
    };
    window.addEventListener("sylf-keyboard-change", onKeyboardChange);
    return () => window.removeEventListener("sylf-keyboard-change", onKeyboardChange);
  }, [reducedMotion]);

  if (unavailable && embedded) {
    return (
      <div className="h-full min-h-0 flex flex-col items-center justify-center p-6 text-center gap-3">
        <p className="text-sm font-semibold text-[var(--aloft-ink,var(--text-primary))]">
          This conversation is unavailable.
        </p>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="px-3.5 py-2 rounded-xl bg-[var(--aloft-raised,var(--surface-2))] border border-[var(--aloft-line,var(--border-subtle))] text-xs font-semibold text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] cursor-pointer"
          >
            Back to People
          </button>
        )}
      </div>
    );
  }

  const shellClassName = embedded
    ? "w-full h-full min-h-0 flex-1 flex flex-col gap-0 md:gap-3 overflow-hidden relative"
    : "fixed top-[var(--vv-offset-top,0px)] inset-x-0 z-20 md:relative md:top-auto md:inset-auto md:z-auto flex flex-col w-full h-[var(--vvh,100dvh)] max-h-[var(--vvh,100dvh)] md:h-[calc(100dvh-2rem)] md:max-h-none max-w-7xl mx-auto p-0 md:px-6 md:py-4 gap-0 md:gap-3 overflow-hidden bg-background md:bg-transparent transition-[height,max-height,top] duration-200 ease-out md:transition-none";

  const shellStyle = embedded
    ? undefined
    : {
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      };

  const isThreadLoading = isLoading || !user || !conversation;

  const otherParticipant =
    conversation && user && !conversation.isGroup
      ? conversation.participants.find((p) => p.id !== user.id)
      : null;

  const displayName = conversation
    ? conversation.isGroup
      ? conversation.name || "Group Chat"
      : otherParticipant?.name || otherParticipant?.username || "Scholar"
    : "";

  return (
    <AnimatePresence mode="wait">
      {isThreadLoading ? (
        <motion.div
          key="chat-skeleton"
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf }}
          className={shellClassName}
          style={shellStyle}
          aria-busy="true"
          aria-label="Loading conversation"
        >
          {/* Header Shimmer Skeleton */}
          <div className="min-h-[52px] px-2.5 pb-2 pt-[max(0.375rem,env(safe-area-inset-top,0px))] md:px-4 md:py-3 rounded-none md:rounded-2xl border-0 border-b md:border border-[var(--aloft-line,var(--border-subtle))] bg-[var(--aloft-plane,var(--surface-1))] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 md:w-10 md:h-10 rounded-xl bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse shrink-0" />
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="w-32 h-4 rounded-md bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse" />
                <div className="w-20 h-2.5 rounded-md bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse" />
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse" />
              <div className="w-9 h-9 rounded-xl bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse" />
            </div>
          </div>

          {/* Main Viewport Shimmer Skeleton */}
          <div className="flex-1 flex flex-col min-h-0 rounded-none md:rounded-2xl bg-[var(--aloft-plane,var(--surface-1,var(--bg-panel)))] border-0 md:border border-[var(--aloft-line,var(--border-subtle))] overflow-hidden">
            <div className="flex-1 p-3 md:p-5 flex flex-col justify-end gap-3 overflow-hidden">
              {/* 1. Left incoming */}
              <div className="flex items-end gap-2">
                <div className="w-8 h-8 rounded-lg bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse shrink-0" />
                <div className="w-[58%] max-w-[260px] h-12 rounded-[18px] rounded-bl-sm bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse" />
              </div>
              {/* 2. Left incoming grouped */}
              <div className="flex items-end gap-2">
                <div className="w-8 h-8 shrink-0" />
                <div className="w-[42%] max-w-[190px] h-10 rounded-[18px] rounded-tl-[6px] rounded-bl-sm bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse" />
              </div>
              {/* 3. Right outgoing */}
              <div className="flex items-end justify-end">
                <div className="w-[52%] max-w-[240px] h-12 rounded-[18px] rounded-br-sm bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] sylf-shimmer animate-pulse" />
              </div>
              {/* 4. Left incoming */}
              <div className="flex items-end gap-2">
                <div className="w-8 h-8 rounded-lg bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse shrink-0" />
                <div className="w-[66%] max-w-[300px] h-16 rounded-[18px] rounded-bl-sm bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse" />
              </div>
              {/* 5. Right outgoing */}
              <div className="flex items-end justify-end">
                <div className="w-[38%] max-w-[180px] h-10 rounded-[18px] rounded-br-sm bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] sylf-shimmer animate-pulse" />
              </div>
            </div>

            {/* Bottom Pill Composer Shimmer Skeleton */}
            <div className="px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] md:p-3.5 border-t border-[var(--aloft-line,var(--border-subtle))] shrink-0">
              <div className="flex items-center gap-2 bg-[var(--aloft-sunken,var(--input-bg,var(--surface-2)))] border border-[var(--aloft-line,var(--border-subtle))] rounded-[24px] md:rounded-2xl p-1.5 sm:p-2">
                <div className="w-9 h-9 rounded-full md:rounded-xl bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse shrink-0" />
                <div className="flex-1 h-5 rounded-md bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse" />
                <div className="w-9 h-9 rounded-full md:rounded-xl bg-[var(--aloft-raised,var(--surface-2))] sylf-shimmer animate-pulse shrink-0" />
                <div className="w-16 h-9 rounded-full md:rounded-xl bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] sylf-shimmer animate-pulse shrink-0" />
              </div>
            </div>
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="chat-loaded"
          initial={reducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf }}
          className={shellClassName}
          style={shellStyle}
        >
      {/* Floating Error Toast */}
      {errorToast && (
        <div
          role="alert"
          className="fixed left-3 right-3 top-[max(0.75rem,env(safe-area-inset-top,0px))] z-50 mx-auto flex max-w-sm items-center gap-2 rounded-[var(--aloft-radius-md,12px)] border border-[var(--aloft-critical,var(--status-red))] bg-[var(--aloft-float,var(--surface-1))] p-3 text-sm text-[var(--aloft-ink,var(--text-primary))] shadow-[var(--aloft-shadow-float,0_8px_24px_rgb(0_0_0/0.2))] md:left-auto md:right-4 md:top-4"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-[var(--aloft-critical,var(--status-red))]" />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{errorToast}</span>
          <button
            type="button"
            onClick={() => setErrorToast(null)}
            aria-label="Dismiss"
            className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--aloft-ink-faint,var(--text-muted))]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ─── Interactive Chat Header ───────────────────────────── */}
      <ChatHeader
        conversation={conversation}
        currentUserId={user.id}
        onOpenDetails={() => setShowDetails(true)}
        onOpenProfile={openProfile}
        isSearchOpen={isSearchOpen}
        onToggleSearch={() => {
          setIsSearchOpen((prev) => !prev);
          if (isSearchOpen) setSearchQuery("");
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onBack={onBack}
        embedded={embedded}
        onToggleSidePanel={onToggleSidePanel}
      />

      {/* ─── Main Chat Viewport ────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-h-0 rounded-none md:rounded-2xl bg-[var(--aloft-plane,var(--surface-1,var(--bg-panel)))] border-0 md:border border-[var(--aloft-line,var(--border-subtle))] shadow-none md:shadow-xl overflow-hidden relative">
        {/* Pinned Messages Banner */}
        {pinnedMessages.length > 0 && (
          <div data-simple-hide className="border-b border-[var(--aloft-line,var(--border-subtle))] bg-[var(--aloft-raised,var(--surface-2))] shrink-0">
            <button
              type="button"
              onClick={() => setPinsExpanded((prev) => !prev)}
              className="w-full px-3.5 py-1.5 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--aloft-ink-soft,var(--text-secondary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Pin className="w-3.5 h-3.5 text-[color:var(--aloft-accent-ink,var(--accent-text-light,var(--accent-primary)))]" />
                <span>{pinnedMessages.length} pinned</span>
              </span>
              {pinsExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <AnimatePresence initial={false}>
              {pinsExpanded && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, height: 0, y: -4 }}
                  animate={{ opacity: 1, height: "auto", y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, height: 0, y: -4 }}
                  transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.sylf }}
                  style={{ overflow: "hidden" }}
                  className="px-3.5 pb-2.5 flex flex-col gap-1.5 max-h-40 overflow-y-auto"
                >
                  {pinnedMessages.map((pin) => (
                    <div
                      key={pin.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--aloft-plane,var(--surface-1))] border border-[var(--aloft-line,var(--border-subtle))] text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-bold text-[var(--aloft-ink,var(--text-primary))] mr-1.5">
                          {pin.authorName}:
                        </span>
                        <span className="text-[var(--aloft-ink-soft,var(--text-secondary))] truncate">
                          {pin.content}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUnpinById(String(pin.id))}
                        aria-label="Unpin message"
                        className="p-1 rounded text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] cursor-pointer shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
        {/* Message Stream Container */}
        <div
          ref={messagesContainerRef}
          onScroll={handleScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar px-2 py-2.5 md:p-5 space-y-0.5 [overflow-wrap:anywhere]"
          style={{ overscrollBehavior: "contain", WebkitOverflowScrolling: "touch" }}
        >
          {hasMore && !searchQuery && (
            <div className="flex justify-center py-2">
              <button
                type="button"
                onClick={handleLoadOlderMessages}
                disabled={isLoadingOlder}
                className="px-3.5 py-2 min-h-11 md:min-h-0 rounded-full text-[11px] font-bold font-['Rajdhani'] uppercase tracking-wider text-[var(--aloft-ink-soft,var(--text-secondary))] hover:text-[var(--aloft-ink,var(--text-primary))] bg-[var(--aloft-raised,var(--surface-2))] hover:bg-[var(--aloft-hover,var(--sub-surface))] border border-[var(--aloft-line,var(--border-subtle))] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isLoadingOlder ? "Loading older messages..." : "Load older messages"}
              </button>
            </div>
          )}
          {filteredMessages.length === 0 ? (
            searchQuery ? (
              <div className="h-full flex items-center justify-center text-center p-8">
                <p className="text-xs font-['Rajdhani'] text-[var(--aloft-ink-faint,var(--text-muted))]">
                  No messages matched &ldquo;{searchQuery}&rdquo;.
                </p>
              </div>
            ) : (
              <ChatEmptyState
                isGroup={conversation.isGroup}
                displayName={displayName}
                onSelectPrompt={handleSendMessage}
              />
            )
          ) : (
            filteredMessages.map((msg, idx) => {
              const isMe = msg.senderId === user.id;
              const prevMsg = idx > 0 ? filteredMessages[idx - 1] : null;
              const nextMsg = idx < filteredMessages.length - 1 ? filteredMessages[idx + 1] : null;

              const prevDate = prevMsg ? new Date(prevMsg.createdAt).toDateString() : null;
              const currentDate = new Date(msg.createdAt).toDateString();
              const isNewDay = prevDate !== currentDate;

              const isSameSenderAsPrev = !isNewDay && prevMsg?.senderId === msg.senderId;
              const timeDiffPrev = prevMsg
                ? Math.abs(new Date(msg.createdAt).getTime() - new Date(prevMsg.createdAt).getTime())
                : Infinity;
              const isFirstInCluster = !isSameSenderAsPrev || timeDiffPrev > 5 * 60 * 1000;

              const nextDate = nextMsg ? new Date(nextMsg.createdAt).toDateString() : null;
              const isSameDayAsNext = currentDate === nextDate;
              const isSameSenderAsNext = isSameDayAsNext && nextMsg?.senderId === msg.senderId;
              const timeDiffNext = nextMsg
                ? Math.abs(new Date(nextMsg.createdAt).getTime() - new Date(msg.createdAt).getTime())
                : Infinity;
              const isLastInCluster = !isSameSenderAsNext || timeDiffNext > 5 * 60 * 1000;

              const getDateSeparatorText = (dateStr: string) => {
                try {
                  const date = new Date(dateStr);
                  const now = new Date();
                  const isToday =
                    date.getDate() === now.getDate() &&
                    date.getMonth() === now.getMonth() &&
                    date.getFullYear() === now.getFullYear();

                  const yesterday = new Date(now);
                  yesterday.setDate(now.getDate() - 1);
                  const isYesterday =
                    date.getDate() === yesterday.getDate() &&
                    date.getMonth() === yesterday.getMonth() &&
                    date.getFullYear() === yesterday.getFullYear();

                  if (isToday) return "Today";
                  if (isYesterday) return "Yesterday";

                  return date.toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
                  });
                } catch {
                  return "";
                }
              };

              return (
                <div key={msg.id} className="w-full flex flex-col">
                  {isNewDay && (
                    <div className="flex items-center justify-center my-3.5 select-none">
                      <div className="h-[1px] bg-[var(--aloft-line,var(--border-subtle))] flex-1 max-w-[60px] sm:max-w-[100px]" />
                      <span className="mx-2.5 px-3 py-1 rounded-full text-[10px] sm:text-[11px] font-bold font-['Rajdhani'] uppercase tracking-widest text-[var(--aloft-ink-faint,var(--text-muted))] bg-[var(--aloft-raised,var(--surface-2))] border border-[var(--aloft-line,var(--border-subtle))] backdrop-blur-md shadow-sm">
                        {getDateSeparatorText(msg.createdAt)}
                      </span>
                      <div className="h-[1px] bg-[var(--aloft-line,var(--border-subtle))] flex-1 max-w-[60px] sm:max-w-[100px]" />
                    </div>
                  )}

                  <MessageItem
                    message={msg}
                    isMe={isMe}
                    showHeader={isFirstInCluster}
                    isFirstInCluster={isFirstInCluster}
                    isLastInCluster={isLastInCluster}
                    isGroup={conversation.isGroup}
                    isPinned={pinnedIdSet.has(String(msg.id))}
                    animateEntrance={!initialMessageIds.has(msg.id)}
                    onEdit={handleEditMessage}
                    onDelete={handleDeleteMessage}
                    onOpenProfile={openProfile}
                    onReply={setReplyingTo}
                    onTogglePin={handleTogglePin}
                  />
                </div>
              );
            })
          )}
        </div>

        {/* ─── Floating Jump-to-Latest Pill ─────────────────────── */}
        <AnimatePresence>
          {isScrolledUp && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
              transition={MOTION_SPRING.popover}
              className="relative h-0 flex justify-center z-20"
            >
              <button
                type="button"
                onClick={scrollToLatest}
                className="absolute bottom-3 inline-flex items-center gap-1.5 px-4 py-2.5 min-h-11 rounded-full bg-[var(--aloft-float,var(--surface-raised,var(--surface-1)))] border border-[var(--aloft-line-strong,var(--border-subtle))] text-[var(--aloft-ink,var(--text-primary))] text-xs font-semibold shadow-xl cursor-pointer hover:bg-[var(--aloft-hover,var(--sub-surface))] transition-colors"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                <span>Jump to latest</span>
                {unreadWhileScrolled > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--aloft-accent,var(--accent-primary))] text-[var(--aloft-accent-on,var(--accent-foreground))] text-[10px] font-bold">
                    {unreadWhileScrolled}
                  </span>
                )}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ─── Modern Input Bar & Emoji Picker ───────────────────── */}
        <ChatInputBar
          onSendMessage={handleSendMessage}
          isSending={isSending}
          placeholder={
            conversation.isGroup
              ? `Type a message in ${displayName}...`
              : `Type a message to @${otherParticipant?.username || displayName}...`
          }
          replyingTo={
            replyingTo
              ? {
                  id: replyingTo.id,
                  senderName: replyingTo.sender.name || replyingTo.sender.username,
                  preview: replyingTo.content.replace(/\s+/g, " ").trim(),
                }
              : null
          }
          onCancelReply={() => setReplyingTo(null)}
        />
      </div>

      {/* ─── Details Drawer ────────────────────────────────────── */}
      <ChatDetailsDrawer
        conversation={conversation}
        currentUserId={user.id}
        isOpen={showDetails}
        onClose={() => setShowDetails(false)}
        onAddMember={handleAddMember}
        onRemoveMember={handleRemoveMember}
        onLeaveGroup={handleLeaveGroup}
        onUpdateGroupName={handleUpdateGroupName}
        onUpdateGroupAvatar={handleUpdateGroupAvatar}
      />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
