/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useAuth } from "@/app/components/AuthProvider";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};
const getClientHydrated = () => true;
const getServerHydrated = () => false;
import { calculateWeeklyQuestReward } from "@/lib/game-engine";
import {
  fetchCachedJSON,
  invalidateClientKeys,
  patchClientCache,
  readCachedJSON,
  seedClientCache,
} from "@/lib/client-data-cache";
import { runOptimisticMutation } from "@/lib/client-optimistic-queue";
import { apiFetch } from "@/lib/api-transport";

const BRIEFING_CACHE_KEY =
  "/api/system-messages?type=DAILY_BRIEFING&global=true&limit=1&unreadOnly=true";

export interface Quest {
  id: number;
  title: string;
  status: string;
  difficulty: string;
  xpReward: number;
  requiredMinutes: number;
  goal: { id: number; title: string };
}

export interface Friend {
  id: number;
  name: string | null;
  username: string;
  avatarUrl?: string | null;
  hunterRank: string;
  level: number;
  todayMinutes: number;
  isOnline: boolean;
}

export interface ActiveWeeklyQuest {
  progressMinutes: number;
  progressSeconds: number;
  percentComplete: number;
  isCompleted: boolean;
  daysRemaining: number;
  xpReward: number;
  sylphReward: number;
}

export interface DashboardData {
  user: any;
  isLoading: boolean;
  quests: Quest[];
  setQuests: React.Dispatch<React.SetStateAction<Quest[]>>;
  weeklyQuest: any;
  activeWeeklyQuest: ActiveWeeklyQuest;
  friends: Friend[];
  onlineFriends: Friend[];
  offlineFriends: Friend[];
  briefings: any[];
  dismissBriefing: (id: number) => Promise<void>;
  insights: any[];
  completedToday: number;
  totalToday: number;
  currentXP: number;
  xpToNextLevel: number;
  expPercent: number;
  hp: number;
  maxHp: number;
  hpPercent: number;
  characterCfg: any;
  completeQuest?: (questId: number) => Promise<boolean>;
}

function normalizeBriefingPayload(raw: any): { messages: any[] } {
  if (raw && Array.isArray(raw.messages)) {
    return { messages: raw.messages };
  }
  return { messages: raw ? [raw] : [] };
}

/**
 * Shared production controller hook for the Sylf Dashboard.
 * Powers `/dashboard` with consistent data fetching, cache policies,
 * auth validation, and progression calculations.
 */
export function useDashboardData(): DashboardData {
  const { user, isLoading, refreshStats, seedUser } = useAuth();
  const [quests, setQuests] = useState<Quest[]>([]);
  const [weeklyQuest, setWeeklyQuest] = useState<any>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [briefings, setBriefings] = useState<any[]>([]);
  const [insights, setInsights] = useState<any[]>([]);

  const bootstrapStorageKey = user?.id ? `dashboard_bootstrap:${user.id}` : undefined;

  const dismissBriefing = useCallback(
    async (id: number) => {
      const previousBriefings = briefings;
      setBriefings((prev) => prev.filter((item) => item?.id !== id));

      const briefingPatch = patchClientCache<{ messages: any[] }>(
        BRIEFING_CACHE_KEY,
        (current) => ({
          messages: Array.isArray(current?.messages)
            ? current.messages.filter((m) => m?.id !== id)
            : [],
        })
      );
      const bootstrapPatch = bootstrapStorageKey
        ? patchClientCache<any>(bootstrapStorageKey, (current) => {
            if (!current || typeof current !== "object") return current;
            const currentMessages = Array.isArray(current.briefing?.messages)
              ? current.briefing.messages
              : [];
            return {
              ...current,
              briefing: {
                messages: currentMessages.filter((m: any) => m?.id !== id),
              },
            };
          })
        : null;
      const bootstrapUrlPatch = patchClientCache<any>(
        "/api/dashboard/bootstrap",
        (current) => {
          if (!current || typeof current !== "object") return current;
          const currentMessages = Array.isArray(current.briefing?.messages)
            ? current.briefing.messages
            : [];
          return {
            ...current,
            briefing: {
              messages: currentMessages.filter((m: any) => m?.id !== id),
            },
          };
        }
      );

      try {
        const res = await apiFetch("/api/system-messages", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messageIds: [id] }),
        });
        if (!res.ok) {
          throw new Error(`Failed to dismiss briefing (${res.status})`);
        }
        invalidateClientKeys([
          BRIEFING_CACHE_KEY,
          "/api/dashboard/bootstrap",
          ...(bootstrapStorageKey ? [bootstrapStorageKey] : []),
        ]);
      } catch (e) {
        briefingPatch.rollback();
        bootstrapPatch?.rollback();
        bootstrapUrlPatch.rollback();
        setBriefings(previousBriefings);
        console.error("Failed to dismiss briefing:", e);
      }
    },
    [briefings, bootstrapStorageKey]
  );

  const completeQuest = useCallback(
    async (questId: number): Promise<boolean> => {
      const previousQuests = quests;
      setQuests((prev) =>
        prev.map((q) => (q.id === questId ? { ...q, status: "COMPLETED" } : q))
      );

      const outcome = await runOptimisticMutation<Quest[], any>({
        kind: "complete_quest",
        ownerId: user?.id ?? null,
        cacheKey: "/api/quests",
        patch: (current) =>
          Array.isArray(current)
            ? current.map((q) =>
                q.id === questId ? { ...q, status: "COMPLETED" } : q
              )
            : previousQuests.map((q) =>
                q.id === questId ? { ...q, status: "COMPLETED" } : q
              ),
        execute: async () => {
          const res = await apiFetch(`/api/quests/${questId}`, {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "COMPLETED" }),
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => null);
            throw new Error(
              errData?.message || errData?.error || `HTTP ${res.status}`
            );
          }
          return await res.json();
        },
      });

      if (!outcome.ok) {
        setQuests(previousQuests);
        return false;
      }

      // XP / Sylph / Level always remain strictly server-authoritative.
      invalidateClientKeys([
        "/api/quests",
        "/api/quests?all=true",
        "/api/goals",
        "/api/dashboard/bootstrap",
        ...(bootstrapStorageKey ? [bootstrapStorageKey] : []),
      ]);
      if (typeof refreshStats === "function") {
        void refreshStats();
      }
      return true;
    },
    [quests, user?.id, bootstrapStorageKey, refreshStats]
  );

  useEffect(() => {
    if (!user?.id) return;
    let active = true;

    const applyBootstrap = (data: any) => {
      if (!active || !data || typeof data !== "object") return;

      if (data.stats && typeof seedUser === "function") {
        seedUser(data.stats);
      }
      if (data.weeklyQuest && !data.weeklyQuest.error) {
        setWeeklyQuest(data.weeklyQuest);
        seedClientCache("/api/quests/weekly", data.weeklyQuest, {
          url: "/api/quests/weekly",
        });
      }
      if (Array.isArray(data.quests)) {
        setQuests(data.quests);
        seedClientCache("/api/quests", data.quests, { url: "/api/quests" });
      }
      if (Array.isArray(data.friends)) {
        setFriends(data.friends);
        seedClientCache("/api/friends", data.friends, { url: "/api/friends" });
      }
      if (data.briefing !== undefined) {
        const briefingPayload = normalizeBriefingPayload(data.briefing);
        setBriefings(briefingPayload.messages);
        seedClientCache(BRIEFING_CACHE_KEY, briefingPayload, {
          url: BRIEFING_CACHE_KEY,
          persist: false,
        });
      }
      if (Array.isArray(data.insights)) {
        setInsights(data.insights);
        seedClientCache("/api/insights", data.insights, {
          url: "/api/insights",
          persist: false,
        });
      }
      if (Array.isArray(data.notifications)) {
        seedClientCache("/api/notifications", data.notifications, {
          url: "/api/notifications",
        });
      }
      if (Array.isArray(data.invites)) {
        seedClientCache("/api/invites", data.invites, {
          url: "/api/invites",
        });
      }
    };

    const warmBootstrap = readCachedJSON<any>("/api/dashboard/bootstrap", {
      staleMs: 120_000,
      storageKey: `dashboard_bootstrap:${user.id}`,
    });
    if (warmBootstrap) {
      applyBootstrap(warmBootstrap);
    }

    fetchCachedJSON<any>(
      "/api/dashboard/bootstrap",
      {},
      {
        ttlMs: 15_000,
        staleMs: 120_000,
        storageKey: `dashboard_bootstrap:${user.id}`,
        onUpdate: applyBootstrap,
      }
    )
      .then(applyBootstrap)
      .catch(console.error);

    return () => {
      active = false;
    };
  }, [user?.id, seedUser]);

  useEffect(() => {
    if (!isLoading && !user) {
      if (typeof window !== "undefined") {
        apiFetch("/api/auth/logout", { method: "POST", credentials: "include" })
          .catch(() => {})
          .finally(() => {
            window.location.href = "/login?force=true";
          });
      }
    }
  }, [isLoading, user]);

  const completedToday = quests.filter((q) => q.status === "COMPLETED").length;
  const totalToday = quests.length;
  const onlineFriends = friends.filter((f) => f.isOnline);
  const offlineFriends = friends.filter((f) => !f.isOnline);

  const currentXP = Number(user?.currentXP) || 0;
  const xpToNextLevel = Number(user?.xpToNextLevel) > 0 ? Number(user?.xpToNextLevel) : 1000;
  const expPercent = Math.min(100, Math.max(0, Math.round((currentXP / xpToNextLevel) * 100)));

  const hp = Number(user?.hp) || 0;
  const effectiveMaxHp =
    Number(user?.effectiveMaxHp) > 0
      ? Number(user?.effectiveMaxHp)
      : Number(user?.maxHp) > 0
      ? Number(user?.maxHp)
      : 100;
  const maxHp = effectiveMaxHp;
  const hpPercent = Math.min(100, Math.max(0, Math.round((hp / maxHp) * 100)));

  let characterCfg = user?.characterConfig;
  if (typeof characterCfg === "string") {
    try {
      characterCfg = JSON.parse(characterCfg);
    } catch {
      characterCfg = null;
    }
  }

  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    getClientHydrated,
    getServerHydrated
  );
  const fallbackDaysRemaining = useMemo(() => {
    if (!isHydrated) return 1;
    const now = new Date();
    const day = now.getDay();
    return day === 0 ? 1 : 7 - day + 1;
  }, [isHydrated]);

  const fallbackRewards = calculateWeeklyQuestReward(user?.level || 1);
  const activeWeeklyQuest: ActiveWeeklyQuest = weeklyQuest || {
    progressMinutes: 0,
    progressSeconds: 0,
    percentComplete: 0,
    isCompleted: false,
    daysRemaining: fallbackDaysRemaining,
    xpReward: fallbackRewards.xpReward,
    sylphReward: fallbackRewards.sylphReward,
  };

  return {
    user,
    isLoading,
    quests,
    setQuests,
    weeklyQuest,
    activeWeeklyQuest,
    friends,
    onlineFriends,
    offlineFriends,
    briefings,
    dismissBriefing,
    insights,
    completedToday,
    totalToday,
    currentXP,
    xpToNextLevel,
    expPercent,
    hp,
    maxHp,
    hpPercent,
    characterCfg,
    completeQuest,
  };
}

export default useDashboardData;
