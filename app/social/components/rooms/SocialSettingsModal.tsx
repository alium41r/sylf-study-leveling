"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  Bell,
  Check,
  CreditCard,
  Download,
  ExternalLink,
  GripVertical,
  Info,
  Languages,
  Link2,
  LogOut,
  Mic,
  Palette,
  Plus,
  Shield,
  ShieldCheck,
  Smile,
  Sparkles,
  User,
  Volume2,
  X,
} from "lucide-react";
import {
  MOTION_SPRING,
  backdropVariants,
  bottomSheetVariants,
  fadeVariants,
  modalDialogVariants,
  tabContentVariants,
} from "@/lib/motion";
import { useAuth, type UserStats } from "@/app/components/AuthProvider";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import { UserAvatar } from "@/app/components/UserAvatar";
import { invalidateClientCache } from "@/lib/client-data-cache";
import type { NotificationPreferences } from "@/lib/notification-preferences";
import { PrivacyLevel } from "@/lib/privacy-types";
import {
  PROFILE_COLOR_PAIRS,
  SOCIAL_ACCENT_SWATCHES,
  SOCIAL_GRADIENTS,
  SOCIAL_THEMES,
  clampTextScale,
  computeStatusExpiry,
  contrastRatio,
  loadArrangeState,
  loadFolders,
  loadStories,
  type ArrangeState,
  type ChatFolder,
  type GradientId,
  type LayoutMode,
  type LocalePrefs,
  type PresenceStatus,
  type ProfileCardPrefs,
  type SocialAppearanceState,
  type SocialPrivacyLevelValue,
  type SocialPrivacySummary,
  type SocialSettingsTab,
  type SocialThemeId,
  type StatusClearAfter,
  type StoryItem,
  type StudyServer,
  type VoicePrefs,
} from "@/lib/social-rooms";
import { getSocialRootCssVars, useIsMounted } from "./ServerModal";
import styles from "./SocialSettingsModal.module.css";
import { useSuperSimple } from "@/app/components/super-simple";

export interface SocialSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: SocialSettingsTab;
  onTabChange: (tab: SocialSettingsTab) => void;
  layoutMode: LayoutMode;
  onChangeLayoutMode: (mode: LayoutMode) => void;
  onEnterArrange: () => void;
  appearance: SocialAppearanceState;
  onChangeAppearance: (next: SocialAppearanceState) => void;
  profileCard: ProfileCardPrefs;
  onChangeProfileCard: (next: ProfileCardPrefs) => void;
  voicePrefs: VoicePrefs;
  onChangeVoicePrefs: (next: VoicePrefs) => void;
  localePrefs: LocalePrefs;
  onChangeLocalePrefs: (next: LocalePrefs) => void;
  privacy: SocialPrivacySummary | null;
  onPrivacyChange: (next: SocialPrivacySummary) => void;
  servers: StudyServer[];
  onUpdateServerNickname: (serverId: string, nickname: string) => void;
  folders?: ChatFolder[];
  stories?: StoryItem[];
  arrange?: ArrangeState;
}

interface ConnectionItem {
  provider: string;
  isLinked: boolean;
  email?: string | null;
  username?: string | null;
  linkedAt?: string | null;
}

const PRESENCE_OPTIONS: Array<{ id: PresenceStatus; label: string; color: string }> = [
  { id: "online", label: "Online", color: "#22c55e" },
  { id: "studying", label: "Studying", color: "#3b82f6" },
  { id: "idle", label: "Idle", color: "#f59e0b" },
  { id: "dnd", label: "Do not disturb", color: "#ef4444" },
  { id: "invisible", label: "Invisible", color: "#64748b" },
];

const CLEAR_AFTER_OPTIONS: Array<{ value: StatusClearAfter; label: string }> = [
  { value: "never", label: "Don't clear" },
  { value: "today", label: "Today" },
  { value: "4h", label: "4 hours" },
  { value: "1h", label: "1 hour" },
  { value: "30m", label: "30 minutes" },
];

const STATUS_EMOJIS = [
  "📚", "🎯", "⚡", "🔥", "☕", "🎧",
  "🧠", "💻", "📝", "🚀", "🌙", "✨",
  "🎮", "🏆", "🧪", "💤", "🤝", "🎵",
];

const PRIVACY_LEVEL_OPTIONS: Array<{ value: SocialPrivacyLevelValue; label: string }> = [
  { value: PrivacyLevel.PRIVATE, label: "Only me" },
  { value: PrivacyLevel.FRIENDS, label: "Friends" },
  { value: PrivacyLevel.GROUPS, label: "Friends & groups" },
  { value: PrivacyLevel.PUBLIC, label: "Everyone" },
];

const DM_PRIVACY_OPTIONS: Array<{ value: SocialPrivacyLevelValue; label: string }> = [
  { value: PrivacyLevel.FRIENDS, label: "Only friends" },
  { value: PrivacyLevel.GROUPS, label: "Friends & shared servers" },
  { value: PrivacyLevel.PUBLIC, label: "Anyone on Sylf" },
  { value: PrivacyLevel.PRIVATE, label: "Nobody" },
];

const PRIVACY_FIELDS: Array<{
  key: keyof SocialPrivacySummary;
  label: string;
  description: string;
  isDm?: boolean;
}> = [
  {
    key: "allowDirectMessages",
    label: "Who can message you",
    description: "Controls direct message requests in Social Rooms.",
    isDm: true,
  },
  {
    key: "allowFriendRequests",
    label: "Friend requests",
    description: "Who is allowed to send you a friend request.",
  },
  {
    key: "profileVisibility",
    label: "Profile visibility",
    description: "Who can view your scholar profile card and bio.",
  },
  {
    key: "showOnlineStatus",
    label: "Online status",
    description: "Show when you are active in Social Rooms.",
  },
  {
    key: "showCurrentSession",
    label: "Current study session",
    description: "Display your live Focus timer and studying indicator.",
  },
  {
    key: "showStudyHours",
    label: "Study hours",
    description: "Show total and daily study hours on your card.",
  },
  {
    key: "showRank",
    label: "Rank & level",
    description: "Show your Hunter Rank badge and level.",
  },
  {
    key: "showAchievements",
    label: "Achievements",
    description: "Allow others to browse your unlocked achievements.",
  },
];

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: SocialSettingsTab; label: string; icon: React.ComponentType<{ size?: number }> }>;
}> = [
  {
    label: "ACCOUNT",
    items: [
      { id: "account", label: "My account", icon: User },
      { id: "profile", label: "My profile", icon: CreditCard },
      { id: "connections", label: "Connections", icon: Link2 },
      { id: "privacy", label: "Privacy", icon: ShieldCheck },
    ],
  },
  {
    label: "APP",
    items: [
      { id: "appearance", label: "Appearance", icon: Palette },
      { id: "voice", label: "Voice and video", icon: Mic },
      { id: "notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "SYLF",
    items: [
      { id: "language", label: "Language", icon: Languages },
      { id: "about", label: "About", icon: Info },
    ],
  },
];

const LANGUAGE_OPTIONS = [
  { code: "en-US", label: "English (US)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "es-ES", label: "Español" },
  { code: "fr-FR", label: "Français" },
  { code: "de-DE", label: "Deutsch" },
  { code: "ja-JP", label: "日本語" },
];

function maskEmailAddress(email: string): string {
  const atIndex = email.indexOf("@");
  if (atIndex <= 0) return "•••••";
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"•".repeat(Math.max(5, local.length - visible.length))}${domain}`;
}

function presenceDotColor(status: PresenceStatus): string {
  return PRESENCE_OPTIONS.find((p) => p.id === status)?.color ?? "#22c55e";
}

function formatProviderName(provider: string): string {
  if (!provider) return "Provider";
  return provider.charAt(0).toUpperCase() + provider.slice(1).toLowerCase();
}

const SIMPLE_SETTINGS_TABS: ReadonlySet<SocialSettingsTab> = new Set<SocialSettingsTab>([
  "account",
  "profile",
  "privacy",
  "notifications",
]);

export function SocialSettingsModal(props: SocialSettingsModalProps) {
  const { isOpen, onClose } = props;
  const titleId = useId();
  const isMounted = useIsMounted();
  const reducedMotion = useReducedMotion() ?? false;
  const isMobile = useSyncExternalStore(
    subscribeMobileMedia,
    getMobileMediaSnapshot,
    () => false
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const dialogVariants = reducedMotion
    ? fadeVariants
    : isMobile
      ? bottomSheetVariants
      : modalDialogVariants;

  if (!isMounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="social-settings-overlay"
          className={styles.overlay}
          style={getSocialRootCssVars()}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          <motion.div
            className={styles.backdrop}
            variants={backdropVariants}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            variants={dialogVariants}
            className={`${styles.dialog} ${styles.motionDialog}`}
            onClick={(e) => e.stopPropagation()}
          >
            <SettingsModalBody key="open" titleId={titleId} {...props} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

function subscribeMobileMedia(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia("(max-width: 767px)");
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function getMobileMediaSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(max-width: 767px)").matches;
}

function SettingsModalBody(props: SocialSettingsModalProps & { titleId: string }) {
  const { simple } = useSuperSimple();
  const navGroups = simple
    ? NAV_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((i) => SIMPLE_SETTINGS_TABS.has(i.id)),
      })).filter((g) => g.items.length > 0)
    : NAV_GROUPS;
  const {
    titleId,
    onClose,
    activeTab,
    onTabChange,
    layoutMode,
    onChangeLayoutMode,
    onEnterArrange,
    appearance,
    onChangeAppearance,
    profileCard,
    onChangeProfileCard,
    voicePrefs,
    onChangeVoicePrefs,
    localePrefs,
    onChangeLocalePrefs,
    privacy,
    onPrivacyChange,
    servers,
    onUpdateServerNickname,
    folders,
    stories,
    arrange,
  } = props;

  const reducedMotion = useReducedMotion() ?? false;
  const { user, refreshStats, logout } = useAuth();
  const isMobileViewport = useSyncExternalStore(
    subscribeMobileMedia,
    getMobileMediaSnapshot,
    () => false
  );
  const [mobileView, setMobileView] = useState<"menu" | "detail">("detail");
  const [connections, setConnections] = useState<ConnectionItem[] | null>(null);
  const [connectionsError, setConnectionsError] = useState<string | null>(null);

  const handleSelectTab = (tab: SocialSettingsTab) => {
    onTabChange(tab);
    setMobileView("detail");
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/user/connections", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Unable to load connections");
        return res.json();
      })
      .then((data: { connections?: ConnectionItem[] }) => {
        if (!cancelled && Array.isArray(data.connections)) {
          setConnections(data.connections);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setConnectionsError(err instanceof Error ? err.message : "Failed to load connections");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    onClose();
    await logout();
  };

  return (
    <>
      <div className={styles.header} data-show-back={mobileView === "detail" ? "true" : "false"}>
        <div className={styles.headerLeft}>
          <button
            type="button"
            className={styles.backBtn}
            onClick={() => setMobileView("menu")}
            aria-label="Back to settings menu"
          >
            <ArrowLeft size={16} />
          </button>
          <h2 id={titleId} className={styles.headerTitle}>
            Your settings
          </h2>
        </div>

        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label="Close settings"
          autoFocus
        >
          <X size={18} />
        </button>
      </div>

      <div className={styles.body} data-mobile-view={mobileView}>
        {/* ─── Mobile Horizontal Tab Strip (<768px) ───────────── */}
        {isMobileViewport && (
          <nav className={styles.mobileTabStrip} aria-label="Settings sections">
            {navGroups.flatMap((group) =>
              group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    aria-current={active ? "page" : undefined}
                    className={`${styles.mobileTabBtn} ${active ? styles.mobileTabBtnActive : ""}`}
                  >
                    <Icon size={14} />
                    <span>{item.label}</span>
                  </button>
                );
              })
            )}
          </nav>
        )}

        {/* ─── Left Navigation Rail (>=768px) ─────────────────── */}
        {!isMobileViewport && (
          <aside className={styles.rail} aria-label="Settings categories">
            <div className={styles.railScroll}>
              {user && (
                <div className={styles.userMiniCard}>
                  <div className={styles.avatarWrap}>
                    <UserAvatar
                      src={user.avatarUrl}
                      name={user.name}
                      username={user.username}
                      size="md"
                      shape="circle"
                    />
                    <span
                      className={styles.presenceDot}
                      style={{ background: presenceDotColor(profileCard.status) }}
                      title={profileCard.status}
                    />
                  </div>
                  <div className={styles.userMeta}>
                    <span className={styles.userDisplay}>{user.name || user.username}</span>
                    <span className={styles.userHandle}>{user.username}</span>
                  </div>
                </div>
              )}

              {navGroups.map((group) => (
                <div key={group.label} className={styles.navGroup}>
                  <div className={styles.navGroupLabel} data-simple-hide>{group.label}</div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectTab(item.id)}
                        aria-current={active ? "page" : undefined}
                        className={`${styles.navBtn} ${active ? styles.navBtnActive : ""}`}
                      >
                        {active && (
                          <motion.span
                            layoutId={reducedMotion ? undefined : "settings-nav-marker"}
                            transition={MOTION_SPRING.pill}
                            className={styles.navMarker}
                            aria-hidden="true"
                          />
                        )}
                        <Icon size={15} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className={styles.railFooter}>
              <button type="button" className={styles.logoutBtn} onClick={handleLogout}>
                <LogOut size={15} />
                <span>Log out</span>
              </button>
              <Link href="/settings" onClick={onClose} className={styles.systemHubLink}>
                <span>Open System Hub</span>
                <ExternalLink size={12} />
              </Link>
            </div>
          </aside>
        )}

        {/* ─── Right Detail Pane ──────────────────────────────── */}
        <section aria-label="Settings detail" className={styles.detail}>
          <motion.div
            key={activeTab}
            variants={reducedMotion ? fadeVariants : tabContentVariants}
            initial="initial"
            animate="animate"
          >
          {activeTab === "account" && (
            <AccountTab
              user={user}
              refreshStats={refreshStats}
              onClose={onClose}
              appearance={appearance}
              profileCard={profileCard}
              voicePrefs={voicePrefs}
              localePrefs={localePrefs}
              servers={servers}
              folders={folders}
              stories={stories}
              arrange={arrange}
            />
          )}
          {activeTab === "profile" && (
            <ProfileTab
              key={user?.id ?? "anon"}
              user={user}
              refreshStats={refreshStats}
              profileCard={profileCard}
              onChangeProfileCard={onChangeProfileCard}
              connections={connections}
              onSwitchToConnections={() => handleSelectTab("connections")}
              servers={servers}
              onUpdateServerNickname={onUpdateServerNickname}
              onClose={onClose}
            />
          )}
          {activeTab === "connections" && (
            <ConnectionsTab
              connections={connections}
              error={connectionsError}
              onClose={onClose}
            />
          )}
          {activeTab === "privacy" && (
            <PrivacyTab
              privacy={privacy}
              onPrivacyChange={onPrivacyChange}
            />
          )}
          {activeTab === "appearance" && (
            <AppearanceTab
              layoutMode={layoutMode}
              onChangeLayoutMode={onChangeLayoutMode}
              onEnterArrange={() => {
                onClose();
                onEnterArrange();
              }}
              appearance={appearance}
              onChangeAppearance={onChangeAppearance}
            />
          )}
          {activeTab === "voice" && (
            <VoiceTab voicePrefs={voicePrefs} onChangeVoicePrefs={onChangeVoicePrefs} />
          )}
          {activeTab === "notifications" && <NotificationsTab />}
          {activeTab === "language" && (
            <LanguageTab localePrefs={localePrefs} onChangeLocalePrefs={onChangeLocalePrefs} />
          )}
          {activeTab === "about" && <AboutTab onClose={onClose} />}
          </motion.div>

          {isMobileViewport && (
            <div className={styles.mobileAccountFooter}>
              <Link href="/settings" onClick={onClose} className={styles.systemHubLink}>
                <span>Open System Hub</span>
                <ExternalLink size={12} />
              </Link>
              <button type="button" className={styles.logoutBtn} onClick={handleLogout}>
                <LogOut size={15} />
                <span>Log out</span>
              </button>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/* ─── Tab 1: My account ───────────────────────────────────────── */

function AccountTab({
  user,
  refreshStats,
  onClose,
  appearance,
  profileCard,
  voicePrefs,
  localePrefs,
  servers,
  folders,
  stories,
  arrange,
}: {
  user: UserStats | null;
  refreshStats: () => Promise<void>;
  onClose: () => void;
  appearance: SocialAppearanceState;
  profileCard: ProfileCardPrefs;
  voicePrefs: VoicePrefs;
  localePrefs: LocalePrefs;
  servers: StudyServer[];
  folders?: ChatFolder[];
  stories?: StoryItem[];
  arrange?: ArrangeState;
}) {
  const [showEmail, setShowEmail] = useState(false);
  const [displayName, setDisplayName] = useState(() => user?.name ?? "");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [exportedNote, setExportedNote] = useState<string | null>(null);

  const isDirty = Boolean(user) && displayName.trim() !== (user?.name ?? "");

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isDirty || saving) return;
    const trimmed = displayName.trim();
    if (!trimmed) {
      setFeedback({ ok: false, text: "Display name cannot be empty." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/user/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data.error || "Failed to update display name." });
        return;
      }
      await refreshStats();
      setFeedback({ ok: true, text: "Display name saved." });
    } catch {
      setFeedback({ ok: false, text: "Network error updating display name." });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadData = () => {
    const uid = user?.id ?? "local";
    const snapshot = {
      exportedAt: new Date().toISOString(),
      schema: "sylf.social.rooms.export.v1",
      account: user
        ? {
            id: user.id,
            username: user.username,
            name: user.name,
            hunterRank: user.hunterRank,
            level: user.level,
          }
        : null,
      arrange: arrange ?? (user ? loadArrangeState(uid) : null),
      appearance,
      profileCard,
      voicePrefs,
      localePrefs,
      folders: folders ?? (user ? loadFolders(uid) : []),
      servers,
      stories: stories ?? (user ? loadStories(uid) : []),
    };

    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `sylf-social-rooms-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setExportedNote("Snapshot downloaded.");
  };

  if (!user) {
    return (
      <div>
        <h3 className={styles.paneTitle}>My account</h3>
        <p className={styles.paneSubtitle}>Sign in to view and manage your Sylf account.</p>
      </div>
    );
  }

  return (
    <div>
      <h3 className={styles.paneTitle}>My account</h3>

      <div className={`${styles.section} ${styles.sectionFirst}`}>
        <div>
          <div className={styles.fieldLabel}>Username</div>
          <div className={styles.fieldValue}>{user.username}</div>
        </div>

        <div className={styles.fieldRow}>
          <div>
            <div className={styles.fieldLabel}>Email</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
              <span className={styles.fieldValue}>
                {showEmail ? user.email : maskEmailAddress(user.email)}
              </span>
              <button
                type="button"
                className={styles.inlineAction}
                onClick={() => setShowEmail((prev) => !prev)}
              >
                {showEmail ? "Hide" : "Show"}
              </button>
              {user.verificationStatus === "VERIFIED" ? (
                <span className={styles.verifiedBadge}>
                  <Check size={13} /> Verified
                </span>
              ) : (
                <span className={styles.unverifiedBadge}>Unverified</span>
              )}
            </div>
          </div>
          <Link href="/settings" onClick={onClose} className={styles.secondaryBtn}>
            Change
          </Link>
        </div>

        <form onSubmit={handleSaveDisplayName} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label htmlFor="social-display-name" className={styles.fieldLabel}>
            Display name
          </label>
          <input
            id="social-display-name"
            type="text"
            className={styles.input}
            value={displayName}
            maxLength={30}
            onChange={(e) => {
              setDisplayName(e.target.value);
              setFeedback(null);
            }}
          />
          <p className={styles.helperText}>Your username is @{user.username}.</p>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 2 }}>
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={!isDirty || saving}
            >
              {saving ? "Saving..." : "Save changes"}
            </button>
            {feedback && (
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: feedback.ok
                    ? "var(--aloft-positive, #22c55e)"
                    : "var(--aloft-critical, #ef4444)",
                }}
              >
                {feedback.text}
              </span>
            )}
          </div>
        </form>
      </div>

      <div className={styles.section}>
        <h4 className={styles.sectionHeading}>Two-factor sign-in</h4>
        <div className={styles.fieldRow}>
          <div>
            <div className={styles.fieldValue} style={{ fontSize: 13.5, fontWeight: 600 }}>
              Account security
            </div>
            <p className={styles.helperText}>
              Manage password, verification, and security settings in System Hub.
            </p>
          </div>
          <Link href="/settings" onClick={onClose} className={styles.primaryBtn}>
            <Shield size={14} />
            <span>Security</span>
          </Link>
        </div>
      </div>

      <div className={styles.section}>
        <h4 className={styles.sectionHeading}>Your data</h4>
        <div className={styles.fieldRow}>
          <div style={{ maxWidth: 420 }}>
            <div className={styles.fieldValue} style={{ fontSize: 13.5, fontWeight: 600 }}>
              A copy of your data
            </div>
            <p className={styles.helperText}>
              Export a JSON snapshot of your local Social Rooms layout, appearance, folders, servers, and stories.
            </p>
            {exportedNote && (
              <p className={styles.verifiedBadge} style={{ marginTop: 4 }}>
                <Check size={12} /> {exportedNote}
              </p>
            )}
          </div>
          <button type="button" className={styles.secondaryBtn} onClick={handleDownloadData}>
            <Download size={14} />
            <span>Download my data</span>
          </button>
        </div>

        <div className={styles.fieldRow} style={{ marginTop: 8 }}>
          <div style={{ maxWidth: 420 }}>
            <div className={styles.fieldValue} style={{ fontSize: 13.5, fontWeight: 600 }}>
              Delete account
            </div>
            <p className={styles.helperText}>
              Account deletion and recovery options are handled safely in System Settings.
            </p>
          </div>
          <Link href="/settings" onClick={onClose} className={styles.dangerBtn}>
            Delete account
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ─── Tab 2: My profile ───────────────────────────────────────── */

function ProfileTab({
  user,
  refreshStats,
  profileCard,
  onChangeProfileCard,
  connections,
  onSwitchToConnections,
  servers,
  onUpdateServerNickname,
  onClose,
}: {
  user: UserStats | null;
  refreshStats: () => Promise<void>;
  profileCard: ProfileCardPrefs;
  onChangeProfileCard: (next: ProfileCardPrefs) => void;
  connections: ConnectionItem[] | null;
  onSwitchToConnections: () => void;
  servers: StudyServer[];
  onUpdateServerNickname: (serverId: string, nickname: string) => void;
  onClose: () => void;
}) {
  const { openProfile } = useProfileModal();
  const [bio, setBio] = useState(() => user?.bio ?? profileCard.bioDraft ?? "");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [nicknameDrafts, setNicknameDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (user) {
      for (const srv of servers) {
        map[srv.id] = srv.nicknames[user.id] ?? "";
      }
    }
    return map;
  });

  const emojiPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showEmojiPicker) return;
    const onMouseDown = (e: MouseEvent) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [showEmojiPicker]);

  const topHex = profileCard.topColor;
  const bottomHex = profileCard.bottomColor;

  const updateCardField = (patch: Partial<ProfileCardPrefs>) => {
    const next: ProfileCardPrefs = { ...profileCard, ...patch };
    if (patch.clearAfter !== undefined || patch.customStatusText !== undefined) {
      next.statusExpiresAt = next.customStatusText.trim()
        ? computeStatusExpiry(next.clearAfter)
        : null;
    }
    onChangeProfileCard(next);
  };

  const handleSaveProfile = async () => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const nextCard: ProfileCardPrefs = {
        ...profileCard,
        bioDraft: bio.trim(),
        statusExpiresAt: profileCard.customStatusText.trim()
          ? computeStatusExpiry(profileCard.clearAfter)
          : null,
      };
      onChangeProfileCard(nextCard);

      if (user) {
        for (const srv of servers) {
          const draft = (nicknameDrafts[srv.id] ?? "").trim();
          const current = srv.nicknames[user.id] ?? "";
          if (draft !== current) {
            onUpdateServerNickname(srv.id, draft);
          }
        }
      }

      const res = await fetch("/api/profile/customization", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ bio: bio.trim() }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFeedback({ ok: false, text: data.error || "Failed to save bio." });
        return;
      }
      if (user?.username) {
        invalidateClientCache(`profile:${user.username.toLowerCase()}`);
        invalidateClientCache(`/api/profile/${user.username}`);
      }
      await refreshStats();
      setFeedback({ ok: true, text: "Profile saved." });
    } catch {
      setFeedback({ ok: false, text: "Network error saving profile." });
    } finally {
      setSaving(false);
    }
  };

  const linkedConnections = (connections ?? []).filter((c) => c.isLinked);
  const previewBannerBg = topHex ?? "color-mix(in oklab, var(--aloft-accent, var(--accent-primary)) 35%, var(--aloft-sunken, var(--surface-2)))";
  const previewCardBg = bottomHex
    ? `color-mix(in oklab, ${bottomHex} 24%, #12101a)`
    : "var(--aloft-sunken, var(--surface-2))";
  const previewBorder = bottomHex ?? "var(--aloft-line-strong, var(--border-subtle))";

  return (
    <div>
      <div className={styles.fieldRow} style={{ marginBottom: 18 }}>
        <h3 className={styles.paneTitle} style={{ margin: 0 }}>
          My profile
        </h3>
        {user && (
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => {
              onClose();
              openProfile(user.username, { mode: "customize" });
            }}
          >
            <Sparkles size={14} />
            <span>Open Full Profile Studio</span>
          </button>
        )}
      </div>

      <div className={styles.profileGrid}>
        <div className={styles.profileCol}>
          {/* PROFILE COLOURS */}
          <div>
            <div className={styles.sectionLabel}>PROFILE COLOURS</div>
            <div className={styles.colorPairRow} style={{ marginTop: 8 }}>
              <button
                type="button"
                className={`${styles.clearPairBtn} ${!topHex && !bottomHex ? styles.clearPairBtnActive : ""}`}
                onClick={() => updateCardField({ topColor: null, bottomColor: null })}
                title="Clear profile colours"
                aria-label="Clear profile colours"
              >
                <X size={14} />
              </button>

              {PROFILE_COLOR_PAIRS.map((pair) => {
                const isSelected =
                  topHex?.toLowerCase() === pair.top.toLowerCase() &&
                  bottomHex?.toLowerCase() === pair.bottom.toLowerCase();
                return (
                  <button
                    key={pair.id}
                    type="button"
                    title={pair.label}
                    aria-label={pair.label}
                    aria-pressed={isSelected}
                    className={`${styles.colorPairBtn} ${isSelected ? styles.colorPairBtnActive : ""}`}
                    style={{
                      background: `linear-gradient(180deg, ${pair.top} 0%, ${pair.top} 50%, ${pair.bottom} 50%, ${pair.bottom} 100%)`,
                    }}
                    onClick={() => updateCardField({ topColor: pair.top, bottomColor: pair.bottom })}
                  />
                );
              })}
            </div>

            <div className={styles.hexPickersRow}>
              <label className={styles.hexPickerPill}>
                <span
                  className={styles.hexSwatchBox}
                  style={{ background: topHex ?? "#0EA5E9" }}
                />
                <span>Top</span>
                <span className={styles.hexCode}>{(topHex ?? "#0EA5E9").toUpperCase()}</span>
                <input
                  type="color"
                  className={styles.hiddenColorInput}
                  value={topHex ?? "#0EA5E9"}
                  onChange={(e) =>
                    updateCardField({
                      topColor: e.target.value,
                      bottomColor: bottomHex ?? "#22C55E",
                    })
                  }
                  aria-label="Pick top profile colour"
                />
              </label>

              <label className={styles.hexPickerPill}>
                <span
                  className={styles.hexSwatchBox}
                  style={{ background: bottomHex ?? "#22C55E" }}
                />
                <span>Bottom</span>
                <span className={styles.hexCode}>{(bottomHex ?? "#22C55E").toUpperCase()}</span>
                <input
                  type="color"
                  className={styles.hiddenColorInput}
                  value={bottomHex ?? "#22C55E"}
                  onChange={(e) =>
                    updateCardField({
                      topColor: topHex ?? "#0EA5E9",
                      bottomColor: e.target.value,
                    })
                  }
                  aria-label="Pick bottom profile colour"
                />
              </label>
            </div>
          </div>

          {/* BADGES */}
          <div>
            <div className={styles.sectionLabel}>BADGES</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              {user && (
                <span className={styles.secondaryBtn} style={{ cursor: "default", fontSize: 12 }}>
                  Rank {user.hunterRank} · Lv. {user.level}
                </span>
              )}
              {linkedConnections.map((c) => (
                <span
                  key={c.provider}
                  className={styles.secondaryBtn}
                  style={{ cursor: "default", fontSize: 12 }}
                >
                  <Check size={12} />
                  <span>{formatProviderName(c.provider)}</span>
                </span>
              ))}
              <button
                type="button"
                className={styles.secondaryBtn}
                style={{ fontSize: 12 }}
                onClick={onSwitchToConnections}
              >
                <Link2 size={12} />
                <span>{linkedConnections.length > 0 ? "Manage connections" : "Connect accounts"}</span>
              </button>
            </div>
          </div>

          {/* STATUS */}
          <div>
            <div className={styles.sectionLabel}>STATUS</div>
            <div className={styles.presencePills} style={{ marginTop: 8 }}>
              {PRESENCE_OPTIONS.map((opt) => {
                const active = profileCard.status === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`${styles.presencePill} ${active ? styles.presencePillActive : ""}`}
                    onClick={() => updateCardField({ status: opt.id })}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        background: opt.color,
                        display: "inline-block",
                      }}
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className={styles.statusInputWrap} ref={emojiPickerRef}>
              <button
                type="button"
                className={styles.statusEmojiBtn}
                onClick={() => setShowEmojiPicker((prev) => !prev)}
                title="Insert status emoji"
                aria-label="Insert status emoji"
              >
                <Smile size={16} />
              </button>
              <input
                type="text"
                className={styles.statusTextInput}
                placeholder="What are you up to?"
                maxLength={128}
                value={profileCard.customStatusText}
                onChange={(e) => updateCardField({ customStatusText: e.target.value })}
              />
              {profileCard.customStatusText && (
                <button
                  type="button"
                  className={styles.statusEmojiBtn}
                  onClick={() => updateCardField({ customStatusText: "" })}
                  title="Clear status"
                  aria-label="Clear status"
                >
                  <X size={14} />
                </button>
              )}

              {showEmojiPicker && (
                <div className={styles.emojiPopover} role="dialog" aria-label="Choose emoji">
                  {STATUS_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className={styles.emojiCell}
                      onClick={() => {
                        updateCardField({
                          customStatusText: `${emoji} ${profileCard.customStatusText}`.trim().slice(0, 128),
                        });
                        setShowEmojiPicker(false);
                      }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
              <label htmlFor="social-clear-after" className={styles.helperText}>
                Clear after
              </label>
              <select
                id="social-clear-after"
                className={styles.select}
                style={{ width: "auto", minWidth: 148, padding: "6px 10px" }}
                value={profileCard.clearAfter}
                onChange={(e) =>
                  updateCardField({ clearAfter: e.target.value as StatusClearAfter })
                }
              >
                {CLEAR_AFTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* ABOUT ME */}
          <div>
            <label htmlFor="social-about-me" className={styles.sectionLabel}>
              ABOUT ME
            </label>
            <textarea
              id="social-about-me"
              className={styles.textarea}
              style={{ marginTop: 8 }}
              maxLength={500}
              placeholder="Tell friends what you're focused on..."
              value={bio}
              onChange={(e) => {
                setBio(e.target.value);
                setFeedback(null);
              }}
            />
          </div>

          {/* NICKNAMES */}
          <div>
            <div className={styles.sectionLabel}>NICKNAMES</div>
            {servers.length === 0 ? (
              <p className={styles.helperText} style={{ marginTop: 6 }}>
                You are not in any servers yet.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                {servers.map((srv) => (
                  <div key={srv.id} className={styles.fieldRow}>
                    <span className={styles.fieldValue} style={{ fontSize: 13 }}>
                      {srv.icon ? `${srv.icon} ` : ""}
                      {srv.name}
                    </span>
                    <input
                      type="text"
                      className={styles.input}
                      style={{ maxWidth: 210, padding: "6px 10px" }}
                      placeholder={user?.name || user?.username || "Server nickname"}
                      maxLength={32}
                      value={nicknameDrafts[srv.id] ?? ""}
                      onChange={(e) =>
                        setNicknameDrafts((prev) => ({ ...prev, [srv.id]: e.target.value }))
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={saving}
              onClick={handleSaveProfile}
            >
              {saving ? "Saving..." : "Save profile"}
            </button>
            {feedback && (
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: feedback.ok
                    ? "var(--aloft-positive, #22c55e)"
                    : "var(--aloft-critical, #ef4444)",
                }}
              >
                {feedback.text}
              </span>
            )}
          </div>
        </div>

        {/* Live Right-Hand PREVIEW */}
        <div className={styles.previewColumn}>
          <div className={styles.sectionLabel}>PREVIEW</div>
          <div
            className={styles.previewCard}
            style={{
              background: previewCardBg,
              borderColor: previewBorder,
              color: bottomHex ? "#F8FAFC" : "var(--aloft-ink, var(--text-primary))",
            }}
          >
            <div className={styles.previewBanner} style={{ background: previewBannerBg }} />
            <div className={styles.previewBody}>
              <div
                className={styles.previewAvatarWrap}
                style={{ background: bottomHex ? "#16141f" : "var(--aloft-plane, var(--surface-1))" }}
              >
                <UserAvatar
                  src={user?.avatarUrl}
                  name={user?.name}
                  username={user?.username}
                  size="lg"
                  shape="circle"
                />
                <span
                  className={styles.presenceDot}
                  style={{
                    width: 14,
                    height: 14,
                    right: 2,
                    bottom: 2,
                    background: presenceDotColor(profileCard.status),
                    borderColor: bottomHex ? "#16141f" : "var(--aloft-plane, var(--surface-1))",
                  }}
                />
              </div>

              <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2 }}>
                {user?.name || user?.username || "Scholar"}
              </div>
              <div
                style={{
                  fontSize: 12,
                  opacity: 0.78,
                  marginTop: 2,
                }}
              >
                @{user?.username || "scholar"}
              </div>

              {profileCard.customStatusText.trim() && (
                <div
                  style={{
                    marginTop: 10,
                    padding: "5px 9px",
                    borderRadius: 8,
                    background: "rgba(0, 0, 0, 0.24)",
                    fontSize: 12,
                  }}
                >
                  {profileCard.customStatusText}
                </div>
              )}

              {bio.trim() && (
                <p
                  style={{
                    margin: "10px 0 0",
                    fontSize: 12,
                    lineHeight: 1.45,
                    opacity: 0.9,
                  }}
                >
                  {bio.trim()}
                </p>
              )}
            </div>
          </div>
          <p className={styles.helperText}>As others see you.</p>
        </div>
      </div>
    </div>
  );
}

/* ─── Tab 3: Connections ──────────────────────────────────────── */

function ConnectionsTab({
  connections,
  error,
  onClose,
}: {
  connections: ConnectionItem[] | null;
  error: string | null;
  onClose: () => void;
}) {
  return (
    <div>
      <h3 className={styles.paneTitle}>Connections</h3>
      <p className={styles.paneSubtitle}>
        Linked sign-in providers and account badges shown on your Sylf profile.
      </p>

      {error ? (
        <p style={{ color: "var(--aloft-critical, #ef4444)", fontSize: 13 }}>{error}</p>
      ) : connections === null ? (
        <p className={styles.helperText}>Loading connected accounts...</p>
      ) : connections.length === 0 ? (
        <p className={styles.helperText}>No external providers configured.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {connections.map((conn) => (
            <div key={conn.provider} className={styles.settingCard}>
              <div>
                <div className={styles.fieldValue} style={{ fontSize: 14, fontWeight: 600 }}>
                  {formatProviderName(conn.provider)}
                </div>
                <p className={styles.helperText}>
                  {conn.isLinked
                    ? conn.username
                      ? `Connected as ${conn.username}`
                      : conn.email
                        ? `Connected (${conn.email})`
                        : "Connected"
                    : "Not connected"}
                </p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {conn.isLinked ? (
                  <span className={styles.verifiedBadge}>
                    <Check size={13} /> Connected
                  </span>
                ) : (
                  <Link href="/settings" onClick={onClose} className={styles.secondaryBtn}>
                    Connect
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Tab 4: Privacy ──────────────────────────────────────────── */

function PrivacyTab({
  privacy,
  onPrivacyChange,
}: {
  privacy: SocialPrivacySummary | null;
  onPrivacyChange: (next: SocialPrivacySummary) => void;
}) {
  const [localPrivacy, setLocalPrivacy] = useState<SocialPrivacySummary | null>(privacy);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/user/privacy", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Unable to fetch privacy settings");
        return res.json();
      })
      .then((data: SocialPrivacySummary) => {
        if (!cancelled && data && data.allowDirectMessages) {
          setLocalPrivacy(data);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load privacy");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const effective = localPrivacy ?? privacy;

  const handleUpdateField = async (
    key: keyof SocialPrivacySummary,
    value: SocialPrivacyLevelValue
  ) => {
    if (!effective) return;
    const prev = effective;
    const optimistic: SocialPrivacySummary = { ...effective, [key]: value };
    setLocalPrivacy(optimistic);
    onPrivacyChange(optimistic);
    setSavingKey(key);
    setError(null);

    try {
      const res = await fetch("/api/user/privacy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ [key]: value }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to update privacy setting");
      }
      const nextData = (json.data ?? optimistic) as SocialPrivacySummary;
      setLocalPrivacy(nextData);
      onPrivacyChange(nextData);
    } catch (err: unknown) {
      setLocalPrivacy(prev);
      onPrivacyChange(prev);
      setError(err instanceof Error ? err.message : "Failed to save privacy setting");
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div>
      <h3 className={styles.paneTitle}>Privacy</h3>
      <p className={styles.paneSubtitle}>
        Control who can message you, send friend requests, and view your study status.
      </p>

      {error && (
        <p style={{ color: "var(--aloft-critical, #ef4444)", fontSize: 12.5, marginBottom: 12 }}>
          {error}
        </p>
      )}

      {!effective ? (
        <p className={styles.helperText}>Loading privacy preferences...</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {PRIVACY_FIELDS.map((field) => {
            const options = field.isDm ? DM_PRIVACY_OPTIONS : PRIVACY_LEVEL_OPTIONS;
            return (
              <div key={field.key} className={styles.settingCard}>
                <div style={{ minWidth: 0 }}>
                  <div className={styles.fieldValue} style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {field.label}
                  </div>
                  <p className={styles.helperText}>{field.description}</p>
                </div>
                <select
                  aria-label={field.label}
                  className={styles.select}
                  style={{ width: "auto", minWidth: 180, flexShrink: 0 }}
                  disabled={savingKey === field.key}
                  value={effective[field.key]}
                  onChange={(e) =>
                    handleUpdateField(field.key, e.target.value as SocialPrivacyLevelValue)
                  }
                >
                  {options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ─── Tab 5: Appearance ───────────────────────────────────────── */

const SOLID_THEME_LIST: Array<{
  id: SocialThemeId;
  label: string;
  bg: string;
  sidebar: string;
  line: string;
}> = [
  { id: "follow-aloft", label: "Follow Sylf", bg: "#14121E", sidebar: "#1B1828", line: "rgba(255,255,255,0.2)" },
  { id: "dark", label: "Dark", bg: SOCIAL_THEMES.dark.ground, sidebar: SOCIAL_THEMES.dark.surface1, line: "rgba(255,255,255,0.18)" },
  { id: "light", label: "Light", bg: SOCIAL_THEMES.light.ground, sidebar: SOCIAL_THEMES.light.surface1, line: "rgba(15,23,42,0.18)" },
  { id: "match-system", label: "Match my system", bg: "#0B0A10", sidebar: "#FFFFFF", line: "rgba(148,163,184,0.4)" },
  { id: "midnight", label: "Midnight", bg: SOCIAL_THEMES.midnight.ground, sidebar: SOCIAL_THEMES.midnight.surface1, line: "rgba(255,255,255,0.16)" },
  { id: "dim", label: "Dim", bg: SOCIAL_THEMES.dim.ground, sidebar: SOCIAL_THEMES.dim.surface1, line: "rgba(255,255,255,0.2)" },
  { id: "ocean", label: "Ocean", bg: SOCIAL_THEMES.ocean.ground, sidebar: SOCIAL_THEMES.ocean.surface1, line: "rgba(255,255,255,0.2)" },
  { id: "forest", label: "Forest", bg: SOCIAL_THEMES.forest.ground, sidebar: SOCIAL_THEMES.forest.surface1, line: "rgba(255,255,255,0.2)" },
  { id: "rose", label: "Rose", bg: SOCIAL_THEMES.rose.ground, sidebar: SOCIAL_THEMES.rose.surface1, line: "rgba(255,255,255,0.2)" },
  { id: "paper", label: "Paper", bg: SOCIAL_THEMES.paper.ground, sidebar: SOCIAL_THEMES.paper.surface1, line: "rgba(15,23,42,0.18)" },
];

function AppearanceTab({
  layoutMode,
  onChangeLayoutMode,
  onEnterArrange,
  appearance,
  onChangeAppearance,
}: {
  layoutMode: LayoutMode;
  onChangeLayoutMode: (mode: LayoutMode) => void;
  onEnterArrange: () => void;
  appearance: SocialAppearanceState;
  onChangeAppearance: (next: SocialAppearanceState) => void;
}) {
  const customGround = appearance.customTheme?.ground ?? "#12101A";
  const customSurface = appearance.customTheme?.surface ?? "#1D1A29";

  const customContrast = useMemo(() => {
    const crDark = contrastRatio("#F8FAFC", customSurface);
    const crLight = contrastRatio("#090D16", customSurface);
    const best = Math.max(crDark, crLight);
    const grade = best >= 7 ? "AAA" : best >= 4.5 ? "AA" : "Low";
    return { ratio: best.toFixed(1), grade, ok: best >= 4.5 };
  }, [customSurface]);

  const selectTheme = (themeId: SocialThemeId) => {
    onChangeAppearance({
      ...appearance,
      themeId,
      gradientId: null,
      ...(themeId === "custom" && !appearance.customTheme
        ? { customTheme: { ground: customGround, surface: customSurface } }
        : {}),
    });
  };

  const selectGradient = (gradientId: GradientId) => {
    onChangeAppearance({
      ...appearance,
      gradientId: appearance.gradientId === gradientId ? null : gradientId,
    });
  };

  const handleResetToSylf = () => {
    onChangeAppearance({
      ...appearance,
      accentHex: SOCIAL_ACCENT_SWATCHES[0],
    });
  };

  return (
    <div>
      <h3 className={styles.paneTitle}>Appearance</h3>
      <p className={styles.paneSubtitle}>These are saved on this device only.</p>

      {/* LAYOUT */}
      <div className={`${styles.section} ${styles.sectionFirst}`}>
        <div className={styles.sectionLabel}>LAYOUT</div>
        <div className={styles.layoutRow}>
          <button
            type="button"
            className={styles.miniCardWrap}
            onClick={() => onChangeLayoutMode("classic")}
          >
            <div
              className={`${styles.miniCardBox} ${layoutMode === "classic" ? styles.miniCardBoxActive : ""}`}
              style={{ background: "#0B0A10" }}
            >
              <svg viewBox="0 0 128 82" width="128" height="82" aria-hidden="true">
                <rect x="6" y="8" width="8" height="8" rx="4" fill="#7F68EC" />
                <rect x="6" y="20" width="8" height="8" rx="4" fill="rgba(255,255,255,0.22)" />
                <rect x="19" y="8" width="28" height="66" rx="5" fill="#151320" />
                <rect x="51" y="8" width="46" height="66" rx="5" fill="#181624" />
                <rect x="101" y="8" width="21" height="66" rx="5" fill="#151320" />
              </svg>
            </div>
            <span
              className={`${styles.miniCardLabelRow} ${layoutMode === "classic" ? styles.miniCardLabelRowActive : ""}`}
            >
              <span className={`${styles.radioDot} ${layoutMode === "classic" ? styles.radioDotActive : ""}`}>
                {layoutMode === "classic" && <span className={styles.radioDotInner} />}
              </span>
              <span>Classic</span>
            </span>
          </button>

          <button
            type="button"
            className={styles.miniCardWrap}
            onClick={() => onChangeLayoutMode("rooms")}
          >
            <div
              className={`${styles.miniCardBox} ${layoutMode === "rooms" ? styles.miniCardBoxActive : ""}`}
              style={{ background: "#0B0A10" }}
            >
              <svg viewBox="0 0 128 82" width="128" height="82" aria-hidden="true">
                <rect x="12" y="16" width="28" height="44" rx="6" fill="#181624" />
                <rect x="44" y="16" width="72" height="44" rx="6" fill="#181624" />
                <rect x="16" y="22" width="10" height="8" rx="2" fill="#7F68EC" />
                <rect x="48" y="66" width="32" height="7" rx="3.5" fill="#7F68EC" />
              </svg>
            </div>
            <span
              className={`${styles.miniCardLabelRow} ${layoutMode === "rooms" ? styles.miniCardLabelRowActive : ""}`}
            >
              <span className={`${styles.radioDot} ${layoutMode === "rooms" ? styles.radioDotActive : ""}`}>
                {layoutMode === "rooms" && <span className={styles.radioDotInner} />}
              </span>
              <span>Rooms</span>
            </span>
          </button>

          <button type="button" className={styles.arrangePillBtn} onClick={onEnterArrange}>
            <GripVertical size={14} />
            <span>Arrange</span>
          </button>
        </div>
      </div>

      {/* THEME */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>THEME</div>
        <div className={styles.themeGrid}>
          {SOLID_THEME_LIST.map((theme) => {
            const active = !appearance.gradientId && appearance.themeId === theme.id;
            const isSystem = theme.id === "match-system";
            return (
              <button
                key={theme.id}
                type="button"
                className={styles.miniCardWrap}
                onClick={() => selectTheme(theme.id)}
              >
                <div
                  className={`${styles.miniCardBox} ${active ? styles.miniCardBoxActive : ""}`}
                  style={{
                    background: isSystem
                      ? "linear-gradient(90deg, #0B0A10 0%, #0B0A10 50%, #F4F5F8 50%, #F4F5F8 100%)"
                      : theme.bg,
                  }}
                >
                  <svg viewBox="0 0 128 82" width="128" height="82" aria-hidden="true">
                    {!isSystem && (
                      <rect x="18" y="8" width="32" height="66" rx="5" fill={theme.sidebar} />
                    )}
                    <rect x="7" y="10" width="8" height="8" rx="4" fill={appearance.accentHex} />
                    <rect x="7" y="22" width="8" height="8" rx="4" fill={theme.line} />
                    <rect x="23" y="14" width="18" height="3" rx="1.5" fill={theme.line} />
                    <rect x="23" y="21" width="14" height="3" rx="1.5" fill={theme.line} />
                    <rect x="64" y="52" width="42" height="3" rx="1.5" fill={theme.line} />
                    <rect x="64" y="59" width="28" height="3" rx="1.5" fill={theme.line} />
                  </svg>
                </div>
                <span className={`${styles.miniCardLabelRow} ${active ? styles.miniCardLabelRowActive : ""}`}>
                  <span className={`${styles.radioDot} ${active ? styles.radioDotActive : ""}`}>
                    {active && <span className={styles.radioDotInner} />}
                  </span>
                  <span>{theme.label}</span>
                </span>
              </button>
            );
          })}

          {/* Make your own */}
          <button
            type="button"
            className={styles.miniCardWrap}
            onClick={() => selectTheme("custom")}
          >
            <div
              className={`${styles.makeOwnTile} ${
                !appearance.gradientId && appearance.themeId === "custom"
                  ? styles.miniCardBoxActive
                  : ""
              }`}
            >
              <Plus size={18} />
            </div>
            <span
              className={`${styles.miniCardLabelRow} ${
                !appearance.gradientId && appearance.themeId === "custom"
                  ? styles.miniCardLabelRowActive
                  : ""
              }`}
            >
              <span>Make your own</span>
            </span>
          </button>
        </div>

        {!appearance.gradientId && appearance.themeId === "custom" && (
          <div className={styles.customThemeBox}>
            <div className={styles.fieldRow}>
              <span className={styles.fieldValue} style={{ fontSize: 13, fontWeight: 600 }}>
                Custom theme builder
              </span>
              <span
                className={customContrast.ok ? styles.verifiedBadge : styles.unverifiedBadge}
                style={{ fontSize: 11.5 }}
              >
                <span className={styles.tabularNum}>{customContrast.ratio}:1</span> · WCAG{" "}
                {customContrast.grade}
              </span>
            </div>

            <div className={styles.hexPickersRow} style={{ marginTop: 0 }}>
              <label className={styles.hexPickerPill}>
                <span className={styles.hexSwatchBox} style={{ background: customGround }} />
                <span>Ground</span>
                <span className={styles.hexCode}>{customGround.toUpperCase()}</span>
                <input
                  type="color"
                  className={styles.hiddenColorInput}
                  value={customGround}
                  onChange={(e) =>
                    onChangeAppearance({
                      ...appearance,
                      themeId: "custom",
                      gradientId: null,
                      customTheme: { ground: e.target.value, surface: customSurface },
                    })
                  }
                  aria-label="Custom ground colour"
                />
              </label>

              <label className={styles.hexPickerPill}>
                <span className={styles.hexSwatchBox} style={{ background: customSurface }} />
                <span>Surface</span>
                <span className={styles.hexCode}>{customSurface.toUpperCase()}</span>
                <input
                  type="color"
                  className={styles.hiddenColorInput}
                  value={customSurface}
                  onChange={(e) =>
                    onChangeAppearance({
                      ...appearance,
                      themeId: "custom",
                      gradientId: null,
                      customTheme: { ground: customGround, surface: e.target.value },
                    })
                  }
                  aria-label="Custom surface colour"
                />
              </label>

              <label className={styles.hexPickerPill}>
                <span
                  className={styles.hexSwatchBox}
                  style={{ background: appearance.accentHex }}
                />
                <span>Accent</span>
                <span className={styles.hexCode}>{appearance.accentHex.toUpperCase()}</span>
                <input
                  type="color"
                  className={styles.hiddenColorInput}
                  value={appearance.accentHex}
                  onChange={(e) =>
                    onChangeAppearance({ ...appearance, accentHex: e.target.value })
                  }
                  aria-label="Custom accent colour"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* GRADIENTS */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>GRADIENTS</div>
        <div className={styles.themeGrid}>
          {(Object.keys(SOCIAL_GRADIENTS) as GradientId[]).map((gradId) => {
            const grad = SOCIAL_GRADIENTS[gradId];
            const active = appearance.gradientId === gradId;
            return (
              <button
                key={grad.id}
                type="button"
                className={styles.miniCardWrap}
                onClick={() => selectGradient(grad.id)}
              >
                <div
                  className={`${styles.miniCardBox} ${active ? styles.miniCardBoxActive : ""}`}
                  style={{ background: grad.cssGradient, padding: 6 }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: 7,
                      background: "rgba(12, 12, 20, 0.72)",
                      padding: 6,
                      display: "flex",
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        width: 24,
                        height: "100%",
                        borderRadius: 4,
                        background: "rgba(255,255,255,0.08)",
                      }}
                    />
                    <div
                      style={{
                        flex: 1,
                        height: "100%",
                        borderRadius: 4,
                        background: "rgba(255,255,255,0.05)",
                      }}
                    />
                  </div>
                </div>
                <span className={`${styles.miniCardLabelRow} ${active ? styles.miniCardLabelRowActive : ""}`}>
                  <span className={`${styles.radioDot} ${active ? styles.radioDotActive : ""}`}>
                    {active && <span className={styles.radioDotInner} />}
                  </span>
                  <span>{grad.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ACCENT COLOUR */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>ACCENT COLOUR</div>
        <div className={styles.accentRow}>
          <button
            type="button"
            className={styles.secondaryBtn}
            style={{ padding: "6px 12px", fontSize: 12 }}
            onClick={handleResetToSylf}
          >
            Follow Sylf
          </button>

          {SOCIAL_ACCENT_SWATCHES.map((hex) => {
            const active = appearance.accentHex.toLowerCase() === hex.toLowerCase();
            return (
              <button
                key={hex}
                type="button"
                title={hex}
                aria-label={`Accent ${hex}`}
                aria-pressed={active}
                className={`${styles.accentSwatch} ${active ? styles.accentSwatchActive : ""}`}
                style={{ background: hex }}
                onClick={() => onChangeAppearance({ ...appearance, accentHex: hex })}
              />
            );
          })}

          <label
            className={styles.hexPickerPill}
            style={{ padding: "4px 10px" }}
            title="Custom accent colour"
          >
            <span
              className={styles.hexSwatchBox}
              style={{ background: appearance.accentHex, borderRadius: 999 }}
            />
            <span>Custom</span>
            <input
              type="color"
              className={styles.hiddenColorInput}
              value={appearance.accentHex}
              onChange={(e) =>
                onChangeAppearance({ ...appearance, accentHex: e.target.value })
              }
              aria-label="Custom accent colour"
            />
          </label>
        </div>
      </div>

      {/* TEXT SIZE */}
      <div className={styles.section}>
        <div className={styles.fieldRow}>
          <div className={styles.sectionLabel}>TEXT SIZE</div>
          <span className={`${styles.helperText} ${styles.tabularNum}`}>
            {Math.round(appearance.textScale * 100)}%
          </span>
        </div>
        <div className={styles.textScaleRow}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Aa</span>
          <input
            type="range"
            min={0.875}
            max={1.25}
            step={0.025}
            className={styles.textRange}
            value={appearance.textScale}
            aria-label="Text size"
            onChange={(e) =>
              onChangeAppearance({
                ...appearance,
                textScale: clampTextScale(parseFloat(e.target.value)),
              })
            }
          />
          <span style={{ fontSize: 18, fontWeight: 700 }}>Aa</span>
        </div>
        <div
          className={styles.textPreviewBox}
          style={{ fontSize: `${(14 * appearance.textScale).toFixed(2)}px` }}
        >
          The quick brown fox jumps over the lazy dog. This is how messages and lists read.
        </div>
      </div>
    </div>
  );
}

/* ─── Tab 6: Voice and video ──────────────────────────────────── */

function VoiceTab({
  voicePrefs,
  onChangeVoicePrefs,
}: {
  voicePrefs: VoicePrefs;
  onChangeVoicePrefs: (next: VoicePrefs) => void;
}) {
  const [devices, setDevices] = useState<Array<{ id: string; label: string; kind: string }>>([]);

  const handleLoadDevices = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(
        list
          .filter((d) => d.kind === "audioinput" || d.kind === "audiooutput")
          .map((d, idx) => ({
            id: d.deviceId || `${d.kind}-${idx}`,
            label: d.label || `${d.kind === "audioinput" ? "Microphone" : "Speaker"} ${idx + 1}`,
            kind: d.kind,
          }))
      );
    } catch {
      // Ignore permission blocks
    }
  };

  const inputs = devices.filter((d) => d.kind === "audioinput");
  const outputs = devices.filter((d) => d.kind === "audiooutput");

  const update = (patch: Partial<VoicePrefs>) => onChangeVoicePrefs({ ...voicePrefs, ...patch });

  return (
    <div>
      <h3 className={styles.paneTitle}>Voice and video</h3>
      <p className={styles.paneSubtitle}>
        Audio controls for Focus Parties and voice channels.
      </p>

      <div className={`${styles.section} ${styles.sectionFirst}`}>
        <div className={styles.fieldRow}>
          <span className={styles.fieldLabel}>Audio devices</span>
          <button type="button" className={styles.secondaryBtn} onClick={handleLoadDevices}>
            <Volume2 size={14} />
            <span>Detect devices</span>
          </button>
        </div>

        <div className={styles.settingCard}>
          <span className={styles.fieldValue} style={{ fontSize: 13.5 }}>
            Input device
          </span>
          <select
            aria-label="Input device"
            className={styles.select}
            style={{ width: "auto", minWidth: 200 }}
            value={voicePrefs.inputDeviceId}
            onChange={(e) => update({ inputDeviceId: e.target.value })}
          >
            <option value="default">Default microphone</option>
            {inputs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.settingCard}>
          <span className={styles.fieldValue} style={{ fontSize: 13.5 }}>
            Output device
          </span>
          <select
            aria-label="Output device"
            className={styles.select}
            style={{ width: "auto", minWidth: 200 }}
            value={voicePrefs.outputDeviceId}
            onChange={(e) => update({ outputDeviceId: e.target.value })}
          >
            <option value="default">Default speaker</option>
            {outputs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.settingCard} style={{ flexDirection: "column", alignItems: "stretch" }}>
          <div className={styles.fieldRow}>
            <span className={styles.fieldValue} style={{ fontSize: 13.5 }}>
              Input volume
            </span>
            <span className={`${styles.helperText} ${styles.tabularNum}`}>{voicePrefs.inputVolume}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            className={styles.textRange}
            value={voicePrefs.inputVolume}
            onChange={(e) => update({ inputVolume: Number(e.target.value) })}
            aria-label="Input volume"
          />
        </div>

        <div className={styles.settingCard} style={{ flexDirection: "column", alignItems: "stretch" }}>
          <div className={styles.fieldRow}>
            <span className={styles.fieldValue} style={{ fontSize: 13.5 }}>
              Output volume
            </span>
            <span className={`${styles.helperText} ${styles.tabularNum}`}>{voicePrefs.outputVolume}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            className={styles.textRange}
            value={voicePrefs.outputVolume}
            onChange={(e) => update({ outputVolume: Number(e.target.value) })}
            aria-label="Output volume"
          />
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.sectionLabel}>PROCESSING &amp; SHORTCUTS</div>
        {(
          [
            { key: "muted", label: "Mute microphone", desc: "Start Focus Parties with mic muted." },
            { key: "deafened", label: "Deafen audio", desc: "Silence incoming party audio." },
            { key: "noiseSuppression", label: "Noise suppression", desc: "Reduce keyboard and room noise." },
            { key: "echoCancellation", label: "Echo cancellation", desc: "Prevent speaker feedback loops." },
            { key: "autoGainControl", label: "Automatic gain control", desc: "Balance microphone volume automatically." },
            { key: "pushToTalk", label: "Push to talk", desc: "Transmit only while holding a key." },
          ] as const
        ).map((item) => {
          const checked = voicePrefs[item.key];
          return (
            <div key={item.key} className={styles.settingCard}>
              <div>
                <div className={styles.fieldValue} style={{ fontSize: 13.5, fontWeight: 600 }}>
                  {item.label}
                </div>
                <p className={styles.helperText}>{item.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={item.label}
                className={`${styles.switchBtn} ${checked ? styles.switchBtnOn : ""}`}
                onClick={() => update({ [item.key]: !checked })}
              >
                <span className={styles.switchThumb} />
              </button>
            </div>
          );
        })}

        {voicePrefs.pushToTalk && (
          <div className={styles.settingCard}>
            <span className={styles.fieldValue} style={{ fontSize: 13.5 }}>
              Push-to-talk key
            </span>
            <input
              type="text"
              className={styles.input}
              style={{ maxWidth: 150, textAlign: "center" }}
              value={voicePrefs.pushToTalkKey}
              readOnly
              onKeyDown={(e) => {
                e.preventDefault();
                update({ pushToTalkKey: e.code || e.key });
              }}
              aria-label="Push-to-talk key"
            />
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Tab 7: Notifications ────────────────────────────────────── */

const NOTIFICATION_ITEMS: Array<{
  key: keyof NotificationPreferences;
  label: string;
  desc: string;
}> = [
  { key: "masterEnabled", label: "Enable notifications", desc: "Master switch for inbox alerts." },
  { key: "incomingFriendRequests", label: "Incoming friend requests", desc: "Alert when someone sends a request." },
  { key: "groupActivity", label: "Group activity", desc: "Updates from your study groups." },
  { key: "scheduledFocusReminders", label: "Scheduled focus reminders", desc: "Calendar and study block alerts." },
  { key: "questAssignments", label: "Quest assignments", desc: "Updates when quests are assigned or updated." },
  { key: "levelRankPromotions", label: "Level & rank promotions", desc: "Celebrate rank-ups and level milestones." },
  { key: "streakMilestones", label: "Streak milestones", desc: "Daily study streak alerts." },
  { key: "unlockedAchievements", label: "Unlocked achievements", desc: "Show newly earned badges." },
];

function NotificationsTab() {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/notifications/preferences", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load notification preferences");
        return res.json();
      })
      .then((data: { preferences?: NotificationPreferences }) => {
        if (!cancelled && data.preferences) {
          setPrefs(data.preferences);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load notifications");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = useCallback(
    async (key: keyof NotificationPreferences) => {
      if (!prefs) return;
      const prev = prefs;
      const next: NotificationPreferences = { ...prefs, [key]: !prefs[key] };
      setPrefs(next);
      setError(null);
      try {
        const res = await fetch("/api/notifications/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ [key]: next[key] }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Failed to save preference");
        if (json.preferences) {
          setPrefs(json.preferences);
        }
        invalidateClientCache("/api/notifications/preferences");
        invalidateClientCache("/api/dashboard/bootstrap");
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("notification-preferences-updated"));
        }
      } catch (err: unknown) {
        setPrefs(prev);
        setError(err instanceof Error ? err.message : "Failed to save notification setting");
      }
    },
    [prefs]
  );

  return (
    <div>
      <h3 className={styles.paneTitle}>Notifications</h3>
      <p className={styles.paneSubtitle}>Choose which alerts appear in your Sylf inbox.</p>

      {error && (
        <p style={{ color: "var(--aloft-critical, #ef4444)", fontSize: 12.5, marginBottom: 12 }}>
          {error}
        </p>
      )}

      {!prefs ? (
        <p className={styles.helperText}>Loading notification preferences...</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {NOTIFICATION_ITEMS.map((item) => {
            const checked = prefs[item.key];
            const disabled = item.key !== "masterEnabled" && !prefs.masterEnabled;
            return (
              <div
                key={item.key}
                className={styles.settingCard}
                style={disabled ? { opacity: 0.55 } : undefined}
              >
                <div>
                  <div className={styles.fieldValue} style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {item.label}
                  </div>
                  <p className={styles.helperText}>{item.desc}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={item.label}
                  disabled={disabled}
                  className={`${styles.switchBtn} ${checked ? styles.switchBtnOn : ""}`}
                  onClick={() => handleToggle(item.key)}
                >
                  <span className={styles.switchThumb} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ─── Tab 8: Language ─────────────────────────────────────────── */

function LanguageTab({
  localePrefs,
  onChangeLocalePrefs,
}: {
  localePrefs: LocalePrefs;
  onChangeLocalePrefs: (next: LocalePrefs) => void;
}) {
  const samplePreview = useMemo(() => {
    try {
      const now = new Date();
      return new Intl.DateTimeFormat(localePrefs.language, {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: localePrefs.timeFormat === "12h",
      }).format(now);
    } catch {
      return localePrefs.timeFormat === "24h" ? "14:30" : "2:30 PM";
    }
  }, [localePrefs.language, localePrefs.timeFormat]);

  return (
    <div>
      <h3 className={styles.paneTitle}>Language</h3>
      <p className={styles.paneSubtitle}>Format timestamps and dates across Social Rooms.</p>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className={styles.settingCard}>
          <div>
            <div className={styles.fieldValue} style={{ fontSize: 13.5, fontWeight: 600 }}>
              Display locale
            </div>
            <p className={styles.helperText}>Used for date and number formatting.</p>
          </div>
          <select
            aria-label="Display locale"
            className={styles.select}
            style={{ width: "auto", minWidth: 180 }}
            value={localePrefs.language}
            onChange={(e) => onChangeLocalePrefs({ ...localePrefs, language: e.target.value })}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.settingCard}>
          <div>
            <div className={styles.fieldValue} style={{ fontSize: 13.5, fontWeight: 600 }}>
              Time format
            </div>
            <p className={styles.helperText}>Choose 12-hour or 24-hour message timestamps.</p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {(["12h", "24h"] as const).map((fmt) => {
              const active = localePrefs.timeFormat === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  className={active ? styles.primaryBtn : styles.secondaryBtn}
                  onClick={() => onChangeLocalePrefs({ ...localePrefs, timeFormat: fmt })}
                >
                  {fmt === "12h" ? "12-hour" : "24-hour"}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.settingCard}>
          <div>
            <div className={styles.fieldValue} style={{ fontSize: 13.5, fontWeight: 600 }}>
              Compact timestamps
            </div>
            <p className={styles.helperText}>Show concise relative stamps in chat lists.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={localePrefs.compactTimestamps}
            aria-label="Compact timestamps"
            className={`${styles.switchBtn} ${localePrefs.compactTimestamps ? styles.switchBtnOn : ""}`}
            onClick={() =>
              onChangeLocalePrefs({
                ...localePrefs,
                compactTimestamps: !localePrefs.compactTimestamps,
              })
            }
          >
            <span className={styles.switchThumb} />
          </button>
        </div>

        <div className={styles.textPreviewBox}>
          <div className={styles.sectionLabel}>LIVE PREVIEW</div>
          <div className={styles.tabularNum} style={{ marginTop: 6, fontSize: 14, fontWeight: 600 }}>
            {samplePreview}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Tab 9: About ────────────────────────────────────────────── */

const SHORTCUTS = [
  { keys: "⌘K / Ctrl+K", desc: "Open quick switcher across friends, DMs, servers, and channels" },
  { keys: "Esc", desc: "Close active modal or exit Arrange mode" },
  { keys: "Enter", desc: "Send message in chat or channel" },
  { keys: "Shift + Enter", desc: "Insert a new line" },
  { keys: "↑ / ↓", desc: "Navigate quick switcher results" },
];

function AboutTab({ onClose }: { onClose: () => void }) {
  return (
    <div>
      <h3 className={styles.paneTitle}>About Sylf Social Rooms</h3>
      <p className={styles.paneSubtitle}>
        Customizable study rooms, Focus Parties, stories, and direct channels built on Sylf.
      </p>

      <div className={`${styles.section} ${styles.sectionFirst}`}>
        <div className={styles.sectionLabel}>KEYBOARD SHORTCUTS</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
          {SHORTCUTS.map((item) => (
            <div key={item.keys} className={styles.settingCard}>
              <span className={styles.helperText}>{item.desc}</span>
              <kbd
                className={styles.tabularNum}
                style={{
                  padding: "4px 8px",
                  borderRadius: 6,
                  border: "1px solid var(--aloft-line-strong, var(--border-subtle))",
                  background: "var(--aloft-plane, var(--surface-1))",
                  fontSize: 11.5,
                  fontWeight: 600,
                  flexShrink: 0,
                }}
              >
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.section}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <Link href="/settings" onClick={onClose} className={styles.secondaryBtn}>
            <span>Open System Hub</span>
            <ExternalLink size={14} />
          </Link>
          <Link href="/focus" onClick={onClose} className={styles.primaryBtn}>
            <span>Open Focus Timer</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
