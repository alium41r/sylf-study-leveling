"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CircleCheck,
  CirclePlay,
  CircleX,
  Clock,
  Flame,
  Flag,
  Layers,
  Minus,
  Play,
  Sparkles,
  Timer,
  TrendingDown,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { Segmented } from "@/app/components/aloft/ui";
import { fetchCachedJSON } from "@/lib/client-data-cache";
import { HubCard, HubEmpty, HubGrid, HubLink, HubPage, HubSkeleton, HubState, Ring, StatTile } from "../../components/hub";
import { CognitiveAttributes } from "./CognitiveAttributes";
import { SessionHistory, type SessionLogEntry } from "./SessionHistory";
import { duration, minutesLabel } from "./stats-format";
import { StudyClock } from "./StudyClock";
import { StudyRhythm, type DailyStudy } from "./StudyRhythm";
import { currentLocalHour, hourlyFocus } from "./study-clock";
import { SubjectRing, type SubjectBreakdown } from "./SubjectRing";
import styles from "./Stats.module.css";

interface QuestStats {
  total: number;
  completed: number;
  failed: number;
  pending: number;
  inProgress: number;
  totalXPEarned: number;
}

interface GoalStats {
  total: number;
  active: number;
  completed: number;
}

interface Summary {
  totalSessions: number;
  avgSessionMinutes: number;
  avgSessionSeconds: number;
  activeDaysLast30: number;
  longestSession: number;
  longestSessionSeconds: number;
  accountAgeDays: number;
  completionRate: number;
}

interface DetailedStats {
  user: {
    username: string;
    name: string | null;
    hunterRank: string;
    level: number;
    currentXP: number;
    xpToNextLevel: number;
    hp: number;
    maxHp: number;
    streakDays: number;
    totalStudyMinutes: number;
    totalStudySeconds?: number;
    createdAt: string;
  };
  dailyStudy: DailyStudy[];
  subjectBreakdown: SubjectBreakdown[];
  sessionLog: SessionLogEntry[];
  questStats: QuestStats;
  goalStats: GoalStats;
  todayDate?: string;
  summary: Summary;
}

function StatsContent({ data, timeZone }: { data: DetailedStats; timeZone?: string }) {
  const { user, dailyStudy, subjectBreakdown, sessionLog, questStats, goalStats, summary } = data;
  const [period, setPeriod] = useState<"7" | "30">("30");
  const [now] = useState(() => Date.now());
  const length = period === "7" ? 7 : 30;
  const days = dailyStudy.slice(-length);
  const total = days.reduce((sum, day) => sum + day.minutes, 0);
  const since = days[0]?.date;
  const hours = useMemo(() => hourlyFocus(sessionLog, timeZone, since), [sessionLog, timeZone, since]);

  const lastWeek = dailyStudy.slice(-7).reduce((sum, day) => sum + day.minutes, 0);
  const previousWeek = dailyStudy.slice(-14, -7).reduce((sum, day) => sum + day.minutes, 0);
  const change = previousWeek > 0 ? Math.round(((lastWeek - previousWeek) / previousWeek) * 100) : null;
  const ChangeIcon = change === null || change === 0 ? Minus : change > 0 ? TrendingUp : TrendingDown;
  const xp = Math.max(0, Math.min(100, Math.round((user.currentXP / Math.max(user.xpToNextLevel, 1)) * 100)));
  const active = questStats.pending + questStats.inProgress;

  return (
    <>
      <HubCard
        span={4}
        label="Study overview"
        className={styles.hero}
        action={
          <Segmented
            label="Activity period"
            value={period}
            onChange={setPeriod}
            options={[
              { value: "7", label: "7d" },
              { value: "30", label: "30d" },
            ]}
          />
        }
        title="Clock"
      >
        <div className={styles.heroBody}>
          <StudyClock
            hours={hours}
            totalLabel={minutesLabel(total)}
            periodLabel={`${length}d`}
            currentHour={currentLocalHour(now, timeZone)}
          />
          <StudyRhythm days={days} today={data.todayDate} />
        </div>
      </HubCard>

      <HubGrid>
        <HubCard className={styles.level} span={2} label="Level">
          <Ring value={xp} max={100} size="min(44vw, 164px)" stroke={8} label="Level experience">
            <span className={styles.rank}>{user.hunterRank}</span>
            <span className={styles.levelNo}>Lv {user.level}</span>
          </Ring>
          <span className={styles.xpLine}>
            {user.currentXP.toLocaleString()}
            <small> / {user.xpToNextLevel.toLocaleString()} XP</small>
          </span>
        </HubCard>
        <StatTile icon={<Flame size={18} />} value={user.streakDays} unit="wk" label="Streak" />
        <StatTile
          icon={<ChangeIcon size={18} />}
          value={change === null ? "—" : `${change > 0 ? "+" : ""}${change}%`}
          label="Week"
        />
        <StatTile icon={<Layers size={18} />} value={summary.totalSessions.toLocaleString()} label="Sessions" />
        <StatTile icon={<Timer size={18} />} value={duration(summary.avgSessionSeconds)} label="Average" />
        <StatTile
          icon={<Clock size={18} />}
          value={duration(user.totalStudySeconds ?? user.totalStudyMinutes * 60)}
          label="Lifetime"
        />
        <StatTile
          icon={<Trophy size={18} />}
          value={summary.longestSessionSeconds > 0 ? duration(summary.longestSessionSeconds) : "—"}
          label="Longest"
        />

        {subjectBreakdown.some((subject) => subject.minutes > 0) ? (
          <HubCard span={2} title="Subjects">
            <SubjectRing subjects={subjectBreakdown} />
          </HubCard>
        ) : (
          <HubCard span={2} title="Subjects">
            <HubEmpty icon={<Layers size={22} />} title="No subjects yet" action={<HubLink href="/timer">Study</HubLink>} />
          </HubCard>
        )}

        <HubCard
          span={2}
          title="Quests"
          action={
            <Link href="/quests" className={styles.open} aria-label="Open quests">
              <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
          }
        >
          <div className={styles.questBody}>
            <Ring value={summary.completionRate} max={100} size={92} stroke={10} label="Quest completion">
              <span className={styles.ringNo}>{summary.completionRate}%</span>
            </Ring>
            <div className={styles.counts}>
              <span aria-label={`${questStats.completed} completed`}>
                <CircleCheck size={16} aria-hidden="true" />
                {questStats.completed}
              </span>
              <span aria-label={`${active} active`}>
                <CirclePlay size={16} aria-hidden="true" />
                {active}
              </span>
              <span aria-label={`${questStats.failed} failed`}>
                <CircleX size={16} aria-hidden="true" />
                {questStats.failed}
              </span>
              <span
                aria-label={`Goals: ${goalStats.active} active, ${goalStats.completed} completed, ${goalStats.total} total`}
              >
                <Flag size={16} aria-hidden="true" />
                {goalStats.completed}/{goalStats.total}
              </span>
              <span aria-label={`${questStats.totalXPEarned.toLocaleString()} quest XP earned`}>
                <Sparkles size={16} aria-hidden="true" />
                {questStats.totalXPEarned.toLocaleString()}
              </span>
            </div>
          </div>
        </HubCard>

        <CognitiveAttributes />
        <SessionHistory sessions={sessionLog} longestSeconds={summary.longestSessionSeconds} timeZone={timeZone} />
      </HubGrid>
    </>
  );
}

export function StatsSettingsScreen() {
  const { user: currentUser, isLoading: authLoading } = useAuth();
  const userId = currentUser?.id;
  const [response, setResponse] = useState<{
    key: string;
    data: DetailedStats | null;
    error: boolean;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const requestKey = `${userId}:${attempt}`;
  const isLoading = response?.key !== requestKey;
  const data = response?.key === requestKey ? response.data : null;
  const error = response?.key === requestKey && response.error;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetchCachedJSON<DetailedStats>(
      "/api/user/detailed-stats",
      {},
      {
        ttlMs: 30_000,
        staleMs: 300_000,
        forceFresh: attempt > 0,
        onUpdate: (updated) => {
          if (active && updated) {
            setResponse({ key: requestKey, data: updated, error: false });
          }
        },
      }
    )
      .then((result) => {
        if (active) setResponse({ key: requestKey, data: result, error: !result });
      })
      .catch(() => {
        if (active) setResponse({ key: requestKey, data: null, error: true });
      });
    return () => {
      active = false;
    };
  }, [userId, attempt, requestKey]);

  const content = () => {
    if (authLoading || (currentUser && isLoading))
      return (
        <>
          <HubState loading title="Loading" />
          <HubSkeleton variant="hero" />
        </>
      );
    if (!currentUser)
      return (
        <HubState title="Sign in to see your progress">
          <HubLink href="/login">Sign in</HubLink>
        </HubState>
      );
    if (error || !data)
      return (
        <HubState title="Stats are temporarily unavailable" onRetry={() => setAttempt((n) => n + 1)}>
          Your study history is safe.
        </HubState>
      );
    return <StatsContent key={currentUser.id} data={data} timeZone={currentUser.timezone || undefined} />;
  };
  return (
    <HubPage
      title="Stats"
      action={
        <Link href="/timer" className={styles.start}>
          <Play size={16} aria-hidden="true" />
          Study
        </Link>
      }
    >
      {content()}
    </HubPage>
  );
}

export default StatsSettingsScreen;
