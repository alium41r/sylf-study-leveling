import type { ServerCategory, ServerChannel, ServerRole } from "./types";

export const SYLF_OFFICIAL_SERVER_ID = "srv-sylf-official";
export const SYLF_OFFICIAL_SERVER_NAME = "Sylf";
export const SYLF_OFFICIAL_OWNER_USERNAME = "d4rk";
export const SYLF_OFFICIAL_INVITE_CODE = "SYLF";
export const SYLF_OFFICIAL_ACCENT_HEX = "#7F68EC";

/** Internal Conversation.name prefix used to isolate official server channels from private DMs/groups. */
export const SYLF_CHANNEL_CONVO_PREFIX = "__sylf_srv__:";
export const SYLF_LEFT_MEMBERS_CONVO_NAME = `${SYLF_CHANNEL_CONVO_PREFIX}left_members`;

export const SYLF_OWNER_ROLE_ID = "role-sylf-owner";
export const SYLF_MEMBER_ROLE_ID = "role-sylf-member";

export const SYLF_OFFICIAL_ROLES: ServerRole[] = [
  {
    id: SYLF_OWNER_ROLE_ID,
    name: "Owner",
    colour: "#F59E0B",
    permissions: ["admin", "announcements", "moderate", "chat"],
  },
  {
    id: SYLF_MEMBER_ROLE_ID,
    name: "Member",
    colour: "#94A3B8",
    permissions: ["chat"],
  },
];

export const SYLF_OFFICIAL_CATEGORIES: ServerCategory[] = [
  {
    id: "sylf-cat-welcome",
    name: "Welcome",
    channels: [
      {
        id: "sylf-ch-announcements",
        name: "announcements",
        kind: "text",
        icon: "sparkles",
        topic: "Official Sylf updates, releases, and announcements",
        ownerOnly: true,
      },
      {
        id: "sylf-ch-introductions",
        name: "introductions",
        kind: "text",
        icon: "book",
        topic: "Say hi, share your goals, and meet fellow scholars",
      },
    ],
  },
  {
    id: "sylf-cat-community",
    name: "Community",
    channels: [
      {
        id: "sylf-ch-general",
        name: "general",
        kind: "text",
        topic: "Hang out, chat, and connect with everyone on Sylf",
      },
      {
        id: "sylf-ch-study-help",
        name: "study-help",
        kind: "text",
        icon: "code",
        topic: "Ask questions, swap notes, and help each other level up",
      },
      {
        id: "sylf-ch-accountability",
        name: "accountability",
        kind: "text",
        icon: "trophy",
        topic: "Daily check-ins, streaks, and study wins",
      },
    ],
  },
  {
    id: "sylf-cat-rooms",
    name: "Study Rooms",
    channels: [
      {
        id: "sylf-ch-study-lounge",
        name: "Study Lounge",
        kind: "focus",
        icon: "focus",
        topic: "Drop into a live Focus Room and study together",
      },
    ],
  },
];

export const SYLF_OFFICIAL_CHANNELS: ServerChannel[] = SYLF_OFFICIAL_CATEGORIES.flatMap(
  (c) => c.channels
);

export const SYLF_OFFICIAL_TEXT_CHANNELS: ServerChannel[] = SYLF_OFFICIAL_CHANNELS.filter(
  (c) => c.kind === "text"
);

export function isOfficialSylfServer(serverId: string | null | undefined): boolean {
  return serverId === SYLF_OFFICIAL_SERVER_ID;
}

export function isOfficialSylfOwnerUsername(username: string | null | undefined): boolean {
  return typeof username === "string" && username.trim().toLowerCase() === SYLF_OFFICIAL_OWNER_USERNAME;
}

export function getOfficialSylfChannel(channelId: string): ServerChannel | null {
  return SYLF_OFFICIAL_CHANNELS.find((c) => c.id === channelId) ?? null;
}

export function officialChannelConvoName(channelId: string): string {
  return `${SYLF_CHANNEL_CONVO_PREFIX}${channelId}`;
}

export function isOfficialSylfInviteInput(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();
  return (
    normalized === "sylf" ||
    normalized === "sylf-official" ||
    normalized === "srv-sylf-official" ||
    normalized.endsWith("/sylf") ||
    normalized.includes("invite=sylf")
  );
}
