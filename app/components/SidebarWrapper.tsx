"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Bell, LogOut, X } from "lucide-react";
import Sidebar, { NotificationCard, type SystemMessage } from "./Sidebar";
import MobileBottomNav from "./MobileBottomNav";
import UserAvatar from "./UserAvatar";
import { useAuth } from "./AuthProvider";
import { useSettings } from "./SettingsContext";
import { useProfileModal } from "./ProfileModalContext";
import { ImmersiveModeButton } from "./ImmersiveModeButton";
import { MOTION_SPRING } from "../../lib/motion";
import { apiFetch } from "@/lib/api-transport";
import {
  fetchCachedJSON,
  invalidateClientCache,
  invalidateClientKeys,
  patchClientCache,
  readCachedJSON,
  subscribeClientCache,
} from "@/lib/client-data-cache";
import {
  SPACE_LABELS,
  SPACE_ORDER,
  destinationForPath,
  showsSpacesNavigation,
  spaceForPath,
  spaceInDevelopment,
  spaceNeedsComputer,
  type SpaceId,
} from "../../lib/spaces-navigation";
import { useSuperSimple } from "@/app/components/super-simple";
import { CORNER_GLYPH, SPACE_GLYPH, SpaceGlyph } from "./spaces/SpaceGlyph";

/**
 * Conditionally renders the Sidebar only on authenticated (non-public) pages.
 *
 * Navigation follows Sylf Native's Spaces (Home, Workspace, Sylf World):
 *  - Desktop (md+): the Spaces switcher in the top-left corner above a compact
 *    rail with the current Space's pages, plus a spacer in flex flow.
 *  - Mobile (< 768px): a compact sticky top bar with the Space Switcher popover
 *    (Home / Workspace / Sylf World + compact utilities) and a fixed horizontal
 *    bottom navigation bar showing the active Space's pages.
 */
export default function SidebarWrapper() {
  const pathname = usePathname();
  const router = useRouter();
  const isPublicPage = !showsSpacesNavigation(pathname);
  const isChatPage = pathname.startsWith("/social/chat");
  const isSocialRoute = pathname === "/social" || pathname.startsWith("/social/");
  const routeSpace = spaceForPath(pathname);

  const [selectedSpace, setSelectedSpace] = useState<SpaceId>(routeSpace);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<SystemMessage[]>([]);
  const [viewedUnreadIds, setViewedUnreadIds] = useState<Set<number>>(() => new Set());
  const notifRequestSeqRef = useRef(0);

  // Sync selectedSpace and close overlays when the route changes
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setSelectedSpace(routeSpace);
    setIsSwitcherOpen(false);
    setIsNotificationsOpen(false);
  }

  const { user } = useAuth();
  const { isOpen: isSettingsOpen } = useSettings();
  const { isOpen: isProfileOpen } = useProfileModal();
  const userId = user?.id;

  // Sync notifications from shared client cache (Sidebar handles background polling)
  useEffect(() => {
    if (!userId) return;
    const warm = readCachedJSON<SystemMessage[]>("/api/notifications", { staleMs: 60_000 });
    if (Array.isArray(warm)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNotifications(warm);
    }
    return subscribeClientCache<SystemMessage[]>("/api/notifications", (data) => {
      if (Array.isArray(data)) setNotifications(data);
    });
  }, [userId]);

  const popoverOpen = isSwitcherOpen && !isSettingsOpen && !isProfileOpen && !isNotificationsOpen;
  const notificationsSheetOpen = isNotificationsOpen && !isSettingsOpen && !isProfileOpen;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleOpenNotifications = async () => {
    setIsSwitcherOpen(false);
    const unreadSnapshot = new Set(notifications.filter((n) => !n.read).map((n) => n.id));
    setViewedUnreadIds(unreadSnapshot);
    setIsNotificationsOpen(true);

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
            ...(userId ? [`dashboard_bootstrap:${userId}`] : []),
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

  const handleCloseNotifications = () => {
    setIsNotificationsOpen(false);
    setViewedUnreadIds(new Set());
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
        ...(userId ? [`dashboard_bootstrap:${userId}`] : []),
      ]);
    } catch (e) {
      console.error(e);
      setNotifications(previous);
      patchClientCache<SystemMessage[]>("/api/notifications", () => previous);
    }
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
        ...(userId ? [`dashboard_bootstrap:${userId}`] : []),
      ]);
    } catch (e) {
      console.error(e);
    }
  };

  const handleNavigateNotification = (href: string) => {
    handleCloseNotifications();
    router.push(href);
  };

  if (isPublicPage) return null;

  const isAdmin = Boolean(user?.isAdmin);
  const resources =
    user?.resources === "approved" ||
    user?.resources === "pending" ||
    user?.resources === "requested";

  const handleSelectSpace = (space: SpaceId) => {
    setSelectedSpace(space);
    setIsSwitcherOpen(false);
  };

  return (
    <>
      {/* ─── Desktop Spaces rail and switcher (md and above) ─────── */}
      <Sidebar />

      {/* Spacer div to push main content right of the fixed rail (desktop only) */}
      <div
        aria-hidden="true"
        className="hidden md:block"
        style={{
          width: "calc(var(--spaces-rail-width) + env(safe-area-inset-left, 0px))",
          minWidth: "calc(var(--spaces-rail-width) + env(safe-area-inset-left, 0px))",
          flexShrink: 0,
        }}
      />

      {/* ─── Mobile Compact Top Bar, Space Switcher Popover & Notifications Sheet (Hidden on Social routes) ─── */}
      {!isSocialRoute && (
        <>
          <MobileTopBar
            activeSpace={selectedSpace}
            switcherOpen={popoverOpen}
            unreadCount={unreadCount}
            notificationsOpen={notificationsSheetOpen}
            onToggleSwitcher={() => setIsSwitcherOpen((prev) => !prev)}
            onOpenNotifications={handleOpenNotifications}
          />

          <MobileSpaceSwitcherPopover
            open={popoverOpen}
            activeSpace={selectedSpace}
            unreadCount={unreadCount}
            onSelectSpace={handleSelectSpace}
            onOpenNotifications={handleOpenNotifications}
            onClose={() => setIsSwitcherOpen(false)}
          />

          <MobileNotificationsSheet
            open={notificationsSheetOpen}
            notifications={notifications}
            viewedUnreadIds={viewedUnreadIds}
            onClose={handleCloseNotifications}
            onClearAll={handleClearNotifications}
            onDismiss={handleDismissNotification}
            onNavigate={handleNavigateNotification}
          />
        </>
      )}

      {/* ─── Mobile Bottom Navigation (Hidden on /social/chat; dynamically hidden in Chat Focus Mode via CSS) ─── */}
      {!isChatPage && (
        <MobileBottomNav
          space={selectedSpace}
          activeDestination={destinationForPath(pathname)}
          isAdmin={isAdmin}
          resources={resources}
          userId={user?.id}
          onSelectSpace={handleSelectSpace}
          showSettingsTab={isSocialRoute}
        />
      )}
    </>
  );
}

/**
 * Mobile-only compact sticky header: top-left Space Switcher button, compact
 * profile (avatar + name/rank), streak count, and immersive fullscreen toggle.
 */
function MobileTopBar({
  activeSpace,
  switcherOpen,
  unreadCount,
  notificationsOpen,
  onToggleSwitcher,
  onOpenNotifications,
}: {
  activeSpace: SpaceId;
  switcherOpen: boolean;
  unreadCount: number;
  notificationsOpen: boolean;
  onToggleSwitcher: () => void;
  onOpenNotifications: () => void;
}) {
  const { user } = useAuth();
  const { openProfile } = useProfileModal();
  const { simple } = useSuperSimple();
  const streak = Number(user?.streakDays ?? 0);
  const unreadBadgeLabel = unreadCount > 9 ? "9+" : String(unreadCount);

  return (
    <header
      data-testid="mobile-top-bar"
      className="w-full flex items-center justify-between gap-2 px-3 md:hidden border-b border-border-subtle bg-background/85 backdrop-blur-md sticky top-0 z-30 shrink-0"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
        paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
        height: "calc(3rem + env(safe-area-inset-top, 0px))",
      }}
    >
      {/* Left: Space Switcher button + compact Profile */}
      <div className="flex flex-1 items-center gap-2 min-w-0 overflow-hidden">
        <button
          type="button"
          onClick={onToggleSwitcher}
          aria-label={`Switch Space. Current Space: ${SPACE_LABELS[activeSpace]}`}
          aria-expanded={switcherOpen}
          aria-haspopup="dialog"
          data-testid="mobile-space-switcher-btn"
          title={`Space: ${SPACE_LABELS[activeSpace]}`}
          className={`w-9 h-9 shrink-0 flex items-center justify-center rounded-xl border transition-colors ${
            switcherOpen
              ? "border-[var(--accent-primary-mid)] bg-[var(--accent-primary-dim)] text-[var(--accent-text,var(--accent-primary))]"
              : "border-border-subtle bg-[var(--surface-2)] text-[var(--sidebar-fg,var(--text-secondary))] hover:border-border-active hover:text-[var(--accent-text,var(--accent-primary))]"
          }`}
        >
          <SpaceGlyph name={CORNER_GLYPH[activeSpace]} size={18} active />
        </button>

        <button
          type="button"
          onClick={() => user?.username && openProfile(user.username)}
          className="flex flex-1 items-center gap-2 min-w-0 overflow-hidden text-left cursor-pointer group transition-colors p-1 -m-1 rounded-lg hover:bg-bg-panel/50 focus:outline-none focus:ring-1 focus:ring-accent-primary"
          title="View Profile Card"
          aria-label="View Profile Card"
        >
          <div className="relative shrink-0 group-hover:ring-2 group-hover:ring-accent-primary/60 rounded-lg transition-shadow">
            <UserAvatar
              src={user?.avatarUrl}
              name={user?.name}
              username={user?.username}
              size="sm"
              shape="rounded"
              className="w-8 h-8 group-hover:border-accent-primary transition-colors"
            />
          </div>

          <div className="flex-1 min-w-0 overflow-hidden">
            <p className="text-xs font-bold font-sans uppercase tracking-wider text-text-primary group-hover:text-accent-primary-light transition-colors truncate leading-tight">
              {user?.name || user?.username || "Scholar"}
            </p>
            {!simple && (
              <p className="text-[10px] font-mono text-text-muted truncate leading-tight">
                {user?.hunterRank || "E"}-Rank • Lv. {user?.level || 1}
              </p>
            )}
          </div>
        </button>
      </div>

      {/* Right: Streak + Notifications + Fullscreen/Immersive toggle */}
      <div className="flex items-center gap-1 shrink-0">
        {!simple && (
          <span
            className="flex items-center gap-1 px-2 py-1 rounded-full border border-yellow-500/30 bg-yellow-500/10 text-yellow-500 text-[10px] font-sans font-bold"
            title={`Weekly Streak: ${streak} week${streak === 1 ? "" : "s"}`}
          >
            <svg className="w-3 h-3 shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
            </svg>
            <span>{streak}</span>
          </span>
        )}

        {!simple && (
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
            aria-expanded={notificationsOpen}
            aria-haspopup="dialog"
            data-testid="mobile-top-bar-notifications-btn"
            className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aloft-focus,var(--accent-primary))] ${
              notificationsOpen
                ? "border-[var(--accent-primary-mid)] bg-[var(--accent-primary-dim)] text-[var(--accent-text,var(--accent-primary))]"
                : "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--sidebar-fg,var(--text-secondary))] hover:border-[var(--border-active)] hover:text-[var(--accent-text,var(--accent-primary))]"
            }`}
          >
            <Bell className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
            {unreadCount > 0 ? (
              <span
                aria-hidden="true"
                data-testid="mobile-notifications-unread-badge"
                className="absolute -right-1 -top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[var(--aloft-critical-mark,var(--status-red))] px-1 font-sans text-[10px] font-bold leading-none text-white ring-2 ring-[var(--surface-1)]"
              >
                {unreadBadgeLabel}
              </span>
            ) : null}
          </button>
        )}

        <ImmersiveModeButton variant="mobile-bar" />
      </div>
    </header>
  );
}

/**
 * Compact top-left Space Switcher popover for mobile: switches between Home,
 * Workspace, and Sylf World (updating MobileBottomNav) and exposes Settings,
 * Notifications, and Logout in a compact utility row.
 */
function MobileSpaceSwitcherPopover({
  open,
  activeSpace,
  unreadCount,
  onSelectSpace,
  onOpenNotifications,
  onClose,
}: {
  open: boolean;
  activeSpace: SpaceId;
  unreadCount: number;
  onSelectSpace: (space: SpaceId) => void;
  onOpenNotifications: () => void;
  onClose: () => void;
}) {
  const { logout } = useAuth();
  const { openSettings } = useSettings();
  const { simple } = useSuperSimple();
  const reduced = useReducedMotion() ?? false;

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleLogout = () => {
    onClose();
    void Promise.resolve(logout()).catch(() => {});
  };

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            key="mobile-switcher-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, pointerEvents: "none" }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-40 bg-bg-overlay/60 backdrop-blur-[2px] md:hidden"
            aria-hidden="true"
            onClick={onClose}
          />

          <motion.div
            key="mobile-switcher-popover"
            role="dialog"
            aria-modal="true"
            aria-label="Space switcher and utilities"
            data-testid="mobile-space-switcher-popover"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6, pointerEvents: "none" }}
            transition={MOTION_SPRING.popover}
            style={{
              top: "calc(3.35rem + env(safe-area-inset-top, 0px))",
              left: "max(0.75rem, env(safe-area-inset-left, 0px))",
              transformOrigin: "top left",
              backgroundColor: "var(--surface-1)",
              border: "max(1px, var(--aloft-border-float)) solid var(--aloft-border-color)",
              boxShadow: "var(--aloft-shadow-float)",
            }}
            className="fixed z-50 w-72 max-w-[calc(100vw-1.5rem)] md:hidden rounded-[var(--aloft-radius-xl)] p-3"
          >
            <div>
              <p className="px-1 pb-2 font-sans text-[10px] font-bold uppercase tracking-widest text-text-muted">
                Spaces
              </p>

              <div
                role="radiogroup"
                aria-label="Spaces"
                className="grid grid-cols-3 gap-1.5"
              >
                {SPACE_ORDER.map((id) => {
                  const selected = id === activeSpace;
                  const soon = spaceInDevelopment(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-space={id}
                      onClick={() => onSelectSpace(id)}
                      className={`relative flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
                        selected
                          ? "border-[var(--accent-primary-mid)] bg-[var(--accent-primary-dim)] text-[var(--text-primary)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <SpaceGlyph
                        name={SPACE_GLYPH[id]}
                        size={18}
                        active={selected}
                      />
                      <span className="font-sans text-[11px] font-bold tracking-wide truncate max-w-full">
                        {SPACE_LABELS[id]}
                      </span>
                      {soon ? (
                        <span className="rounded-full border border-[var(--border-subtle)] px-1 py-px font-sans text-[8px] font-semibold leading-none text-text-muted">
                          Soon
                        </span>
                      ) : null}
                      {spaceNeedsComputer(id) ? (
                        <span className="whitespace-nowrap font-sans text-[8px] font-semibold leading-none text-text-muted">
                          On a computer
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Compact utility row: Settings, Notifications, Logout */}
              <div className={`mt-3 pt-2.5 border-t border-[var(--border-subtle)] grid ${simple ? "grid-cols-2" : "grid-cols-3"} gap-1.5`}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openSettings();
                  }}
                  aria-label="Open System Hub"
                  className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border border-transparent py-2 text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <SpaceGlyph name="settings" size={17} />
                  <span className="font-sans text-[10px] font-semibold">Settings</span>
                </button>

                {!simple && (
                  <button
                    type="button"
                    onClick={onOpenNotifications}
                    aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
                    className="relative flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border border-transparent py-2 text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <span className="relative">
                      <Bell size={17} strokeWidth={1.8} aria-hidden="true" />
                      {unreadCount > 0 ? (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-[var(--aloft-critical-mark,var(--status-red))] ring-2 ring-[var(--surface-1)]"
                        />
                      ) : null}
                    </span>
                    <span className="font-sans text-[10px] font-semibold">Alerts</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Logout"
                  className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border border-transparent py-2 text-text-muted hover:bg-rose-500/15 hover:text-rose-500 transition-colors"
                >
                  <LogOut size={17} strokeWidth={1.8} aria-hidden="true" />
                  <span className="font-sans text-[10px] font-semibold">Logout</span>
                </button>
              </div>
            </div>
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * Mobile notifications sheet reusing NotificationCard with safe-area padding
 * and 44px touch targets for close and per-item dismiss controls.
 */
function MobileNotificationsSheet({
  open,
  notifications,
  viewedUnreadIds,
  onClose,
  onClearAll,
  onDismiss,
  onNavigate,
}: {
  open: boolean;
  notifications: SystemMessage[];
  viewedUnreadIds: Set<number>;
  onClose: () => void;
  onClearAll: () => void;
  onDismiss: (id: number) => void;
  onNavigate: (href: string) => void;
}) {
  const reduced = useReducedMotion() ?? false;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            key="mobile-notifications-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, pointerEvents: "none" }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-40 bg-bg-overlay/60 backdrop-blur-[2px] md:hidden"
            aria-hidden="true"
            onClick={onClose}
          />
          <motion.div
            key="mobile-notifications-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Notifications"
            data-testid="mobile-notifications-sheet"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 24, pointerEvents: "none" }}
            transition={MOTION_SPRING.popover}
            style={{
              backgroundColor: "var(--surface-1)",
              borderTop: "max(1px, var(--aloft-border-float)) solid var(--aloft-border-color)",
              boxShadow: "var(--aloft-shadow-float)",
              paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))",
              paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
              paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
            }}
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[min(80dvh,34rem)] flex-col overflow-hidden rounded-t-[var(--aloft-radius-xl)] md:hidden"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--aloft-line,var(--border-subtle))] px-1 py-1.5 shrink-0">
              <div className="flex items-center gap-2 pl-2 min-w-0">
                <h2 className="font-sans text-sm font-semibold text-[var(--text-primary)]">
                  Notifications
                </h2>
                {viewedUnreadIds.size > 0 && (
                  <span className="rounded-full bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] px-1.5 py-px font-sans text-[10px] font-semibold tabular-nums text-[var(--aloft-accent-ink,var(--accent-text,var(--accent-primary)))]">
                    {viewedUnreadIds.size} new
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="min-h-11 px-2.5 rounded-xl text-xs font-sans font-medium text-[var(--text-muted)] hover:text-[var(--aloft-critical,var(--status-red))] transition-colors"
                  >
                    Clear all
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close notifications"
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aloft-focus,var(--accent-primary))]"
                >
                  <X className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar py-2 flex flex-col gap-1.5">
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 px-4 text-center">
                  <Bell className="h-6 w-6 text-[var(--text-muted)]" strokeWidth={1.6} aria-hidden="true" />
                  <p className="text-sm font-medium text-[var(--text-secondary)]">All caught up</p>
                </div>
              ) : (
                notifications.map((n) => (
                  <NotificationCard
                    key={n.id}
                    notification={n}
                    unread={!n.read || viewedUnreadIds.has(n.id)}
                    onNavigate={onNavigate}
                    onDismiss={onDismiss}
                    mobile
                  />
                ))
              )}
            </div>
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}
