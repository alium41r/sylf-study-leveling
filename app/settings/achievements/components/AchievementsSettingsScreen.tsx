"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Search, Trophy, X } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { Button, IconButton, Segmented } from "@/app/components/aloft/ui";
import {
  ACHIEVEMENT_CATEGORIES,
  type AchievementCategory,
  type EnrichedAchievement,
} from "@/lib/achievements-catalog";
import * as clientCache from "@/lib/client-data-cache";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import { StaleRefreshPill } from "@/app/components/ui/DeferredLoading";
import {
  HubCard,
  HubEmpty,
  HubPage,
  HubState,
  Ring,
} from "../../components/hub";
import { AchievementSheet } from "./AchievementSheet";
import { OverallSheet } from "./OverallSheet";
import {
  CATEGORY_ICONS,
  Medallion,
  MedallionFace,
  MetricUnit,
  Reward,
  describeProgress,
} from "./Medallion";
import {
  isReady,
  nextUp,
  remaining,
  sortMedallions,
} from "./achievementsLogic";
import styles from "./achievements.module.css";

type Status = "all" | "ready" | "progress" | "claimed";
type ClaimResult =
  | { status: "ok"; user: ReturnType<typeof useAuth>["user"] }
  | { status: "failed" }
  | { status: "stale" };

const PAGE = 18;
const LOAD_ERROR = "Achievements could not be loaded.";

export function AchievementsSettingsScreen() {
  const { user } = useAuth();
  return <AchievementsContent key={user?.id || "guest"} />;
}

function AchievementsContent() {
  const { user, mutateUser } = useAuth();
  const [achievements, setAchievements] = useState<EnrichedAchievement[]>([]);
  const [category, setCategory] = useState<AchievementCategory | "All">("All");
  const [status, setStatus] = useState<Status>("all");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [shown, setShown] = useState({ key: "", count: PAGE });
  const gridRef = useRef<HTMLUListElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [overallOpen, setOverallOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [celebrated, setCelebrated] = useState<string[]>([]);
  const [retiredCount, setRetiredCount] = useState(0);
  const claimingRef = useRef(false);
  const requestVersion = useRef(0);
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const userId = user?.id;
  const [retryRevision, setRetryRevision] = useState(0);
  const deferred = useDeferredLoading(loading, {
    stickyReady: true,
    resetKey: `${userId ?? "guest"}:${retryRevision}`,
  });

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const load = useCallback(
    async (forceFresh = false) => {
      if (!userId) return;
      const version = ++requestVersion.current;
      try {
        const storageKey = `achievements:${userId}`;
        let data: {
          achievements?: EnrichedAchievement[];
          retiredClaimedCount?: number;
        } | null = null;

        const hasFetchCachedJSON = Object.prototype.hasOwnProperty.call(
          clientCache,
          "fetchCachedJSON"
        );
        if (
          hasFetchCachedJSON &&
          typeof clientCache.fetchCachedJSON === "function"
        ) {
          data = await clientCache.fetchCachedJSON<{
            achievements?: EnrichedAchievement[];
            retiredClaimedCount?: number;
          }>(
            "/api/achievements",
            {},
            {
              ttlMs: 30_000,
              staleMs: 120_000,
              storageKey,
              forceFresh,
              onUpdate: (updated) => {
                if (requestVersion.current !== version || !updated) return;
                setAchievements(updated.achievements || []);
                setRetiredCount(updated.retiredClaimedCount || 0);
              },
            }
          );
        } else {
          const response = await fetch("/api/achievements", {
            cache: "no-store",
          });
          if (!response.ok) throw new Error(LOAD_ERROR);
          data = await response.json();
        }

        if (!data) throw new Error(LOAD_ERROR);
        if (requestVersion.current !== version) return;
        setAchievements(data.achievements || []);
        setRetiredCount(data.retiredClaimedCount || 0);
      } catch (failure) {
        if (requestVersion.current === version)
          setError(failure instanceof Error ? failure.message : LOAD_ERROR);
      } finally {
        if (requestVersion.current === version) setLoading(false);
      }
    },
    [userId]
  );
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
      requestVersion.current += 1;
    };
  }, [load]);

  const celebrate = (id: string) => {
    setCelebrated((previous) => [...previous, id]);
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setCelebrated((previous) => previous.filter((entry) => entry !== id));
    }, 900);
    timers.current.add(timer);
  };

  const claimOne = async (
    achievement: EnrichedAchievement,
    version: number,
    baseUser: ReturnType<typeof useAuth>["user"]
  ): Promise<ClaimResult> => {
    try {
      const response = await fetch("/api/achievements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ achievementId: achievement.id }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Reward could not be claimed.");
      if (requestVersion.current !== version) return { status: "stale" };
      let nextUser = baseUser;
      if (data.user && baseUser) {
        nextUser = { ...baseUser, ...data.user };
        mutateUser(nextUser);
      }
      setAchievements((previous) =>
        previous.map((entry) =>
          entry.id === achievement.id ? { ...entry, isClaimed: true } : entry
        )
      );
      celebrate(achievement.id);
      return { status: "ok", user: nextUser };
    } catch (failure) {
      if (requestVersion.current === version)
        setError(
          failure instanceof Error
            ? failure.message
            : "Reward could not be claimed."
        );
      return { status: "failed" };
    }
  };

  /** Claims one after another (never in parallel); stops at the first failure. */
  const runClaims = async (list: EnrichedAchievement[]) => {
    if (claimingRef.current || list.length === 0) return;
    claimingRef.current = true;
    setError(null);
    setNotice(null);
    const version = requestVersion.current;
    let current = user;
    const done: EnrichedAchievement[] = [];
    let stale = false;
    try {
      for (const entry of list) {
        setClaiming(entry.id);
        const result = await claimOne(entry, version, current);
        if (result.status === "stale") {
          stale = true;
          break;
        }
        if (result.status === "failed") break;
        current = result.user;
        done.push(entry);
      }
      if (done.length > 0 && !stale) {
        const only = done[0];
        setNotice(
          done.length === 1
            ? `${only.title}: +${only.reward.amount.toLocaleString()} ${only.reward.type === "SYLPH" ? "Sylph" : "XP"} claimed.`
            : `${done.length} rewards claimed.`
        );
        clientCache.invalidateClientCaches([
          "achievements",
          "collection:",
          "/api/currency/stats",
          "/api/user/stats",
          "/api/user/rankings",
          "rankings:",
          "/api/inventory",
          "/api/dashboard/bootstrap",
          ...(userId ? [`dashboard_bootstrap:${userId}`] : []),
        ]);
        // Refetch without the stale cache: an XP reward may also unlock rank milestones.
        setLoading(true);
        await load(true);
      }
    } finally {
      claimingRef.current = false;
      setClaiming(null);
    }
  };

  const claimed = achievements.filter((entry) => entry.isClaimed).length;
  const readyList = achievements.filter(isReady);
  const ready = readyList.length;
  const categories = ACHIEVEMENT_CATEGORIES.filter((name) =>
    achievements.some((entry) => entry.category === name)
  );
  const search = query.trim().toLowerCase();
  const visible = sortMedallions(
    achievements.filter((entry) => {
      if (category !== "All" && category !== entry.category) return false;
      if (
        search &&
        ![entry.title, entry.description, entry.category].some((text) =>
          text.toLowerCase().includes(search)
        )
      )
        return false;
      const claimable = isReady(entry);
      return (
        status === "all" ||
        (status === "claimed" && entry.isClaimed) ||
        (status === "ready" && claimable) ||
        (status === "progress" && !entry.isClaimed && !claimable)
      );
    })
  );

  const filterKey = `${category}|${status}|${search}`;
  const count = shown.key === filterKey ? shown.count : PAGE;
  const showMore = () => {
    const previous = count;
    setShown({ key: filterKey, count: previous + PAGE });
    requestAnimationFrame(() => {
      gridRef.current
        ?.querySelectorAll<HTMLButtonElement>("button")
        [previous]?.focus();
    });
  };

  const heroList = ready > 0 ? readyList.slice(0, 3) : nextUp(achievements);
  const lead = heroList[0];
  const others = heroList.slice(1);
  const busy = claiming !== null;
  const opened = achievements.find((entry) => entry.id === openId) ?? null;
  const hasData = achievements.length > 0;

  const retry = () => {
    if (!hasData) setRetryRevision((r) => r + 1);
    setLoading(true);
    setError(null);
    void load(true);
  };

  const action = (
    <div className={styles.headActions}>
      <IconButton
        label={searchOpen ? "Close search" : "Search achievements"}
        aria-expanded={searchOpen}
        icon={searchOpen ? <X size={20} /> : <Search size={20} />}
        onClick={() => {
          if (searchOpen) setQuery("");
          setSearchOpen(!searchOpen);
        }}
      />
      <button
        type="button"
        className={styles.overall}
        disabled={!hasData}
        aria-label={`Progress: ${claimed} of ${achievements.length} claimed`}
        onClick={() => setOverallOpen(true)}
      >
        <Ring
          value={claimed}
          max={Math.max(achievements.length, 1)}
          size={40}
          stroke={12}
          label="Claimed"
        >
          <span className={styles.overallNum}>{claimed}</span>
        </Ring>
      </button>
    </div>
  );

  if (!hasData && !deferred.showContent && !error) {
    return (
      <HubPage title="Achievements" action={action}>
        <div className={styles.stack} aria-busy="true">
          {deferred.showSkeleton && (
            <>
              <div className={`sylf-shimmer ${styles.skelHero}`} aria-hidden="true" />
              <div className={styles.skelGrid} aria-hidden="true">
                {[0, 1, 2, 3, 4, 5].map((key) => (
                  <div key={key} className={`sylf-shimmer ${styles.skelDot}`} />
                ))}
              </div>
              {deferred.slow && (
                <div className={styles.skelRetry}>
                  <Button onClick={retry}>Try again</Button>
                </div>
              )}
            </>
          )}
        </div>
      </HubPage>
    );
  }

  if (!hasData && error) {
    return (
      <HubPage title="Achievements" action={action}>
        <HubState title={error} onRetry={retry} />
      </HubPage>
    );
  }

  const statusOptions: { value: Status; label: string }[] = [
    { value: "all", label: "All" },
    { value: "ready", label: ready > 0 ? `Ready ${ready}` : "Ready" },
    { value: "progress", label: "Active" },
    { value: "claimed", label: "Claimed" },
  ];

  return (
    <HubPage title="Achievements" action={action}>
      <div className={styles.stack} aria-busy={loading}>
        <div className={styles.live} role="status" aria-live="polite">
          {notice && (
            <p className={styles.notice}>
              <Check size={16} aria-hidden="true" />
              {notice}
            </p>
          )}
        </div>
        {error && (
          <div className={styles.error} role="alert">
            <span>{error}</span>
            <Button size="small" onClick={retry}>
              Retry
            </Button>
          </div>
        )}

        {lead ? (
          <HubCard label="Next up" tone="accent">
            <div className={styles.hero}>
              <div className={styles.lead}>
                <button
                  type="button"
                  className={styles.medallion}
                  style={{ width: "auto", flexShrink: 0 }}
                  aria-label={`${lead.title}: ${describeProgress(lead)}`}
                  onClick={() => setOpenId(lead.id)}
                >
                  <MedallionFace
                    entry={lead}
                    size={112}
                    celebrate={celebrated.includes(lead.id)}
                  />
                </button>
                <div className={styles.leadInfo}>
                  <h2 className={styles.leadTitle}>{lead.title}</h2>
                  {isReady(lead) ? (
                    <>
                      <Reward reward={lead.reward} />
                      <div className={styles.actions}>
                        <Button
                          variant="emphasis"
                          aria-label={`Claim ${lead.title}`}
                          disabled={busy}
                          onClick={() => void runClaims([lead])}
                        >
                          {claiming === lead.id ? "Claiming…" : "Claim"}
                        </Button>
                        {ready >= 2 && (
                          <Button
                            disabled={busy}
                            aria-label={`Claim all ${ready}`}
                            onClick={() => void runClaims(readyList)}
                          >
                            {`All ${ready}`}
                          </Button>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <span className={styles.left}>
                        <span className={styles.leftNum}>
                          {remaining(lead).toLocaleString()}
                        </span>
                        <MetricUnit metric={lead.metric} />
                      </span>
                      <Reward reward={lead.reward} />
                    </>
                  )}
                </div>
              </div>
              {others.length > 0 && (
                <div className={styles.minis}>
                  {others.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={styles.mini}
                      aria-label={`${entry.title}: ${describeProgress(entry)}`}
                      onClick={() => setOpenId(entry.id)}
                    >
                      <MedallionFace
                        entry={entry}
                        size={44}
                        celebrate={celebrated.includes(entry.id)}
                      />
                      <span className={styles.miniText}>
                        <span className={styles.miniTitle}>{entry.title}</span>
                        {isReady(entry) ? (
                          <Reward reward={entry.reward} />
                        ) : (
                          <span className={styles.miniNum}>
                            {describeProgress(entry)}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </HubCard>
        ) : (
          <HubEmpty icon={<Trophy size={28} />} title="All claimed" />
        )}

        {searchOpen && (
          <div className={styles.searchRow}>
            <input
              type="search"
              className={styles.search}
              aria-label="Search achievements"
              value={query}
              autoFocus
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        )}

        <div className={styles.rail} role="group" aria-label="Category">
          {(["All", ...categories] as (AchievementCategory | "All")[]).map(
            (name) => (
              <button
                key={name}
                type="button"
                className={styles.chip}
                aria-pressed={category === name}
                onClick={() => setCategory(name)}
              >
                {name === "All" ? (
                  <span aria-hidden="true" className={styles.chipIcon}>
                    <Trophy />
                  </span>
                ) : (
                  <span aria-hidden="true" className={styles.chipIcon}>
                    {CATEGORY_ICONS[name]}
                  </span>
                )}
                {name}
              </button>
            )
          )}
        </div>

        <Segmented
          className={styles.status}
          label="Achievement status"
          value={status}
          options={statusOptions}
          onChange={setStatus}
        />
        <StaleRefreshPill isRefreshing={deferred.isRefreshing} />

        {visible.length ? (
          <ul ref={gridRef} className={styles.grid} aria-label="Achievements">
            {visible.slice(0, count).map((entry) => (
              <Medallion
                key={entry.id}
                entry={entry}
                celebrate={celebrated.includes(entry.id)}
                onOpen={setOpenId}
              />
            ))}
          </ul>
        ) : (
          <HubEmpty
            icon={<Search size={28} />}
            title="No matches"
            action={
              <Button
                onClick={() => {
                  setCategory("All");
                  setStatus("all");
                  setQuery("");
                }}
              >
                Reset
              </Button>
            }
          />
        )}
        {visible.length > count && (
          <Button className={styles.more} onClick={showMore}>
            More
          </Button>
        )}
      </div>

      <AchievementSheet
        entry={opened}
        claiming={claiming}
        busy={busy}
        onClaim={(entry) => void runClaims([entry])}
        onClose={() => setOpenId(null)}
      />
      <OverallSheet
        open={overallOpen}
        onClose={() => setOverallOpen(false)}
        achievements={achievements}
        categories={categories}
        retiredCount={retiredCount}
      />
    </HubPage>
  );
}

export default AchievementsSettingsScreen;
