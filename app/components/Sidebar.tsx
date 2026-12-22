"use client";

import { useState, useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, NotebookPen, LibraryBig, LogOut, Mountain, UserRound, X } from "lucide-react";
import { SylvieIcon, ObjectiveTargetIcon } from "@/app/components/icons";
import { useAuth } from "./AuthProvider";
import { useSettings } from "./SettingsContext";
import { useProfileModal } from "./ProfileModalContext";
import { useSocialUnreadIndicator } from "@/app/hooks/useSocialUnreadIndicator";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { MOTION_SPRING } from "@/lib/motion";
import { formatSystemNotification, type NotificationTone } from "@/lib/notification-preferences";
import { apiFetch } from "@/lib/api-transport";
import {
  fetchCachedJSON,
  invalidateClientCache,
  invalidateClientKeys,
  patchClientCache,
  readCachedEntry,
  readCachedJSON,
  subscribeClientCache,
} from "@/lib/client-data-cache";
import { prefetchRouteData } from "@/lib/client-prefetch";
import {
  SPACE_LABELS,
  SPACE_ORDER,
  destinationsFor,
  indexForKey,
  spaceInDevelopment,
  spaceNeedsComputer,
  transitionDirection,
  type DestinationId,
  type SpaceDestination,
  type SpaceId,
} from "@/lib/spaces-navigation";
import { simpleDestinationsFor } from "@/lib/super-simple";
import { useSuperSimple } from "@/app/components/super-simple";
import { useSpaces, useSpaceShortcuts } from "./spaces/useSpaces";
import { SpacesSwitcher, SWITCHER_CONTROL, SWITCHER_TOP } from "./spaces/SpacesSwitcher";
import { SPACE_GLYPH, SpaceGlyph } from "./spaces/SpaceGlyph";

export interface SystemMessage {
  id: number;
  content: string;
  type: string;
  read: boolean;
  createdAt: string;
}

export const NOTIFICATION_TONE_CLASSES: Record<NotificationTone, string> = {
  accent:
    "bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] text-[var(--aloft-accent-ink,var(--accent-text,var(--accent-primary)))] border-[var(--aloft-accent-line,var(--accent-primary-mid))]",
  success:
    "bg-[var(--aloft-positive-wash,var(--status-green-dim))] text-[var(--aloft-positive,var(--status-green))] border-[color-mix(in_oklab,var(--aloft-positive,var(--status-green))_30%,transparent)]",
  warning:
    "bg-[var(--aloft-caution-wash,var(--status-gold-dim))] text-[var(--aloft-caution,var(--status-gold))] border-[color-mix(in_oklab,var(--aloft-caution,var(--status-gold))_30%,transparent)]",
  danger:
    "bg-[var(--aloft-critical-wash,var(--status-red-dim))] text-[var(--aloft-critical,var(--status-red))] border-[color-mix(in_oklab,var(--aloft-critical,var(--status-red))_30%,transparent)]",
  neutral:
    "bg-[var(--aloft-sunken,var(--surface-2))] text-[var(--aloft-ink-soft,var(--text-secondary))] border-[var(--aloft-line,var(--border-subtle))]",
};

export function formatNotificationTime(iso: string, nowMs = Date.now()): string {
  const date = new Date(iso);
  const time = date.getTime();
  if (Number.isNaN(time)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - time) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfDate) / 86_400_000);
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24 && dayDiff === 0) return `${diffHr}h`;
  if (dayDiff === 1) return "Yesterday";
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function NotificationCard({
  notification,
  unread,
  onNavigate,
  onDismiss,
  mobile = false,
}: {
  notification: SystemMessage;
  unread: boolean;
  onNavigate: (href: string) => void;
  onDismiss: (id: number) => void;
  mobile?: boolean;
}) {
  const formatted = formatSystemNotification(notification);
  const toneClass = NOTIFICATION_TONE_CLASSES[formatted.tone] ?? NOTIFICATION_TONE_CLASSES.neutral;
  const timestamp = formatNotificationTime(notification.createdAt);

  const body = (
    <div className="min-w-0 flex-1 text-left">
      <div className="flex items-center gap-1.5 mb-0.5">
        {unread ? (
          <span
            aria-label="Unread"
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--aloft-accent,var(--accent-primary))]"
          />
        ) : null}
        <span
          className={`inline-flex items-center rounded-[var(--aloft-radius-sm,6px)] border px-1.5 py-px font-sans text-[10px] font-semibold uppercase tracking-wider leading-tight ${toneClass}`}
        >
          {formatted.label}
        </span>
        {timestamp ? (
          <span className="ml-auto shrink-0 font-sans text-[10px] tabular-nums text-[var(--text-muted)]">
            {timestamp}
          </span>
        ) : null}
      </div>
      <p className="truncate font-sans text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
        {formatted.title}
      </p>
      {formatted.detail ? (
        <p className="truncate font-sans text-xs leading-snug text-[var(--text-secondary)] mt-0.5">
          {formatted.detail}
        </p>
      ) : null}
    </div>
  );

  return (
    <div
      data-notification-id={notification.id}
      data-unread={unread ? "true" : "false"}
      className={`group relative flex items-center gap-1 rounded-[var(--aloft-radius-md,10px)] border transition-colors ${
        unread
          ? "bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] border-[var(--aloft-accent-line,var(--accent-primary-mid))]"
          : "bg-transparent border-transparent hover:bg-[var(--aloft-hover,var(--surface-2))]"
      } ${mobile ? "min-h-11 pl-3 pr-0.5 py-2" : "pl-2.5 pr-1 py-2"}`}
    >
      {formatted.href ? (
        <button
          type="button"
          onClick={() => onNavigate(formatted.href!)}
          className="flex min-w-0 flex-1 items-center text-left cursor-pointer rounded-[var(--aloft-radius-sm,6px)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aloft-focus,var(--accent-primary))]"
        >
          {body}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center">{body}</div>
      )}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onDismiss(notification.id);
        }}
        aria-label={`Dismiss ${formatted.title}`}
        title="Dismiss"
        className={`flex shrink-0 items-center justify-center rounded-[var(--aloft-radius-sm,6px)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aloft-focus,var(--accent-primary))] ${
          mobile
            ? "h-11 w-11"
            : "h-7 w-7 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
        }`}
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}

const svgIcon = (d: string) => (
  <svg className="w-[22px] h-[22px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d={d} />
  </svg>
);

/** The web keeps its own page icons; only Today takes Native's glyph, since Home is now the Space. */
export const DESTINATION_ICONS: Record<DestinationId, ReactNode> = {
  today: <SpaceGlyph name="today" size={22} />,
  objectives: <ObjectiveTargetIcon size={22} />,
  calendar: svgIcon("M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"),
  timer: svgIcon("M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"),
  social: svgIcon(
    "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
  ),
  canvas: (
    <svg className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" strokeWidth={2.4} />
    </svg>
  ),
  notes: <NotebookPen size={22} strokeWidth={1.8} aria-hidden="true" />,
  sylvie: <SylvieIcon size={22} />,
  resources: <LibraryBig size={22} strokeWidth={1.8} aria-hidden="true" />,
  explore: <Mountain size={22} strokeWidth={1.8} aria-hidden="true" />,
  locker: svgIcon("M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"),
  shop: svgIcon("M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"),
};

/** Hover and keyboard-focus label for the rail's icon-only controls. */
function RailTooltip({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "danger" }) {
  return (
    <div
      role="tooltip"
      className={`absolute left-full ml-3 top-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-xl liquid-glass-sidebar text-xs font-sans font-bold tracking-wider uppercase pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 group-hover:translate-x-0 group-focus-within:translate-x-0 -translate-x-2 transition-all duration-200 whitespace-nowrap z-[70] shadow-2xl border ${
        tone === "danger" ? "text-rose-500 dark:text-rose-400 border-rose-500/30" : "text-text-primary border-[var(--border-subtle)]"
      }`}
    >
      {children}
    </div>
  );
}

const RAIL_ITEM = 56;
const RAIL_GAP = 4;
const RAIL_MARKER = 22;

/** Roving focus along a list of links: Up and Down (or Left and Right) move and wrap, Home and End jump. */
function rovingKeyDown(axis: "vertical" | "horizontal") {
  return (event: ReactKeyboardEvent<HTMLElement>) => {
    const nodes = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-roving]"));
    const next = indexForKey(event.key, nodes.indexOf(document.activeElement as HTMLElement), nodes.length, axis);
    if (next !== null) {
      event.preventDefault();
      nodes[next]?.focus();
    }
  };
}

/** The current Space's destinations: a column of icons with their labels, and the Marker along the rail's edge. */
function SpaceRail({
  space,
  direction,
  destinations,
  active,
  userId,
  socialHasUnread,
}: {
  space: SpaceId;
  direction: number;
  destinations: SpaceDestination[];
  active: SpaceDestination | null;
  userId: number | undefined;
  socialHasUnread: boolean;
}) {
  const reduced = useReducedMotion() ?? false;
  const index = active ? destinations.findIndex((destination) => destination.id === active.id) : -1;
  const focusIndex = index >= 0 ? index : 0;
  return (
    <nav aria-label={`${SPACE_LABELS[space]} pages`} data-space-rail={space} onKeyDown={rovingKeyDown("vertical")} className="my-auto w-full">
    <motion.div
      className="relative flex w-full flex-col items-center"
      style={{ gap: RAIL_GAP }}
      initial={reduced || direction === 0 ? { opacity: 0 } : { opacity: 0, x: direction * 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={reduced ? { duration: 0.12 } : { opacity: { duration: 0.18 }, x: { type: "spring", stiffness: 210, damping: 32, mass: 1 } }}
    >
      {destinations.map((destination, position) => {
        const selected = destination.id === active?.id;
        return (
          <Link
            key={destination.id}
            href={destination.href}
            draggable={false}
            data-roving
            data-destination={destination.id}
            aria-current={selected ? "page" : undefined}
            tabIndex={position === focusIndex ? 0 : -1}
            onMouseEnter={() => prefetchRouteData(destination.href, userId)}
            onFocus={() => prefetchRouteData(destination.href, userId)}
            className={`group relative flex w-[74px] flex-col items-center justify-center gap-1 rounded-2xl px-1 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
              selected
                ? "bg-[var(--accent-primary-dim)] text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
            }`}
            style={{ height: RAIL_ITEM }}
          >
            <span
              className={`relative flex h-6 w-6 items-center justify-center transition-colors duration-200 ${
                selected ? "text-[var(--accent-text,var(--accent-primary))]" : "text-[var(--sidebar-fg,var(--text-secondary))] group-hover:text-[var(--accent-text,var(--accent-primary))]"
              }`}
            >
              {DESTINATION_ICONS[destination.id]}
              {destination.id === "social" && socialHasUnread ? (
                <span
                  aria-hidden="true"
                  data-testid="social-unread-dot"
                  className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[var(--aloft-accent,var(--accent-primary))] ring-2 ring-[var(--surface-1)]"
                />
              ) : null}
              {destination.adminOnly ? (
                <span aria-hidden="true" className="absolute -right-1 -top-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" />
              ) : null}
            </span>
            <span className="max-w-full truncate font-sans text-[11px] font-bold leading-none tracking-normal">
              {destination.label}
              {destination.id === "social" && socialHasUnread ? (
                <span className="sr-only"> Unread messages or pings</span>
              ) : null}
              {destination.adminOnly ? <span className="sr-only"> (admin)</span> : null}
            </span>
          </Link>
        );
      })}
      {/* The Marker travels along the rail's edge to the selected page, and steps aside on pages off the rail. */}
      <motion.span
        aria-hidden="true"
        data-testid="rail-marker"
        className="pointer-events-none absolute left-[2px] top-0 w-[3px] rounded-full bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-primary)]"
        style={{ height: RAIL_MARKER }}
        initial={false}
        animate={{ y: focusIndex * (RAIL_ITEM + RAIL_GAP) + (RAIL_ITEM - RAIL_MARKER) / 2, opacity: index >= 0 ? 1 : 0 }}
        transition={reduced ? { duration: 0.12 } : { y: MOTION_SPRING.pill, opacity: { duration: 0.16 } }}
      />
    </motion.div>
    </nav>
  );
}

interface SidebarProps {
  /**
   * Mobile drawer variant: renders inside the off-canvas drawer container (in flow, full height) with the Spaces as
   * tabs above the chosen Space's pages, instead of the desktop rail and corner switcher.
   */
  mobile?: boolean;
  onCloseMobile?: () => void;
}

export default function Sidebar({ mobile = false, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, refreshStats } = useAuth();
  const { openSettings } = useSettings();
  const { openProfile } = useProfileModal();
  const socialUnread = useSocialUnreadIndicator(user?.id);
  const reduced = useReducedMotion() ?? false;
  const isAdmin = Boolean(user?.isAdmin);
  // Approved students open the library; others who may ask for it see the entry too, which leads to the request screen.
  const resources = user?.resources === "approved" || user?.resources === "pending" || user?.resources === "requested";
  const spaces = useSpaces({ userId: user?.id, isAdmin, resources });
  const { simple } = useSuperSimple();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  useSpaceShortcuts(!mobile && Boolean(user), spaces.hrefFor, spaces.space, () => setSwitcherOpen(false));

  // The rail belongs to its Space: a new Space's rail arrives from the side it sits on in the switcher.
  const [railStage, setRailStage] = useState<{ space: SpaceId; direction: number }>({ space: spaces.space, direction: 0 });
  if (railStage.space !== spaces.space) {
    setRailStage({ space: spaces.space, direction: transitionDirection(railStage.space, spaces.space) });
  }

  // In the drawer, a Space tab shows that Space's pages before anything is opened.
  const [viewed, setViewed] = useState<{ space: SpaceId; direction: number }>({ space: spaces.space, direction: 0 });
  const [viewedFor, setViewedFor] = useState(spaces.space);
  if (viewedFor !== spaces.space) {
    setViewedFor(spaces.space);
    setViewed({ space: spaces.space, direction: 0 });
  }

  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!accountOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) setAccountOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setAccountOpen(false);
        accountButtonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    const frame = requestAnimationFrame(() => accountRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      cancelAnimationFrame(frame);
    };
  }, [accountOpen]);

  const handleOpenProfile = () => {
    if (user?.username) {
      openProfile(user.username);
      setAccountOpen(false);
      if (mobile && onCloseMobile) {
        onCloseMobile();
      }
    }
  };

  const handleLogout = () => {
    setAccountOpen(false);
    void Promise.resolve(logout()).catch(() => { /* AuthProvider displays the durable Notes recovery notice. */ });
  };

  const [notifications, setNotifications] = useState<SystemMessage[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [viewedUnreadIds, setViewedUnreadIds] = useState<Set<number>>(() => new Set());
  const notifRef = useRef<HTMLDivElement>(null);
  const notifButtonRef = useRef<HTMLButtonElement>(null);

  const closeNotifications = (restoreFocus = false) => {
    setShowNotifications(false);
    setViewedUnreadIds(new Set());
    if (restoreFocus) {
      notifButtonRef.current?.focus();
    }
  };

  // Close notifications on click outside or Escape (Desktop dropdown only)
  useEffect(() => {
    if (mobile || !showNotifications) return;

    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
        setViewedUnreadIds(new Set());
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setShowNotifications(false);
        setViewedUnreadIds(new Set());
        notifButtonRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showNotifications, mobile]);

  const hasLoadedInitialNotificationsRef = useRef(false);
  const notifRequestSeqRef = useRef(0);
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  const refreshStatsRef = useRef(refreshStats);
  useEffect(() => {
    refreshStatsRef.current = refreshStats;
  }, [refreshStats]);
  const userId = user?.id;

  // Poll for notifications and listen for preference updates
  useEffect(() => {
    if (!userId) {
      hasLoadedInitialNotificationsRef.current = false;
      return;
    }

    let cancelled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let lastFetchAt = -Infinity;

    const isHidden = () =>
      typeof document !== "undefined" &&
      (document.hidden === true || document.visibilityState === "hidden");

    const clearFallbackTimer = () => {
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const stopPolling = () => {
      if (pollInterval !== null) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    };

    const applyNotifications = (data: SystemMessage[] | null) => {
      if (cancelled || !Array.isArray(data)) return;
      clearFallbackTimer();
      setNotifications((prev) => {
        const isSubsequentLoad = hasLoadedInitialNotificationsRef.current;
        hasLoadedInitialNotificationsRef.current = true;
        // Check if there are new unread notifications compared to prev state
        const hasNewUnread =
          isSubsequentLoad &&
          data.some((n: SystemMessage) => !n.read && !prev.some((p) => p.id === n.id));

        // If new notifications arrived after initial load (like HP penalties, level ups), sync global stats
        if (hasNewUnread && refreshStatsRef.current) {
          void refreshStatsRef.current();
        }

        if (prev.length === 0 && data.length === 0) return prev;
        return data;
      });
    };

    const fetchNotifications = async (forceFresh = false) => {
      lastFetchAt = Date.now();
      const data = await fetchCachedJSON<SystemMessage[]>(
        "/api/notifications",
        {},
        { ttlMs: 15_000, staleMs: 60_000, forceFresh, onUpdate: applyNotifications }
      );
      applyNotifications(data);
    };

    const unsubscribe = subscribeClientCache<SystemMessage[]>(
      "/api/notifications",
      applyNotifications
    );

    const warm = readCachedJSON<SystemMessage[]>("/api/notifications", {
      staleMs: 60_000,
    });
    if (warm) {
      applyNotifications(warm);
    }

    const scheduleInitialFetch = () => {
      if (isHidden()) return;
      if (pathnameRef.current === "/dashboard") {
        // On /dashboard, /api/dashboard/bootstrap seeds /api/notifications via
        // seedClientCache; defer independent GET unless cache stays empty.
        const warmEntry = readCachedEntry<SystemMessage[]>("/api/notifications", {
          ttlMs: 30_000,
          staleMs: 60_000,
        });
        if (!warmEntry && fallbackTimer === null) {
          fallbackTimer = setTimeout(() => {
            fallbackTimer = null;
            if (!cancelled && !isHidden() && !readCachedEntry("/api/notifications", { ttlMs: 30_000 })) {
              void fetchNotifications(false);
            }
          }, 4000);
        }
      } else {
        void fetchNotifications(false);
      }
    };

    // Only the primary rail runs the 30s background timer; mobile drawer shares single-flight & events
    const startPolling = () => {
      if (mobile || pollInterval !== null || isHidden()) return;
      pollInterval = setInterval(() => {
        if (isHidden()) {
          stopPolling();
          return;
        }
        void fetchNotifications(true);
      }, 30000);
    };

    if (!isHidden()) {
      scheduleInitialFetch();
      startPolling();
    }

    const handleUpdate = () => {
      if (!isHidden()) {
        void fetchNotifications(true);
      }
    };

    const handleVisibility = () => {
      if (isHidden()) {
        stopPolling();
        clearFallbackTimer();
        return;
      }
      if (Date.now() - lastFetchAt >= 30_000) {
        const warmEntry = readCachedEntry<SystemMessage[]>("/api/notifications", {
          ttlMs: 15_000,
          staleMs: 60_000,
        });
        if (!warmEntry) {
          scheduleInitialFetch();
        } else {
          void fetchNotifications(true);
        }
      }
      startPolling();
    };

    window.addEventListener("notification-preferences-updated", handleUpdate);
    window.addEventListener("notifications-updated", handleUpdate);
    window.addEventListener("focus", handleUpdate);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      clearFallbackTimer();
      stopPolling();
      unsubscribe();
      window.removeEventListener("notification-preferences-updated", handleUpdate);
      window.removeEventListener("notifications-updated", handleUpdate);
      window.removeEventListener("focus", handleUpdate);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [userId, mobile]);

  if (!user) return null;

  const unreadCount = notifications.filter(n => !n.read).length;

  const handleOpenNotifications = async () => {
    const willOpen = !showNotifications;
    if (!willOpen) {
      closeNotifications(false);
      return;
    }

    const unreadSnapshot = new Set(notifications.filter((n) => !n.read).map((n) => n.id));
    setViewedUnreadIds(unreadSnapshot);
    setShowNotifications(true);

    const seq = ++notifRequestSeqRef.current;
    try {
      if (unreadSnapshot.size > 0) {
        const patchRes = await apiFetch("/api/notifications", {
          method: "PATCH",
          credentials: "include",
        });
        if (patchRes.ok && seq === notifRequestSeqRef.current) {
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
          patchClientCache<SystemMessage[]>("/api/notifications", (prev) =>
            Array.isArray(prev) ? prev.map((n) => ({ ...n, read: true })) : []
          );
          invalidateClientCache("/api/notifications");
          invalidateClientKeys([
            "/api/dashboard/bootstrap",
            ...(user?.id ? [`dashboard_bootstrap:${user.id}`] : []),
          ]);
        }
      }

      const fresh = await fetchCachedJSON<SystemMessage[]>(
        "/api/notifications",
        {},
        { ttlMs: 5_000, staleMs: 30_000, forceFresh: true }
      );
      if (seq === notifRequestSeqRef.current && Array.isArray(fresh)) {
        setNotifications(fresh);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDismissNotification = async (id: number) => {
    const previous = notifications;
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    setViewedUnreadIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    patchClientCache<SystemMessage[]>("/api/notifications", (prev) =>
      Array.isArray(prev) ? prev.filter((n) => n.id !== id) : []
    );

    try {
      const res = await apiFetch(`/api/notifications?id=${encodeURIComponent(String(id))}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        setNotifications(previous);
        patchClientCache<SystemMessage[]>("/api/notifications", () => previous);
        return;
      }
      invalidateClientCache("/api/notifications");
      invalidateClientKeys([
        "/api/dashboard/bootstrap",
        ...(user?.id ? [`dashboard_bootstrap:${user.id}`] : []),
      ]);
    } catch (e) {
      console.error(e);
      setNotifications(previous);
      patchClientCache<SystemMessage[]>("/api/notifications", () => previous);
    }
  };

  const handleNavigateNotification = (href: string) => {
    closeNotifications(false);
    if (mobile && onCloseMobile) onCloseMobile();
    router.push(href);
  };

  const handleClearNotifications = async () => {
    const seq = ++notifRequestSeqRef.current;
    try {
      const res = await apiFetch("/api/notifications", {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok || seq !== notifRequestSeqRef.current) return;
      setNotifications([]);
      setViewedUnreadIds(new Set());
      patchClientCache<SystemMessage[]>("/api/notifications", () => []);
      invalidateClientCache("/api/notifications");
      invalidateClientKeys([
        "/api/dashboard/bootstrap",
        ...(user?.id ? [`dashboard_bootstrap:${user.id}`] : []),
      ]);
    } catch (e) {
      console.error(e);
    }
  };

  const displayName = user.name || user.username || "Scholar";
  const avatarInitial = (user.name || user.username || "S").charAt(0).toUpperCase();
  const rankLine = `${user.hunterRank}-Rank • Lv. ${user.level}`;

  const renderAvatar = (className: string, textClass: string) => (
    <span className={`overflow-hidden bg-[var(--surface-1)] flex items-center justify-center shrink-0 ${className}`}>
      {user.avatarUrl ? (
        <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
      ) : (
        <span className={`font-bold font-sans text-emerald-400 ${textClass}`}>{avatarInitial}</span>
      )}
    </span>
  );

  const renderNotificationItems = (isMobileView: boolean) =>
    notifications.map((n) => (
      <NotificationCard
        key={n.id}
        notification={n}
        unread={!n.read || viewedUnreadIds.has(n.id)}
        onNavigate={handleNavigateNotification}
        onDismiss={handleDismissNotification}
        mobile={isMobileView}
      />
    ));

  const footButton = (active: boolean) =>
    `w-11 h-11 flex items-center justify-center rounded-2xl border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
      active
        ? "border-[var(--accent-primary-mid)] bg-[var(--accent-primary-dim)] text-[var(--accent-text,var(--accent-primary))]"
        : "border-transparent text-[var(--sidebar-fg,var(--text-secondary))] hover:bg-[var(--surface-raised)] hover:border-[var(--border-subtle)] hover:text-[var(--accent-text,var(--accent-primary))]"
    }`;

  const unreadBadgeLabel = unreadCount > 9 ? "9+" : String(unreadCount);

  // Reusable notification button & dropdown renderer
  const renderNotificationButton = () => (
    <div className={`relative pointer-events-auto ${showNotifications ? "z-50" : "z-10"} group`} ref={notifRef}>
      <button
        ref={notifButtonRef}
        type="button"
        className={
          mobile
            ? `relative w-10 h-10 flex items-center justify-center rounded-2xl border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary shadow-sm ${
                showNotifications
                  ? "border-2 border-accent-primary text-[var(--accent-text,var(--accent-primary))] bg-accent-primary/20"
                  : "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-raised)] text-[var(--sidebar-fg,var(--text-secondary))] hover:text-[var(--accent-text,var(--accent-primary))] hover:border-accent-primary/50"
              }`
            : `relative ${footButton(showNotifications)}`
        }
        onClick={handleOpenNotifications}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
        aria-expanded={showNotifications}
        aria-haspopup="dialog"
      >
        <Bell className="w-5 h-5" strokeWidth={1.7} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            data-testid="notifications-unread-badge"
            className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--aloft-critical-mark,var(--status-red))] px-1 font-sans text-[10px] font-bold leading-none text-white ring-2 ring-[var(--surface-1)]"
          >
            {unreadBadgeLabel}
          </span>
        )}
      </button>

      {!mobile && !showNotifications && <RailTooltip>Notifications {unreadCount > 0 ? `(${unreadBadgeLabel})` : ""}</RailTooltip>}

      {/* ─── Notifications Dropdown (Desktop Only) ────────── */}
      <AnimatePresence>
        {!mobile && showNotifications && (
          <motion.div
            role="dialog"
            aria-label="Notifications"
            initial={{ opacity: 0, scale: 0.95, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 6, pointerEvents: "none" }}
            transition={MOTION_SPRING.popover}
            className="absolute bottom-0 left-full ml-3 flex w-[340px] max-w-[calc(100vw-6rem)] max-h-[min(28rem,calc(100dvh-2rem))] flex-col overflow-hidden rounded-[var(--aloft-radius-xl)] z-[100]"
            style={{
              transformOrigin: "bottom left",
              backgroundColor: "var(--surface-1)",
              border: "max(1px, var(--aloft-border-float)) solid var(--aloft-border-color)",
              boxShadow: "var(--aloft-shadow-float)",
            }}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--aloft-line,var(--border-subtle))] bg-[var(--surface-1)]">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-xs font-sans font-semibold tracking-wide text-[var(--text-primary)]">
                  Notifications
                </h3>
                {viewedUnreadIds.size > 0 && (
                  <span className="rounded-full bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] px-1.5 py-px font-sans text-[10px] font-semibold tabular-nums text-[var(--aloft-accent-ink,var(--accent-text,var(--accent-primary)))]">
                    {viewedUnreadIds.size} new
                  </span>
                )}
              </div>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearNotifications}
                  className="text-[11px] font-sans font-medium text-[var(--text-muted)] hover:text-[var(--aloft-critical,var(--status-red))] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aloft-focus,var(--accent-primary))] rounded px-1.5 py-0.5"
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2">
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-1.5 py-10 px-4 text-center">
                  <Bell className="h-5 w-5 text-[var(--text-muted)]" strokeWidth={1.6} aria-hidden="true" />
                  <p className="text-xs font-medium text-[var(--text-secondary)]">All caught up</p>
                </div>
              ) : (
                <div className="flex flex-col gap-1">{renderNotificationItems(false)}</div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  if (mobile) {
    // The drawer is a small screen, where /world is explained rather than linked.
    const viewedDestinations = destinationsFor(viewed.space, { isAdmin, resources }).filter((destination) => destination.id !== "explore");
    const viewedIndex = SPACE_ORDER.indexOf(viewed.space);
    const selectViewed = (space: SpaceId) => {
      if (space === viewed.space) return;
      setViewed({ space, direction: transitionDirection(viewed.space, space) });
    };
    return (
      <aside
        data-spaces-drawer
        className="relative flex h-full w-full flex-col overflow-y-auto liquid-glass-sidebar border border-[var(--sidebar-border,var(--border-subtle))] shadow-2xl rounded-[calc(var(--aloft-radius-xl)_*_1.5)] py-5 px-3"
      >
        {/* Specular Liquid Glass Top Rim Highlight */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-white/12 via-white/5 to-transparent" />

        {/* ─── Drawer Header: System Hub, notifications and the profile card ─── */}
        <div className={`relative ${showNotifications ? "z-50" : "z-20"}`}>
          <div className="flex items-center gap-2 mb-3">
            <button
              className="pointer-events-auto w-10 h-10 flex items-center justify-center bg-[var(--surface-2)] hover:bg-[var(--surface-raised)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 rounded-2xl text-[var(--sidebar-fg,var(--text-secondary))] hover:text-[var(--accent-text,var(--accent-primary))] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
              onClick={openSettings}
              aria-label="Open System Hub"
              title="System Hub"
            >
              <SpaceGlyph name="settings" size={20} />
            </button>
            {renderNotificationButton()}
          </div>

          <button
            type="button"
            onClick={handleOpenProfile}
            className="w-full text-left transition-colors duration-300 cursor-pointer rounded-2xl select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary group relative z-0 overflow-hidden bg-[var(--surface-2)] hover:bg-[var(--surface-raised)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 p-3 block"
            title="View Profile Card"
            aria-label="View Profile Card"
          >
            <span className="flex items-center gap-3 overflow-hidden">
              {renderAvatar("w-10 h-10 rounded-xl border border-[var(--border-subtle)]", "text-sm")}
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-sm truncate text-text-primary">{user.name || "Scholar"}</span>
                <span className="block text-xs truncate text-text-secondary">{rankLine}</span>
              </span>
            </span>
          </button>
        </div>

        {/* ─── Spaces: a tab per Space; its pages appear below ─── */}
        <div
          role="tablist"
          aria-label="Spaces"
          onKeyDown={rovingKeyDown("horizontal")}
          className="relative mt-4 grid grid-cols-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-1"
        >
          {SPACE_ORDER.map((id) => {
            const selected = id === viewed.space;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                data-roving
                id={`drawer-space-tab-${id}`}
                aria-selected={selected}
                aria-controls="drawer-space-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => selectViewed(id)}
                className={`relative z-10 flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
                  selected ? "bg-[var(--surface-raised)] text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <SpaceGlyph name={SPACE_GLYPH[id]} size={18} active={id === spaces.space} />
                <span className="font-sans text-xs font-bold tracking-wide">{SPACE_LABELS[id]}</span>
                {id === spaces.space ? <span className="sr-only"> (current)</span> : null}
                {spaceInDevelopment(id) ? (
                  <>
                    <span
                      aria-hidden="true"
                      data-space-soon
                      className="absolute right-1 top-1 rounded-full border border-[var(--border-subtle)] px-1 py-px font-sans text-[8px] font-semibold leading-tight tracking-wide text-[var(--text-secondary)]"
                    >
                      Soon
                    </span>
                    <span className="sr-only">, in development</span>
                  </>
                ) : null}
                {spaceNeedsComputer(id) ? (
                  <span className="whitespace-nowrap font-sans text-[8px] font-semibold leading-none text-[var(--text-secondary)]">
                    On a computer
                  </span>
                ) : null}
              </button>
            );
          })}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-1 bottom-1.5 z-20 h-[3px]">
            <motion.div
              className="flex h-full w-1/3 justify-center"
              initial={false}
              animate={{ x: `${viewedIndex * 100}%` }}
              transition={reduced ? { duration: 0.12 } : MOTION_SPRING.pill}
            >
              <span className="block h-full w-8 rounded-full bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-primary)]" />
            </motion.div>
          </div>
        </div>

        <div id="drawer-space-panel" role="tabpanel" aria-labelledby={`drawer-space-tab-${viewed.space}`} className="mt-3 flex-1">
          <nav aria-label={`${SPACE_LABELS[viewed.space]} pages`}>
          <motion.div
            key={viewed.space}
            className="flex flex-col gap-1"
            initial={reduced || viewed.direction === 0 ? { opacity: 0 } : { opacity: 0, x: viewed.direction * 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={reduced ? { duration: 0.12 } : { opacity: { duration: 0.18 }, x: { type: "spring", stiffness: 210, damping: 32, mass: 1 } }}
          >
            {spaceInDevelopment(viewed.space) || spaceNeedsComputer(viewed.space) ? (
              <div data-space-in-development={spaceInDevelopment(viewed.space) || undefined} data-space-needs-computer={spaceNeedsComputer(viewed.space) || undefined} className="flex items-center gap-3 rounded-2xl border border-dashed border-[var(--border-subtle)] px-3 py-3 text-[var(--text-secondary)]">
                <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center text-[var(--accent-text,var(--accent-primary))]">
                  <Mountain size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-sans text-sm font-semibold tracking-wide text-[var(--text-primary)]">{spaceNeedsComputer(viewed.space) ? "On a computer" : "In development"}</span>
                  <span className="block text-xs">
                    {spaceNeedsComputer(viewed.space) ? "Open Sylf World on a computer to explore it." : "This space is still being built."}
                  </span>
                </span>
              </div>
            ) : null}
            {viewedDestinations.map((destination) => {
              const selected = destination.id === spaces.destination?.id;
              return (
                <Link
                  key={destination.id}
                  href={destination.href}
                  draggable={false}
                  aria-current={selected ? "page" : undefined}
                  onClick={() => onCloseMobile?.()}
                  onFocus={() => prefetchRouteData(destination.href, user?.id)}
                  className={`relative flex h-12 items-center gap-3 rounded-2xl px-3 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
                    selected
                      ? "bg-[var(--accent-primary-dim)] text-[var(--text-primary)] font-semibold"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {selected ? (
                    <span aria-hidden="true" className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-primary)]" />
                  ) : null}
                  <span className={`relative flex h-6 w-6 items-center justify-center ${selected ? "text-[var(--accent-text,var(--accent-primary))]" : "text-[var(--sidebar-fg,var(--text-secondary))]"}`}>
                    {DESTINATION_ICONS[destination.id]}
                    {destination.id === "social" && socialUnread.hasUnread ? (
                      <span
                        aria-hidden="true"
                        data-testid="social-unread-dot"
                        className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[var(--aloft-accent,var(--accent-primary))] ring-2 ring-[var(--surface-1)]"
                      />
                    ) : null}
                  </span>
                  <span className="flex-1 truncate font-sans text-sm font-semibold tracking-wide">
                    {destination.label}
                    {destination.id === "social" && socialUnread.hasUnread ? (
                      <span className="sr-only"> Unread messages or pings</span>
                    ) : null}
                  </span>
                  {destination.adminOnly ? (
                    <span className="text-[8px] font-bold tracking-widest px-1.5 py-0.5 rounded-full border border-amber-500/40 bg-amber-500/20 text-amber-600 dark:text-amber-300">ADMIN</span>
                  ) : null}
                </Link>
              );
            })}
          </motion.div>
          </nav>
        </div>

        {/* ─── Foot: logout ─── */}
        <div className="relative z-10 mt-3 flex flex-col gap-1.5 border-t border-[var(--sidebar-border,var(--border-subtle))] pt-3">
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Logout"
            className="flex h-11 w-full items-center rounded-2xl border border-transparent text-sm text-[var(--text-muted)] hover:bg-rose-500/15 hover:border-rose-500/30 hover:text-rose-500 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
          >
            <span className="w-11 h-11 shrink-0 flex items-center justify-center">
              <LogOut size={20} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <span className="font-sans font-semibold tracking-wide">Logout</span>
          </button>
        </div>

        {/* ─── Mobile Drawer Notifications Full-Panel View ───────────── */}
        <AnimatePresence>
          {showNotifications && (
            <motion.div
              role="dialog"
              aria-label="Notifications"
              initial={{ opacity: 0, x: "100%" }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: "100%", pointerEvents: "none" }}
              transition={MOTION_SPRING.drawer}
              className="absolute inset-0 z-50 bg-[var(--surface-1)] p-4 flex flex-col h-full overflow-hidden shadow-2xl"
              style={{
                paddingTop: "max(1rem, env(safe-area-inset-top, 0px))",
                paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))",
              }}
            >
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--aloft-line,var(--border-subtle))] shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => closeNotifications(false)}
                    className="min-h-11 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--aloft-line,var(--border-subtle))] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors flex items-center gap-1 text-xs font-semibold font-sans"
                    title="Back to Menu"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                    <span>Back</span>
                  </button>
                  <h3 className="text-sm font-sans font-semibold text-[var(--text-primary)]">Notifications</h3>
                </div>
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearNotifications}
                    className="min-h-11 px-2 text-xs text-[var(--text-muted)] hover:text-[var(--aloft-critical,var(--status-red))] transition-colors font-medium font-sans"
                  >
                    Clear all
                  </button>
                )}
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-col gap-1.5">
                {notifications.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-2">
                    <Bell className="w-6 h-6 text-[var(--text-muted)]" strokeWidth={1.6} aria-hidden="true" />
                    <p className="text-sm font-sans font-medium text-[var(--text-secondary)]">All caught up</p>
                  </div>
                ) : (
                  renderNotificationItems(true)
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </aside>
    );
  }

  return (
    <>
      <aside
        data-spaces-rail
        className="fixed left-0 top-0 bottom-0 z-50 hidden md:flex flex-col items-center overflow-visible liquid-glass-sidebar border-r border-[var(--sidebar-border,var(--border-subtle))]"
        style={{
          width: "var(--spaces-rail-width)",
          height: "100vh",
          paddingLeft: "env(safe-area-inset-left, 0px)",
          paddingBottom: "max(12px, env(safe-area-inset-bottom, 0px))",
        }}
      >
        {/* Room for the Spaces icon, which sits above the rail in the same column. */}
        <div aria-hidden="true" className="shrink-0" style={{ height: `calc(${SWITCHER_TOP + SWITCHER_CONTROL + 16}px + env(safe-area-inset-top, 0px))` }} />

        <div className="sidebar-scroll flex min-h-0 w-full flex-1 flex-col overflow-y-auto overflow-x-hidden py-2">
          <SpaceRail
            key={railStage.space}
            space={railStage.space}
            direction={railStage.direction}
            destinations={simple ? simpleDestinationsFor(spaces.space, { isAdmin, resources }) : destinationsFor(spaces.space, { isAdmin, resources })}
            active={spaces.destination}
            userId={user?.id}
            socialHasUnread={socialUnread.hasUnread}
          />
        </div>

        {/* ─── Foot: notifications, System Hub and the account ─── */}
        <div className="relative z-10 mt-2 flex w-full shrink-0 flex-col items-center gap-1.5 border-t border-[var(--sidebar-border,var(--border-subtle))] pt-3">
          {!simple && renderNotificationButton()}

          <div className="relative group">
            <button type="button" onClick={openSettings} aria-label="Open System Hub" className={footButton(false)}>
              <SpaceGlyph name="settings" size={20} />
            </button>
            <RailTooltip>System Hub</RailTooltip>
          </div>

          <div className="relative group" ref={accountRef}>
            <button
              ref={accountButtonRef}
              type="button"
              onClick={() => setAccountOpen((open) => !open)}
              aria-label={`Account: ${displayName}`}
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              className={`w-11 h-11 flex items-center justify-center rounded-2xl border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
                accountOpen ? "border-[var(--accent-primary-mid)] bg-[var(--accent-primary-dim)]" : "border-transparent hover:bg-[var(--surface-raised)] hover:border-[var(--border-subtle)]"
              }`}
            >
              {renderAvatar("w-8 h-8 rounded-xl border border-[var(--border-subtle)]", "text-xs")}
            </button>
            {!accountOpen && (
              <RailTooltip>
                <span className="flex items-center gap-1.5">
                  <span>{user.name || "Scholar"}</span>
                  <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full bg-accent-primary/25 text-accent-primary-light border border-accent-primary/40">Lv.{user.level}</span>
                </span>
              </RailTooltip>
            )}
            <AnimatePresence>
              {accountOpen && (
                <motion.div
                  role="menu"
                  aria-label="Account"
                  onKeyDown={rovingKeyDown("vertical")}
                  initial={{ opacity: 0, scale: 0.95, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 6, pointerEvents: "none" }}
                  transition={MOTION_SPRING.popover}
                  className="absolute bottom-0 left-full z-[100] ml-3 w-64 rounded-[var(--aloft-radius-xl)] border border-[var(--border-subtle)] p-2"
                  style={{
                    transformOrigin: "bottom left",
                    backgroundColor: "var(--surface-1)",
                    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.6), 0 0 0 1px var(--border-subtle)",
                  }}
                >
                  <div className="flex items-center gap-3 px-2 pb-2.5 pt-1.5">
                    {renderAvatar("w-10 h-10 rounded-xl border border-[var(--border-subtle)]", "text-sm")}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-text-primary">{user.name || "Scholar"}</p>
                      <p className="truncate text-xs text-text-secondary">{rankLine}</p>
                    </div>
                  </div>
                  <div className="border-t border-[var(--border-subtle)] pt-1.5 flex flex-col gap-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      data-roving
                      onClick={handleOpenProfile}
                      className="flex h-10 w-full items-center gap-3 rounded-xl px-2.5 text-sm text-text-primary hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:bg-[var(--surface-raised)] focus-visible:ring-2 focus-visible:ring-accent-primary"
                    >
                      <UserRound size={18} strokeWidth={1.7} aria-hidden="true" className="text-[var(--text-secondary)]" />
                      View profile
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      data-roving
                      onClick={handleLogout}
                      className="flex h-10 w-full items-center gap-3 rounded-xl px-2.5 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 focus-visible:outline-none focus-visible:bg-rose-500/15 focus-visible:ring-2 focus-visible:ring-rose-500/50"
                    >
                      <LogOut size={18} strokeWidth={1.7} aria-hidden="true" />
                      Logout
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* A Space change is announced, as Native's switcher does. */}
        <span className="sr-only" aria-live="polite">{SPACE_LABELS[spaces.space]}</span>
      </aside>

      <SpacesSwitcher current={spaces.space} hrefFor={spaces.hrefFor} open={switcherOpen} onOpenChange={setSwitcherOpen} />
    </>
  );
}
