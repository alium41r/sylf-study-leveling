"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  backdropVariants,
  bottomSheetVariants,
  fadeVariants,
  modalDialogVariants,
} from "@/lib/motion";
import { useAuth } from "./AuthProvider";
import { useProfileModal } from "./ProfileModalContext";
import { useSuperSimple } from "@/app/components/super-simple";
import { getClassInfo, COSMETICS_CATALOG } from "@/lib/cosmetics-catalog";
import { ConfirmationModal } from "./ConfirmationModal";
import { fetchCachedJSON, invalidateClientCache } from "@/lib/client-data-cache";
import { lockPageScroll } from "@/lib/scroll-lock";
import {
  COGNITIVE_STATS,
  getStatCap,
  type CognitiveStatKey,
} from "@/lib/cognitive-stats";
import { getNextRank } from "@/lib/game-engine";
import { ACHIEVEMENTS_CATALOG, RARITY_COLORS } from "@/lib/achievements-catalog";
import {
  compileProfileStyleVars,
  extractProfileStyle,
  type ProfileStyleConfig,
} from "@/lib/profile-style";
import {
  DecoratedAvatar,
  ProfileBackgroundLayer,
  ProfileBanner,
  ProfileEffectLayer,
  profileSurfaceTone,
  profileCardSkinClass,
  StatusThoughtBubble,
  StyledDisplayName,
  type VisualPresence,
} from "./profile/ProfileVisuals";
import {
  ProfileCustomizationStudio,
  type ProfileStudioDraft,
} from "./profile/ProfileCustomizationStudio";
import {
  Award,
  Ban,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  Globe,
  Lock,
  MessageSquare,
  BookOpenCheck,
  MoreVertical,
  ShieldCheck,
  Sparkles,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { QuestEmblemIcon, StreakFlameIcon, SylvieIcon } from "@/app/components/icons";
import { useStudyTogether } from "@/app/hooks/useStudyTogether";
import styles from "./profile/PublicProfileModal.module.css";

interface ProfileDossier {
  id: number;
  username: string;
  isRestricted?: boolean;
  name?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  bio?: string | null;
  hunterRank?: string;
  level?: number;
  currentXP?: number;
  xpToNextLevel?: number;
  hp?: number;
  maxHp?: number;
  streakDays?: number;
  totalStudyMinutes?: number;
  totalStudySeconds?: number;
  todayStudyMinutes?: number;
  todayStudySeconds?: number;
  completedTodaySeconds?: number;
  isStudying?: boolean;
  isOnline?: boolean;
  activeSessionStartedAt?: string | null;
  activeAvatar?: string;
  activeFrame?: string;
  activeTitle?: string;
  activeAura?: string;
  activeNameColor?: string;
  characterConfig?: Record<string, unknown> | null;
  socialLinks?: Record<string, string | null> | null;
  connectedAccounts?: {
    github?: string | null;
    discord?: string | null;
    instagram?: string | null;
  };
  stats?: {
    endurance: number;
    tenacity: number;
    velocity: number;
    synthesis: number;
    discipline: number;
  };
  completedQuestsCount?: number;
  achievementsCount?: number;
  recentAchievements?: { achievementId: string; claimedAt: string }[];
  lastActiveDate?: string;
  createdAt?: string;
}

interface ProfilePermissions {
  canSendFriendRequest: boolean;
  canSendMessage: boolean;
  canRemoveFriend?: boolean;
  canBlock?: boolean;
  canUnblock?: boolean;
}

interface ProfilePrivacySettings {
  isProfileVisible?: boolean;
  showRank?: boolean;
  showStudyHours?: boolean;
  showAchievements?: boolean;
}

interface SelfCogState {
  stats: Record<string, number>;
  skillPoints: number;
  sylph: number;
  cap: number;
  abilities: Array<{
    key: string;
    label: string;
    perkName: string;
    perkLadder: string;
    value: number;
    tier: number;
    maxTier: number;
    nextTierAt: number | null;
    investable: boolean;
    costSp: number;
    costSylph: number;
  }>;
}

type TabType = "OVERVIEW" | "STATS" | "ACHIEVEMENTS";

function stripRankWord(rawRank?: string | null): string {
  if (!rawRank) return "";
  return rawRank.replace(/^rank\s+/i, "").replace(/\s+rank$/i, "").trim();
}

function formatCleanRank(rawRank?: string | null): string {
  const clean = stripRankWord(rawRank);
  return clean ? `Rank ${clean}` : "Rank Classified";
}

function formatHHMMSS(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function normalizeSocialUrl(kind: string, rawValue: string): string | null {
  const val = rawValue.trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) return val;
  if (kind === "github") return `https://github.com/${val.replace(/^@/, "")}`;
  if (kind === "instagram") return `https://instagram.com/${val.replace(/^@/, "")}`;
  if (kind === "twitter") return `https://x.com/${val.replace(/^@/, "")}`;
  if (kind === "linkedin") {
    return val.includes("linkedin.com") ? `https://${val}` : `https://linkedin.com/in/${val.replace(/^@/, "")}`;
  }
  if (kind === "website") return `https://${val}`;
  return null;
}

/* ─── Pentagonal Attribute Radar ─────────────────────────────────────────── */

function AttributeRadar({ values }: { values: Record<CognitiveStatKey, number> }) {
  const ORDER: { key: CognitiveStatKey; label: string }[] = [
    { key: "endurance", label: "ENDURANCE" },
    { key: "tenacity", label: "TENACITY" },
    { key: "velocity", label: "VELOCITY" },
    { key: "discipline", label: "DISCIPLINE" },
    { key: "synthesis", label: "SYNTHESIS" },
  ];
  const CX = 150;
  const CY = 138;
  const R = 82;

  const pt = (i: number, r: number): [number, number] => {
    const angle = (Math.PI * 2 * i) / ORDER.length - Math.PI / 2;
    return [CX + r * Math.cos(angle), CY + r * Math.sin(angle)];
  };

  const rings = [1, 2, 3].map((k) =>
    ORDER.map((_, i) => pt(i, (R * k) / 3).join(",")).join(" ")
  );
  const axes = ORDER.map((_, i) => {
    const [x, y] = pt(i, R);
    return { x1: CX, y1: CY, x2: x, y2: y };
  });
  const valuePts = ORDER.map((o, i) => pt(i, (R * Math.min(100, values[o.key] ?? 0)) / 100));

  return (
    <svg viewBox="0 0 300 300" className="w-full max-w-[240px] md:max-w-[320px] mx-auto select-none">
      <circle cx={CX} cy={CY} r={3.5} fill="var(--ps-accent, var(--accent-primary))" opacity={0.9} />
      {rings.map((pts, k) => (
        <polygon key={k} points={pts} fill="none" stroke="var(--ps-line, var(--border-subtle))" strokeWidth={1} />
      ))}
      {axes.map((l, i) => (
        <line key={i} {...l} stroke="var(--ps-line, var(--border-subtle))" strokeWidth={1} />
      ))}
      <polygon
        points={valuePts.map((p) => p.join(",")).join(" ")}
        fill="color-mix(in oklab, var(--ps-accent, var(--accent-primary)) 22%, transparent)"
        stroke="var(--ps-accent, var(--accent-primary))"
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      {ORDER.map((o, i) => {
        const [vx, vy] = valuePts[i];
        const [lx, ly] = pt(i, R + 26);
        const value = Math.min(100, values[o.key] ?? 0);
        return (
          <g key={o.key}>
            <circle cx={vx} cy={vy} r={3} fill="var(--ps-accent, var(--accent-primary))" />
            <text
              x={lx}
              y={ly}
              textAnchor="middle"
              fill="var(--ps-ink, var(--text-primary))"
              fontSize="10"
              fontWeight={700}
              style={{ fontFamily: "var(--aloft-font-interface, sans-serif)", letterSpacing: "0.1em" }}
            >
              {o.label}
            </text>
            <text
              x={lx}
              y={ly + 13}
              textAnchor="middle"
              fill="var(--ps-accent, var(--accent-text-light))"
              fontSize="10"
              fontWeight={700}
              style={{ fontFamily: "var(--aloft-font-instrument, monospace)" }}
            >
              {value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const FEATURED_BADGE_LABELS: Record<string, string> = {
  rank: "Hunter Rank",
  streak: "Streak Holder",
  scholar: "Verified Scholar",
  quests: "Quest Finisher",
  focus: "Deep Focus",
  early: "Early Adopter",
};

function useIsMobileViewport(): boolean {
  return useSyncExternalStore(
    useCallback((onStoreChange: () => void) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
      }
      const mq = window.matchMedia("(max-width: 767px)");
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    }, []),
    () =>
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(max-width: 767px)").matches
        : false,
    () => false
  );
}

function ProfileCardSkeleton({ onClose }: { onClose: () => void }) {
  return (
    <div
      className={`${styles.profileCard} ${styles.skeletonCard} ${styles.borderSubtle}`}
      role="status"
      aria-live="polite"
      aria-label="Loading scholar profile"
    >
      <span className="sr-only">Loading scholar profile...</span>

      {/* Top-right action button shimmers + close button */}
      <div className={styles.floatingControls}>
        <div className="sylf-shimmer h-[32px] md:h-[34px] w-24 rounded-full border border-[var(--border-subtle)]" />
        <div className="sylf-shimmer h-[32px] md:h-[34px] w-20 rounded-full border border-[var(--border-subtle)]" />
        <button
          type="button"
          onClick={onClose}
          className={`${styles.bannerActionBtn} ${styles.bannerIconBtn}`}
          aria-label="Close Profile"
          title="Close"
        >
          <X size={15} />
        </button>
      </div>

      <div className={styles.cardScroll}>
        {/* Banner strip shimmer */}
        <div className={styles.bannerWrap}>
          <div className={`${styles.skeletonBanner} sylf-shimmer`} />
        </div>

        <div className={styles.cardInnerPad}>
          {/* Overlapping circular avatar shimmer */}
          <div className={styles.avatarIdentityHeader}>
            <div className={styles.skeletonAvatarRing}>
              <div className={`${styles.skeletonAvatarCircle} sylf-shimmer`} />
            </div>
            <div className={`${styles.thoughtAnchor} hidden sm:block`}>
              <div className="sylf-shimmer h-9 w-40 rounded-2xl border border-[var(--border-subtle)]" />
            </div>
          </div>

          {/* Name, handle, and rank badge shimmers */}
          <div className={styles.identityBlock}>
            <div className="sylf-shimmer h-6 w-44 rounded-lg" />
            <div className="sylf-shimmer h-3.5 w-28 rounded-md" />
            <div className={styles.badgesShelf}>
              <div className="sylf-shimmer h-6 w-20 rounded-full" />
              <div className="sylf-shimmer h-6 w-24 rounded-full" />
              <div className="sylf-shimmer h-6 w-16 rounded-full" />
            </div>
          </div>

          {/* XP / Stat bar shimmers */}
          <div className={styles.activityCard}>
            <div className="flex items-center justify-between gap-2">
              <div className="sylf-shimmer h-4 w-32 rounded-md" />
              <div className="sylf-shimmer h-4 w-16 rounded-md" />
            </div>
            <div className="sylf-shimmer h-2 w-full rounded-full" />
            <div className={styles.summaryPillsGrid}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={styles.summaryPill}>
                  <div className="sylf-shimmer h-2.5 w-12 rounded mb-1" />
                  <div className="sylf-shimmer h-4 w-16 rounded" />
                </div>
              ))}
            </div>
          </div>

          {/* Tabs shimmer */}
          <div className={styles.tabsBar}>
            <div className="sylf-shimmer h-8 w-22 rounded-[10px]" />
            <div className="sylf-shimmer h-8 w-20 rounded-[10px]" />
            <div className="sylf-shimmer h-8 w-28 rounded-[10px]" />
          </div>

          {/* Content panel shimmer */}
          <div className={styles.tabBody}>
            <div className={styles.panelSection}>
              <div className="sylf-shimmer h-3 w-20 rounded mb-3" />
              <div className="flex flex-col gap-2">
                <div className="sylf-shimmer h-3.5 w-full rounded" />
                <div className="sylf-shimmer h-3.5 w-5/6 rounded" />
                <div className="sylf-shimmer h-3.5 w-2/3 rounded" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Public Entrypoint ──────────────────────────────────────────────────── */

export function PublicProfileModal() {
  const { isOpen, username } = useProfileModal();

  return (
    <AnimatePresence>
      {isOpen && username && <PublicProfileModalBody key={username} username={username} />}
    </AnimatePresence>
  );
}

/* ─── Modal Body (keyed per username) ────────────────────────────────────── */

function PublicProfileModalBody({ username }: { username: string }) {
  const { closeProfile, mode, setMode } = useProfileModal();
  const { user: currentUser, refreshStats } = useAuth();
  const router = useRouter();

  const [dossier, setDossier] = useState<ProfileDossier | null>(null);
  const [isSelf, setIsSelf] = useState(false);
  const [privacySettings, setPrivacySettings] = useState<ProfilePrivacySettings | null>(null);
  const [relationship, setRelationship] = useState<string>("PUBLIC");
  const [permissions, setPermissions] = useState<ProfilePermissions>({
    canSendFriendRequest: false,
    canSendMessage: false,
  });
  const [activeTab, setActiveTab] = useState<TabType>("OVERVIEW");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    type: "REMOVE_FRIEND" | "BLOCK_USER" | "UNBLOCK_USER";
    title: string;
    message: string;
    danger: boolean;
    confirmText: string;
  }>({
    isOpen: false,
    type: "REMOVE_FRIEND",
    title: "",
    message: "",
    danger: false,
    confirmText: "",
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [selfCog, setSelfCog] = useState<SelfCogState | null>(null);
  const [cogCurrency, setCogCurrency] = useState<"sp" | "sylph">("sylph");
  const [cogBusy, setCogBusy] = useState<string | null>(null);
  const [cogFeedback, setCogFeedback] = useState<string | null>(null);
  const [showTrain, setShowTrain] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  }, []);

  const fetchSelfCognitive = useCallback(async () => {
    try {
      const res = await fetch("/api/cognitive-stats/invest", { credentials: "include" });
      if (res.ok) {
        const json = (await res.json()) as SelfCogState;
        setSelfCog(json);
      }
    } catch {
      /* best-effort */
    }
  }, []);

  const isEffectiveSelf = Boolean(
    isSelf ||
      (currentUser?.username &&
        username &&
        currentUser.username.toLowerCase() === username.toLowerCase())
  );

  // Live 1Hz timer while viewing a studying scholar
  useEffect(() => {
    if (!dossier?.isStudying || !dossier?.activeSessionStartedAt) return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [dossier?.isStudying, dossier?.activeSessionStartedAt]);

  // Self cognitive stats fetch
  useEffect(() => {
    if (!isEffectiveSelf || !dossier || dossier.isRestricted) return;
    const timer = setTimeout(() => {
      void fetchSelfCognitive();
    }, 0);
    return () => clearTimeout(timer);
  }, [isEffectiveSelf, dossier, fetchSelfCognitive]);

  // Close actions menu on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Lock page scroll while modal is mounted
  useEffect(() => {
    return lockPageScroll();
  }, []);

  // Fetch profile dossier
  useEffect(() => {
    let cancelled = false;

    const applyProfileData = (data: {
      profile: ProfileDossier;
      isSelf?: boolean;
      relationship: string;
      permissions: ProfilePermissions;
      privacySettings?: ProfilePrivacySettings;
    }) => {
      if (cancelled) return;
      setDossier(data.profile);
      const resolvedSelf = Boolean(
        data.isSelf ||
          data.relationship === "SELF" ||
          (currentUser?.username &&
            username &&
            currentUser.username.toLowerCase() === username.toLowerCase()) ||
          (currentUser?.id && data.profile?.id && currentUser.id === data.profile.id)
      );
      setIsSelf(resolvedSelf);
      setRelationship(data.relationship);
      setPermissions(data.permissions);
      setPrivacySettings(data.privacySettings ?? null);
    };

    const runFetch = async () => {
      try {
        const data = await fetchCachedJSON<{
          profile: ProfileDossier;
          isSelf?: boolean;
          relationship: string;
          permissions: ProfilePermissions;
          privacySettings?: ProfilePrivacySettings;
        }>(
          `/api/profile/${username}`,
          { credentials: "include" },
          {
            ttlMs: 15_000,
            staleMs: 300_000,
            storageKey: `profile:${username.toLowerCase()}:${currentUser?.id ?? "guest"}`,
            onUpdate: (fresh) => {
              if (!cancelled && fresh?.profile) {
                applyProfileData(fresh);
              }
            },
          }
        );

        if (cancelled) return;

        if (!data || !data.profile) {
          setError("Scholar not found in the system registry.");
          return;
        }

        applyProfileData(data);
      } catch {
        if (!cancelled) {
          setError("Network error while connecting to system registry.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    const timer = setTimeout(() => {
      void runFetch();
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, currentUser?.id, currentUser?.username]);

  // ESC shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || confirmModal.isOpen) return;
      if (mode === "customize" && isEffectiveSelf && Boolean(dossier && !dossier.isRestricted)) {
        setMode("view");
      } else {
        closeProfile();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeProfile, confirmModal.isOpen, mode, isEffectiveSelf, dossier, setMode]);

  const handleCogInvest = async (key: string) => {
    if (cogBusy) return;
    setCogBusy(key);
    setCogFeedback(null);
    try {
      const res = await fetch("/api/cognitive-stats/invest", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stat: key, currency: cogCurrency }),
      });
      const data = await res.json();
      if (res.ok) {
        setCogFeedback(
          `${data.ability?.label ?? "Stat"} → ${data.ability?.value} (+${data.amount} · −${data.cost} ${cogCurrency === "sp" ? "SP" : "Sylph"})`
        );
        await fetchSelfCognitive();
      } else {
        setCogFeedback(data.error || "Invest failed");
      }
    } catch {
      setCogFeedback("Network error — try again");
    } finally {
      setCogBusy(null);
    }
  };

  const handleSendMessage = async () => {
    if (!dossier || actionLoading) return;
    setActionLoading(true);
    try {
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantIds: [dossier.id] }),
      });
      if (res.ok) {
        const data = await res.json();
        closeProfile();
        if (typeof window !== "undefined" && window.location.pathname === "/social") {
          router.push(`/social?chat=${data.id}`);
        } else {
          router.push(`/social/chat/${data.id}`);
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || "Failed to start conversation");
      }
    } catch {
      showToast("Network error starting conversation");
    } finally {
      setActionLoading(false);
    }
  };

  const { start: startStudyRoom, pendingKey: studyPendingKey } = useStudyTogether();
  const handleStudyTogether = async () => {
    if (!dossier || actionLoading || studyPendingKey) return;
    setActionLoading(true);
    try {
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantIds: [dossier.id] }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || "Could not start studying together");
        return;
      }
      const data = (await res.json()) as { id: number };
      const studyFailure = await startStudyRoom({ kind: "dm", conversationId: data.id });
      if (studyFailure) showToast(studyFailure);
      else closeProfile();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : "Network error starting study room");
    } finally {
      setActionLoading(false);
    }
  };

  const handleAddFriend = async () => {
    if (!dossier || actionLoading) return;
    setActionLoading(true);
    try {
      const res = await fetch("/api/friends/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: dossier.username, receiverId: dossier.id }),
      });
      if (res.ok) {
        setRelationship("PENDING_SENT");
        setPermissions((prev) => ({ ...prev, canSendFriendRequest: false }));
        showToast("Friend request dispatched");
      } else {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || "Failed to send request");
      }
    } catch {
      showToast("Network error sending request");
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!dossier || actionLoading) return;
    setActionLoading(true);
    try {
      const headers: HeadersInit = { "Content-Type": "application/json" };

      if (confirmModal.type === "REMOVE_FRIEND") {
        const res = await fetch("/api/friends/remove", {
          method: "POST",
          headers,
          body: JSON.stringify({ targetUserId: dossier.id }),
        });
        if (res.ok) {
          setRelationship("PUBLIC");
          setPermissions((prev) => ({
            ...prev,
            canSendFriendRequest: true,
            canSendMessage: false,
          }));
          window.dispatchEvent(new CustomEvent("friend-removed", { detail: { userId: dossier.id } }));
          window.dispatchEvent(new CustomEvent("friends-updated"));
          showToast(`@${dossier.username} removed from friends`);
        } else {
          showToast("Failed to remove friend");
        }
      } else if (confirmModal.type === "BLOCK_USER") {
        const res = await fetch("/api/friends/block", {
          method: "POST",
          headers,
          body: JSON.stringify({ targetUserId: dossier.id }),
        });
        if (res.ok) {
          setRelationship("BLOCKED");
          setPermissions((prev) => ({
            ...prev,
            canSendFriendRequest: false,
            canSendMessage: false,
          }));
          window.dispatchEvent(new CustomEvent("friend-removed", { detail: { userId: dossier.id } }));
          window.dispatchEvent(new CustomEvent("friends-updated"));
          showToast(`@${dossier.username} blocked`);
        } else {
          showToast("Failed to block scholar");
        }
      } else if (confirmModal.type === "UNBLOCK_USER") {
        const res = await fetch("/api/friends/unblock", {
          method: "POST",
          headers,
          body: JSON.stringify({ targetUserId: dossier.id }),
        });
        if (res.ok) {
          setRelationship("PUBLIC");
          setPermissions((prev) => ({ ...prev, canSendFriendRequest: true }));
          window.dispatchEvent(new CustomEvent("friends-updated"));
          showToast(`@${dossier.username} unblocked`);
        } else {
          showToast("Failed to unblock scholar");
        }
      }
    } catch {
      showToast("Network error executing action");
    } finally {
      setActionLoading(false);
    }
  };

  const isStudioMode = mode === "customize" && isEffectiveSelf && Boolean(dossier && !dossier.isRestricted);
  const isMobile = useIsMobileViewport();
  const profileStyle = useMemo(
    () => extractProfileStyle(dossier?.characterConfig),
    [dossier?.characterConfig]
  );

  return (
    <motion.div
      key="public-profile-modal-root"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.12 } }}
      className={styles.modalOverlay}
      role="dialog"
      aria-modal="true"
      aria-label={dossier?.name || dossier?.username || "Scholar profile"}
    >
      <motion.div
        variants={backdropVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        onClick={closeProfile}
        className={styles.backdrop}
      />

      <motion.div
        variants={isMobile && !isStudioMode ? bottomSheetVariants : modalDialogVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        className={`${styles.modalShell} ${isStudioMode ? styles.modalShellStudio : ""}`}
      >
        {toastMsg && (
          <div className={styles.toastPill}>
            <SylvieIcon size={14} className="text-[var(--aloft-accent,var(--accent-primary))]" />
            <span>{toastMsg}</span>
          </div>
        )}

        <AnimatePresence mode="wait">
          {isLoading ? (
            <motion.div
              key="profile-skeleton"
              variants={fadeVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex flex-col flex-1 min-h-0 w-full"
            >
              <ProfileCardSkeleton onClose={closeProfile} />
            </motion.div>
          ) : error ? (
            <motion.div
              key="profile-error"
              variants={fadeVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className={`${styles.profileCard} ${styles.cardSolid} ${styles.borderSubtle}`}
              style={{ padding: 44, alignItems: "center", justifyContent: "center", gap: 14 }}
            >
              <p style={{ fontSize: 14, fontWeight: 600, color: "#f87171" }}>{error}</p>
              <button type="button" onClick={closeProfile} className={styles.bannerActionBtn}>
                Close
              </button>
            </motion.div>
          ) : dossier && dossier.isRestricted ? (
            <motion.div
              key="profile-restricted"
              variants={fadeVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className={`${styles.profileCard} ${styles.cardSolid} ${styles.borderSubtle}`}
              style={{ padding: "48px 28px", alignItems: "center", textAlign: "center", gap: 12 }}
            >
              <button
                type="button"
                onClick={closeProfile}
                className={`${styles.bannerActionBtn} ${styles.bannerIconBtn}`}
                style={{ position: "absolute", top: 14, right: 14 }}
                aria-label="Close Profile"
              >
                <X size={16} />
              </button>
              <div
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 16,
                  border: "1px solid var(--ps-line, rgba(255,255,255,0.16))",
                  background: "var(--ps-pill-bg, rgba(255,255,255,0.06))",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Lock size={26} />
              </div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Classified Scholar Dossier</h3>
              <p style={{ margin: 0, maxWidth: 380, fontSize: 13, opacity: 0.78, lineHeight: 1.5 }}>
                {relationship === "BLOCKED"
                  ? "You have blocked this scholar. Unblock them to restore profile access and interaction."
                  : "This scholar has set their profile visibility to private. Full stats and records are restricted."}
              </p>
              {permissions.canSendFriendRequest && relationship !== "BLOCKED" && (
                <button
                  type="button"
                  onClick={handleAddFriend}
                  disabled={actionLoading}
                  className={`${styles.bannerActionBtn} ${styles.bannerPrimaryBtn}`}
                  style={{ marginTop: 6 }}
                >
                  <UserPlus size={14} />
                  <span>Send Friend Request</span>
                </button>
              )}
            </motion.div>
          ) : dossier && isStudioMode ? (
            <motion.div
              key="profile-studio"
              variants={fadeVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex flex-col flex-1 min-h-0 w-full"
            >
              <ProfileCustomizationStudio
                user={{
                  id: dossier.id,
                  username: dossier.username,
                  name: dossier.name,
                  avatarUrl: dossier.avatarUrl,
                  bannerUrl: dossier.bannerUrl,
                  bio: dossier.bio,
                  hunterRank: dossier.hunterRank,
                  level: dossier.level,
                  streakDays: dossier.streakDays,
                  characterConfig: dossier.characterConfig,
                  socialLinks: dossier.socialLinks,
                  connectedAccounts: dossier.connectedAccounts,
                }}
                onClose={() => setMode("view")}
                onSaved={(updated) => {
                  setDossier((prev) =>
                    prev
                      ? {
                          ...prev,
                          avatarUrl: updated.avatarUrl !== undefined ? updated.avatarUrl : prev.avatarUrl,
                          bannerUrl: updated.bannerUrl !== undefined ? updated.bannerUrl : prev.bannerUrl,
                          bio: updated.bio !== undefined ? updated.bio : prev.bio,
                          socialLinks: updated.socialLinks !== undefined ? updated.socialLinks : prev.socialLinks,
                          characterConfig: updated.characterConfig,
                        }
                      : prev
                  );
                  invalidateClientCache(`profile:${username.toLowerCase()}`);
                  invalidateClientCache(`/api/profile/${username}`);
                  void refreshStats();
                  setMode("view");
                  showToast("Profile updated");
                }}
                renderPreview={(draft: ProfileStudioDraft) => (
                  <DiscordProfileCard
                    dossier={{
                      ...dossier,
                      avatarUrl: draft.avatarUrl,
                      bannerUrl: draft.bannerUrl,
                      bio: draft.bio,
                      socialLinks: draft.socialLinks,
                    }}
                    style={draft.style}
                    isEffectiveSelf={true}
                    relationship="SELF"
                    permissions={permissions}
                    privacySettings={privacySettings}
                    activeTab="OVERVIEW"
                    onSelectTab={() => {}}
                    nowMs={nowMs}
                    previewMode={true}
                    actionLoading={false}
                    actionsMenuOpen={false}
                    menuRef={menuRef}
                    onToggleActionsMenu={() => {}}
                    onClose={closeProfile}
                    onOpenCustomize={() => {}}
                    onSendMessage={handleSendMessage}
                onStudyTogether={handleStudyTogether}
                    onAddFriend={handleAddFriend}
                    onOpenConfirm={setConfirmModal}
                    selfCog={null}
                    showTrain={false}
                    onToggleTrain={() => {}}
                    cogCurrency="sylph"
                    onSelectCogCurrency={() => {}}
                    cogBusy={null}
                    cogFeedback={null}
                    onCogInvest={handleCogInvest}
                  />
                )}
              />
            </motion.div>
          ) : dossier ? (
            <motion.div
              key="profile-loaded"
              variants={fadeVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex flex-col flex-1 min-h-0 w-full"
            >
              <DiscordProfileCard
                dossier={dossier}
                style={profileStyle}
                isEffectiveSelf={isEffectiveSelf}
                relationship={relationship}
                permissions={permissions}
                privacySettings={privacySettings}
                activeTab={activeTab}
                onSelectTab={setActiveTab}
                nowMs={nowMs}
                previewMode={false}
                actionLoading={actionLoading}
                actionsMenuOpen={actionsMenuOpen}
                menuRef={menuRef}
                onToggleActionsMenu={() => setActionsMenuOpen((prev) => !prev)}
                onClose={closeProfile}
                onOpenCustomize={() => setMode("customize")}
                onSendMessage={handleSendMessage}
                onStudyTogether={handleStudyTogether}
                onAddFriend={handleAddFriend}
                onOpenConfirm={setConfirmModal}
                selfCog={selfCog}
                showTrain={showTrain}
                onToggleTrain={() => setShowTrain((prev) => !prev)}
                cogCurrency={cogCurrency}
                onSelectCogCurrency={setCogCurrency}
                cogBusy={cogBusy}
                cogFeedback={cogFeedback}
                onCogInvest={handleCogInvest}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>

        <ConfirmationModal
          isOpen={confirmModal.isOpen}
          onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
          onConfirm={handleConfirmAction}
          title={confirmModal.title}
          message={confirmModal.message}
          danger={confirmModal.danger}
          confirmText={confirmModal.confirmText}
        />
      </motion.div>
    </motion.div>
  );
}

/* ─── Discord-Grade Profile Card (shared by View & Studio Live Preview) ─── */

interface DiscordProfileCardProps {
  dossier: ProfileDossier;
  style: ProfileStyleConfig;
  isEffectiveSelf: boolean;
  relationship: string;
  permissions: ProfilePermissions;
  privacySettings: ProfilePrivacySettings | null;
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  nowMs: number;
  previewMode: boolean;
  actionLoading: boolean;
  actionsMenuOpen: boolean;
  menuRef: React.RefObject<HTMLDivElement | null>;
  onToggleActionsMenu: () => void;
  onClose: () => void;
  onOpenCustomize: () => void;
  onSendMessage: () => void;
  onStudyTogether: () => void;
  onAddFriend: () => void;
  onOpenConfirm: React.Dispatch<
    React.SetStateAction<{
      isOpen: boolean;
      type: "REMOVE_FRIEND" | "BLOCK_USER" | "UNBLOCK_USER";
      title: string;
      message: string;
      danger: boolean;
      confirmText: string;
    }>
  >;
  selfCog: SelfCogState | null;
  showTrain: boolean;
  onToggleTrain: () => void;
  cogCurrency: "sp" | "sylph";
  onSelectCogCurrency: (c: "sp" | "sylph") => void;
  cogBusy: string | null;
  cogFeedback: string | null;
  onCogInvest: (key: string) => void;
}

function DiscordProfileCard({
  dossier,
  style,
  isEffectiveSelf,
  relationship,
  permissions,
  privacySettings,
  activeTab,
  onSelectTab,
  nowMs,
  previewMode,
  actionLoading,
  actionsMenuOpen,
  menuRef,
  onToggleActionsMenu,
  onClose,
  onOpenCustomize,
  onSendMessage,
  onStudyTogether,
  onAddFriend,
  onOpenConfirm,
  selfCog,
  showTrain,
  onToggleTrain,
  cogCurrency,
  onSelectCogCurrency,
  cogBusy,
  cogFeedback,
  onCogInvest,
}: DiscordProfileCardProps) {
  const compiledVars = useMemo(() => compileProfileStyleVars(style), [style]);
  const classInfo = getClassInfo(dossier.activeAvatar);
  const currentTitle =
    COSMETICS_CATALOG.TITLE?.find((t) => t.id === (dossier.activeTitle || "title_novice"))?.value ||
    dossier.activeTitle ||
    "Novice";

  const cleanRank = stripRankWord(dossier.hunterRank);
  const rankBadgeLabel = formatCleanRank(dossier.hunterRank);

  const presence: VisualPresence = dossier.isStudying
    ? "studying"
    : dossier.isOnline
      ? "online"
      : "offline";

  const liveSessionSeconds = useMemo(() => {
    if (!dossier.isStudying) return 0;
    if (dossier.activeSessionStartedAt) {
      const started = new Date(dossier.activeSessionStartedAt).getTime();
      if (Number.isFinite(started)) {
        return Math.max(0, Math.floor((nowMs - started) / 1000));
      }
    }
    return dossier.todayStudySeconds ?? 0;
  }, [dossier.isStudying, dossier.activeSessionStartedAt, dossier.todayStudySeconds, nowMs]);

  const xpPercent =
    dossier.xpToNextLevel && dossier.xpToNextLevel > 0
      ? Math.min(100, Math.round(((dossier.currentXP || 0) / dossier.xpToNextLevel) * 100))
      : 0;

  const statCap = getStatCap(dossier.level ?? 1);
  const nextRank = getNextRank(dossier.level ?? 1);

  const displayName = dossier.name || dossier.username || "Scholar";

  // Merge connectedAccounts + socialLinks into clean clickable items
  const linkItems = useMemo(() => {
    const items: Array<{ key: string; label: string; value: string; href: string | null }> = [];
    const seen = new Set<string>();
    const addItem = (key: string, label: string, raw: string | null | undefined) => {
      if (!raw || !raw.trim() || seen.has(key)) return;
      seen.add(key);
      items.push({
        key,
        label,
        value: raw.trim(),
        href: key === "discord" ? null : normalizeSocialUrl(key, raw),
      });
    };
    addItem("github", "GitHub", dossier.connectedAccounts?.github ?? dossier.socialLinks?.github);
    addItem("discord", "Discord", dossier.connectedAccounts?.discord ?? dossier.socialLinks?.discord);
    addItem("instagram", "Instagram", dossier.connectedAccounts?.instagram);
    addItem("linkedin", "LinkedIn", dossier.socialLinks?.linkedin);
    addItem("twitter", "X / Twitter", dossier.socialLinks?.twitter);
    addItem("website", "Website", dossier.socialLinks?.website);
    return items;
  }, [dossier.connectedAccounts, dossier.socialLinks]);

  const bannerHeight = previewMode ? 124 : 188;
  const avatarSize = previewMode ? 80 : 104;
  const { simple } = useSuperSimple();
  const lean = simple && !previewMode;

  return (
    <div
      className={`${styles.profileCard} ${profileCardSkinClass(style)} ${
        previewMode ? styles.cardPreview : ""
      }`}
      style={compiledVars as React.CSSProperties}
    >
      <ProfileBackgroundLayer style={style} />
      <ProfileEffectLayer effect={style.profileEffect} density={style.effectDensity} surface={profileSurfaceTone(style)} accent={style.accentColor ?? style.nameColor} />

      {/* Floating Hero Controls */}
      {!previewMode && (
        <div className={styles.floatingControls} ref={menuRef}>
          {isEffectiveSelf ? (
            <button
              type="button"
              onClick={onOpenCustomize}
              className={`${styles.bannerActionBtn} ${styles.bannerPrimaryBtn}`}
            >
              <Sparkles size={13} />
              <span>Customize Profile</span>
            </button>
          ) : (
            <>
              {permissions.canSendMessage && (
                <button
                  type="button"
                  onClick={onSendMessage}
                  disabled={actionLoading}
                  className={`${styles.bannerActionBtn} ${styles.bannerPrimaryBtn}`}
                >
                  <MessageSquare size={13} />
                  <span>Message</span>
                </button>
              )}

              {permissions.canSendMessage && relationship === "FRIEND" && (
                <button
                  type="button"
                  onClick={onStudyTogether}
                  disabled={actionLoading}
                  className={styles.bannerActionBtn}
                >
                  <BookOpenCheck size={13} />
                  <span>
                    {dossier.isStudying
                      ? `Study with ${(dossier.name || dossier.username).split(" ")[0]}`
                      : "Study together"}
                  </span>
                </button>
              )}

              {relationship === "FRIEND" ? (
                <div style={{ position: "relative" }}>
                  <button
                    type="button"
                    onClick={onToggleActionsMenu}
                    disabled={actionLoading}
                    className={styles.bannerActionBtn}
                  >
                    <Check size={13} style={{ color: "#4ade80" }} />
                    <span>Friends</span>
                    <ChevronDown size={13} />
                  </button>

                  {actionsMenuOpen && (
                    <div className={styles.dropdownMenu}>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleActionsMenu();
                          onOpenConfirm({
                            isOpen: true,
                            type: "REMOVE_FRIEND",
                            title: "Remove Friend",
                            message: `Are you sure you want to remove @${dossier.username} from your friend list?`,
                            danger: true,
                            confirmText: "Remove Friend",
                          });
                        }}
                        className={styles.dropdownItem}
                      >
                        <UserMinus size={14} />
                        <span>Remove Friend</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleActionsMenu();
                          onOpenConfirm({
                            isOpen: true,
                            type: "BLOCK_USER",
                            title: "Block Scholar",
                            message: `Block @${dossier.username}? They won't be able to message you or send friend requests.`,
                            danger: true,
                            confirmText: "Block Scholar",
                          });
                        }}
                        className={styles.dropdownItem}
                      >
                        <Ban size={14} />
                        <span>Block Scholar</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : relationship === "BLOCKED" ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenConfirm({
                      isOpen: true,
                      type: "UNBLOCK_USER",
                      title: "Unblock Scholar",
                      message: `Are you sure you want to unblock @${dossier.username}?`,
                      danger: false,
                      confirmText: "Unblock Scholar",
                    })
                  }
                  disabled={actionLoading}
                  className={styles.bannerActionBtn}
                >
                  <ShieldCheck size={13} style={{ color: "#4ade80" }} />
                  <span>Unblock</span>
                </button>
              ) : relationship === "PENDING_SENT" ? (
                <span className={styles.bannerActionBtn} style={{ cursor: "default" }}>
                  <Clock size={13} style={{ color: "#fbbf24" }} />
                  <span>Request Sent</span>
                </span>
              ) : permissions.canSendFriendRequest ? (
                <button
                  type="button"
                  onClick={onAddFriend}
                  disabled={actionLoading}
                  className={styles.bannerActionBtn}
                >
                  <UserPlus size={13} />
                  <span>Add Friend</span>
                </button>
              ) : null}

              {relationship !== "FRIEND" && (
                <div style={{ position: "relative" }}>
                  <button
                    type="button"
                    onClick={onToggleActionsMenu}
                    className={`${styles.bannerActionBtn} ${styles.bannerIconBtn}`}
                    aria-label="More options"
                    title="More options"
                  >
                    <MoreVertical size={14} />
                  </button>
                  {actionsMenuOpen && (
                    <div className={styles.dropdownMenu}>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleActionsMenu();
                          onOpenConfirm({
                            isOpen: true,
                            type: "BLOCK_USER",
                            title: "Block Scholar",
                            message: `Are you sure you want to block @${dossier.username}?`,
                            danger: true,
                            confirmText: "Block Scholar",
                          });
                        }}
                        className={styles.dropdownItem}
                      >
                        <Ban size={14} />
                        <span>Block Scholar</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            className={`${styles.bannerActionBtn} ${styles.bannerIconBtn}`}
            aria-label="Close Profile"
            title="Close"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Scrollable Body (Banner inside so avatar overlap never clips) */}
      <div className={styles.cardScroll}>
        <div className={styles.bannerWrap}>
          <ProfileBanner bannerUrl={dossier.bannerUrl} style={style} height={bannerHeight} />
          <div className={styles.bannerFade} />
        </div>

        <div className={`${styles.cardInnerPad} ${previewMode ? styles.cardInnerPadCompact : ""}`}>
          {/* Avatar + Floating Status Thought Bubble */}
        <div
          className={`${styles.avatarIdentityHeader} ${
            previewMode ? styles.avatarIdentityHeaderPreview : ""
          }`}
        >
          <div className={styles.avatarRingFrame}>
            <DecoratedAvatar
              avatarUrl={dossier.avatarUrl}
              name={dossier.name}
              username={dossier.username}
              size={avatarSize}
              style={style}
              presence={presence}
              plate
              plateWidth={5}
            />
          </div>

          {(style.statusEmoji || style.statusText) && (
            <div className={styles.thoughtAnchor}>
              <StatusThoughtBubble
                emoji={style.statusEmoji}
                text={style.statusText}
                compact={previewMode}
              />
            </div>
          )}
        </div>

        {/* Identity Name, Handle, Pronouns, Badges Shelf */}
        <div className={styles.identityBlock}>
          <div className={styles.nameRow}>
            <StyledDisplayName
              name={displayName}
              style={style}
              tagSize={previewMode ? "sm" : "md"}
            />
          </div>

          <div className={styles.handlePronouns}>
            <span className={styles.tabularReadout}>@{dossier.username}</span>
            {style.pronouns && <span className={styles.pronounsPill}>{style.pronouns}</span>}
          </div>

          {!lean && (
          <div className={styles.badgesShelf}>
            <span className={`${styles.badgePill} ${styles.badgePillAccent}`}>
              {classInfo?.name || "Scholar"}
            </span>
            <span className={styles.badgePill}>{rankBadgeLabel}</span>
            {dossier.level !== undefined && (
              <span className={`${styles.badgePill} ${styles.tabularReadout}`}>
                Lv. {dossier.level}
              </span>
            )}
            {currentTitle && <span className={styles.badgePill}>{currentTitle}</span>}
            {style.featuredBadges.map((badgeId) => (
              <span key={badgeId} className={styles.badgePill}>
                <Sparkles size={10} />
                <span>{FEATURED_BADGE_LABELS[badgeId] ?? badgeId}</span>
              </span>
            ))}
          </div>
          )}
        </div>

        {/* Live Study Activity Card */}
        {!lean && (
        <div className={styles.activityCard}>
          {dossier.isStudying && (
            <div className={styles.activityLiveRow}>
              <span className={styles.activityLiveBadge}>
                <span className={styles.livePulseDot} aria-hidden="true" />
                <span>Focusing now</span>
              </span>
              <span
                className={styles.tabularReadout}
                style={{ fontSize: 13, fontWeight: 700, color: "var(--ps-accent, #a78bfa)" }}
              >
                {formatHHMMSS(liveSessionSeconds)}
              </span>
            </div>
          )}

          <div className={styles.summaryPillsGrid}>
            <div className={styles.summaryPill}>
              <span className={styles.summaryLabel}>Member Since</span>
              <span className={styles.summaryValue}>
                {dossier.createdAt
                  ? new Date(dossier.createdAt).toLocaleDateString(undefined, {
                      month: "short",
                      year: "numeric",
                    })
                  : "Classified"}
              </span>
            </div>
            <div className={styles.summaryPill}>
              <span className={styles.summaryLabel}>Quests Cleared</span>
              <span className={`${styles.summaryValue} ${styles.tabularReadout}`}>
                {dossier.completedQuestsCount !== undefined
                  ? `${dossier.completedQuestsCount}`
                  : "Classified"}
              </span>
            </div>
            <div className={styles.summaryPill}>
              <span className={styles.summaryLabel}>Today&apos;s Focus</span>
              <span className={`${styles.summaryValue} ${styles.tabularReadout}`}>
                {dossier.todayStudySeconds !== undefined
                  ? formatHHMMSS(dossier.todayStudySeconds)
                  : "—"}
              </span>
            </div>
            <div className={styles.summaryPill}>
              <span className={styles.summaryLabel}>
                {dossier.streakDays !== undefined ? "Streak / Active" : "Last Active"}
              </span>
              <span className={styles.summaryValue}>
                {dossier.isOnline
                  ? dossier.streakDays !== undefined
                    ? `${dossier.streakDays}w · Online`
                    : "Online now"
                  : dossier.lastActiveDate
                    ? new Date(dossier.lastActiveDate).toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                      })
                    : "Offline"}
              </span>
            </div>
          </div>
        </div>
        )}

        {/* 3 Clean Tabs (hidden in compact preview) */}
        {!previewMode && !lean && (
          <div className={styles.tabsBar} role="tablist">
            {(
              [
                { id: "OVERVIEW", label: "Overview" },
                { id: "STATS", label: "Cognitive Stats" },
                { id: "ACHIEVEMENTS", label: "Achievements" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`${styles.tabBtn} ${activeTab === tab.id ? styles.tabBtnActive : ""}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Tab Body */}
        <div className={styles.tabBody}>
          {lean && dossier.bio?.trim() && (
            <div className={styles.panelSection}>
              <p
                className={styles.bioText}
                style={{
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {dossier.bio.trim()}
              </p>
            </div>
          )}
          {!lean && (previewMode || activeTab === "OVERVIEW") && (
            <>
              <div className={styles.panelSection}>
                <span className={styles.sectionEyebrow}>About Me</span>
                <p className={styles.bioText}>
                  {dossier.bio?.trim() || "No bio added yet."}
                </p>
              </div>

              <div className={styles.panelSection}>
                <span className={styles.sectionEyebrow}>Connected Accounts &amp; Social Links</span>
                {linkItems.length > 0 ? (
                  <div className={styles.linksWrap}>
                    {linkItems.map((item) =>
                      item.href ? (
                        <a
                          key={item.key}
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.socialChip}
                        >
                          <Globe size={13} />
                          <span>
                            {item.label}: {item.value}
                          </span>
                          <ExternalLink size={11} style={{ opacity: 0.7 }} />
                        </a>
                      ) : (
                        <span key={item.key} className={styles.socialChip}>
                          <Globe size={13} />
                          <span>
                            {item.label}: {item.value}
                          </span>
                        </span>
                      )
                    )}
                  </div>
                ) : (
                  <p className={styles.bioText} style={{ fontSize: 12.5, opacity: 0.72 }}>
                    No public connected accounts or social links.
                  </p>
                )}
              </div>

              {!previewMode && dossier.totalStudySeconds !== undefined && (
                <div className={styles.panelSection}>
                  <span className={styles.sectionEyebrow}>Study Snapshot</span>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 12, color: "var(--ps-ink-muted)" }}>Total Focus Time</div>
                      <div className={styles.tabularReadout} style={{ fontSize: 16, fontWeight: 700 }}>
                        {formatHHMMSS(dossier.totalStudySeconds)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: "var(--ps-ink-muted)" }}>Quests Cleared</div>
                      <div
                        className={styles.tabularReadout}
                        style={{ fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}
                      >
                        <QuestEmblemIcon size={14} />
                        <span>{dossier.completedQuestsCount ?? 0}</span>
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: "var(--ps-ink-muted)" }}>Weekly Streak</div>
                      <div
                        className={styles.tabularReadout}
                        style={{ fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}
                      >
                        <StreakFlameIcon size={14} />
                        <span>{dossier.streakDays ?? 0}w</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {!lean && !previewMode && activeTab === "STATS" && (
            <>
              {dossier.stats ? (
                <div className={styles.panelSection} style={{ padding: 20 }}>
                  <div className="flex items-center justify-center gap-2.5 flex-wrap mb-3">
                    {cleanRank && (
                      <span className={`${styles.badgePill} ${styles.badgePillAccent}`}>
                        {cleanRank} Rank
                      </span>
                    )}
                    {dossier.streakDays !== undefined && (
                      <span className={styles.badgePill}>
                        <StreakFlameIcon size={13} />
                        <span>
                          {dossier.streakDays} {dossier.streakDays === 1 ? "Week" : "Weeks"} Streak
                        </span>
                      </span>
                    )}
                  </div>

                  {dossier.level !== undefined && (
                    <div className="text-center mb-4">
                      <p className="text-[10px] uppercase tracking-[0.3em] opacity-70 font-bold">
                        Level
                      </p>
                      <p className={`text-4xl font-black leading-none mt-1 ${styles.tabularReadout}`}>
                        {dossier.level}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-between mt-3 mb-2">
                    <p className="text-xs font-bold uppercase tracking-wider">Attributes</p>
                    <p className={`text-[11px] opacity-75 ${styles.tabularReadout}`}>
                      MAX: {statCap} (Level {dossier.level ?? 1})
                    </p>
                    {isEffectiveSelf ? (
                      <button
                        type="button"
                        onClick={onToggleTrain}
                        title={showTrain ? "Close training" : "Train attributes"}
                        className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-base transition-opacity hover:opacity-90 cursor-pointer"
                        style={{
                          background: "var(--ps-accent, var(--accent-primary))",
                          color: "var(--ps-accent-on, #ffffff)",
                        }}
                      >
                        {showTrain ? "−" : "+"}
                      </button>
                    ) : (
                      <div className="w-8" />
                    )}
                  </div>

                  <AttributeRadar values={dossier.stats} />

                  {dossier.currentXP !== undefined &&
                    typeof dossier.xpToNextLevel === "number" &&
                    dossier.xpToNextLevel > 0 && (
                      <div
                        className="mt-5 pt-4"
                        style={{ borderTop: "1px solid var(--ps-line, rgba(255,255,255,0.12))" }}
                      >
                        <div className="flex justify-between items-baseline text-xs">
                          <span className="uppercase tracking-wider opacity-75 font-bold text-[10px]">
                            Experience Points
                          </span>
                          <span className={`font-bold ${styles.tabularReadout}`}>{xpPercent}%</span>
                        </div>
                        <p className={`text-center text-2xl font-bold mt-1 ${styles.tabularReadout}`}>
                          {dossier.currentXP.toLocaleString()}
                        </p>
                        <div
                          className="h-2 rounded-full overflow-hidden mt-2"
                          style={{ background: "var(--ps-pill-bg, rgba(255,255,255,0.1))" }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${xpPercent}%`,
                              background: "var(--ps-accent, var(--accent-primary))",
                            }}
                          />
                        </div>

                        <div className="flex justify-between items-center mt-3 text-xs">
                          <span className="uppercase tracking-wider opacity-75 text-[10px] font-bold">
                            {nextRank ? "Next Rank" : "Rank Status"}
                          </span>
                          <span className="font-bold">
                            {nextRank ? `${nextRank.display} Rank (Lv. ${nextRank.level})` : "Apex Tier (Max)"}
                          </span>
                        </div>
                      </div>
                    )}
                </div>
              ) : (
                <div className={styles.panelSection} style={{ textAlign: "center", padding: 32 }}>
                  <Lock size={26} style={{ margin: "0 auto 8px", opacity: 0.7 }} />
                  <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>
                    Cognitive Stats Classified
                  </h4>
                  <p style={{ margin: "6px auto 0", maxWidth: 340, fontSize: 12.5, opacity: 0.75 }}>
                    This scholar has restricted their stat records to confirmed connections.
                  </p>
                </div>
              )}

              {isEffectiveSelf && selfCog && showTrain && (
                <div className={styles.panelSection}>
                  <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider">Train Attributes</h4>
                    <div className="flex items-center gap-3">
                      <span className={`text-xs font-bold ${styles.tabularReadout}`}>
                        {selfCog.skillPoints} SP · {selfCog.sylph} Sylph
                      </span>
                      <div
                        className="flex rounded-full overflow-hidden"
                        style={{ border: "1px solid var(--ps-line, rgba(255,255,255,0.16))" }}
                      >
                        {(["sp", "sylph"] as const).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => onSelectCogCurrency(c)}
                            className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                            style={
                              cogCurrency === c
                                ? {
                                    background: "var(--ps-accent, var(--accent-primary))",
                                    color: "var(--ps-accent-on, #ffffff)",
                                  }
                                : undefined
                            }
                          >
                            {c === "sp" ? "SP" : "Sylph"}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] opacity-75 mb-3">
                    +5 per train. Costs scale with each stat band — SP is the premium path.
                  </p>
                  {cogFeedback && (
                    <p className="text-xs font-semibold mb-2" style={{ color: "#4ade80" }}>
                      {cogFeedback}
                    </p>
                  )}
                  <div className="flex flex-col gap-2">
                    {selfCog.abilities.map((a) => (
                      <div
                        key={a.key}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl"
                        style={{
                          border: "1px solid var(--ps-line, rgba(255,255,255,0.12))",
                          background: "var(--ps-pill-bg, rgba(255,255,255,0.04))",
                        }}
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-bold">
                            {COGNITIVE_STATS[a.key as CognitiveStatKey].label}
                          </span>
                          <span className={`text-[11px] opacity-75 ml-2 ${styles.tabularReadout}`}>
                            {a.value}/100 · {a.perkName} T{a.tier}
                          </span>
                        </div>
                        {a.investable ? (
                          <button
                            type="button"
                            disabled={cogBusy !== null}
                            onClick={() => onCogInvest(a.key)}
                            className="shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            style={{
                              background: "var(--ps-accent, var(--accent-primary))",
                              color: "var(--ps-accent-on, #ffffff)",
                            }}
                          >
                            {cogBusy === a.key
                              ? "Training…"
                              : `+5 · ${cogCurrency === "sp" ? `${a.costSp} SP` : `${a.costSylph} Sylph`}`}
                          </button>
                        ) : (
                          <span className={styles.badgePill}>
                            {a.value >= 100 ? "Maxed" : `Cap ${selfCog.cap}`}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {!lean &&
            !previewMode &&
            activeTab === "ACHIEVEMENTS" &&
            (() => {
              const isAchievementsRestricted =
                !isEffectiveSelf &&
                (dossier.recentAchievements === undefined ||
                  privacySettings?.showAchievements === false);
              const hasAchievements =
                Array.isArray(dossier.recentAchievements) &&
                dossier.recentAchievements.length > 0;

              if (isAchievementsRestricted) {
                return (
                  <div className={styles.panelSection} style={{ textAlign: "center", padding: 32 }}>
                    <Lock size={24} style={{ margin: "0 auto 8px", opacity: 0.7 }} />
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>
                      Achievement Archives Restricted
                    </h4>
                    <p style={{ margin: "6px auto 0", maxWidth: 340, fontSize: 12.5, opacity: 0.75 }}>
                      This scholar has chosen to keep their earned milestones private.
                    </p>
                  </div>
                );
              }

              if (!hasAchievements) {
                return (
                  <div className={styles.panelSection} style={{ textAlign: "center", padding: 32 }}>
                    <Award size={24} style={{ margin: "0 auto 8px", opacity: 0.8 }} />
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>
                      No Achievements Unlocked Yet
                    </h4>
                    <p style={{ margin: "6px auto 0", maxWidth: 360, fontSize: 12.5, opacity: 0.75 }}>
                      {isEffectiveSelf
                        ? "Complete focus sessions, level up your hunter rank, and hit study milestones to unlock rewards in your Codex."
                        : "This scholar hasn't claimed any milestones from the Codex yet."}
                    </p>
                    {isEffectiveSelf && (
                      <a
                        href="/settings/achievements"
                        className={`${styles.bannerActionBtn} ${styles.bannerPrimaryBtn}`}
                        style={{ marginTop: 14, display: "inline-flex", textDecoration: "none" }}
                      >
                        <Sparkles size={13} />
                        <span>Browse Achievements Codex</span>
                      </a>
                    )}
                  </div>
                );
              }

              return (
                <div className={styles.panelSection}>
                  <div className="flex items-center justify-between mb-3">
                    <span className={styles.sectionEyebrow} style={{ marginBottom: 0 }}>
                      Claimed Milestones ({dossier.recentAchievements?.length || 0})
                    </span>
                    {isEffectiveSelf && (
                      <a
                        href="/settings/achievements"
                        className="text-xs font-semibold inline-flex items-center gap-1"
                        style={{ color: "var(--ps-accent, var(--accent-text-light))" }}
                      >
                        <span>Open Codex</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {dossier.recentAchievements?.map((ach, idx) => {
                      const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === ach.achievementId);
                      const title = def?.title || ach.achievementId.replace(/_/g, " ").toUpperCase();
                      const category = def?.category || "Milestone";
                      const rarity = def?.rarity || "Common";
                      const colors = RARITY_COLORS[rarity] || RARITY_COLORS.Common;

                      return (
                        <div
                          key={idx}
                          className="p-3 rounded-xl flex items-center gap-3"
                          style={{
                            border: "1px solid var(--ps-line, rgba(255,255,255,0.12))",
                            background: "var(--ps-pill-bg, rgba(255,255,255,0.05))",
                          }}
                        >
                          <div
                            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                            style={{
                              background: colors.glow,
                              border: `1px solid color-mix(in srgb, ${colors.main} 30%, transparent)`,
                            }}
                          >
                            <Award size={18} style={{ color: colors.main }} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold truncate">{title}</span>
                              <span
                                className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded"
                                style={{ color: colors.main, background: colors.glow }}
                              >
                                {rarity}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] opacity-75 mt-0.5">
                              <span className="truncate">{category}</span>
                              <span className={styles.tabularReadout}>
                                {new Date(ach.claimedAt).toLocaleDateString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
        </div>
        </div>
      </div>
    </div>
  );
}
