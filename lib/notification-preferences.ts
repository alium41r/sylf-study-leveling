import { z } from "zod";

export const ACTIVE_NOTIFICATION_KEYS = [
  "levelRankPromotions",
  "streakMilestones",
  "unlockedAchievements",
  "questAssignments",
  "scheduledFocusReminders",
  "incomingFriendRequests",
  "groupActivity",
] as const;

export type ActiveNotificationPreferenceKey = (typeof ACTIVE_NOTIFICATION_KEYS)[number];

export interface NotificationPreferences {
  masterEnabled: boolean;

  // Progression & Milestones
  levelRankPromotions: boolean;
  streakMilestones: boolean;
  unlockedAchievements: boolean;

  // Study & Quest Management
  questAssignments: boolean;
  scheduledFocusReminders: boolean;

  // Social & Community
  incomingFriendRequests: boolean;
  groupActivity: boolean;

  /** @deprecated Kept optional only for compatibility with older callers/DB JSON. */
  aiStudyPlans?: boolean;
  /** @deprecated Kept optional only for compatibility with older callers/DB JSON. */
  directMessages?: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  masterEnabled: true,

  // Progression & Milestones
  levelRankPromotions: true,
  streakMilestones: true,
  unlockedAchievements: true,

  // Study & Quest Management
  questAssignments: true,
  scheduledFocusReminders: true,

  // Social & Community
  incomingFriendRequests: true,
  groupActivity: true,
};

export const NotificationPreferencesSchema = z.object({
  masterEnabled: z.boolean().optional(),
  levelRankPromotions: z.boolean().optional(),
  streakMilestones: z.boolean().optional(),
  unlockedAchievements: z.boolean().optional(),
  questAssignments: z.boolean().optional(),
  scheduledFocusReminders: z.boolean().optional(),
  incomingFriendRequests: z.boolean().optional(),
  groupActivity: z.boolean().optional(),
  // Tolerated for backward compatibility with older stored payloads or clients
  aiStudyPlans: z.boolean().optional(),
  directMessages: z.boolean().optional(),
});

/**
 * Merges raw stored JSON preferences with system defaults to guarantee
 * all active boolean keys are safely defined and typed.
 * Tolerates old stored DB JSON containing deprecated `directMessages` or `aiStudyPlans`.
 */
export function sanitizeNotificationPreferences(raw: unknown): NotificationPreferences {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }

  const data = raw as Record<string, unknown>;

  return {
    masterEnabled:
      typeof data.masterEnabled === "boolean"
        ? data.masterEnabled
        : DEFAULT_NOTIFICATION_PREFERENCES.masterEnabled,
    levelRankPromotions:
      typeof data.levelRankPromotions === "boolean"
        ? data.levelRankPromotions
        : DEFAULT_NOTIFICATION_PREFERENCES.levelRankPromotions,
    streakMilestones:
      typeof data.streakMilestones === "boolean"
        ? data.streakMilestones
        : DEFAULT_NOTIFICATION_PREFERENCES.streakMilestones,
    unlockedAchievements:
      typeof data.unlockedAchievements === "boolean"
        ? data.unlockedAchievements
        : DEFAULT_NOTIFICATION_PREFERENCES.unlockedAchievements,
    questAssignments:
      typeof data.questAssignments === "boolean"
        ? data.questAssignments
        : DEFAULT_NOTIFICATION_PREFERENCES.questAssignments,
    scheduledFocusReminders:
      typeof data.scheduledFocusReminders === "boolean"
        ? data.scheduledFocusReminders
        : DEFAULT_NOTIFICATION_PREFERENCES.scheduledFocusReminders,
    incomingFriendRequests:
      typeof data.incomingFriendRequests === "boolean"
        ? data.incomingFriendRequests
        : DEFAULT_NOTIFICATION_PREFERENCES.incomingFriendRequests,
    groupActivity:
      typeof data.groupActivity === "boolean"
        ? data.groupActivity
        : DEFAULT_NOTIFICATION_PREFERENCES.groupActivity,
  };
}

/** Alias matching cross-module contract naming. */
export const normalizeNotificationPreferences = sanitizeNotificationPreferences;

export function areAllNotificationCategoriesDisabled(prefs: NotificationPreferences): boolean {
  return ACTIVE_NOTIFICATION_KEYS.every((key) => !prefs[key]);
}

function isHardBlockedChat(upperType: string, lowerContent: string): boolean {
  return (
    upperType === "DIRECT_MESSAGE" ||
    upperType === "GROUP_CHAT" ||
    upperType === "MENTION" ||
    lowerContent.includes("[direct_message]") ||
    lowerContent.includes("[group_chat]") ||
    lowerContent.includes("sent you a direct message") ||
    lowerContent.includes("sent you a group chat")
  );
}

/**
 * Checks whether a notification of a given type and content should be displayed
 * according to the user's active notification preferences.
 *
 * Structured tag routing runs first so quest titles or HP alerts can never be
 * hijacked by unrelated category keywords.
 */
export function isNotificationAllowed(
  type: string,
  content: string = "",
  prefs: NotificationPreferences
): boolean {
  if (!prefs.masterEnabled) {
    return false;
  }

  const upperType = (type || "").toUpperCase();
  const normalizedContent = (content || "").replace(/\\n/g, "\n");
  const lowerContent = normalizedContent.toLowerCase();

  // 0. CHAT MESSAGES NEVER NOTIFY — hard block, before every toggle.
  if (isHardBlockedChat(upperType, lowerContent)) {
    return false;
  }

  // 1. Deterministic structured tag + explicit type routing
  if (
    lowerContent.includes("[quest_complete]") ||
    lowerContent.includes("[quest_failed]") ||
    lowerContent.includes("[quest]") ||
    lowerContent.includes("[goal]") ||
    lowerContent.includes("[timeline]") ||
    lowerContent.includes("[timeline compressed]") ||
    upperType === "QUEST"
  ) {
    return prefs.questAssignments;
  }

  if (
    lowerContent.includes("[achievement]") ||
    lowerContent.includes("[mastery]") ||
    lowerContent.includes("[apex]") ||
    upperType === "ACHIEVEMENT"
  ) {
    return prefs.unlockedAchievements;
  }

  if (lowerContent.includes("[level_up]") || upperType === "LEVEL_UP") {
    return prefs.levelRankPromotions;
  }

  if (
    lowerContent.includes("[hp_penalty]") ||
    lowerContent.includes("daily focus goal missed") ||
    lowerContent.includes("hp penalty intercepted") ||
    lowerContent.includes("missed goal shielded")
  ) {
    return prefs.streakMilestones;
  }

  if (
    lowerContent.includes("[streak]") ||
    upperType === "STREAK" ||
    lowerContent.includes("streak shield") ||
    lowerContent.includes("streak freeze")
  ) {
    return prefs.streakMilestones;
  }

  if (
    lowerContent.includes("[reminder]") ||
    lowerContent.includes("[calendar_reminder]") ||
    lowerContent.includes("[focus_reminder]") ||
    lowerContent.startsWith("calendar reminder ·") ||
    lowerContent.includes("calendar reminder")
  ) {
    return prefs.scheduledFocusReminders;
  }

  if (lowerContent.includes("[friend_request]") || upperType === "FRIEND_REQUEST") {
    return prefs.incomingFriendRequests;
  }

  if (
    lowerContent.includes("[group_added]") ||
    lowerContent.includes("[party_invite]") ||
    upperType === "GROUP_ADDED"
  ) {
    return prefs.groupActivity;
  }

  // 2. Legacy untagged row routing (ordered specifically to prevent hijacking)
  if (
    lowerContent.includes("quest completed") ||
    lowerContent.includes("quest complete") ||
    lowerContent.includes("quest failed") ||
    lowerContent.includes("new goal detected") ||
    lowerContent.includes("timeline compressed") ||
    lowerContent.includes("quest assignment") ||
    lowerContent.includes("quest deadline") ||
    (upperType === "WARNING" && (lowerContent.includes("quest") || lowerContent.includes("deadline")))
  ) {
    return prefs.questAssignments;
  }

  if (
    lowerContent.includes("syllabus node mastered") ||
    lowerContent.includes("apex keystone forged") ||
    lowerContent.includes("achievement") ||
    lowerContent.includes("title unlocked")
  ) {
    return prefs.unlockedAchievements;
  }

  if (
    lowerContent.includes("level up") ||
    lowerContent.includes("promoted to rank") ||
    lowerContent.includes("rank promotion") ||
    lowerContent.includes("rank up")
  ) {
    return prefs.levelRankPromotions;
  }

  if (
    lowerContent.includes("streak") ||
    lowerContent.includes("weekly mission") ||
    lowerContent.includes("weekly quest")
  ) {
    return prefs.streakMilestones;
  }

  if (
    lowerContent.includes("focus session") ||
    lowerContent.includes("pomodoro") ||
    lowerContent.includes("focus reminder")
  ) {
    return prefs.scheduledFocusReminders;
  }

  if (
    lowerContent.includes("friend request") ||
    lowerContent.includes("study buddy request")
  ) {
    return prefs.incomingFriendRequests;
  }

  if (
    lowerContent.includes("added you to the group") ||
    lowerContent.includes("study room")
  ) {
    return prefs.groupActivity;
  }

  // Legacy REWARD rows without a quest/mastery/apex/achievement marker
  if (upperType === "REWARD") {
    return prefs.unlockedAchievements;
  }

  // When all 7 active toggles are OFF, suppress standard notifications too (no mystery leaks)
  if (areAllNotificationCategoriesDisabled(prefs)) {
    return false;
  }

  // General system/info messages (e.g. welcome) remain visible when at least one category is active
  return true;
}

export type NotificationTone = "accent" | "success" | "warning" | "danger" | "neutral";

export interface FormattedNotification {
  label: string;
  tone: NotificationTone;
  title: string;
  detail: string | null;
  href: string | null;
}

function stripMarkdown(input: string): string {
  return input
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/(^|\s)\*([^*\n]+)\*(?=$|\s|[.,!?:;])/g, "$1$2")
    .replace(/^#{1,6}\s+/, "")
    .replace(/•/g, "·")
    .replace(/\s+/g, " ")
    .trim();
}

function stripLeadingEmoji(input: string): string {
  return input.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, "").trim();
}

function unquote(input: string): string {
  const trimmed = input.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function compactDetail(parts: Array<string | null | undefined>): string | null {
  const cleaned = parts
    .map((part) => (part ? stripMarkdown(part).replace(/\.$/, "").trim() : ""))
    .filter(Boolean);
  return cleaned.length > 0 ? cleaned.join(" · ") : null;
}

function compactWeeks(value: string): string {
  const match = value.match(/(\d+)\s*weeks?/i);
  return match ? `${match[1]}w` : value.trim();
}

function extractPenalty(text: string): string | null {
  const match = text.match(/-\s*(\d+)\s*HP/i);
  if (!match) return null;
  const amount = Number(match[1]);
  return amount > 0 ? `-${amount} HP` : null;
}

function extractRewards(text: string): string | null {
  const items: string[] = [];
  const xp = text.match(/\+\s*([\d,]+)\s*XP/i);
  const sylph = text.match(/\+\s*([\d,]+)\s*Sylph/i);
  const subjectSp = text.match(/\+\s*([\d,]+)\s*Subject SP/i);
  const sp = !subjectSp ? text.match(/\+\s*([\d,]+)\s*SP\b/i) : null;

  if (xp) items.push(`+${xp[1]} XP`);
  if (sylph) items.push(`+${sylph[1]} Sylph`);
  if (subjectSp) items.push(`+${subjectSp[1]} Subject SP`);
  if (sp) items.push(`+${sp[1]} SP`);
  return items.length > 0 ? items.join(" · ") : null;
}

function parseTagAndLines(rawContent: string): { tag: string | null; lines: string[]; body: string } {
  // Fix escaped literal newlines from older SQL strings missing E'...'
  const normalized = (rawContent || "").replace(/\\n/g, "\n").replace(/\r\n/g, "\n").trim();
  if (!normalized) return { tag: null, lines: [], body: "" };

  let tag: string | null = null;
  let body = normalized;

  const tagMatch = normalized.match(/^\[([A-Z0-9_ :\-]+)\]\s*/i);
  if (tagMatch) {
    tag = tagMatch[1].trim().toUpperCase().replace(/[\s\-]+/g, "_");
    body = normalized.slice(tagMatch[0].length).trim();
  }

  const lines = body
    .split("\n")
    .map((line) => stripMarkdown(line))
    .filter(Boolean);

  return { tag, lines, body };
}

/**
 * Formats both new minimal tagged notifications and legacy multi-line DB rows
 * into a concise badge, tone, single-line title, optional 1-line detail, and href.
 */
export function formatSystemNotification(n: { type: string; content: string }): FormattedNotification {
  const upperType = (n.type || "").toUpperCase();
  const { tag, lines, body } = parseTagAndLines(n.content || "");
  const joined = lines.join(" ");
  const lower = joined.toLowerCase();

  const firstRaw = lines[0] ? stripLeadingEmoji(lines[0]) : "";
  const secondRaw = lines[1] ? stripLeadingEmoji(lines[1]) : null;

  // ── Quest Complete (new & legacy) ──
  if (
    tag === "QUEST_COMPLETE" ||
    /^quest completed\b/i.test(firstRaw) ||
    /^quest complete\b/i.test(firstRaw)
  ) {
    if (tag === "QUEST_COMPLETE") {
      return {
        label: "QUEST",
        tone: "success",
        title: unquote(firstRaw) || "Quest completed",
        detail: secondRaw ? secondRaw.replace(/\.$/, "") : null,
        href: "/objectives",
      };
    }

    const colonMatch = firstRaw.match(/^quest completed(?:\s+early)?\s*:\s*(.+)$/i);
    const title = colonMatch
      ? unquote(colonMatch[1])
      : lines[1]
        ? unquote(lines[1])
        : "Quest completed";
    const isEarly = /early/i.test(joined);
    const rewards = extractRewards(body);
    return {
      label: "QUEST",
      tone: "success",
      title,
      detail: compactDetail([rewards, isEarly ? "Early" : null]),
      href: "/objectives",
    };
  }

  // ── Quest Failed (new & legacy) ──
  if (tag === "QUEST_FAILED" || /^quest failed\b/i.test(firstRaw)) {
    if (tag === "QUEST_FAILED") {
      const cleanedDetail = secondRaw
        ? secondRaw
            .replace(/\s*·\s*-0\s*HP/gi, "")
            .replace(/^-0\s*HP$/gi, "Missed deadline")
            .trim()
        : null;
      return {
        label: "QUEST",
        tone: "danger",
        title: unquote(firstRaw) || "Quest failed",
        detail: cleanedDetail || null,
        href: "/objectives",
      };
    }

    const isLate = /\blate\b/i.test(firstRaw);
    const quotedTitle = body.match(/"([^"]+)"/)?.[1];
    const title = quotedTitle || (lines[1] ? unquote(lines[1]) : "Quest failed");
    const penalty = extractPenalty(body);
    const shielded = /kamish'?s ward/i.test(body)
      ? "Shielded by Kamish's Ward"
      : /penalty is disabled/i.test(body)
        ? "HP penalty disabled"
        : null;
    const reason = isLate ? "Late" : !penalty && !shielded ? "Missed deadline" : null;
    return {
      label: "QUEST",
      tone: "danger",
      title,
      detail: compactDetail([reason, shielded || penalty]),
      href: "/objectives",
    };
  }

  // ── Goal Created (new & legacy) ──
  if (tag === "GOAL" || /^new goal detected\b/i.test(firstRaw)) {
    if (tag === "GOAL") {
      return {
        label: "GOAL",
        tone: "accent",
        title: unquote(firstRaw) || "Goal created",
        detail: secondRaw,
        href: "/objectives",
      };
    }

    const objective = body.match(/objective:\s*"?([^"\n]+)"?/i)?.[1]?.trim();
    const timelineLine = body.match(/timeline:\s*([^\n]+)/i)?.[1]?.trim();
    const effortLine = body.match(/effort level:\s*([^\n]+)/i)?.[1]?.trim();
    return {
      label: "GOAL",
      tone: "accent",
      title: objective || firstRaw || "Goal created",
      detail: compactDetail([timelineLine ? compactWeeks(timelineLine) : null, effortLine]),
      href: "/objectives",
    };
  }

  // ── Timeline Adjusted / Compressed (new & legacy) ──
  if (tag === "TIMELINE" || tag === "TIMELINE_COMPRESSED" || /^timeline compressed\b/i.test(firstRaw)) {
    if (tag === "TIMELINE") {
      return {
        label: "TIMELINE",
        tone: "warning",
        title: unquote(firstRaw) || "Timeline updated",
        detail: secondRaw,
        href: "/objectives",
      };
    }

    const goal = body.match(/goal:\s*"?([^"\n]+)"?/i)?.[1]?.trim();
    const weeks = body.match(/new timeline:\s*([^\n]+)/i)?.[1]?.trim();
    const effort = body.match(/new effort level:\s*([^\n]+)/i)?.[1]?.trim();
    return {
      label: "TIMELINE",
      tone: "warning",
      title: goal || unquote(firstRaw) || "Timeline updated",
      detail: compactDetail([weeks ? `Updated to ${compactWeeks(weeks)}` : null, effort]),
      href: "/objectives",
    };
  }

  // ── Mastery (new & legacy) ──
  if (tag === "MASTERY" || /^syllabus node mastered\b/i.test(firstRaw)) {
    if (tag === "MASTERY") {
      return {
        label: "MASTERY",
        tone: "success",
        title: unquote(firstRaw) || "Node mastered",
        detail: secondRaw,
        href: "/dashboard",
      };
    }

    const title = firstRaw.match(/^syllabus node mastered\s*:\s*(.+)$/i)?.[1] || "Node mastered";
    return {
      label: "MASTERY",
      tone: "success",
      title: unquote(title),
      detail: extractRewards(body) || secondRaw,
      href: "/dashboard",
    };
  }

  // ── Apex Keystone (new & legacy) ──
  if (tag === "APEX" || /^apex keystone forged\b/i.test(firstRaw)) {
    if (tag === "APEX") {
      return {
        label: "APEX",
        tone: "success",
        title: unquote(firstRaw) || "Apex Keystone forged",
        detail: secondRaw,
        href: "/dashboard",
      };
    }

    const title = firstRaw.match(/^apex keystone forged\s*:\s*(.+)$/i)?.[1] || "Apex Keystone forged";
    return {
      label: "APEX",
      tone: "success",
      title: unquote(title),
      detail: extractRewards(body) || secondRaw,
      href: "/dashboard",
    };
  }

  // ── Achievement (new & legacy) ──
  if (tag === "ACHIEVEMENT" || upperType === "ACHIEVEMENT" || /^achievement unlocked\b/i.test(firstRaw)) {
    if (tag === "ACHIEVEMENT" && lines.length >= 2) {
      return {
        label: "TROPHY",
        tone: "success",
        title: unquote(firstRaw),
        detail: secondRaw,
        href: "/settings/achievements",
      };
    }

    const unlocked = joined.match(/unlocked:\s*([^!.\n]+)(?:[!.]\s*claimed\s*(.+?)\.?)?$/i);
    if (unlocked) {
      return {
        label: "TROPHY",
        tone: "success",
        title: unquote(unlocked[1]),
        detail: unlocked[2] ? stripMarkdown(unlocked[2]).replace(/\.$/, "") : null,
        href: "/settings/achievements",
      };
    }

    return {
      label: "TROPHY",
      tone: "success",
      title: firstRaw.replace(/^achievement unlocked\s*:\s*/i, "") || "Achievement unlocked",
      detail: secondRaw,
      href: "/settings/achievements",
    };
  }

  // ── Level Up (new & legacy) ──
  if (tag === "LEVEL_UP" || upperType === "LEVEL_UP" || /^level up\b/i.test(firstRaw)) {
    if (tag === "LEVEL_UP") {
      return {
        label: "LEVEL UP",
        tone: "accent",
        title: firstRaw || "Level up",
        detail: secondRaw,
        href: "/dashboard",
      };
    }

    const levelMatch = joined.match(/reached\s+level\s+(\d+)/i);
    const rankMatch =
      joined.match(/→\s*([A-Z+]+-Rank)/i)?.[1] ||
      joined.match(/now a\s+([A-Z+]+-Rank)/i)?.[1] ||
      null;
    const title = levelMatch
      ? `Level ${levelMatch[1]}${rankMatch ? ` · ${rankMatch}` : ""}`
      : firstRaw || "Level up";
    return {
      label: "LEVEL UP",
      tone: "accent",
      title,
      detail: extractRewards(body) || secondRaw,
      href: "/dashboard",
    };
  }

  // ── HP Penalty / Daily Focus Goal Missed (NEVER badged STREAK!) ──
  if (
    tag === "HP_PENALTY" ||
    /^daily focus goal missed\b/i.test(firstRaw) ||
    /^hp penalty intercepted\b/i.test(firstRaw) ||
    /^missed goal shielded\b/i.test(firstRaw)
  ) {
    if (tag === "HP_PENALTY") {
      return {
        label: "ALERT",
        tone: "danger",
        title: firstRaw || "HP penalty",
        detail: secondRaw,
        href: "/dashboard",
      };
    }

    if (/daily focus goal missed/i.test(firstRaw)) {
      const logged = body.match(/logged\s+([\d]+m)/i)?.[1];
      const target = body.match(/daily target:\s*([\d]+m)/i)?.[1];
      const penalty = extractPenalty(body);
      return {
        label: "ALERT",
        tone: "danger",
        title: logged && target ? `Daily goal missed (${logged}/${target})` : "Daily goal missed",
        detail: penalty,
        href: "/dashboard",
      };
    }

    if (/missed goal shielded/i.test(firstRaw)) {
      const day = body.match(/for\s+(\d{4}-\d{2}-\d{2})/i)?.[1];
      return {
        label: "ALERT",
        tone: "danger",
        title: day ? `${day} shielded` : "Missed goal shielded",
        detail: "HP penalty negated",
        href: "/dashboard",
      };
    }

    const hpMatch = body.match(/current hp:\s*([\d/]+)/i)?.[1];
    return {
      label: "ALERT",
      tone: "danger",
      title: "HP penalty intercepted",
      detail: hpMatch ? `HP: ${hpMatch}` : secondRaw,
      href: "/dashboard",
    };
  }

  // ── Streak / Weekly Mission / Streak Shield (new & legacy) ──
  if (
    tag === "STREAK" ||
    upperType === "STREAK" ||
    /^weekly mission complete\b/i.test(firstRaw) ||
    /^weekly streak freeze\b/i.test(firstRaw) ||
    /^streak shield\b/i.test(firstRaw)
  ) {
    if (tag === "STREAK") {
      return {
        label: "STREAK",
        tone: "warning",
        title: firstRaw || "Streak updated",
        detail: secondRaw,
        href: "/dashboard",
      };
    }

    if (/weekly mission complete/i.test(firstRaw)) {
      const weeks = body.match(/now\s+(\d+)\s*week/i)?.[1];
      const title = weeks ? `Weekly goal hit · ${weeks}w streak` : "Weekly goal hit";
      return {
        label: "STREAK",
        tone: "warning",
        title,
        detail: extractRewards(body) || secondRaw,
        href: "/dashboard",
      };
    }

    if (/streak freeze/i.test(firstRaw)) {
      const weeks = body.match(/at\s+(\d+)\s*week/i)?.[1];
      return {
        label: "STREAK",
        tone: "warning",
        title: weeks ? `Streak protected · ${weeks}w streak` : "Streak protected",
        detail: "Freeze used",
        href: "/dashboard",
      };
    }

    if (/streak shield/i.test(firstRaw)) {
      return {
        label: "STREAK",
        tone: "warning",
        title: "Streak Shield used",
        detail: "Daily streak protected",
        href: "/dashboard",
      };
    }

    return {
      label: "STREAK",
      tone: "warning",
      title: firstRaw || "Streak updated",
      detail: secondRaw,
      href: "/dashboard",
    };
  }

  // ── Calendar / Focus Reminder (new & legacy) ──
  if (
    tag === "REMINDER" ||
    tag === "CALENDAR_REMINDER" ||
    tag === "FOCUS_REMINDER" ||
    lower.startsWith("calendar reminder ·")
  ) {
    if (tag === "REMINDER") {
      return {
        label: "REMINDER",
        tone: "accent",
        title: firstRaw || "Reminder",
        detail: secondRaw,
        href: "/calendar",
      };
    }

    const parts = firstRaw.split("·").map((p) => p.trim()).filter(Boolean);
    if (parts[0]?.toLowerCase() === "calendar reminder" && parts.length >= 2) {
      return {
        label: "REMINDER",
        tone: "accent",
        title: parts[1],
        detail: parts.slice(2).join(" · ") || null,
        href: "/calendar",
      };
    }

    return {
      label: "REMINDER",
      tone: "accent",
      title: firstRaw || "Reminder",
      detail: secondRaw,
      href: "/calendar",
    };
  }

  // ── Friend Request (new & legacy) ──
  if (tag === "FRIEND_REQUEST" || upperType === "FRIEND_REQUEST") {
    if (lines.length >= 2) {
      return {
        label: "FRIEND",
        tone: "accent",
        title: firstRaw,
        detail: secondRaw,
        href: "/social",
      };
    }

    const sentMatch = joined.match(/^(.+?)\s+sent you a friend request\.?$/i);
    if (sentMatch) {
      return {
        label: "FRIEND",
        tone: "accent",
        title: sentMatch[1].trim(),
        detail: "Sent you a friend request",
        href: "/social",
      };
    }

    const acceptedMatch = joined.match(/^(.+?)\s+accepted your friend request/i);
    if (acceptedMatch) {
      return {
        label: "FRIEND",
        tone: "success",
        title: acceptedMatch[1].trim(),
        detail: "Accepted your request",
        href: "/social",
      };
    }

    return {
      label: "FRIEND",
      tone: "accent",
      title: firstRaw || "Friend request",
      detail: secondRaw,
      href: "/social",
    };
  }

  // ── Group Added / Party Invite (new & legacy) ──
  if (tag === "GROUP_ADDED" || tag === "PARTY_INVITE" || upperType === "GROUP_ADDED") {
    if (lines.length >= 2) {
      return {
        label: "GROUP",
        tone: "accent",
        title: unquote(firstRaw),
        detail: secondRaw,
        href: "/social",
      };
    }

    const legacyAdded = joined.match(/^(.+?)\s+added you to the group\s+"?([^".]+)"?\.?$/i);
    if (legacyAdded) {
      return {
        label: "GROUP",
        tone: "accent",
        title: legacyAdded[2].trim(),
        detail: `Added by ${legacyAdded[1].trim()}`,
        href: "/social",
      };
    }

    return {
      label: tag === "PARTY_INVITE" ? "PARTY" : "GROUP",
      tone: "accent",
      title: unquote(firstRaw) || "Group update",
      detail: secondRaw,
      href: "/social",
    };
  }

  // ── Legacy AI Planner / Quota ──
  if (tag === "QUOTA:AI_PLANNER" || tag === "AI_PLANNER") {
    return {
      label: "PLANNER",
      tone: "warning",
      title: firstRaw || "Study plan update",
      detail: secondRaw,
      href: "/planner",
    };
  }

  // ── Welcome message (new & legacy) ──
  if (lower.includes("welcome to sylf") || lower.includes("qualifications of a player")) {
    return {
      label: "SYSTEM",
      tone: "neutral",
      title: "Welcome to Sylf",
      detail: "Set your first goal to get started.",
      href: "/objectives",
    };
  }

  // ── Type-based fallbacks ──
  if (upperType === "QUEST") {
    return {
      label: "QUEST",
      tone: "accent",
      title: firstRaw || "Quest update",
      detail: secondRaw,
      href: "/objectives",
    };
  }

  if (upperType === "REWARD") {
    return {
      label: "REWARD",
      tone: "success",
      title: firstRaw || "Reward claimed",
      detail: secondRaw,
      href: "/dashboard",
    };
  }

  if (upperType === "WARNING") {
    return {
      label: "ALERT",
      tone: "warning",
      title: firstRaw || "Alert",
      detail: secondRaw,
      href: "/dashboard",
    };
  }

  return {
    label: "SYSTEM",
    tone: "neutral",
    title: firstRaw || "Notification",
    detail: secondRaw,
    href: null,
  };
}
