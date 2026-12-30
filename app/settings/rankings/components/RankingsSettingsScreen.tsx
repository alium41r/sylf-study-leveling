"use client";

import { useEffect, useRef, useState } from "react";
import { Clock, Flame, Globe, Shield, Target, Trophy, Users } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { useSuperSimple } from "@/app/components/super-simple";
import { ChipGroup, Segmented } from "@/app/components/aloft/ui";
import { fetchCachedJSON } from "@/lib/client-data-cache";
import { HubPage, HubEmpty, HubLink, HubState } from "../../components/hub";
import { Ladder } from "./RankingsLadder";
import { GhostPodium, Podium, RankingsSkeleton } from "./RankingsPodium";
import { YouBar } from "./RankingsYouBar";
import type { RankingsData, SortOption, TabOption } from "./rankingsModel";
import styles from "./RankingsSettingsScreen.module.css";

const scopes = [
  { value: "global" as const, label: "Global", icon: <Globe size={14} aria-hidden="true" /> },
  { value: "friends" as const, label: "Friends", icon: <Users size={14} aria-hidden="true" /> },
];

const metrics = [
  { value: "level" as const, label: "Level", icon: <Shield size={16} aria-hidden="true" /> },
  { value: "studyHours" as const, label: "Hours", icon: <Clock size={16} aria-hidden="true" /> },
  { value: "streak" as const, label: "Streak", icon: <Flame size={16} aria-hidden="true" /> },
  { value: "quests" as const, label: "Quests", icon: <Target size={16} aria-hidden="true" /> },
];

const simpleMetrics = [
  { value: "studyHours" as const, label: "Hours", icon: <Clock size={16} aria-hidden="true" /> },
  { value: "streak" as const, label: "Streak", icon: <Flame size={16} aria-hidden="true" /> },
];

export function RankingsSettingsScreen() {
  const { user, isLoading: authLoading } = useAuth();
  const { simple } = useSuperSimple();
  const userId = user?.id;
  const [response, setResponse] = useState<{
    key: string;
    data: RankingsData | null;
    error: boolean;
  } | null>(null);
  const [rawSortBy, setSortBy] = useState<SortOption>("level");
  const sortBy: SortOption =
    simple && rawSortBy !== "studyHours" && rawSortBy !== "streak" ? "studyHours" : rawSortBy;
  const [tab, setTab] = useState<TabOption>("global");
  const [attempt, setAttempt] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const [ownVisible, setOwnVisible] = useState(false);

  const requestKey = `${userId}:${sortBy}:${attempt}`;
  const isLoading = response?.key !== requestKey;
  const data = response?.key === requestKey ? response.data : null;
  const error = response?.key === requestKey && response.error;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetchCachedJSON<RankingsData>(
      `/api/user/rankings?sortBy=${sortBy}`,
      {},
      {
        ttlMs: 30_000,
        staleMs: 120_000,
        storageKey: `rankings:${userId}:${sortBy}`,
        forceFresh: attempt > 0,
        onUpdate: (updated) => {
          if (active && updated) {
            setResponse({ key: requestKey, data: updated, error: false });
          }
        },
      }
    )
      .then((result) => {
        if (active)
          setResponse({ key: requestKey, data: result, error: !result });
      })
      .catch(() => {
        if (active) setResponse({ key: requestKey, data: null, error: true });
      });
    return () => {
      active = false;
    };
  }, [userId, sortBy, attempt, requestKey]);

  const hasOwnEntry = Boolean(
    data && (tab === "friends" ? data.friends : data.global).some((entry) => entry.isCurrentUser)
  );
  useEffect(() => {
    const root = listRef.current;
    if (!root || !hasOwnEntry || typeof IntersectionObserver === "undefined") return;
    const own = root.querySelectorAll("[data-you]");
    if (!own.length) return;
    const seen = new Set<Element>();
    const observer = new IntersectionObserver((records) => {
      for (const record of records) {
        if (record.isIntersecting) seen.add(record.target);
        else seen.delete(record.target);
      }
      setOwnVisible(seen.size > 0);
    });
    own.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [hasOwnEntry, tab, sortBy, data]);

  const entries = data ? (tab === "friends" ? data.friends : data.global) : [];
  const current =
    data?.friends.find((entry) => entry.isCurrentUser) ??
    data?.global.find((entry) => entry.isCurrentUser);
  const position =
    tab === "friends"
      ? (current?.friendRank ?? 0)
      : (data?.currentUserRank ?? 0);
  const population =
    tab === "friends" ? (data?.friends.length ?? 0) : (data?.totalPlayers ?? 0);
  const percentile =
    position > 0 && population > 0
      ? Math.min(100, Math.max(1, Math.ceil((position / population) * 100)))
      : null;
  const currentIndex = entries.findIndex((entry) => entry.isCurrentUser);
  // The person directly ahead (or #2 when leading), only from the loaded list: never invented.
  const neighbour =
    currentIndex > 0
      ? entries[currentIndex - 1]
      : currentIndex === 0
        ? (entries[1] ?? null)
        : null;
  const soloFriends =
    tab === "friends" && entries.length === 1 && entries[0].isCurrentUser;
  const pending = authLoading || (Boolean(user) && isLoading);
  const rest = entries.slice(3);

  return (
    <HubPage
      title="Rankings"
      tabs={
        <Segmented<TabOption>
          label="Leaderboard scope"
          value={tab}
          options={scopes}
          className={styles.scope}
          onChange={setTab}
        />
      }
    >
      <ChipGroup<SortOption>
        label="Rank by"
        value={sortBy}
        options={simple ? simpleMetrics : metrics}
        onChange={setSortBy}
        className={styles.metrics}
      />
      {pending ? (
        <RankingsSkeleton />
      ) : !user ? (
        <HubState title="Sign in to find your place">
          <HubLink href="/login">Sign in</HubLink>
        </HubState>
      ) : error || !data ? (
        <HubState
          title="Rankings are temporarily unavailable"
          onRetry={() => setAttempt((n) => n + 1)}
        />
      ) : entries.length === 0 ? (
        <HubEmpty
          icon={<Trophy size={28} />}
          title={tab === "friends" ? "No friends yet" : "No ranks yet"}
          action={
            <HubLink href={tab === "friends" ? "/social" : "/timer"}>
              {tab === "friends" ? "Add friends" : "Start studying"}
            </HubLink>
          }
        />
      ) : (
        <div ref={listRef} className={styles.content}>
          <section
            className={styles.stage}
            aria-label={`${tab === "friends" ? "Friends" : "Global"} leaderboard`}
          >
            {soloFriends ? (
              <GhostPodium />
            ) : (
              <Podium key={`${tab}:${sortBy}`} entries={entries} sort={sortBy} scope={tab} />
            )}
          </section>
          {!soloFriends && rest.length > 0 && (
            <Ladder rows={rest} leader={entries[0]} sort={sortBy} scope={tab} />
          )}
          {position > 0 && !(hasOwnEntry && ownVisible) && (
            <YouBar
              position={position}
              percentile={soloFriends ? null : percentile}
              me={current}
              neighbour={soloFriends ? null : neighbour}
              sort={sortBy}
            />
          )}
        </div>
      )}
    </HubPage>
  );
}

export default RankingsSettingsScreen;
