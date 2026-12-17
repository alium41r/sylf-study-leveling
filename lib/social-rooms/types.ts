import type { SelectedPixelCompanion } from "@/lib/pixel-companion-contract";
import type { PrivacyLevel } from "@/lib/privacy-types";

// ─── Layout & Arrange ────────────────────────────────────────────

export type LayoutMode = "rooms" | "classic";
export type PanelMode = "apart" | "joined";

export type WidgetId =
  | "dock"
  | "you"
  | "channels"
  | "sidePanel"
  | "search"
  | "nowBox";

export type PerimeterSlotId =
  | "top-left"
  | "top-middle"
  | "top-right"
  | "left-top"
  | "left-middle"
  | "left-bottom"
  | "right-top"
  | "right-middle"
  | "right-bottom"
  | "bottom-left"
  | "bottom-middle"
  | "bottom-right";

export type SlotId = PerimeterSlotId | "channel-bottom";
export type SlotOrientation = "horizontal" | "vertical";
export type WidgetShowMode = "always" | "hover";
export type WidgetSize = "full" | "compact";

export interface WidgetConfig {
  visible: boolean;
  slot: SlotId;
  order: number;
  show: WidgetShowMode;
  size: WidgetSize;
}

export interface ArrangeState {
  mode: LayoutMode;
  panels: PanelMode;
  channelsWidth: number;
  widgets: Record<WidgetId, WidgetConfig>;
}

export type PresetId = "dock-below" | "dock-left" | "top-bar" | "chat-only";

// ─── Appearance ──────────────────────────────────────────────────

export type SocialThemeId =
  | "follow-aloft"
  | "dark"
  | "light"
  | "match-system"
  | "midnight"
  | "dim"
  | "ocean"
  | "forest"
  | "rose"
  | "paper"
  | "custom";

export type GradientId =
  | "aurora"
  | "sunset"
  | "lagoon"
  | "grape"
  | "ember"
  | "mint";

export interface SocialCustomTheme {
  ground: string;
  surface?: string;
}

export interface SocialAppearanceState {
  themeId: SocialThemeId;
  gradientId: GradientId | null;
  accentHex: string;
  textScale: number;
  customTheme?: SocialCustomTheme;
}

// ─── Folders ─────────────────────────────────────────────────────

export interface ChatFolder {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  conversationIds: number[];
  serverIds: string[];
  collapsed?: boolean;
  order: number;
}

// ─── Stories ─────────────────────────────────────────────────────

export type StoryKind = "picture" | "text" | "event";

export interface StoryEventRef {
  id: string;
  title: string;
  startsAt: string;
  kind?: string;
  location?: string;
}

export interface StoryItem {
  id: string;
  authorId: number;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl?: string | null;
  kind: StoryKind;
  imageDataUrl?: string;
  caption?: string;
  textBody?: string;
  backgroundHex?: string;
  eventRef?: StoryEventRef;
  audience: "friends" | "server" | "public";
  createdAt: number;
  expiresAt: number;
  viewedByMe?: boolean;
}

// ─── Servers & DSL ───────────────────────────────────────────────

export type ServerChannelKind = "text" | "voice" | "focus";

export interface ServerRole {
  id: string;
  name: string;
  colour: string;
  permissions?: string[];
}

export interface ServerChannel {
  id: string;
  name: string;
  kind: ServerChannelKind;
  icon?: string;
  topic?: string;
  slowmodeSeconds?: number;
  private?: boolean;
  ownerOnly?: boolean;
}

export interface ServerCategory {
  id: string;
  name: string;
  collapsed?: boolean;
  channels: ServerChannel[];
}

export interface ServerMessage {
  id: string;
  channelId: string;
  authorId: number;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl?: string | null;
  content: string;
  createdAt: number;
  editedAt?: number;
  replyToId?: string;
}

export interface ServerMemberSummary {
  id: number;
  name: string | null;
  username: string;
  avatarUrl?: string | null;
  hunterRank?: string | null;
  level?: number | null;
  isOnline: boolean;
  isStudying?: boolean;
  activeSessionStartedAt?: string | null;
  roleId: string;
  characterConfig?: Record<string, unknown> | null;
}

export interface StudyServer {
  id: string;
  name: string;
  icon?: string;
  accentHex?: string;
  ownerId: number;
  ownerUsername?: string;
  isOfficial?: boolean;
  inviteCode: string;
  roles: ServerRole[];
  categories: ServerCategory[];
  nicknames: Record<number, string>;
  messages: Record<string, ServerMessage[]>;
  memberCount?: number;
  onlineCount?: number;
  members?: ServerMemberSummary[];
  channelConversationIds?: Record<string, number>;
  createdAt: number;
}

export interface DslDiagnostic {
  line: number;
  column: number;
  severity: "error" | "warning";
  message: string;
}

export type DslTokenType =
  | "keyword"
  | "identifier"
  | "string"
  | "number"
  | "property"
  | "punctuation"
  | "comment"
  | "whitespace"
  | "unknown";

export interface DslToken {
  type: DslTokenType;
  value: string;
  line: number;
  column: number;
}

export interface ParsedServerDsl {
  ok: boolean;
  name: string;
  icon?: string;
  accentHex?: string;
  roles: ServerRole[];
  categories: ServerCategory[];
  diagnostics: DslDiagnostic[];
  tokens: DslToken[];
}

// ─── Profile Card, Voice & Locale Preferences ────────────────────

export type PresenceStatus =
  | "online"
  | "studying"
  | "idle"
  | "dnd"
  | "invisible";

export type StatusClearAfter = "never" | "30m" | "1h" | "4h" | "today";

export interface ProfileCardPrefs {
  topColor: string | null;
  bottomColor: string | null;
  status: PresenceStatus;
  customStatusText: string;
  clearAfter: StatusClearAfter;
  statusExpiresAt: number | null;
  bioDraft?: string;
  showSteamBadge?: boolean;
}

export interface VoicePrefs {
  muted: boolean;
  deafened: boolean;
  inputDeviceId: string;
  outputDeviceId: string;
  inputVolume: number;
  outputVolume: number;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  pushToTalk: boolean;
  pushToTalkKey: string;
}

export interface LocalePrefs {
  language: string;
  timeFormat: "12h" | "24h";
  compactTimestamps: boolean;
}

// ─── Shared Social UI Prop & Data Contracts ──────────────────────

export interface SocialFriend {
  friendshipId: number;
  id: number;
  name: string | null;
  username: string;
  visible?: {
    hours: boolean;
    session: boolean;
    online: boolean;
    rank: boolean;
  };
  hunterRank: string | null;
  level: number | null;
  totalStudyMinutes: number;
  totalStudySeconds: number;
  todayMinutes: number;
  todaySeconds: number;
  completedTodaySeconds?: number;
  isOnline: boolean;
  isStudying: boolean;
  activeSessionStartedAt: string | null;
  avatarUrl: string | null;
  activeAvatar: string;
  activeFrame: string;
  activeTitle: string | null;
  activeAura?: string;
  characterConfig?: Record<string, unknown> | null;
  companion?: SelectedPixelCompanion;
  bio?: string | null;
  streakDays?: number;
  lastSeenAt: string | null;
}

export interface SocialFriendRequest {
  id: number;
  senderId?: number;
  receiverId?: number;
  status?: string;
  sender: {
    id: number;
    name: string | null;
    username: string;
    hunterRank: string;
    level: number;
    avatarUrl?: string | null;
    activeAvatar?: string;
    activeFrame?: string;
    activeTitle?: string;
    characterConfig?: Record<string, unknown> | null;
    companion?: SelectedPixelCompanion;
    createdAt?: string;
  };
  createdAt?: string;
}

export interface SocialConversationParticipant {
  id: number;
  name: string | null;
  username: string;
  hunterRank: string;
  level?: number;
  avatarUrl?: string | null;
  activeAvatar?: string;
  activeFrame?: string;
  characterConfig?: Record<string, unknown> | null;
  companion?: SelectedPixelCompanion;
  isOnline: boolean;
}

export interface SocialConversation {
  id: number;
  name: string;
  avatarUrl?: string | null;
  isGroup: boolean;
  hasUnread: boolean;
  participants: SocialConversationParticipant[];
  lastMessage: {
    content: string;
    senderName: string;
    senderId: number;
    createdAt: string;
  } | null;
  updatedAt: string;
}

export type SocialPrivacyLevelValue = `${PrivacyLevel}`;

export interface SocialPrivacySummary {
  profileVisibility: SocialPrivacyLevelValue;
  showOnlineStatus: SocialPrivacyLevelValue;
  showCurrentSession: SocialPrivacyLevelValue;
  showStudyHours: SocialPrivacyLevelValue;
  showRank: SocialPrivacyLevelValue;
  showAchievements: SocialPrivacyLevelValue;
  allowFriendRequests: SocialPrivacyLevelValue;
  allowDirectMessages: SocialPrivacyLevelValue;
}

export type SocialView =
  | { kind: "friends" }
  | { kind: "dm"; conversationId: number }
  | { kind: "server"; serverId: string; channelId: string };

export type MobileBrowseSpace =
  | { kind: "dms" }
  | { kind: "server"; serverId: string };

export type MobileScreenStage = "browse" | "chat";

export type SocialSettingsTab =
  | "account"
  | "profile"
  | "connections"
  | "privacy"
  | "appearance"
  | "voice"
  | "notifications"
  | "language"
  | "about";

export type SocialModalState =
  | null
  | { kind: "settings"; tab: SocialSettingsTab }
  | { kind: "create-server"; initialTab?: "fresh" | "code" | "join" }
  | { kind: "create-folder" }
  | { kind: "new-story"; initialTab?: StoryKind }
  | { kind: "view-story"; storyId: string }
  | { kind: "add-friend" }
  | { kind: "friend-requests" }
  | { kind: "new-dm" }
  | { kind: "invite"; serverId: string }
  | { kind: "profile-popover"; userId: number };
