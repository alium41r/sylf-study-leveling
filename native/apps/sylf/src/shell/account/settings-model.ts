import type { IconName } from "@sylf/design-system";
import { lookOf } from "../profile/look";

export type SettingsSectionId =
  | "profile"
  | "appearance"
  | "study"
  | "notifications"
  | "privacy"
  | "security"
  | "leaving";

export type SettingsGroupId = "general" | "preferences" | "access";

export interface SettingsSectionMeta {
  id: SettingsSectionId;
  label: string;
  icon: IconName;
  group: SettingsGroupId;
  tone?: "ink" | "critical";
}

export const SETTINGS_GROUPS: { id: SettingsGroupId; label: string }[] = [
  { id: "general", label: "General" },
  { id: "preferences", label: "Preferences" },
  { id: "access", label: "Account" },
];

export const SETTINGS_SECTIONS: SettingsSectionMeta[] = [
  { id: "profile", label: "Profile", icon: "user", group: "general" },
  { id: "appearance", label: "Appearance", icon: "palette", group: "general" },
  { id: "study", label: "Study", icon: "today", group: "general" },
  { id: "notifications", label: "Notifications", icon: "bell", group: "preferences" },
  { id: "privacy", label: "Privacy", icon: "eye", group: "preferences" },
  { id: "security", label: "Security", icon: "shield", group: "access" },
  { id: "leaving", label: "Reset & delete", icon: "warning", group: "access", tone: "critical" },
];

export const DEFAULT_SECTION: SettingsSectionId = "profile";

/** Keyboard arrow/Home/End index navigation inside the Settings vertical rail. */
export function nextSettingsRailIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === "ArrowDown") return current < 0 || current >= count - 1 ? 0 : current + 1;
  if (key === "ArrowUp") return current <= 0 || current >= count ? count - 1 : current - 1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/** Device IANA timezone if available in the runtime environment. */
export function deviceTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

export function timezoneDiffers(accountTimezone: string | null | undefined, detectedZone: string | null): boolean {
  if (!detectedZone) return false;
  return Boolean(accountTimezone && accountTimezone !== detectedZone);
}

/** Concise one-line look summary for the Profile row (zero extra prose). */
export function summarizeCosmetics(profile: {
  activeTitle?: string | null;
  activeFrame?: string | null;
  activeNameColor?: string | null;
}): string {
  const look = lookOf(profile);
  const parts: string[] = [];
  if (look.title && look.title !== "Novice") parts.push(look.title);
  if (profile.activeFrame && !/^(none|default|frame_default)$/i.test(profile.activeFrame)) parts.push("Framed");
  if (profile.activeNameColor && !/^(none|default|color_default)$/i.test(profile.activeNameColor)) parts.push("Tinted");
  return parts.length ? parts.join(" · ") : "Default";
}

export function countSocialLinks(links: Record<string, string | null | undefined> | null | undefined): number {
  if (!links) return 0;
  return Object.values(links).filter((value) => typeof value === "string" && value.trim().length > 0).length;
}

export function summarizeSocialLinks(links: Record<string, string | null | undefined> | null | undefined): string {
  const count = countSocialLinks(links);
  if (count === 0) return "None added";
  return count === 1 ? "1 link" : `${count} links`;
}

export function modeLabel(mode: "system" | "light" | "dark"): string {
  return mode === "light" ? "Day" : mode === "dark" ? "Night" : "Auto";
}

export function validatePasswordFields(draft: { current: string; next: string; confirm: string }): {
  next: string | null;
  confirm: string | null;
} {
  let next: string | null = null;
  if (draft.next && draft.next.length < 6) next = "Use at least 6 characters.";
  else if (draft.next && draft.current && draft.next === draft.current) next = "Choose a different password.";
  const confirm = draft.confirm && draft.confirm !== draft.next ? "Passwords do not match." : null;
  return { next, confirm };
}

export function validatePasswordChange(draft: { current: string; next: string; confirm: string }): string | null {
  const fields = validatePasswordFields(draft);
  return fields.next ?? fields.confirm;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmailChange(next: string, current?: string | null): string | null {
  const trimmed = next.trim();
  if (!trimmed) return "Enter an email address.";
  if (!EMAIL_PATTERN.test(trimmed)) return "Enter a valid email address.";
  if (current && trimmed.toLowerCase() === current.trim().toLowerCase()) return "Enter a different email address.";
  return null;
}

/** Server only accepts password verification when the account is both unverified and has a password set. */
export function verificationMethod(stats: { verificationStatus?: string | null; hasPassword?: boolean | null }): "password" | "code" {
  return stats.verificationStatus === "UNVERIFIED" && stats.hasPassword !== false ? "password" : "code";
}
