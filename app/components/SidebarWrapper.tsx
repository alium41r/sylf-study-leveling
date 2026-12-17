"use client";

import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Bell, LogOut, Sparkles, ChevronLeft } from "lucide-react";
import Sidebar, { classifyNotification, type SystemMessage } from "./Sidebar";
import MobileBottomNav from "./MobileBottomNav";
import UserAvatar from "./UserAvatar";
import { useAuth } from "./AuthProvider";
import { useSettings } from "./SettingsContext";
import { useProfileModal } from "./ProfileModalContext";
import { useSystemAI } from "./system/SystemAIProvider";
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
  type SpaceId,
} from "../../lib/spaces-navigation";
import { useSuperSimple } from "@/app/components/super-simple";
import { CORNER_GLYPH, SPACE_GLYPH, SpaceGlyph } from "./spaces/SpaceGlyph";

const MarkdownRenderer = lazy(() => import("./MarkdownRenderer"));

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
  const isPublicPage = !showsSpacesNavigation(pathname);
  const isChatPage = pathname.startsWith("/social/chat");
  const isSocialRoute = pathname === "/social" || pathname.startsWith("/social/");
  const routeSpace = spaceForPath(pathname);

  const [selectedSpace, setSelectedSpace] = useState<SpaceId>(routeSpace);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);

  // Sync selectedSpace and close the switcher popover when the route changes
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setSelectedSpace(routeSpace);
    setIsSwitcherOpen(false);
  }

  const { user } = useAuth();
  const { isOpen: isSettingsOpen } = useSettings();
  const { isOpen: isProfileOpen } = useProfileModal();

  const { simple } = useSuperSimple();
  const popoverOpen = !simple && isSwitcherOpen && !isSettingsOpen && !isProfileOpen;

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

      {/* ─── Mobile Compact Top Bar & Space Switcher Popover (Hidden on Social routes) ─── */}
      {!isSocialRoute && (
        <>
          <MobileTopBar
            activeSpace={selectedSpace}
            switcherOpen={popoverOpen}
            onToggleSwitcher={() => setIsSwitcherOpen((prev) => !prev)}
          />

          {!simple && (
            <MobileSpaceSwitcherPopover
              open={popoverOpen}
              activeSpace={selectedSpace}
              onSelectSpace={handleSelectSpace}
              onClose={() => setIsSwitcherOpen(false)}
            />
          )}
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
  onToggleSwitcher,
}: {
  activeSpace: SpaceId;
  switcherOpen: boolean;
  onToggleSwitcher: () => void;
}) {
  const { user } = useAuth();
  const { openProfile } = useProfileModal();
  const { openSettings } = useSettings();
  const { simple } = useSuperSimple();
  const streak = Number(user?.streakDays ?? 0);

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
        {!simple && (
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
        )}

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

      {/* Right: Streak + Fullscreen/Immersive toggle */}
      <div className="flex items-center gap-1.5 shrink-0">
        {simple ? (
          <button
            type="button"
            onClick={openSettings}
            aria-label="Open System Hub"
            title="System Hub"
            data-testid="mobile-system-hub-btn"
            className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl border border-border-subtle bg-[var(--surface-2)] text-[var(--sidebar-fg,var(--text-secondary))] transition-colors hover:border-border-active hover:text-[var(--accent-text,var(--accent-primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
          >
            <SpaceGlyph name="settings" size={18} />
          </button>
        ) : (
          <>
            <span
              className="flex items-center gap-1 px-2 py-1 rounded-full border border-yellow-500/30 bg-yellow-500/10 text-yellow-500 text-[10px] font-sans font-bold"
              title={`Weekly Streak: ${streak} week${streak === 1 ? "" : "s"}`}
            >
              <svg className="w-3 h-3 shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
              </svg>
              <span>{streak}</span>
            </span>

            <ImmersiveModeButton variant="mobile-bar" />
          </>
        )}
      </div>
    </header>
  );
}

/**
 * Compact top-left Space Switcher popover for mobile: switches between Home,
 * Workspace, and Sylf World (updating MobileBottomNav) and exposes Settings,
 * Notifications, Companion toggle, and Logout in a compact utility row.
 */
function MobileSpaceSwitcherPopover({
  open,
  activeSpace,
  onSelectSpace,
  onClose,
}: {
  open: boolean;
  activeSpace: SpaceId;
  onSelectSpace: (space: SpaceId) => void;
  onClose: () => void;
}) {
  const { user, logout } = useAuth();
  const { openSettings } = useSettings();
  const { companionVisible, toggleCompanion } = useSystemAI();
  const reduced = useReducedMotion() ?? false;

  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<SystemMessage[]>([]);
  const notifRequestSeqRef = useRef(0);

  // Reset to switcher view when popover closes
  useEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShowNotifications(false);
    }
  }, [open]);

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

  // Sync notifications from shared client cache (Sidebar handles background polling)
  const userId = user?.id;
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

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleOpenNotifications = async () => {
    setShowNotifications(true);
    const seq = ++notifRequestSeqRef.current;
    try {
      if (unreadCount > 0) {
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

  const handleClearNotifications = async () => {
    const seq = ++notifRequestSeqRef.current;
    try {
      const res = await apiFetch("/api/notifications", {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok || seq !== notifRequestSeqRef.current) return;
      setNotifications([]);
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
            }}
            className="fixed z-50 w-72 max-w-[calc(100vw-1.5rem)] md:hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)]/95 backdrop-blur-xl shadow-2xl p-3"
          >
            {showNotifications ? (
              <div className="flex flex-col">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-border-subtle">
                  <button
                    type="button"
                    onClick={() => setShowNotifications(false)}
                    className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-sans font-bold text-text-secondary hover:text-text-primary hover:bg-[var(--surface-2)] transition-colors"
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                    <span>Back</span>
                  </button>
                  <span className="text-[11px] font-sans font-bold tracking-widest uppercase text-accent-light">
                    Notifications
                  </span>
                  {notifications.length > 0 ? (
                    <button
                      type="button"
                      onClick={handleClearNotifications}
                      className="text-[10px] font-sans font-bold uppercase tracking-wider text-text-muted hover:text-rose-400 transition-colors"
                    >
                      Clear
                    </button>
                  ) : (
                    <span className="w-8" />
                  )}
                </div>

                <div className="max-h-64 overflow-y-auto custom-scrollbar flex flex-col gap-1.5">
                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-xs text-text-muted">No recent messages.</p>
                  ) : (
                    notifications.map((n) => {
                      const { label, style, clean } = classifyNotification(n);
                      return (
                        <div
                          key={n.id}
                          className={`p-2 rounded-xl border text-xs ${
                            !n.read
                              ? "bg-accent-primary-dim/20 border-accent-primary-mid/40"
                              : "bg-[var(--surface-2)]/60 border-border-subtle"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className={`text-[9px] font-bold tracking-wider px-1.5 py-0.5 rounded border ${style}`}>
                              {label}
                            </span>
                            <span className="text-[10px] font-mono text-text-muted">
                              {new Date(n.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <div className="text-text-primary text-xs leading-relaxed">
                            <Suspense fallback={<span>{clean}</span>}>
                              <MarkdownRenderer content={clean} compact />
                            </Suspense>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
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
                        className={`relative flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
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
                      </button>
                    );
                  })}
                </div>

                {/* Compact utility row: Settings, Notifications, Companion toggle, Logout */}
                <div className="mt-3 pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      openSettings();
                    }}
                    aria-label="Open System Hub"
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-transparent py-2 text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <SpaceGlyph name="settings" size={17} />
                    <span className="font-sans text-[10px] font-semibold">Settings</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenNotifications}
                    aria-label="Notifications"
                    className="relative flex flex-col items-center justify-center gap-1 rounded-xl border border-transparent py-2 text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <span className="relative">
                      <Bell size={17} strokeWidth={1.8} aria-hidden="true" />
                      {unreadCount > 0 ? (
                        <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                      ) : null}
                    </span>
                    <span className="font-sans text-[10px] font-semibold">Alerts</span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={companionVisible}
                    onClick={toggleCompanion}
                    aria-label={companionVisible ? "Hide companion" : "Show companion"}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 transition-colors ${
                      companionVisible
                        ? "border-[var(--accent-primary-mid)] bg-[var(--accent-primary-dim)] text-[var(--accent-text,var(--accent-primary))]"
                        : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Sparkles size={17} strokeWidth={1.8} aria-hidden="true" />
                    <span className="font-sans text-[10px] font-semibold">
                      {companionVisible ? "Sylf On" : "Sylf Off"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLogout}
                    aria-label="Logout"
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-transparent py-2 text-text-muted hover:bg-rose-500/15 hover:text-rose-500 transition-colors"
                  >
                    <LogOut size={17} strokeWidth={1.8} aria-hidden="true" />
                    <span className="font-sans text-[10px] font-semibold">Logout</span>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}
