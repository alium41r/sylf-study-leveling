#!/usr/bin/env node
/**
 * Sylf Web Performance Baseline Harness (Phase 0-1)
 *
 * Launches `next start -p <free-port>` with a strictly synthetic local environment,
 * drives Headless Chrome via CDP, mints a synthetic `hunter_token` session cookie
 * matching `lib/auth.ts`, intercepts `/api/*` deterministically (with configurable
 * `--latency-ms`), profiles cold & warm loads across desktop & mobile, runs 10s
 * visible/hidden idle checks, and runs a 2x multi-route memory leak check.
 *
 * Usage:
 *   node scripts/verify/web-perf-baseline.mjs \
 *     --out=documentation/web/performance/reports/phase-0-1/baseline.json \
 *     --latency-ms=0
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SignJWT } from "jose";

const CHROME_BIN =
  process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SYNTHETIC_JWT_SECRET = "ephemeral-local-benchmark-secret";
const AUTH_COOKIE_NAME = "hunter_token";

const DEFAULT_ROUTES = [
  "/",
  "/login",
  "/dashboard",
  "/focus",
  "/quests",
  "/calendar",
  "/planner",
  "/studio",
  "/notes",
  "/social",
  "/shop",
  "/settings",
  "/settings/appearance",
];

const PUBLIC_ROUTES = new Set(["/", "/login"]);
const IDLE_ROUTES = ["/dashboard", "/focus", "/calendar", "/social"];
const MEMORY_CYCLE_ROUTES = [
  "/dashboard",
  "/focus",
  "/calendar",
  "/social",
  "/quests",
  "/shop",
  "/settings",
];

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
  { name: "mobile", width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
];

function argValue(flag, fallback = null) {
  const eqPrefix = `${flag}=`;
  const eqArg = process.argv.find((arg) => arg.startsWith(eqPrefix));
  if (eqArg) return eqArg.slice(eqPrefix.length);
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return fallback;
}

const OUT_PATH = argValue("--out", null);
const LATENCY_MS = Math.max(0, Number(argValue("--latency-ms", "0")) || 0);
const EXTERNAL_BASE = argValue("--base", null);
const SCREENSHOTS_DIR = argValue("--screenshots-dir", null);
const ROUTES_ARG = argValue("--routes", null);
const ROUTES = ROUTES_ARG
  ? ROUTES_ARG.split(",").map((r) => r.trim()).filter(Boolean)
  : DEFAULT_ROUTES;

const SCREENSHOT_ROUTES = ["/dashboard", "/focus", "/shop", "/settings/appearance"];
const SCREENSHOT_MODES = [
  { key: "dark", appMode: "dark", appBackground: "simple", appTheme: "#7c3aed" },
  { key: "light", appMode: "light", appBackground: "simple", appTheme: "#7c3aed" },
  { key: "custom", appMode: "dark", appBackground: "#0f172a", appTheme: "#f59e0b" },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : null;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function mintSyntheticSessionToken() {
  const secret = new TextEncoder().encode(SYNTHETIC_JWT_SECRET);
  return new SignJWT({
    userId: 1,
    email: "scholar@sylf.local",
    username: "benchmark_scholar",
    name: "Benchmark Scholar",
    scholarId: "SYLF-0001",
    verificationStatus: "VERIFIED",
    hunterRank: "B",
    level: 14,
    hasCompletedOnboarding: true,
    hasPassword: true,
    tokenVersion: 1,
    sid: "bench-sid-0001",
    timezone: "UTC",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("sylf")
    .setAudience("sylf-app")
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret);
}

function buildApiFixtures(appearanceState = { activeTheme: "cyberpunk", activeBackground: "simple" }) {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const buildUserStats = () => ({
    id: 1,
    email: "scholar@sylf.local",
    username: "benchmark_scholar",
    name: "Benchmark Scholar",
    scholarId: "SYLF-0001",
    verificationStatus: "VERIFIED",
    avatarUrl: null,
    bannerUrl: null,
    bio: "Benchmarking Sylf web performance.",
    activeAvatar: "class_scholar",
    activeFrame: "none",
    activeTitle: "title_novice",
    activeAura: "aura_monarch",
    activeNameColor: "default",
    activeTheme: appearanceState.activeTheme,
    activeBackground: appearanceState.activeBackground,
    characterConfig: null,
    socialLinks: null,
    hunterRank: "B",
    level: 14,
    currentXP: 420,
    xpToNextLevel: 1000,
    hp: 95,
    maxHp: 100,
    effectiveMaxHp: 110,
    streakDays: 12,
    totalStudyMinutes: 1420,
    totalStudySeconds: 85200,
    completedTodaySeconds: 2700,
    todayStudySeconds: 2700,
    todayStudyMinutes: 45,
    activeSessionStartedAt: null,
    activeSessionId: null,
    activeSessionSubjectId: null,
    activeSessionQuestId: null,
    activeSessionStudySeconds: 0,
    sylph: 350,
    hasCompletedOnboarding: true,
    isAdmin: false,
    hasPassword: true,
    timezone: "UTC",
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  const userStats = buildUserStats();

  const subjects = [
    {
      id: 101,
      name: "Algorithms & Data Structures",
      code: "CS201",
      examBoard: "MIT",
      level: "Undergraduate",
      color: "#7c3aed",
      syllabusNote: "Trees, graphs, dynamic programming",
      createdAt: "2026-01-05T00:00:00.000Z",
      lastCompiledAt: "2026-02-01T00:00:00.000Z",
      nodesCount: 12,
      todaySeconds: 1800,
      totalSeconds: 42000,
    },
    {
      id: 102,
      name: "Linear Algebra",
      code: "MATH204",
      examBoard: "MIT",
      level: "Undergraduate",
      color: "#06b6d4",
      syllabusNote: "Eigenvalues, SVD, vector spaces",
      createdAt: "2026-01-08T00:00:00.000Z",
      lastCompiledAt: "2026-02-02T00:00:00.000Z",
      nodesCount: 8,
      todaySeconds: 900,
      totalSeconds: 28000,
    },
  ];

  const quests = [
    {
      id: 201,
      userId: 1,
      goalId: 301,
      subjectId: 101,
      subjectNodeId: null,
      title: "Dynamic Programming Problem Set",
      description: "Complete 4 DP recurrences and complexity proofs.",
      difficulty: "HARD",
      status: "IN_PROGRESS",
      xpReward: 120,
      sylphReward: 35,
      targetMinutes: 50,
      requiredMinutes: 50,
      elapsedSeconds: 1800,
      plannedMinutes: 50,
      remainingMinutesEstimate: 20,
      remainingEstimateBasisActualSeconds: 1800,
      remainingDisposition: null,
      executionVersion: 1,
      scopeWeight: 1.2,
      scheduledFor: today,
      isGateKeyApplied: false,
      isKamishWardActive: false,
      completedAt: null,
      createdAt: "2026-02-10T08:00:00.000Z",
      goal: { id: 301, title: "Ace Spring Midterms", color: "VIOLET" },
      subject: { id: 101, name: "Algorithms & Data Structures", code: "CS201", color: "#7c3aed" },
      subjectNode: null,
      todaySeconds: 1800,
    },
    {
      id: 202,
      userId: 1,
      goalId: 301,
      subjectId: 102,
      subjectNodeId: null,
      title: "SVD & Spectral Theorem Review",
      description: "Derive singular value decomposition steps.",
      difficulty: "NORMAL",
      status: "PENDING",
      xpReward: 80,
      sylphReward: 20,
      targetMinutes: 35,
      requiredMinutes: 35,
      elapsedSeconds: 0,
      plannedMinutes: 35,
      remainingMinutesEstimate: 35,
      remainingEstimateBasisActualSeconds: 0,
      remainingDisposition: null,
      executionVersion: 1,
      scopeWeight: 1.0,
      scheduledFor: today,
      isGateKeyApplied: false,
      isKamishWardActive: false,
      completedAt: null,
      createdAt: "2026-02-10T09:00:00.000Z",
      goal: { id: 301, title: "Ace Spring Midterms", color: "EMERALD" },
      subject: { id: 102, name: "Linear Algebra", code: "MATH204", color: "#06b6d4" },
      subjectNode: null,
      todaySeconds: 0,
    },
    {
      id: 203,
      userId: 1,
      goalId: 301,
      subjectId: 101,
      subjectNodeId: null,
      title: "Graph Traversal Flashcards",
      description: "BFS/DFS edge classification.",
      difficulty: "EASY",
      status: "COMPLETED",
      xpReward: 50,
      sylphReward: 15,
      targetMinutes: 20,
      requiredMinutes: 20,
      elapsedSeconds: 1200,
      plannedMinutes: 20,
      remainingMinutesEstimate: 0,
      remainingEstimateBasisActualSeconds: 1200,
      remainingDisposition: null,
      executionVersion: 1,
      scopeWeight: 1.0,
      scheduledFor: today,
      isGateKeyApplied: false,
      isKamishWardActive: false,
      completedAt: nowIso,
      createdAt: "2026-02-10T07:00:00.000Z",
      goal: { id: 301, title: "Ace Spring Midterms", color: "EMERALD" },
      subject: { id: 101, name: "Algorithms & Data Structures", code: "CS201", color: "#7c3aed" },
      subjectNode: null,
      todaySeconds: 1200,
    },
  ];

  const goals = [
    {
      id: 301,
      userId: 1,
      title: "Ace Spring Midterms",
      description: "Master core CS and Math problem sets before exams.",
      targetWeeks: 4,
      effortLevel: "INTENSE",
      targetDate: null,
      color: "EMERALD",
      status: "ACTIVE",
      createdAt: "2026-01-15T00:00:00.000Z",
      quests: quests.map((q) => ({
        id: q.id,
        title: q.title,
        status: q.status,
        xpReward: q.xpReward,
        requiredMinutes: q.requiredMinutes,
        scheduledFor: q.scheduledFor,
      })),
    },
  ];

  const friends = [
    {
      friendshipId: 1,
      id: 2,
      name: "Ari",
      username: "ari_studies",
      hunterRank: "A",
      level: 19,
      totalStudyMinutes: 3200,
      totalStudySeconds: 192000,
      todayMinutes: 65,
      todaySeconds: 3900,
      completedTodaySeconds: 3900,
      isOnline: true,
      isStudying: true,
      activeSessionStartedAt: nowIso,
      avatarUrl: null,
      activeAvatar: "class_mage",
      activeFrame: "none",
      activeAura: "none",
      activeTitle: "title_novice",
      characterConfig: null,
      bio: "Grinding calculus.",
      streakDays: 21,
      lastSeenAt: nowIso,
    },
    {
      friendshipId: 2,
      id: 3,
      name: "Ren",
      username: "ren_focus",
      hunterRank: "C",
      level: 9,
      totalStudyMinutes: 980,
      totalStudySeconds: 58800,
      todayMinutes: 25,
      todaySeconds: 1500,
      completedTodaySeconds: 1500,
      isOnline: false,
      isStudying: false,
      activeSessionStartedAt: null,
      avatarUrl: null,
      activeAvatar: "class_scholar",
      activeFrame: "none",
      activeAura: "none",
      activeTitle: "title_novice",
      characterConfig: null,
      bio: "Reading notes.",
      streakDays: 5,
      lastSeenAt: "2026-02-01T10:00:00.000Z",
    },
  ];

  const statsObj = {
    level: 14,
    xp: 420,
    rank: "B",
    currency: 350,
    skillPoints: 3,
    endurance: 12,
    tenacity: 12,
    velocity: 12,
    discipline: 12,
    synthesis: 12,
  };

  const weeklyQuest = {
    targetMinutes: 180,
    targetSeconds: 10800,
    progressMinutes: 95,
    progressSeconds: 5700,
    isCompleted: false,
    percentComplete: 53,
    daysRemaining: 3,
    xpReward: 300,
    sylphReward: 120,
    streakDays: 12,
    hasStreakFreeze: true,
  };

  const shopCatalog = [
    {
      id: 1,
      sku: "form_monarch_scholar",
      name: "Astral Archivist",
      description: "Celestial study cloak infused with starlight sigils.",
      category: "HUNTER_FORM",
      slot: "CHESTPLATE",
      rarity: "EPIC",
      rankRequirement: "RANK E",
      costSylph: 180,
      spriteLayer: "outfit_astral",
    },
    {
      id: 2,
      sku: "aura_celestial",
      name: "Solaris Halo",
      description: "Warm golden resonance around your companion.",
      category: "AURA",
      slot: "NONE",
      rarity: "RARE",
      rankRequirement: "RANK E",
      costSylph: 120,
      spriteLayer: "aura_monarch",
    },
    {
      id: 3,
      sku: "streak_freeze",
      name: "Streak Freeze",
      description: "Protects your streak for one missed active day.",
      category: "CONSUMABLE",
      slot: "NONE",
      rarity: "COMMON",
      rankRequirement: "RANK E",
      costSylph: 75,
    },
  ];

  return function resolveApiResponse(urlString, method) {
    const parsed = new URL(urlString);
    const path = parsed.pathname;
    const currentStats = buildUserStats();

    if (path === "/api/user/stats") return { status: 200, body: currentStats };
    if (path === "/api/dashboard/bootstrap") {
      return {
        status: 200,
        body: {
          today: { date: today, timezone: "UTC" },
          stats: currentStats,
          weeklyQuest,
          quests,
          friends: friends.map((f) => ({
            ...f,
            visible: { hours: true, session: true, online: true, rank: true },
          })),
          briefing: { messages: [] },
          insights: [],
          notifications: [],
          unreadCount: 0,
          invites: [],
        },
      };
    }
    if (path === "/api/native/home") {
      return {
        status: 200,
        body: {
          today,
          stats: currentStats,
          schedule: { dailyGoalMinutes: 120, restDays: [0] },
          questsToday: quests,
          questsAll: { quests, nextCursor: null },
          goals,
          todayEvents: { events: [] },
          summary: {
            dailyStudy: [],
            subjectBreakdown: [],
            todayDate: today,
            summary: {
              totalSessions: 2,
              activeDaysLast30: 1,
              avgSessionSeconds: 1350,
              longestSessionSeconds: 1800,
            },
          },
          subjects,
          weeklyQuest,
          friends: friends.map((f) => ({
            id: f.id,
            name: f.name,
            username: f.username,
            visible: { hours: true, session: true, online: true, rank: true },
            hunterRank: f.hunterRank,
            level: f.level,
            todaySeconds: f.todaySeconds,
            isOnline: f.isOnline,
            isStudying: f.isStudying,
            activeSessionStartedAt: f.activeSessionStartedAt,
          })),
          friendRequests: [],
          party: { activeParty: null, pendingInvites: [] },
          briefing: { messages: [] },
          insights: [],
        },
      };
    }
    if (path === "/api/quests/weekly") {
      return {
        status: 200,
        body: weeklyQuest,
      };
    }
    if (path === "/api/quests") {
      if (parsed.searchParams.has("limit")) {
        return { status: 200, body: { quests, nextCursor: null } };
      }
      return { status: 200, body: quests };
    }
    if (/^\/api\/quests\/\d+$/.test(path)) {
      const idNum = Number(path.split("/").pop());
      const matched = quests.find((q) => q.id === idNum) || quests[0];
      return {
        status: 200,
        body: {
          quest: { ...matched, status: "COMPLETED", completedAt: nowIso },
          rewards: {
            xpGained: matched.xpReward ?? 120,
            sylphGained: matched.sylphReward ?? 35,
            newLevel: 14,
            newCurrentXP: 540,
            newXPToNextLevel: 1000,
            newRank: "B",
            previousRank: "B",
            levelsGained: 0,
            didRankUp: false,
          },
        },
      };
    }
    if (path === "/api/goals") return { status: 200, body: goals };
    if (path === "/api/subjects") return { status: 200, body: subjects };
    if (path === "/api/friends") return { status: 200, body: friends };
    if (path === "/api/friends/requests") return { status: 200, body: [] };
    if (path === "/api/friends/blocked") return { status: 200, body: { blocked: [] } };
    if (path === "/api/conversations") return { status: 200, body: [] };
    if (path === "/api/focus-party") {
      return { status: 200, body: { activeParty: null, pendingInvites: [] } };
    }
    if (path === "/api/acoustics") {
      return {
        status: 200,
        body: {
          tracks: [
            {
              id: 1,
              title: "Gentle Rain on Window",
              category: "AMBIENT",
              frequency: "Precipitation Field",
              audioUrl: "/audio/ambient/rain.ogg",
              duration: 60,
              defaultVolume: 0.75,
              description: "Soothing rhythmic rainfall.",
              tags: ["Rain", "Calm"],
              isPreset: true,
              orderIndex: 0,
            },
          ],
        },
      };
    }
    if (path === "/api/focus-backgrounds") return { status: 200, body: { categories: [] } };
    if (
      path === "/api/focus-backgrounds/preference" ||
      path === "/api/user/focus-background-preference"
    ) {
      return {
        status: 200,
        body: {
          initialized: true,
          version: 1,
          source: "classic",
          backgroundId: null,
          categorySlug: "classic",
          isClassic: true,
        },
      };
    }
    if (path === "/api/user/focus-backgrounds") return { status: 200, body: { backgrounds: [] } };
    if (path === "/api/calendar/personal") {
      return {
        status: 200,
        body: {
          events: [],
          notes: [],
          externalEvents: [],
          quests: quests.map((q) => ({
            id: q.id,
            title: q.title,
            scheduledFor: q.scheduledFor,
            status: q.status,
            requiredMinutes: q.requiredMinutes,
          })),
        },
      };
    }
    if (path === "/api/calendar/month") {
      const now = new Date();
      return {
        status: 200,
        body: {
          year: now.getFullYear(),
          month: now.getMonth(),
          days: [],
          dailyGoalMinutes: 120,
          restDays: [0],
          summary: { totalStudyMinutes: 420, activeDays: 6, streakDays: 12 },
        },
      };
    }
    if (path === "/api/calendar/connections") {
      return {
        status: 200,
        body: { connections: [], configured: { google: false, microsoft: false } },
      };
    }
    if (path === "/api/calendar/preferences") {
      return {
        status: 200,
        body: {
          settings: {
            weekStartsOn: 1,
            defaultView: "month",
            showWeekends: true,
            showCompletedQuests: true,
            reminderMinutes: 15,
          },
          revision: 1,
        },
      };
    }
    if (path === "/api/calendar/shared") return { status: 200, body: { calendars: [] } };
    if (path === "/api/calendar/reminders") {
      return { status: 200, body: { delivered: 0, reminders: [] } };
    }
    if (path === "/api/planner") return { status: 200, body: { plans: [], nextCursor: null } };
    if (path === "/api/planner/workspace") {
      return {
        status: 200,
        body: {
          readiness: { ready: true, enabled: true, configured: false },
          plans: [],
          nextCursor: null,
        },
      };
    }
    if (path === "/api/planner/studio") {
      if (parsed.searchParams.get("readiness") === "1") {
        return { status: 200, body: { readiness: { ready: false, reason: "synthetic" } } };
      }
      return {
        status: 200,
        body: {
          version: 0,
          settings: {
            dayStart: 480,
            dayEnd: 1320,
            dailyCap: 240,
            breakMinutes: 10,
            transitionBuffer: 10,
            dayOnly: true,
            horizonDays: 14,
            autonomy: "SMART",
          },
          blocks: [],
          goals: [],
          proposals: [],
        },
      };
    }
    if (path === "/api/notes/connection") {
      return {
        status: 200,
        body: { configured: false, notesUrl: null, localAccess: false, connection: null },
      };
    }
    if (path === "/api/notes/unlock") {
      return {
        status: 200,
        body: {
          access: {
            configured: false,
            notesUrl: null,
            localAccess: false,
            connection: null,
          },
        },
      };
    }
    if (path === "/api/planner/capabilities") {
      return {
        status: 200,
        body: {
          timezone: "UTC",
          today,
          restDays: [0],
          subjects: subjects.map((s) => ({ id: s.id, name: s.name })),
          studentWorkspace: { enabled: true },
        },
      };
    }
    if (path === "/api/user/study-schedule/floating-rest-day") {
      return {
        status: 200,
        body: {
          dateKey: parsed.searchParams.get("dateKey") || today,
          isFloatingRestDay: false,
          isFixedRestDay: false,
          usedThisWeek: 0,
          quotaPerWeek: 1,
          remainingThisWeek: 1,
        },
      };
    }
    if (path === "/api/shop") return { status: 200, body: { catalog: shopCatalog, inventory: [], stats: statsObj } };
    if (path === "/api/inventory") return { status: 200, body: { inventory: [], stats: statsObj } };
    if (path === "/api/cosmetics") {
      return {
        status: 200,
        body: {
          cosmetics: [],
          active: {
            activeTheme: appearanceState.activeTheme,
            activeBackground: appearanceState.activeBackground,
            activeAvatar: "class_scholar",
            activeFrame: "none",
            activeTitle: "title_novice",
            activeAura: "aura_monarch",
            activeNameColor: "default",
          },
        },
      };
    }
    if (path === "/api/achievements") {
      return { status: 200, body: { achievements: [], retiredClaimedCount: 0 } };
    }
    if (path === "/api/system-messages") return { status: 200, body: { messages: [], unreadCount: 0 } };
    if (path === "/api/notifications") return { status: 200, body: [] };
    if (path === "/api/notifications/preferences") {
      return { status: 200, body: { masterEnabled: true } };
    }
    if (path === "/api/invites") return { status: 200, body: [] };
    if (path === "/api/insights") return { status: 200, body: [] };
    if (path === "/api/sessions") {
      if (method === "POST" || method === "PATCH") {
        return {
          status: method === "POST" ? 201 : 200,
          body: {
            id: 9001,
            userId: 1,
            questId: null,
            subjectId: null,
            durationMinutes: 0,
            durationSeconds: 0,
            focusRate: 1,
            startedAt: nowIso,
          },
        };
      }
      return { status: 200, body: { sessions: [], nextCursor: null } };
    }
    if (path === "/api/user/study-schedule") {
      return { status: 200, body: { dailyGoalMinutes: 120, restDays: [0], enableHpPenalty: true } };
    }
    if (path === "/api/user/detailed-stats") {
      return {
        status: 200,
        body: {
          user: userStats,
          dailySeries: [],
          subjectBreakdown: [],
          questStats: { total: 3, completed: 1, pending: 2 },
          sessionLog: [],
        },
      };
    }
    if (path === "/api/user/earned-this-week") {
      return { status: 200, body: { xp: 240, sylph: 80, weekStart: nowIso } };
    }
    if (path === "/api/user/rankings") {
      return {
        status: 200,
        body: { globalRankings: [], friendRankings: [], currentUserGlobalRank: 1 },
      };
    }
    if (path === "/api/user/privacy") {
      return {
        status: 200,
        body: {
          profileVisibility: "FRIENDS",
          showOnlineStatus: "FRIENDS",
          showCurrentSession: "FRIENDS",
          showStudyHours: "FRIENDS",
          showRank: "PUBLIC",
          showAchievements: "PUBLIC",
          allowFriendRequests: "PUBLIC",
          allowDirectMessages: "FRIENDS",
        },
      };
    }
    if (path === "/api/user/connections") return { status: 200, body: { connections: [] } };
    if (path === "/api/user/sessions") return { status: 200, body: { sessions: [] } };
    if (path === "/api/user/heartbeat") return { status: 200, body: { ok: true } };
    if (path === "/api/pixel-creations") return { status: 200, body: { creations: [] } };
    if (path === "/api/skills") {
      return { status: 200, body: { activeClass: "SCHOLAR", stats: statsObj, unlockedNodes: [] } };
    }
    if (path === "/api/chats") return { status: 200, body: { sessions: [], nextCursor: null } };
    if (path === "/api/realtime/token") return { status: 200, body: { enabled: false, token: null } };
    if (path === "/api/ai-usage") return { status: 200, body: { used: 0, limit: 100 } };
    if (path === "/api/currency/stats") {
      return {
        status: 200,
        body: {
          currentBalance: 350,
          totalEarned: 600,
          totalSpent: 250,
          totalHpLost: 5,
          currentHp: 95,
          maxHp: 100,
        },
      };
    }

    return {
      status: method === "GET" ? 200 : 200,
      body: { ok: true },
      fallback: true,
    };
  };
}

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    socket.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
        else entry.resolve(msg.result);
        return;
      }
      const handlers = this.listeners.get(msg.method);
      if (handlers) {
        for (const fn of handlers) {
          Promise.resolve(fn(msg.params)).catch((err) => {
            console.error(`CDP handler error for ${msg.method}:`, err);
          });
        }
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
    return () => this.listeners.get(method)?.delete(fn);
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ??
          res.exceptionDetails.text ??
          "Runtime.evaluate threw"
      );
    }
    return res.result?.value;
  }
}

async function launchChrome() {
  if (!existsSync(CHROME_BIN)) {
    throw new Error(`Chrome binary not found at ${CHROME_BIN}`);
  }
  const profileDir = mkdtempSync(join(tmpdir(), "sylf-perf-chrome-"));
  const chrome = spawn(
    CHROME_BIN,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profileDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-default-apps",
      "--disable-extensions",
      "--hide-scrollbars",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  const portFile = join(profileDir, "DevToolsActivePort");
  for (let i = 0; i < 120 && !existsSync(portFile); i++) {
    await sleep(100);
  }
  if (!existsSync(portFile)) {
    chrome.kill("SIGKILL");
    throw new Error("Chrome DevToolsActivePort did not appear");
  }
  const port = readFileSync(portFile, "utf8").split("\n")[0].trim();
  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
    const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
    if (page) {
      wsUrl = page.webSocketDebuggerUrl;
      break;
    }
    await sleep(100);
  }
  if (!wsUrl) {
    chrome.kill("SIGKILL");
    throw new Error("No Chrome page target found");
  }

  const socket = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });

  const cdp = new CdpClient(socket);
  const cleanup = () => {
    try {
      socket.close();
    } catch {}
    try {
      chrome.kill("SIGKILL");
    } catch {}
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  };

  return { cdp, cleanup };
}

async function startNextServer() {
  const port = await getFreePort();
  const base = `http://127.0.0.1:${port}`;
  const logs = [];
  const child = spawn(
    process.execPath,
    ["./node_modules/.bin/next", "start", "-p", String(port), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        JWT_SECRET: SYNTHETIC_JWT_SECRET,
        JWT_ISSUER: "sylf",
        JWT_AUDIENCE: "sylf-app",
        SYLF_PRELAUNCH_MODE: "false",
        DATABASE_URL: "postgresql://localhost:5432/sylf_local_noop",
        DIRECT_URL: "postgresql://localhost:5432/sylf_local_noop",
        NEXT_PUBLIC_SUPABASE_URL: "",
      },
    }
  );
  child.stdout.on("data", (chunk) => logs.push(chunk.toString()));
  child.stderr.on("data", (chunk) => logs.push(chunk.toString()));

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`next start exited early (${child.exitCode}):\n${logs.join("")}`);
    }
    try {
      const res = await fetch(`${base}/`, { redirect: "manual" });
      if (res.status > 0) {
        return {
          base,
          stop: () => {
            try {
              child.kill("SIGTERM");
            } catch {}
          },
        };
      }
    } catch {}
    await sleep(250);
  }
  child.kill("SIGKILL");
  throw new Error(`next start did not become ready within 60s:\n${logs.join("")}`);
}

const OBSERVER_INIT_SCRIPT = `(() => {
  if (window.__sylfPerfInit) return;
  window.__sylfPerfInit = true;
  const state = {
    fcpMs: null,
    lcpMs: null,
    cls: 0,
    inpMs: null,
    eventMaxMs: 0,
  };
  window.__sylfPerfState = state;
  window.__sylfIdleProbeActive = false;
  window.__sylfIdleProbeCounts = {
    intervalCallbacks: 0,
    timeoutCallbacks: 0,
    rafCallbacks: 0,
    intervalsRegistered: 0,
    timeoutsRegistered: 0,
  };
  const origSetInterval = window.setInterval.bind(window);
  const origSetTimeout = window.setTimeout.bind(window);
  const origRAF = window.requestAnimationFrame.bind(window);
  window.__sylfOrigRAF = origRAF;
  window.setInterval = function(fn, ms, ...args) {
    window.__sylfIdleProbeCounts.intervalsRegistered++;
    const wrapped = typeof fn === "function" ? function(...cbArgs) {
      if (window.__sylfIdleProbeActive) window.__sylfIdleProbeCounts.intervalCallbacks++;
      return fn.apply(this, cbArgs);
    } : fn;
    return origSetInterval(wrapped, ms, ...args);
  };
  window.setTimeout = function(fn, ms, ...args) {
    window.__sylfIdleProbeCounts.timeoutsRegistered++;
    const wrapped = typeof fn === "function" ? function(...cbArgs) {
      if (window.__sylfIdleProbeActive) window.__sylfIdleProbeCounts.timeoutCallbacks++;
      return fn.apply(this, cbArgs);
    } : fn;
    return origSetTimeout(wrapped, ms, ...args);
  };
  window.requestAnimationFrame = function(fn) {
    return origRAF(function(ts) {
      if (window.__sylfIdleProbeActive) window.__sylfIdleProbeCounts.rafCallbacks++;
      return fn(ts);
    });
  };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "first-contentful-paint" && state.fcpMs === null) {
          state.fcpMs = Math.round(entry.startTime * 100) / 100;
        }
      }
    }).observe({ type: "paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) state.lcpMs = Math.round(last.startTime * 100) / 100;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) state.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.duration > state.eventMaxMs) {
          state.eventMaxMs = Math.round(entry.duration * 100) / 100;
          state.inpMs = state.eventMaxMs;
        }
      }
    }).observe({ type: "event", buffered: true, durationThreshold: 0 });
  } catch {}
})();`;

const HYDRATION_RE =
  /hydration|did not match|server-rendered|text content does not match|there was an error while hydrating/i;

async function waitForPageSettled(cdp, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ready = await cdp
      .evaluate(
        `(() => {
          if (document.readyState !== "complete") return false;
          const text = (document.body?.innerText || "").trim();
          const busy = /Booting The System|Entering the Sanctuary|Loading [A-Z]/.test(text);
          return text.length > 0 && !busy;
        })()`
      )
      .catch(() => false);
    if (ready) break;
    await sleep(150);
  }
  await sleep(600);
}

async function measureClickLatency(cdp) {
  return cdp
    .evaluate(
      `new Promise((resolve) => {
        const target = Array.from(document.querySelectorAll("button, a[href], [role='button']"))
          .find((el) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return r.width > 8 && r.height > 8 && s.visibility !== "hidden" && s.display !== "none" && !el.disabled;
          });
        if (!target) { resolve(null); return; }
        const start = performance.now();
        const prevHref = location.href;
        // Dispatch pointerdown/mousedown/mouseup without navigating away if it's an anchor
        const preventNav = (e) => { if (target.tagName === "A") e.preventDefault(); };
        target.addEventListener("click", preventNav, { capture: true, once: true });
        target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
        target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const elapsed = Math.round((performance.now() - start) * 100) / 100;
            if (location.href !== prevHref) history.back();
            resolve(elapsed);
          });
        });
      })`
    )
    .catch(() => null);
}

async function profileSingleLoad(cdp, base, route, mode, tracker) {
  tracker.reset();
  if (mode === "cold") {
    await cdp.evaluate(`try { localStorage.clear(); sessionStorage.clear(); } catch {}`).catch(() => {});
    await cdp.send("Network.clearBrowserCache").catch(() => {});
    await cdp.send("Page.navigate", { url: `${base}${route}` });
  } else {
    await cdp.send("Page.reload", { ignoreCache: false });
  }
  await waitForPageSettled(cdp);
  await sleep(200);

  const domMetrics = await cdp.evaluate(`(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const scripts = performance.getEntriesByType("resource").filter((r) => r.initiatorType === "script" || r.name.includes("/_next/static/"));
    const jsDecodedBytes = scripts.reduce((sum, r) => sum + (r.decodedBodySize || 0), 0);
    const jsTransferBytes = scripts.reduce((sum, r) => sum + (r.transferSize || 0), 0);
    const s = window.__sylfPerfState || {};
    return {
      finalPath: location.pathname + location.search,
      title: document.title,
      dclMs: nav ? Math.round(nav.domContentLoadedEventEnd * 100) / 100 : null,
      loadMs: nav ? Math.round(nav.loadEventEnd * 100) / 100 : null,
      fcpMs: s.fcpMs ?? null,
      lcpMs: s.lcpMs ?? null,
      cls: Math.round((s.cls || 0) * 10000) / 10000,
      inpMs: s.inpMs ?? null,
      jsDecodedBytesFromPerf: jsDecodedBytes,
      jsTransferBytesFromPerf: jsTransferBytes,
      domNodes: document.querySelectorAll("*").length,
    };
  })()`);

  const snap = tracker.snapshot();
  const clickLatencyMs = await measureClickLatency(cdp);
  const postClickInp = await cdp
    .evaluate(`window.__sylfPerfState?.inpMs ?? null`)
    .catch(() => null);
  return {
    mode,
    finalPath: domMetrics.finalPath,
    fcpMs: domMetrics.fcpMs,
    lcpMs: domMetrics.lcpMs,
    dclMs: domMetrics.dclMs,
    loadMs: domMetrics.loadMs,
    cls: domMetrics.cls,
    inpMs: postClickInp ?? domMetrics.inpMs ?? clickLatencyMs,
    clickLatencyMs,
    jsBytesTransferred: snap.jsBytesTransferred || domMetrics.jsTransferBytesFromPerf,
    jsBytesParsed: domMetrics.jsDecodedBytesFromPerf,
    networkRequestCount: snap.requests.length,
    apiRequestCount: snap.requests.filter((r) => r.isApi).length,
    waterfall: snap.requests,
    consoleErrors: snap.consoleErrors,
    consoleWarnings: snap.consoleWarnings,
    hydrationWarnings: snap.hydrationWarnings,
    httpErrors: snap.httpErrors,
    failedRequests: snap.failedRequests,
    domNodes: domMetrics.domNodes,
  };
}

function attachNetworkAndConsoleTrackers(cdp) {
  let requests = new Map();
  let completed = [];
  let consoleErrors = [];
  let consoleWarnings = [];
  let hydrationWarnings = [];
  let httpErrors = [];
  let failedRequests = [];
  let jsBytesTransferred = 0;

  cdp.on("Network.requestWillBeSent", (params) => {
    const url = params.request?.url || "";
    const parsed = (() => {
      try {
        return new URL(url);
      } catch {
        return null;
      }
    })();
    requests.set(params.requestId, {
      requestId: params.requestId,
      url: parsed ? parsed.pathname + parsed.search : url,
      fullUrl: url,
      method: params.request?.method || "GET",
      resourceType: params.type || "Other",
      isApi: parsed ? parsed.pathname.startsWith("/api/") : false,
      startTime: params.timestamp,
      status: null,
      encodedDataLength: 0,
      durationMs: null,
    });
  });

  cdp.on("Network.responseReceived", (params) => {
    const rec = requests.get(params.requestId);
    const status = params.response?.status ?? 0;
    if (rec) {
      rec.status = status;
      if (params.type) rec.resourceType = params.type;
    }
    if (status >= 400) {
      httpErrors.push({
        url: rec?.url ?? params.response?.url,
        status,
        resourceType: params.type || rec?.resourceType || "Other",
      });
    }
  });

  cdp.on("Network.loadingFinished", (params) => {
    const rec = requests.get(params.requestId);
    if (!rec) return;
    rec.encodedDataLength = params.encodedDataLength || 0;
    rec.durationMs = Math.round((params.timestamp - rec.startTime) * 1000 * 100) / 100;
    if (rec.resourceType === "Script" || rec.url.endsWith(".js")) {
      jsBytesTransferred += rec.encodedDataLength;
    }
    completed.push({
      url: rec.url,
      method: rec.method,
      resourceType: rec.resourceType,
      isApi: rec.isApi,
      status: rec.status,
      encodedDataLength: rec.encodedDataLength,
      durationMs: rec.durationMs,
    });
  });

  cdp.on("Network.loadingFailed", (params) => {
    const rec = requests.get(params.requestId);
    if (params.canceled) return;
    failedRequests.push({
      url: rec?.url ?? params.requestId,
      errorText: params.errorText || "unknown",
      resourceType: params.type || rec?.resourceType || "Other",
    });
  });

  cdp.on("Runtime.consoleAPICalled", (params) => {
    const text = (params.args || [])
      .map((a) => a.value ?? a.description ?? "")
      .join(" ")
      .trim();
    if (!text) return;
    if (HYDRATION_RE.test(text)) hydrationWarnings.push(text);
    if (params.type === "error") consoleErrors.push(text);
    else if (params.type === "warning") consoleWarnings.push(text);
  });

  cdp.on("Runtime.exceptionThrown", (params) => {
    const text =
      params.exceptionDetails?.exception?.description ||
      params.exceptionDetails?.text ||
      "Uncaught exception";
    consoleErrors.push(text);
    if (HYDRATION_RE.test(text)) hydrationWarnings.push(text);
  });

  return {
    reset() {
      requests = new Map();
      completed = [];
      consoleErrors = [];
      consoleWarnings = [];
      hydrationWarnings = [];
      httpErrors = [];
      failedRequests = [];
      jsBytesTransferred = 0;
    },
    snapshot() {
      return {
        requests: completed.slice(),
        consoleErrors: consoleErrors.slice(),
        consoleWarnings: consoleWarnings.slice(),
        hydrationWarnings: hydrationWarnings.slice(),
        httpErrors: httpErrors.slice(),
        failedRequests: failedRequests.slice(),
        jsBytesTransferred,
      };
    },
  };
}

async function runIdleCheck(cdp, base, route, visibility, tracker) {
  await cdp.evaluate(`(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} })()`).catch(() => {});
  await cdp.send("Page.navigate", { url: `${base}${route}` });
  await waitForPageSettled(cdp);
  await sleep(500);

  if (visibility === "hidden") {
    await cdp
      .evaluate(`(() => {
        try {
          Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
          document.dispatchEvent(new Event("visibilitychange"));
        } catch {}
      })()`)
      .catch(() => {});
    await cdp.send("Page.setWebLifecycleState", { state: "hidden" }).catch(() => {});
  } else {
    await cdp.send("Page.setWebLifecycleState", { state: "active" }).catch(() => {});
  }

  tracker.reset();
  await cdp.evaluate(`(() => {
    window.__sylfIdleProbeCounts.intervalCallbacks = 0;
    window.__sylfIdleProbeCounts.timeoutCallbacks = 0;
    window.__sylfIdleProbeCounts.rafCallbacks = 0;
    window.__sylfIdleProbeActive = true;
    const origRAF = window.__sylfOrigRAF || window.requestAnimationFrame.bind(window);
    let active = true;
    window.__sylfRafFramesObserved = 0;
    window.__stopIdleProbe = () => {
      active = false;
      window.__sylfIdleProbeActive = false;
    };
    function tick() {
      if (!active) return;
      window.__sylfRafFramesObserved++;
      origRAF(tick);
    }
    origRAF(tick);
  })()`);

  await sleep(10_000);

  const probe = await cdp.evaluate(`(() => {
    if (window.__stopIdleProbe) window.__stopIdleProbe();
    const anims = document.getAnimations ? document.getAnimations().filter((a) => a.playState === "running").length : 0;
    return {
      ...(window.__sylfIdleProbeCounts || {}),
      rafFramesObserved: window.__sylfRafFramesObserved || 0,
      runningWebAnimations: anims,
    };
  })()`);

  if (visibility === "hidden") {
    await cdp.send("Page.setWebLifecycleState", { state: "active" }).catch(() => {});
  }

  const snap = tracker.snapshot();
  return {
    route,
    visibility,
    durationMs: 10_000,
    intervalCallbacks: probe.intervalCallbacks || 0,
    timeoutCallbacks: probe.timeoutCallbacks || 0,
    intervalsRegistered: probe.intervalsRegistered || 0,
    timeoutsRegistered: probe.timeoutsRegistered || 0,
    rafCallbacks: probe.rafCallbacks || 0,
    rafFramesObserved: probe.rafFramesObserved || 0,
    runningWebAnimations: probe.runningWebAnimations || 0,
    networkRequestsFired: snap.requests.length,
    networkUrls: snap.requests.map((r) => `${r.method} ${r.url} (${r.status})`),
  };
}

async function readHeapMetrics(cdp) {
  await cdp.send("HeapProfiler.collectGarbage").catch(() => {});
  await sleep(150);
  const { metrics } = await cdp.send("Performance.getMetrics");
  const map = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  return {
    jsHeapUsedBytes: map.JSHeapUsedSize ?? null,
    jsHeapTotalBytes: map.JSHeapTotalSize ?? null,
    domNodes: map.Nodes ?? null,
    jsEventListeners: map.JSEventListeners ?? null,
  };
}

async function runMemoryLeakCheck(cdp, base) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await cdp.send("Page.navigate", { url: `${base}/dashboard` });
  await waitForPageSettled(cdp);
  const initial = await readHeapMetrics(cdp);

  const cycleSnapshots = [];
  for (let cycle = 1; cycle <= 2; cycle++) {
    for (const route of MEMORY_CYCLE_ROUTES) {
      // Prefer client-side link click when present so React shell stays mounted across routes
      const clicked = await cdp.evaluate(`(() => {
        const link = document.querySelector('a[href="${route}"]');
        if (link) { link.click(); return true; }
        return false;
      })()`);
      if (!clicked) {
        await cdp.send("Page.navigate", { url: `${base}${route}` });
      }
      await waitForPageSettled(cdp, 10_000);
    }
    cycleSnapshots.push({ cycle, ...(await readHeapMetrics(cdp)) });
  }

  const final = cycleSnapshots[cycleSnapshots.length - 1];
  const heapDeltaBytes =
    initial.jsHeapUsedBytes !== null && final?.jsHeapUsedBytes !== null
      ? final.jsHeapUsedBytes - initial.jsHeapUsedBytes
      : null;

  return {
    routesCycled: MEMORY_CYCLE_ROUTES,
    cycles: 2,
    initial,
    afterCycles: cycleSnapshots,
    heapDeltaBytes,
    heapDeltaMB:
      heapDeltaBytes !== null ? Math.round((heapDeltaBytes / (1024 * 1024)) * 100) / 100 : null,
  };
}

async function measureQuestTickOnRoute(cdp, base, route, selector, tracker) {
  await cdp.evaluate(`try { localStorage.clear(); sessionStorage.clear(); } catch {}`).catch(() => {});
  await cdp.send("Page.navigate", { url: `${base}${route}` });
  await waitForPageSettled(cdp);
  await sleep(300);
  tracker.reset();

  const probe = await cdp.evaluate(`new Promise((resolve) => {
    const btn = document.querySelector(${JSON.stringify(selector)});
    if (!btn) {
      resolve({ buttonFound: false, tapToDomChangeMs: null, detail: "no matching quest tick button" });
      return;
    }
    const start = performance.now();
    let settled = false;
    const observer = new MutationObserver((mutations) => {
      if (settled) return;
      settled = true;
      const elapsed = Math.round((performance.now() - start) * 100) / 100;
      observer.disconnect();
      resolve({
        buttonFound: true,
        tapToDomChangeMs: elapsed,
        mutationCount: mutations.length,
        detail: "dom-mutated",
      });
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    btn.click();
    setTimeout(() => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      resolve({ buttonFound: true, tapToDomChangeMs: null, detail: "no-dom-mutation-within-1500ms" });
    }, 1500);
  })`);

  await sleep(400);
  const snap = tracker.snapshot();
  const patchReqs = snap.requests.filter((r) => r.method === "PATCH" && /\/api\/quests\/\d+/.test(r.url));
  return {
    route,
    selector,
    apiLatencyMs: LATENCY_MS,
    ...probe,
    patchRequestsFired: patchReqs.length,
    patchStatuses: patchReqs.map((r) => r.status),
  };
}

async function runOptimisticQuestTickCheck(cdp, base, tracker) {
  const dashboardCheck = await measureQuestTickOnRoute(
    cdp,
    base,
    "/dashboard",
    '[data-quest-complete], button[aria-label*="complete" i], button[title*="complete" i]',
    tracker
  );
  const questsCheck = await measureQuestTickOnRoute(
    cdp,
    base,
    "/goals?tab=quests",
    'button[aria-label="Complete Quest"]',
    tracker
  );
  return {
    dashboard: dashboardCheck,
    questsTab: questsCheck,
  };
}

async function runScreenshotCapture(cdp, base, screenshotsDir, appearanceState) {
  mkdirSync(screenshotsDir, { recursive: true });
  const captured = [];
  const prevTheme = appearanceState.activeTheme;
  const prevBg = appearanceState.activeBackground;

  try {
    for (const mode of SCREENSHOT_MODES) {
      appearanceState.activeTheme = mode.appTheme;
      appearanceState.activeBackground = mode.appBackground;

      for (const vp of VIEWPORTS) {
        await cdp.send("Emulation.setDeviceMetricsOverride", {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: vp.deviceScaleFactor,
          mobile: vp.mobile,
        });

        for (const route of SCREENSHOT_ROUTES) {
          // Ensure origin storage matches the target appearance preset before navigation
          await cdp.send("Page.navigate", { url: `${base}/dashboard` });
          await waitForPageSettled(cdp, 10_000);
          await cdp.evaluate(`(() => {
            try {
              localStorage.setItem("app_mode", ${JSON.stringify(mode.appMode)});
              localStorage.setItem("app_background", ${JSON.stringify(mode.appBackground)});
              localStorage.setItem("app_theme", ${JSON.stringify(mode.appTheme)});
            } catch {}
          })()`);

          await cdp.send("Page.navigate", { url: `${base}${route}` });
          await waitForPageSettled(cdp, 15_000);
          await sleep(400);

          const applied = await cdp.evaluate(`(() => ({
            dataMode: document.documentElement.getAttribute("data-mode"),
            dataBg: document.documentElement.getAttribute("data-app-background"),
            dataTheme: document.documentElement.getAttribute("data-app-theme"),
            bgColor: getComputedStyle(document.documentElement).backgroundColor,
          }))()`).catch(() => ({}));

          const slug = route.replace(/^\//, "").replace(/\//g, "_") || "home";
          const fileName = `${mode.key}-${vp.name}-${slug}.png`;
          const outFile = join(screenshotsDir, fileName);
          const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
          writeFileSync(outFile, Buffer.from(shot.data, "base64"));
          captured.push({
            mode: mode.key,
            viewport: vp.name,
            route,
            file: outFile,
            applied,
          });
        }
      }
    }
  } finally {
    appearanceState.activeTheme = prevTheme;
    appearanceState.activeBackground = prevBg;
    await cdp.evaluate(`try { localStorage.clear(); sessionStorage.clear(); } catch {}`).catch(() => {});
  }

  return captured;
}

async function main() {
  const appearanceState = { activeTheme: "cyberpunk", activeBackground: "simple" };
  const resolveApi = buildApiFixtures(appearanceState);
  const token = await mintSyntheticSessionToken();
  const fallbackHits = new Set();

  let server = null;
  let chrome = null;

  try {
    const base = EXTERNAL_BASE ?? (server = await startNextServer()).base;
    chrome = await launchChrome();
    const { cdp } = chrome;

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    await cdp.send("Performance.enable");
    await cdp.send("HeapProfiler.enable");
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVER_INIT_SCRIPT });

    await cdp.send("Fetch.enable", {
      patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }],
    });

    cdp.on("Fetch.requestPaused", async (params) => {
      try {
        if (LATENCY_MS > 0) await sleep(LATENCY_MS);
        const res = resolveApi(params.request.url, params.request.method);
        if (res.fallback) fallbackHits.add(new URL(params.request.url).pathname);
        const bodyBase64 = Buffer.from(JSON.stringify(res.body), "utf8").toString("base64");
        await cdp.send("Fetch.fulfillRequest", {
          requestId: params.requestId,
          responseCode: res.status,
          responseHeaders: [
            { name: "content-type", value: "application/json; charset=utf-8" },
            { name: "cache-control", value: "private, no-store" },
          ],
          body: bodyBase64,
        });
      } catch {
        await cdp.send("Fetch.continueRequest", { requestId: params.requestId }).catch(() => {});
      }
    });

    const tracker = attachNetworkAndConsoleTrackers(cdp);
    const routeResults = [];

    for (const vp of VIEWPORTS) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: vp.deviceScaleFactor,
        mobile: vp.mobile,
      });

      for (const route of ROUTES) {
        if (PUBLIC_ROUTES.has(route)) {
          await cdp.send("Network.deleteCookies", {
            name: AUTH_COOKIE_NAME,
            url: base,
          }).catch(() => {});
        } else {
          await cdp.send("Network.setCookie", {
            name: AUTH_COOKIE_NAME,
            value: token,
            url: base,
            path: "/",
            httpOnly: true,
            sameSite: "Lax",
          });
        }

        const cold = await profileSingleLoad(cdp, base, route, "cold", tracker);
        const warm = await profileSingleLoad(cdp, base, route, "warm", tracker);
        routeResults.push({
          route,
          viewport: vp.name,
          width: vp.width,
          height: vp.height,
          cold,
          warm,
        });
      }
    }

    // Ensure authenticated desktop viewport for idle, quest tick, memory leak, and screenshot checks
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send("Network.setCookie", {
      name: AUTH_COOKIE_NAME,
      value: token,
      url: base,
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    });

    const idleChecks = [];
    for (const route of IDLE_ROUTES) {
      idleChecks.push(await runIdleCheck(cdp, base, route, "visible", tracker));
      idleChecks.push(await runIdleCheck(cdp, base, route, "hidden", tracker));
    }

    const optimisticQuestTick = await runOptimisticQuestTickCheck(cdp, base, tracker);
    const memoryLeakCheck = await runMemoryLeakCheck(cdp, base);
    const screenshots = SCREENSHOTS_DIR
      ? await runScreenshotCapture(cdp, base, SCREENSHOTS_DIR, appearanceState)
      : [];

    const report = {
      generatedAt: new Date().toISOString(),
      baseUrl: base,
      latencyMs: LATENCY_MS,
      routesCount: ROUTES.length,
      viewports: VIEWPORTS.map((v) => `${v.name} (${v.width}x${v.height})`),
      fallbackApiEndpoints: Array.from(fallbackHits).sort(),
      routes: routeResults,
      idleChecks,
      optimisticQuestTick,
      memoryLeakCheck,
      screenshots,
    };

    const json = JSON.stringify(report, null, 2);
    if (OUT_PATH) {
      mkdirSync(dirname(OUT_PATH), { recursive: true });
      writeFileSync(OUT_PATH, json);
      console.log(`Wrote web performance baseline to ${OUT_PATH}`);
    } else {
      console.log(json);
    }
  } finally {
    if (chrome) chrome.cleanup();
    if (server) server.stop();
  }
}

main().catch((err) => {
  console.error("web-perf-baseline failed:", err);
  process.exit(1);
});
