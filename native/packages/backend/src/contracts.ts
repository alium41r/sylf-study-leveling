// Typed answers for the reads Sylf Native needs most. Each parses at the client's boundary, so a server change shows up as a `contract`
// failure in one place and never as `undefined` on a screen. Unknown extra fields are allowed: an older client keeps working when a route
// grows. Hidden values really are null: `level` and `hunterRank` on a friend can be null, and that is not zero (Phase 11, S-9).
import { z } from "zod";

const instant = z.string();

/** GET /api/quests/weekly: the week's focus quest. Sunday resets it, and the reward scales with level on the server. */
export const weeklyQuestSchema = z.object({
  targetMinutes: z.number(), progressMinutes: z.number(), percentComplete: z.number(), isCompleted: z.boolean(), weekKey: z.string().optional(),
  daysRemaining: z.number().optional(), timeRemainingMs: z.number().optional(), xpReward: z.number().optional(), sylphReward: z.number().optional(),
  streakWeeks: z.number().optional(), hasStreakFreeze: z.boolean().optional(), freezeCount: z.number().optional(),
}).loose();
export type WeeklyQuest = z.infer<typeof weeklyQuestSchema>;

/** GET /api/user/stats. Rank is `hunterRank`. Rewards and progression are read from here, and never computed on a client. */
export const userStatsSchema = z.object({
  id: z.number().int().optional(),
  username: z.string().optional(),
  name: z.string().nullable().optional(),
  hunterRank: z.string(),
  level: z.number(),
  currentXP: z.number(),
  xpToNextLevel: z.number(),
  streakDays: z.number(),
  sylph: z.number().optional(),
  email: z.string().optional(),
  timezone: z.string().optional(),
  activeTitle: z.string().nullable().optional(),
  activeAvatar: z.string().nullable().optional(),
  createdAt: instant.optional(),
  todayStudySeconds: z.number().optional(),
  completedTodaySeconds: z.number().optional(),
  totalStudySeconds: z.number().optional(),
  activeSessionId: z.number().int().nullable().optional(),
  activeSessionSubjectId: z.number().int().nullable().optional(),
  activeSessionQuestId: z.number().int().nullable().optional(),
  activeSessionStudySeconds: z.number().optional(),
  /** Whether a password can sign in on this account. OAuth accounts have none. */
  hasPassword: z.boolean().optional(),
  /** False until the first-run questions are answered or skipped, on any client. */
  hasCompletedOnboarding: z.boolean().optional(),
  verificationStatus: z.string().optional(),
  bio: z.string().nullable().optional(),
  bannerUrl: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  activeFrame: z.string().nullable().optional(),
  activeAura: z.string().nullable().optional(),
  activeNameColor: z.string().nullable().optional(),
  activeTheme: z.string().nullable().optional(),
  activeBackground: z.string().nullable().optional(),
  socialLinks: z.record(z.string(), z.string().nullable()).nullable().optional(),
});
export type UserStats = z.infer<typeof userStatsSchema>;

/** One page of GET /api/sessions?limit=. Finished sessions only, newest first. */
export const recentSessionsSchema = z.object({
  sessions: z.array(z.object({
    id: z.number().int(),
    startedAt: instant,
    endedAt: instant.nullable(),
    durationSeconds: z.number().int(),
    breakSeconds: z.number().int(),
    focusRate: z.number().nullable(),
    subjectName: z.string().nullable(),
    subjectColor: z.string().nullable(),
    questTitle: z.string().nullable(),
  })),
  nextCursor: z.number().int().nullable(),
});
export type RecentSessions = z.infer<typeof recentSessionsSchema>;

/** GET /api/user/detailed-stats?summary=true. The week chart and subject shares, without the session log. */
export const studySummarySchema = z.object({
  dailyStudy: z.array(z.object({ date: z.string(), minutes: z.number() })),
  subjectBreakdown: z.array(z.object({ name: z.string(), color: z.string(), seconds: z.number(), minutes: z.number(), sessions: z.number() })),
  todayDate: z.string(),
  summary: z.object({ totalSessions: z.number(), activeDaysLast30: z.number(), avgSessionSeconds: z.number(), longestSessionSeconds: z.number() }),
});
export type StudySummary = z.infer<typeof studySummarySchema>;

/** One page of GET /api/quests?all=true&limit=. Fields beyond these stay on the row. `scheduledFor` is a date: quests have no time of day (G-3). */
export const questSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  description: z.string().nullable().optional(),
  difficulty: z.string().nullable().transform((val) => val ?? undefined).optional(),
  status: z.string(),
  scheduledFor: z.string().nullable(),
  subjectId: z.number().int().nullable(),
  goalId: z.number().int().nullable().optional(),
  targetMinutes: z.number().nullable().optional(),
  requiredMinutes: z.number().nullable().optional(),
  plannedMinutes: z.number().nullable().optional(),
  todaySeconds: z.number().optional(),
  elapsedSeconds: z.number().optional(),
  remainingMinutesEstimate: z.number().nullable().optional(),
  executionVersion: z.number().int().optional(),
  xpReward: z.number().optional(),
  sylphReward: z.number().optional(),
  subject: z.object({ id: z.number().int(), name: z.string(), code: z.string().nullable().optional(), color: z.string().nullable().optional() }).loose().nullable().optional(),
  goal: z.object({ id: z.number().int(), title: z.string(), color: z.string().nullable().optional(), targetDate: z.string().nullable().optional(), status: z.string().optional() }).loose().nullable().optional(),
  subjectNode: z.object({ id: z.number().int().optional(), title: z.string(), progressSeconds: z.number().optional(), requiredSeconds: z.number().optional(), isUnlocked: z.boolean().optional() }).loose().nullable().optional(),
}).loose();
export type Quest = z.infer<typeof questSchema>;
export const questPageSchema = z.object({ quests: z.array(questSchema), nextCursor: z.number().int().nullable() });
export type QuestPage = z.infer<typeof questPageSchema>;
/** GET /api/quests, one day. The date is the student's own, decided by the server. */
export const questDaySchema = z.array(questSchema);

/** GET /api/subjects. Active subjects only: `lib/subject-service` owns what active means. */
export const subjectsSchema = z.array(z.object({ id: z.number().int(), name: z.string(), code: z.string().nullable().optional(), color: z.string().nullable().optional(), todaySeconds: z.number().optional(), totalSeconds: z.number().optional() }).loose());
export type Subject = z.infer<typeof subjectsSchema>[number];

/** GET /api/goals. */
export const goalsSchema = z.array(z.object({ id: z.number().int(), title: z.string(), description: z.string().nullable().optional(), color: z.string().nullable().optional(), targetDate: z.string().nullable().optional(), subjectId: z.number().int().nullable().optional(), status: z.string().optional(), quests: z.array(z.object({ id: z.number().int(), status: z.string() })).optional() }).loose());
export type Goal = z.infer<typeof goalsSchema>[number];

/** GET /api/calendar/personal?start&end. `end` is exclusive. All-day events have no instant. */
export const calendarEventSchema = z.object({
  id: z.string(),
  title: z.string(),
  allDay: z.boolean(),
  startDate: z.string(),
  endDate: z.string(),
  startsAt: instant.nullable(),
  endsAt: instant.nullable(),
  category: z.string().optional(),
  occurrenceDate: z.string().nullable().optional(),
});
export type CalendarEvent = z.infer<typeof calendarEventSchema>;
export const calendarRangeSchema = z.object({ events: z.array(calendarEventSchema) });

/** GET /api/user/study-schedule. `enableHpPenalty` stays out of this on purpose: Sylf Native has no HP. */
export const studyScheduleSchema = z.object({ dailyGoalMinutes: z.number(), restDays: z.array(z.number()) });
export type StudySchedule = z.infer<typeof studyScheduleSchema>;

/** GET /api/planner/capabilities. The server's own idea of today, and whether AI planning is open to this person. */
export const plannerCapabilitiesSchema = z.object({ timezone: z.string(), today: z.string(), restDays: z.array(z.number()), studentWorkspace: z.object({ enabled: z.boolean() }).optional() });
export type PlannerCapabilities = z.infer<typeof plannerCapabilitiesSchema>;

/** GET /api/friends. `level` and `hunterRank` are null when a friend hides them, and `visible` says which of the other fields are real. */
export const friendsSchema = z.array(z.object({
  id: z.number().int(),
  name: z.string().nullable(),
  username: z.string(),
  hunterRank: z.string().nullable(),
  level: z.number().nullable(),
  todaySeconds: z.number(),
  isOnline: z.boolean(),
  isStudying: z.boolean(),
  activeSessionStartedAt: instant.nullable(),
  visible: z.object({ hours: z.boolean(), session: z.boolean(), online: z.boolean(), rank: z.boolean() }).optional(),
}));
export type Friend = z.infer<typeof friendsSchema>[number];
/** GET /api/friends/requests. */
export const friendRequestsSchema = z.array(z.object({ id: z.number().int(), sender: z.object({ id: z.number().int(), name: z.string().nullable(), username: z.string() }) }));
export type FriendRequest = z.infer<typeof friendRequestsSchema>[number];

/** GET /api/focus-party. One active party and any invitations, not a list of parties. No schedule and no running state: the summary carries neither. */
export const focusPartySchema = z.object({
  activeParty: z.object({ id: z.number().int(), name: z.string(), memberCount: z.number() }).nullable(),
  pendingInvites: z.array(z.object({ id: z.number().int(), partyName: z.string(), senderName: z.string().nullable(), senderUsername: z.string() })),
});
export type FocusParty = z.infer<typeof focusPartySchema>;

/** GET /api/achievements. */
export const achievementsSchema = z.object({ achievements: z.array(z.object({ id: z.string(), title: z.string(), description: z.string(), target: z.number(), currentProgress: z.number(), isClaimed: z.boolean(), category: z.string().optional(), rarity: z.string().optional(), reward: z.object({ type: z.string(), amount: z.number() }).optional() })) });
export type AchievementRecord = z.infer<typeof achievementsSchema>["achievements"][number];

/** GET /api/cosmetics. Names and rarity live in lib/cosmetics-catalog. */
export const cosmeticsSchema = z.object({
  cosmetics: z.array(z.object({ itemKey: z.string(), category: z.string() })),
  active: z.object({ activeTitle: z.string().nullable(), activeAvatar: z.string().nullable(), activeFrame: z.string().nullable(), activeNameColor: z.string().nullable() }).loose(),
});
export type Cosmetics = z.infer<typeof cosmeticsSchema>;

/** GET /api/acoustics. `audioUrl` is relative (G-8). */
export const soundsSchema = z.object({ tracks: z.array(z.object({ id: z.number().int(), title: z.string(), category: z.string(), audioUrl: z.string(), description: z.string().optional() })) });

/** GET /api/chats?limit=. Sylvie's threads. */
export const chatsSchema = z.object({ sessions: z.array(z.object({ id: z.number().int(), title: z.string() }).loose()), nextCursor: z.number().int().nullable() });
export type ChatThread = z.infer<typeof chatsSchema>["sessions"][number];
/** GET /api/system-messages?sessionId=&limit=. Newest first, from the server. */
/** A change Sylvie proposed. `token` is signed by the server and opaque here: it comes back unchanged to confirm, and is single use. */
export const pendingActionSchema = z.object({ token: z.string(), summary: z.string() });
export type PendingAction = z.infer<typeof pendingActionSchema>;
/** An image kept with a chat message. Its URL needs the signed-in session, so a screen draws it through `ChatImage`, never as a bare link. */
export const chatImageSchema = z.object({ index: z.number().int(), url: z.string(), name: z.string().optional(), mimeType: z.string().optional() });
export type ChatImage = z.infer<typeof chatImageSchema>;
export const chatMessagesSchema = z.object({ messages: z.array(z.object({ id: z.number().int(), content: z.string(), type: z.string(), pendingAction: pendingActionSchema.optional().catch(undefined), attachments: z.array(chatImageSchema).optional().catch(undefined) }).loose()) });

/**
 * Sylvie on the canvas (the chat route's `surface: "canvas"`): the steps she shows and the question she can end a turn on. They arrive as
 * `step` and `question` events while she works, and as `sylf-trail` / `sylf-question` trailers at the end of her stored reply. Both are model
 * output passed through the server, so each is checked here against the server's own bounds; anything else is dropped, never shown.
 */
export const SYLVIE_STEP_STATUSES = ["pending", "searching", "reading", "thinking", "done", "failed"] as const;
const canvasId = z.string().regex(/^[a-z0-9][\w-]{0,39}$/);
const line = (max: number) => z.string().min(1).max(max).refine((text) => !/[\n\r]/.test(text));
/** One `step` event: a step she just showed carries its title; an update carries only its id and status. */
export const sylvieStepEventSchema = z.object({ id: canvasId, title: line(80).optional(), detail: line(200).optional(), status: z.enum(SYLVIE_STEP_STATUSES), note: line(200).optional() });
export type SylvieStepEvent = z.infer<typeof sylvieStepEventSchema>;
export const sylvieStepSchema = sylvieStepEventSchema.extend({ title: line(80) });
export type SylvieStep = z.infer<typeof sylvieStepSchema>;
export type SylvieStepStatus = SylvieStep["status"];
/** The question her turn ended on. `answer` is what the student chose, once they have (stored replies only). */
export const sylvieQuestionSchema = z.object({ id: canvasId, text: line(300), choices: z.array(line(80)).max(5), allowFree: z.boolean(), answer: line(300).optional() });
export type SylvieQuestion = z.infer<typeof sylvieQuestionSchema>;
export const SYLVIE_STEP_LIMIT = 8;

/**
 * A page she found (a search result) or read on the web, for one of her steps when she named one (Stage 5). It arrives as a `source` event
 * while she works and in the `sylf-sources` trailer of her stored reply. Model and web output passed through the server, so it is checked
 * here: an absolute http(s) link only, the site a short line, the title one line. The app never fetches anything from it (no favicon, no
 * preview): it shows the site's initial, and the link opens only when the student presses it.
 */
const webLink = z.string().max(2048).regex(/^https?:\/\/[^\s]+$/i);
export const sylvieSourceSchema = z.object({ step: canvasId.optional(), url: webLink, site: line(100), title: line(120), read: z.literal(true).optional() });
export type SylvieSource = z.infer<typeof sylvieSourceSchema>;
/** Sources the server keeps with one reply: every result of her searches and every page she read. */
export const SYLVIE_SOURCE_LIMITS = { reply: 40 } as const;

/**
 * What the student's open windows show, sent with a canvas turn only after they agreed to share it (Stage 4). The app builds it from the
 * windows it may share (`sylvie-context.ts`) and keeps it inside the server's bounds; the server checks and bounds it again, and treats it as
 * untrusted reference data. `id` is the window's id on the canvas; `documentId` is the library document a Notes, PDFs or Whiteboard window shows.
 */
export const SYLVIE_WORKSPACE_TOOLS = ["notes", "pdfs", "whiteboard", "calculator", "timer", "resources"] as const;
export type SylvieWorkspaceTool = (typeof SYLVIE_WORKSPACE_TOOLS)[number];
export const SYLVIE_WORKSPACE_LIMITS = { windows: 12, title: 120, excerpt: 3_000, total: 16_000 } as const;
export interface SylvieWorkspaceWindow { id: string; tool: SylvieWorkspaceTool; title: string; excerpt?: string; page?: number; documentId?: string }
export interface SylvieWorkspace { focused: string | null; windows: SylvieWorkspaceWindow[] }

/**
 * The student's choices for a turn (Stage 6): how hard she thinks, and what she should make in the reply. The same allowlists as the server's
 * (`lib/ai/sylvie/turn-options.ts`), which checks them again; a choice it does not know is ignored there as if it were absent.
 */
export const SYLVIE_THINKING_LEVELS = ["instant", "low", "medium", "high"] as const;
export type SylvieThinking = (typeof SYLVIE_THINKING_LEVELS)[number];
export const SYLVIE_SKILLS = ["flashcards", "quiz", "diagram", "table", "chart", "checklist", "steps", "plot"] as const;
export type SylvieSkill = (typeof SYLVIE_SKILLS)[number];
export const SYLVIE_SKILL_LIMIT = 6;

/**
 * A window she asked the app to bring forward (`openWindow`): the calculator, timer or resources by name, or a note or PDF by a document the
 * workspace listed. Model output passed through the server, so it is checked here and again where it is acted on; anything else is dropped.
 */
const documentId = z.string().regex(/^[A-Za-z0-9][\w-]{0,63}$/);
export const sylvieActionSchema = z.union([
  z.object({ kind: z.literal("openWindow"), tool: z.enum(["calculator", "timer", "resources"]), reason: line(120).optional() }).strict(),
  z.object({ kind: z.literal("openWindow"), tool: z.enum(["notes", "pdfs"]), documentId, reason: line(120).optional() }).strict(),
]);
export type SylvieAction = z.infer<typeof sylvieActionSchema>;

/** GET /api/insights: what Sylvie noticed. Warnings are not included by the server, and there is no dismiss route, so these are read-only. */
export const insightsSchema = z.array(z.object({ id: z.number().int(), category: z.string(), content: z.string(), createdAt: z.string().optional() }).loose());
export type Insight = z.infer<typeof insightsSchema>[number];

/** GET /api/user/earned-this-week. What the ledgers credited since the student's own Monday. */
export const earnedThisWeekSchema = z.object({ xp: z.number(), sylph: z.number() });

/** GET /api/native/home. Consolidated Home (Today) bootstrap response matching the individual read contracts. */
export const homeBootstrapSchema = z.object({
  today: z.string(),
  stats: userStatsSchema,
  schedule: studyScheduleSchema,
  questsToday: questDaySchema,
  questsAll: questPageSchema,
  goals: goalsSchema,
  todayEvents: calendarRangeSchema,
  summary: studySummarySchema,
  subjects: subjectsSchema,
  weeklyQuest: weeklyQuestSchema,
  friends: friendsSchema,
  friendRequests: friendRequestsSchema,
  party: focusPartySchema,
  briefing: chatMessagesSchema,
  insights: insightsSchema,
}).loose();
export type HomeBootstrap = z.infer<typeof homeBootstrapSchema>;

/** GET /api/user/focus-backgrounds item and POST/PATCH response item. */
export const userFocusBackgroundSchema = z.object({
  id: z.number().int(),
  userId: z.number().int().optional(),
  name: z.string(),
  storagePath: z.string().optional(),
  signedUrl: z.string().nullable().optional(),
  mimeType: z.string().optional(),
  fileSize: z.number().optional(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
  aspectRatio: z.number().nullable().optional(),
  focalX: z.number(),
  focalY: z.number(),
  timerPosition: z.string(),
  layoutKey: z.string().optional(),
  createdAt: instant.optional(),
  updatedAt: instant.optional(),
}).loose();
export type UserFocusBackground = z.infer<typeof userFocusBackgroundSchema>;

/** Authoritative reward & progression settlement returned by PATCH /api/sessions. */
export const settlementSummarySchema = z.object({
  durationSeconds: z.number().optional(),
  breakSeconds: z.number().optional(),
  deltaSeconds: z.number().optional(),
  xpGained: z.number(),
  sylphGained: z.number(),
  totalSylphEarned: z.number(),
  questCompleted: z.boolean(),
  questXp: z.number(),
  questSylph: z.number(),
  hpHealed: z.number(),
  level: z.number(),
  currentXP: z.number().optional(),
  xpToNextLevel: z.number().optional(),
  hunterRank: z.string(),
  levelsGained: z.number(),
  didRankUp: z.boolean(),
  masteryGranted: z.union([z.number(), z.boolean()]),
  nodeProgress: z.union([
    z.number(),
    z.object({
      nodeId: z.number().int(),
      completedSeconds: z.number().optional(),
      requiredSeconds: z.number().optional(),
      unlocked: z.boolean().optional(),
    }),
  ]).nullable().optional(),
  alreadyClaimed: z.boolean().optional(),
}).loose();
export type SettlementSummary = z.infer<typeof settlementSummarySchema>;

/** Per-turn consent IDs resolved safely on the server. */
export interface SylvieFocus { questId?: number; subjectId?: number; goalId?: number }

/** Focus context payload accepted by POST /api/system-messages/chat and sanitized on the server. */
export interface SylvieFocusContext {
  questId?: number | null;
  subjectId?: number | null;
  goalId?: number | null;
  sessionMode?: string;
  phase?: string;
  elapsedSeconds?: number;
  targetSeconds?: number | null;
  includeQuest?: boolean;
  includeGoal?: boolean;
  includeTimer?: boolean;
  includeObjectives?: boolean;
  includeScratchpad?: boolean;
  objectives?: { title: string; completed: boolean }[];
  scratchpadExcerpt?: string;
}
