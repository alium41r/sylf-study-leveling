"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { cornerToastVariants } from "@/lib/motion";
import { useAuth } from "./AuthProvider";
import {
  fetchCachedJSON,
  patchClientCache,
  readCachedEntry,
  readCachedJSON,
  subscribeClientCache,
} from "@/lib/client-data-cache";

interface Invite {
  id: number;
  sender: {
    name: string | null;
    username: string;
    hunterRank: string;
  };
  subject: {
    id: number;
    title: string;
  } | null;
  createdAt: string;
}

export function SessionInviteToast() {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const userId = user?.id;
  const [invites, setInvites] = useState<Invite[]>([]);

  useEffect(() => {
    if (!userId) {
      return;
    }

    let cancelled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const clearFallbackTimer = () => {
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const applyInvites = (data: Invite[] | null) => {
      if (cancelled || !Array.isArray(data)) return;
      clearFallbackTimer();
      setInvites(data);
    };

    const fetchInvites = async (forceFresh = false) => {
      try {
        const data = await fetchCachedJSON<Invite[]>(
          "/api/invites",
          {},
          { ttlMs: 15_000, staleMs: 60_000, forceFresh, onUpdate: applyInvites }
        );
        applyInvites(data);
      } catch (err) {
        console.error("Failed to fetch invites", err);
      }
    };

    const unsubscribe = subscribeClientCache<Invite[]>("/api/invites", applyInvites);
    const warm = readCachedJSON<Invite[]>("/api/invites", { staleMs: 60_000 });
    if (warm) {
      applyInvites(warm);
    }

    const isDashboardRoute =
      pathname === "/dashboard" || pathname === "/dashboard-design";

    if (isDashboardRoute) {
      const warmEntry = readCachedEntry<Invite[]>("/api/invites", {
        ttlMs: 30_000,
        staleMs: 60_000,
      });
      if (!warmEntry) {
        fallbackTimer = setTimeout(() => {
          fallbackTimer = null;
          if (!cancelled && !readCachedEntry("/api/invites", { ttlMs: 30_000 })) {
            void fetchInvites(false);
          }
        }, 4000);
      }
    } else {
      void fetchInvites(false);
    }

    const interval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        void fetchInvites(true);
      }
    }, 30000); // 30s
    return () => {
      cancelled = true;
      clearFallbackTimer();
      unsubscribe();
      clearInterval(interval);
    };
  }, [userId, pathname]);

  const handleAction = async (inviteId: number, action: "ACCEPTED" | "DECLINED", subjectId?: number) => {
    try {
      await fetch(`/api/invites/${inviteId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ action })
      });

      setInvites(prev => prev.filter(inv => inv.id !== inviteId));
      patchClientCache<Invite[]>("/api/invites", (prev) =>
        Array.isArray(prev) ? prev.filter((inv) => inv.id !== inviteId) : []
      );

      if (action === "ACCEPTED") {
        if (subjectId) {
          router.push(`/focus?subjectId=${subjectId}`);
        } else {
          router.push("/focus");
        }
      }
    } catch (err) {
      console.error("Action failed", err);
    }
  };

  const visibleInvites = userId ? invites : [];

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-3 pointer-events-none">
      <AnimatePresence>
        {visibleInvites.map(invite => (
          <motion.div
            key={invite.id}
            layout
            variants={cornerToastVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="system-card p-4 shadow-2xl flex flex-col gap-3 w-80 border-l-4 pointer-events-auto"
            style={{ borderLeftColor: "var(--accent-primary-light)" }}
          >
            <div>
              <h3 className="font-bold text-sm font-rajdhani text-accent-light">
                SESSION INVITE
              </h3>
              <p className="text-sm mt-1">
                <span className="font-medium text-white">{invite.sender.name || invite.sender.username}</span> invited you to study 
                {invite.subject ? (
                  <span className="font-medium text-accent-light"> {invite.subject.title}</span>
                ) : " together"}.
              </p>
            </div>
            <div className="flex gap-2">
              <button 
                onClick={() => handleAction(invite.id, "ACCEPTED", invite.subject?.id)}
                className="flex-1 text-xs px-3 py-2 rounded font-medium transition-colors"
                style={{ background: "rgba(34, 197, 94, 0.2)", color: "var(--accent-green)", border: "1px solid rgba(34, 197, 94, 0.4)" }}
              >
                Join Session
              </button>
              <button 
                onClick={() => handleAction(invite.id, "DECLINED")}
                className="text-xs px-3 py-2 rounded text-gray-400 hover:bg-white/5 transition-colors"
              >
                Decline
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
