"use client";

import { useState, useEffect, useRef, use, useMemo, useCallback } from "react";
import { useAuth } from "../../../components/AuthProvider";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import { useRouter } from "next/navigation";
import { ChatHeader, ConversationDetail } from "../../components/ChatHeader";
import { MessageItem, ChatMessage } from "../../components/MessageItem";
import { ChatInputBar } from "../../components/ChatInputBar";
import { ChatDetailsDrawer } from "../../components/ChatDetailsDrawer";
import { ChatEmptyState } from "../../components/ChatEmptyState";
import { AlertCircle, X } from "lucide-react";
import { fetchCachedJSON, invalidateClientCache } from "@/lib/client-data-cache";
import { usePostgresChanges } from "@/app/hooks/usePostgresChanges";
import { lockPageScroll } from "@/lib/scroll-lock";

export default function ModernChatPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { user, isLoading } = useAuth();
  const { openProfile } = useProfileModal();
  const router = useRouter();
  const { conversationId } = use(params);

  const [conversation, setConversation] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [errorToast, setErrorToast] = useState(null as string | null);

  // In-Chat Search
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Smart Scrolling Refs
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const hasInitialScrolledRef = useRef(false);
  const hasInitialLoadedRef = useRef(false);
  const justSentMessageRef = useRef(false);
  const lastServerIdRef = useRef(0);

  // Auto-dismiss error toast
  useEffect(() => {
    if (errorToast) {
      const t = setTimeout(() => setErrorToast(null), 4000);
      return () => clearTimeout(t);
    }
  }, [errorToast]);

  /** Merge server messages in, preserving pending optimistic bubbles. */
  const mergeServerMessages = (incoming: ChatMessage[]) => {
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
  };

  // ─── Realtime push: new messages arrive via postgres_changes ──
  // Instead of the 1s incremental poll. Falls back to polling when
  // Realtime isn't configured or the subscription drops.
  const conversationRef = useRef<ConversationDetail | null>(null);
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
      // mergeServerMessages dedupes by id, so a message that also arrives
      // via the send-response or a poll is only rendered once.
      mergeRef.current([msg]);
    },
    { coalesceMs: 0 }
  );

  // Prevent outer body rubber-banding / double scrolling on mobile devices while in chat
  useEffect(() => {
    return lockPageScroll();
  }, []);

  // Full load: conversation detail + recent messages
  // (stale-while-revalidate cache → returning to a chat paints instantly)
  const fetchChat = async (silent = false, refresh = false) => {
    if (!user) return;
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
          setConversation(data.conversation);
          if (typeof data.hasMore === "boolean") setHasMore(data.hasMore);
          hasInitialLoadedRef.current = true;
          // Ingest server messages (merge so newer messages from Realtime/send are preserved)
          mergeServerMessages(data.messages || []);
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
        router.push("/social");
      }
    } catch (err) {
      console.error("Failed to fetch chat", err);
    }
  };

  // Load older message page via cursor (`?before=<oldestId>`)
  const handleLoadOlderMessages = async () => {
    if (isLoadingOlder || !hasMore) return;
    const oldestNonOptimistic = messages.find((m) => !m.isOptimistic && m.id > 0);
    if (!oldestNonOptimistic) return;
    setIsLoadingOlder(true);
    try {
      const res = await fetch(
        `/api/conversations/${conversationId}?before=${oldestNonOptimistic.id}`,
        { credentials: "include" }
      );
      if (res.ok) {
        const data = await res.json();
        setHasMore(Boolean(data.hasMore));
        mergeServerMessages(data.messages || []);
      }
    } catch (err) {
      console.error("Failed to load older messages", err);
    } finally {
      setIsLoadingOlder(false);
    }
  };

  const resetPollingBackoffRef = useRef<(() => void) | null>(null);

  // Lightweight incremental poll — only fetches messages newer than we have.
  // Works even when the conversation started empty (after=0) once initial load finishes.
  // Returns true if any new messages were received.
  const fetchNewMessages = async (): Promise<boolean> => {
    if (!hasInitialLoadedRef.current) return false;
    if (
      typeof document !== "undefined" &&
      (document.hidden === true || document.visibilityState === "hidden")
    ) {
      return false;
    }
    try {
      const res = await fetch(
        `/api/conversations/${conversationId}/messages?after=${lastServerIdRef.current}`
      );
      if (res.ok) {
        const data = await res.json();
        const incoming: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
        if (incoming.length > 0) {
          mergeServerMessages(incoming);
          return true;
        }
      }
    } catch (err) {
      console.error("Failed to poll messages", err);
    }
    return false;
  };

  useEffect(() => {
    lastServerIdRef.current = 0;
    hasInitialScrolledRef.current = false;
    hasInitialLoadedRef.current = false;
  }, [conversationId]);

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

    void fetchChat();
    if (!isHidden()) {
      startTimers();
    }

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
  }, [user?.id, conversationId, pushConnected]);

  // Track if user is near bottom of scroll window (within 100px)
  const handleScroll = () => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    isNearBottomRef.current = distanceFromBottom <= 100;
  };

  // Smart Scroll Anchoring
  useEffect(() => {
    if (messages.length === 0) return;

    if (!hasInitialScrolledRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
      hasInitialScrolledRef.current = true;
    } else if (justSentMessageRef.current || isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      justSentMessageRef.current = false;
    }
  }, [messages]);

  // Send Message with Optimistic Delivery
  const handleSendMessage = async (content: string) => {
    if (!content.trim() || isSending || !user) return;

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
      const res = await fetch(`/api/conversations/${conversationId}/messages`, {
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
      // Replace the optimistic bubble with the real message. Merge instead of
      // a direct swap so a Realtime push of the same row (arriving in either
      // order) can never render the message twice.
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      mergeServerMessages([realMsg]);
      resetPollingBackoffRef.current?.();
      invalidateClientCache(`/api/conversations/${conversationId}`);
      invalidateClientCache("/api/conversations");
    } catch (err: unknown) {
      console.error("Send message error:", err);
      // Rollback optimistic message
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

      // Optimistically update only the target message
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
        const res = await fetch(`/api/conversations/${conversationId}/messages/${messageId}`, {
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

      // Optimistically remove only the target message
      setMessages((prev) => {
        deletedMessage = prev.find((m) => m.id === messageId);
        return prev.filter((m) => m.id !== messageId);
      });

      try {
        const res = await fetch(`/api/conversations/${conversationId}/messages/${messageId}`, {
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
      const res = await fetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ addMemberIds: [memberId] }),
      });
      if (res.ok) {
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
        fetchChat(true);
      } else {
        setErrorToast("Failed to add member to group.");
      }
    } catch (err) {
      setErrorToast("Network error adding member.");
    }
  };

  const handleRemoveMember = async (memberId: number) => {
    try {
      const res = await fetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ removeMemberIds: [memberId] }),
      });
      if (res.ok) {
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
        fetchChat(true);
      } else {
        setErrorToast("Failed to remove member.");
      }
    } catch (err) {
      setErrorToast("Network error removing member.");
    }
  };

  const handleUpdateGroupName = async (name: string) => {
    try {
      const res = await fetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
      });
      if (res.ok) {
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
        fetchChat(true);
      } else {
        setErrorToast("Failed to rename group.");
      }
    } catch (err) {
      setErrorToast("Network error renaming group.");
    }
  };

  const handleUpdateGroupAvatar = async (avatarUrl: string | null) => {
    // Optimistically update conversation state
    setConversation((prev) => (prev ? { ...prev, avatarUrl } : prev));
    try {
      const res = await fetch(`/api/conversations/${conversationId}`, {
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
          setConversation((prev) => (prev ? { ...prev, avatarUrl: data.conversation.avatarUrl } : prev));
        }
        await fetchChat(true);
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorToast(errData.error || "Failed to update group image.");
        await fetchChat(true); // Rollback to actual server state
      }
    } catch (err) {
      setErrorToast("Network error updating group image.");
      await fetchChat(true);
    }
  };

  const handleLeaveGroup = async () => {
    if (!user) return;
    try {
      const res = await fetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ removeMemberIds: [user.id] }),
      });
      if (res.ok) {
        invalidateClientCache(`/api/conversations/${conversationId}`);
        invalidateClientCache("/api/conversations");
        router.push("/social");
      } else {
        setErrorToast("Failed to leave group.");
      }
    } catch (err) {
      setErrorToast("Network error leaving group.");
    }
  };

  const filteredMessages = useMemo(() => {
    if (!searchQuery.trim()) return messages;
    const q = searchQuery.toLowerCase();
    return messages.filter((m) => m.content.toLowerCase().includes(q));
  }, [messages, searchQuery]);

  if (isLoading || !user || !conversation) {
    return (
      <div className="fixed inset-0 z-20 md:relative md:inset-auto md:z-auto flex items-center justify-center h-full min-h-[70vh] bg-background md:bg-transparent">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-white/20 border-t-accent-primary rounded-full animate-spin" />
          <p className="text-xs font-['Rajdhani'] uppercase tracking-widest text-text-muted">
            Initializing Encrypted Frequency...
          </p>
        </div>
      </div>
    );
  }

  const otherParticipant = !conversation.isGroup
    ? conversation.participants.find((p) => p.id !== user.id)
    : null;

  const displayName = conversation.isGroup
    ? conversation.name || "Group Chat"
    : otherParticipant?.name || otherParticipant?.username || "Scholar";

  return (
    <div
      className="fixed inset-0 z-20 md:relative md:inset-auto md:z-auto flex flex-col w-full h-[100dvh] md:h-[calc(100dvh-2rem)] max-w-7xl mx-auto p-2 sm:px-6 sm:py-4 gap-2 sm:gap-3 overflow-hidden bg-background md:bg-transparent"
      style={{
        paddingTop: "max(0.5rem, env(safe-area-inset-top, 0px))",
        paddingBottom: "max(0.5rem, env(safe-area-inset-bottom, 0px))",
        paddingLeft: "max(0.5rem, env(safe-area-inset-left, 0px))",
        paddingRight: "max(0.5rem, env(safe-area-inset-right, 0px))",
      }}
    >
      {/* Floating Error Toast */}
      {errorToast && (
        <div className="fixed top-4 right-4 z-50 p-3.5 rounded-xl bg-rose-950/90 border border-rose-500/50 text-rose-200 text-xs font-['Rajdhani'] flex items-center gap-2 shadow-2xl backdrop-blur-md animate-fade-in-down">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorToast}</span>
          <button
            type="button"
            onClick={() => setErrorToast(null)}
            className="p-1 hover:text-white ml-2 text-rose-400"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ─── Interactive Chat Header ───────────────────────────── */}
      <ChatHeader
        conversation={conversation}
        currentUserId={user.id}
        onOpenDetails={() => setShowDetails(true)}
        isSearchOpen={isSearchOpen}
        onToggleSearch={() => {
          setIsSearchOpen((prev) => !prev);
          if (isSearchOpen) setSearchQuery("");
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />

      {/* ─── Main Chat Viewport ────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-h-0 rounded-2xl bg-bg-panel/75 border border-border-subtle shadow-2xl backdrop-blur-2xl overflow-hidden relative">
        {/* Message Stream Container */}
        <div
          ref={messagesContainerRef}
          onScroll={handleScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar p-3 sm:p-5 space-y-0.5"
          style={{ overscrollBehavior: "contain", WebkitOverflowScrolling: "touch" }}
        >
          {hasMore && !searchQuery && (
            <div className="flex justify-center py-2">
              <button
                type="button"
                onClick={handleLoadOlderMessages}
                disabled={isLoadingOlder}
                className="px-3.5 py-1.5 rounded-full text-[11px] font-bold font-['Rajdhani'] uppercase tracking-wider text-text-secondary hover:text-text-primary bg-bg-abyss/80 hover:bg-bg-abyss border border-border-subtle transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isLoadingOlder ? "Loading older messages..." : "Load older messages"}
              </button>
            </div>
          )}
          {filteredMessages.length === 0 ? (
            searchQuery ? (
              <div className="h-full flex items-center justify-center text-center p-8">
                <p className="text-xs font-['Rajdhani'] text-text-muted">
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

              // Check date boundaries for day separator
              const prevDate = prevMsg ? new Date(prevMsg.createdAt).toDateString() : null;
              const currentDate = new Date(msg.createdAt).toDateString();
              const isNewDay = prevDate !== currentDate;

              // Cluster calculation: within 5 mins from same sender on same calendar day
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
                      <div className="h-[1px] bg-border-subtle flex-1 max-w-[60px] sm:max-w-[100px]" />
                      <span className="mx-2.5 px-3 py-1 rounded-full text-[10px] sm:text-[11px] font-bold font-['Rajdhani'] uppercase tracking-widest text-text-muted bg-bg-abyss/90 border border-border-subtle backdrop-blur-md shadow-sm">
                        {getDateSeparatorText(msg.createdAt)}
                      </span>
                      <div className="h-[1px] bg-border-subtle flex-1 max-w-[60px] sm:max-w-[100px]" />
                    </div>
                  )}

                  <MessageItem
                    message={msg}
                    isMe={isMe}
                    showHeader={isFirstInCluster}
                    isFirstInCluster={isFirstInCluster}
                    isLastInCluster={isLastInCluster}
                    isGroup={conversation.isGroup}
                    onEdit={handleEditMessage}
                    onDelete={handleDeleteMessage}
                    onOpenProfile={openProfile}
                  />
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* ─── Modern Input Bar & Emoji Picker ───────────────────── */}
        <ChatInputBar onSendMessage={handleSendMessage} isSending={isSending} />
      </div>

      {/* ─── Instagram / Telegram Style Details Drawer ─────────── */}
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
    </div>
  );
}
