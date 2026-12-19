import { PrivacyLevel } from "@/lib/privacy-types";

export type SheetId = "profile" | "security" | "privacy" | "connected" | "devices" | "danger";

export interface SessionItem {
  id: string;
  device: string;
  platform: string;
  location: string;
  lastActive: string;
  isCurrent: boolean;
  icon: string;
  createdAt: string;
}

export interface ConnectedAccountInfo {
  provider: string;
  isLinked: boolean;
  email?: string;
  username?: string;
  linkedAt?: string;
}

export interface Notice {
  tone: "success" | "error";
  message: string;
}

/** Facts the client already has. `null` means not known (still loading or not reported): it never counts against the score. */
export interface SecurityFacts {
  emailVerified: boolean | null;
  hasPassword: boolean | null;
  providerLinked: boolean | null;
  sessionCount: number | null;
}

export type SecurityCheckId = "email" | "password" | "provider" | "devices";

export interface SecurityCheck {
  id: SecurityCheckId;
  ok: boolean;
}

export interface SecurityRing {
  /** Checks whose answer is known. */
  checks: SecurityCheck[];
  passed: number;
  /** Known checks only. 0 means there is nothing honest to show. */
  total: number;
  /** First failing check the user can act on, or null. */
  next: { id: SecurityCheckId; sheet: SheetId; label: string } | null;
}

/** More active sessions than this reads as "review your devices". */
export const MAX_CALM_SESSIONS = 3;

export function securityRing(facts: SecurityFacts): SecurityRing {
  const checks: SecurityCheck[] = [];
  if (facts.emailVerified !== null) checks.push({ id: "email", ok: facts.emailVerified });
  if (facts.hasPassword !== null) checks.push({ id: "password", ok: facts.hasPassword });
  if (facts.providerLinked !== null) checks.push({ id: "provider", ok: facts.providerLinked });
  if (facts.sessionCount !== null) checks.push({ id: "devices", ok: facts.sessionCount <= MAX_CALM_SESSIONS });

  const failing = (id: SecurityCheckId) => checks.some((check) => check.id === id && !check.ok);
  let next: SecurityRing["next"] = null;
  if (failing("email")) next = { id: "email", sheet: "profile", label: "Verify email" };
  else if (failing("devices")) next = { id: "devices", sheet: "devices", label: "Review devices" };
  else if (failing("provider")) next = { id: "provider", sheet: "connected", label: "Link account" };

  return { checks, passed: checks.filter((check) => check.ok).length, total: checks.length, next };
}

/** Maps a hash (`#security`) or `?tab=` value to the sheet it should open. */
export function sheetFromKey(raw: string | null | undefined): SheetId | null {
  const key = (raw ?? "").replace(/^#/, "").split("?")[0].trim().toLowerCase();
  switch (key) {
    case "identity":
    case "profile":
    case "account":
      return "profile";
    case "security":
      return "security";
    case "privacy":
      return "privacy";
    case "connections":
    case "connected":
      return "connected";
    case "sessions":
    case "devices":
      return "devices";
    case "danger":
      return "danger";
    default:
      return null;
  }
}

export const PRIVACY_FIELDS = [
  { key: "profileVisibility", label: "Profile" },
  { key: "showOnlineStatus", label: "Online" },
  { key: "showCurrentSession", label: "Studying now" },
  { key: "showStudyHours", label: "Study hours" },
  { key: "showRank", label: "Rank" },
  { key: "showAchievements", label: "Achievements" },
  { key: "allowFriendRequests", label: "Friend requests" },
  { key: "allowDirectMessages", label: "Messages" },
] as const;

export const PRIVACY_LEVELS: { value: string; label: string }[] = [
  { value: PrivacyLevel.PUBLIC, label: "Public" },
  { value: PrivacyLevel.GROUPS, label: "Groups & friends" },
  { value: PrivacyLevel.FRIENDS, label: "Friends" },
  { value: PrivacyLevel.PRIVATE, label: "Only me" },
];

export function privacyLevelLabel(value: string | undefined): string {
  return PRIVACY_LEVELS.find((level) => level.value === value)?.label ?? "";
}

export function stripPrivacyMeta(data: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (key !== "id" && key !== "userId" && typeof value === "string") out[key] = value;
  }
  return out;
}

export function buildConnectionsMap(list: ConnectedAccountInfo[]): Record<string, ConnectedAccountInfo> {
  const map: Record<string, ConnectedAccountInfo> = {};
  for (const item of list) map[item.provider.toLowerCase()] = item;
  return map;
}
