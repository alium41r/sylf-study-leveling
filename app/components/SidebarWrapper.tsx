"use client";

import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Sidebar from "./Sidebar";
import UserAvatar from "./UserAvatar";
import { useAuth } from "./AuthProvider";
import { useSettings } from "./SettingsContext";
import { useProfileModal } from "./ProfileModalContext";
import { ImmersiveModeButton } from "./ImmersiveModeButton";
import { lockPageScroll } from "../../lib/scroll-lock";
import { MOTION_SPRING } from "../../lib/motion";
import { SPACE_LABELS, showsSpacesNavigation, spaceForPath } from "../../lib/spaces-navigation";
import { CORNER_GLYPH, SpaceGlyph } from "./spaces/SpaceGlyph";
import { SylphIcon } from "@/app/components/icons";

/**
 * Conditionally renders the Sidebar only on authenticated (non-public) pages.
 *
 * Navigation follows Sylf Native's Spaces (Home, Workspace, Sylf World):
 *  - Desktop (md+): the Spaces switcher in the top-left corner above a compact
 *    rail with the current Space's pages, plus a spacer in flex flow.
 *  - Mobile (< 768px): the rail + spacer are hidden; a sticky top bar carries
 *    the Spaces icon, which opens a floating drawer with a tab per Space and
 *    that Space's pages, plus a backdrop layer that closes the drawer on tap.
 */
export default function SidebarWrapper() {
  const pathname = usePathname();
  const isPublicPage = !showsSpacesNavigation(pathname);
  const isChatPage = pathname.startsWith("/social/chat");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Close the mobile drawer after in-drawer navigation
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsMobileMenuOpen(false);
  }, [pathname]);

  // Close the mobile drawer when the settings panel or profile modal opens on top of it
  const { isOpen: isSettingsOpen } = useSettings();
  const { isOpen: isProfileOpen } = useProfileModal();

  const isDrawerOpen = isMobileMenuOpen && !isSettingsOpen && !isProfileOpen;

  // Lock page scroll while the drawer is open so only the drawer scrolls.
  // Both <html> and <body> must be locked — with body-only overflow:hidden
  // the document scroller stays live and the page behind the drawer can
  // still be scrolled. Ref-counted so it never fights the settings panel.
  useEffect(() => {
    if (!isDrawerOpen) return;
    return lockPageScroll();
  }, [isDrawerOpen]);

  if (isPublicPage) return null;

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

      {/* ─── Mobile Sticky Top Navigation Bar (Hidden on chat page) ───────────────── */}
      {!isChatPage && (
        <MobileTopBar onOpenMenu={() => setIsMobileMenuOpen(true)} />
      )}

      {/* ─── Mobile Off-Canvas Drawer (Floating Liquid Glass Sheet) ────── */}
      {!isChatPage && (
        <AnimatePresence>
          {isDrawerOpen ? (
            <motion.div
              key="mobile-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, pointerEvents: "none" }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="fixed inset-0 z-40 bg-bg-overlay backdrop-blur-sm md:hidden"
              aria-hidden="true"
              onClick={() => setIsMobileMenuOpen(false)}
            />
          ) : null}

          {isDrawerOpen ? (
            <motion.div
              key="mobile-drawer-sheet"
              initial={{ x: "-100%", opacity: 0.7 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: "-100%", opacity: 0.7, pointerEvents: "none" }}
              transition={MOTION_SPRING.drawer}
              className="fixed left-3 z-50 w-[calc(100vw-2.5rem)] max-w-xs md:hidden shadow-2xl rounded-[calc(var(--aloft-radius-xl)_*_1.5)] overflow-hidden"
              style={{
                top: "calc(0.75rem + env(safe-area-inset-top, 0px))",
                bottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))",
              }}
              role="dialog"
              aria-modal="true"
              aria-label="Spaces and pages"
            >
              <Sidebar mobile onCloseMobile={() => setIsMobileMenuOpen(false)} />
            </motion.div>
          ) : null}
        </AnimatePresence>
      )}
    </>
  );
}

/**
 * Mobile-only sticky header: the Spaces icon (drawer trigger), rank badge, and
 * quick HP / Sylph status. Rendered only below the md breakpoint.
 */
function MobileTopBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { user } = useAuth();
  const { openProfile } = useProfileModal();
  const space = spaceForPath(usePathname());

  const hp = Number(user?.hp ?? 0);
  const maxHp = Number(user?.maxHp ?? 100);
  const sylph = Number(user?.sylph ?? 0);
  const streak = Number(user?.streakDays ?? 0);

  return (
    <header
      className="w-full flex items-center justify-between gap-2 px-3 md:hidden border-b border-border-subtle bg-background/80 backdrop-blur-md sticky top-0 z-30 shrink-0"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
        paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
        height: "calc(3.5rem + env(safe-area-inset-top, 0px))",
      }}
    >
      {/* Left: hamburger + pfp + name */}
      <div className="flex flex-1 items-center gap-[10px] min-w-0 overflow-hidden">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={`Open navigation menu. Current Space: ${SPACE_LABELS[space]}`}
          aria-haspopup="dialog"
          title="Spaces"
          className="w-[40px] h-[40px] shrink-0 flex items-center justify-center rounded-2xl border border-border-subtle bg-[var(--surface-2)] text-[var(--sidebar-fg,var(--text-secondary))] hover:border-border-active hover:text-[var(--accent-text,var(--accent-primary))] transition-colors"
        >
          <SpaceGlyph name={CORNER_GLYPH[space]} size={20} active />
        </button>

        <button
          type="button"
          onClick={() => user?.username && openProfile(user.username)}
          className="flex flex-1 items-center gap-[10px] min-w-0 overflow-hidden text-left cursor-pointer group transition-colors p-1 -m-1 rounded-lg hover:bg-bg-panel/50 focus:outline-none focus:ring-1 focus:ring-accent-primary"
          title="View Profile Card"
          aria-label="View Profile Card"
        >
          <div className="relative shrink-0 group-hover:ring-2 group-hover:ring-accent-primary/60 rounded-xl transition-shadow">
            <UserAvatar
              src={user?.avatarUrl}
              name={user?.name}
              username={user?.username}
              size="sm"
              shape="rounded"
              className="w-[36px] h-[36px] group-hover:border-accent-primary transition-colors"
            />
          </div>

          <div className="flex-1 min-w-0 overflow-hidden">
            <p className="text-xs font-bold font-sans uppercase tracking-wider text-text-primary group-hover:text-accent-primary-light transition-colors truncate">
              {user?.name || user?.username || "Scholar"}
            </p>
            <p className="text-[10px] font-mono text-text-muted truncate">
              {user?.hunterRank || "E"}-Rank • Lv. {user?.level || 1}
            </p>
          </div>
        </button>
      </div>

      {/* Right: quick status (streak / HP / Sylph) + immersive toggle */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span
          className="flex items-center gap-1 px-2 py-1 rounded-full border border-yellow-500/30 bg-yellow-500/10 text-yellow-500 text-[10px] font-sans font-bold"
          title={`Weekly Streak: ${streak} week${streak === 1 ? "" : "s"}`}
        >
          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
          </svg>
          <span>{streak}</span>
        </span>

        <span
          className="flex items-center gap-1 px-2 py-1 rounded-full border border-red-500/30 bg-red-500/10 text-red-400 text-[10px] font-sans font-bold"
          title={`HP: ${hp}/${maxHp}`}
        >
          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
            <path d="M13.35 20.13c-.76.69-1.93.69-2.69-.01l-3.7-3.22C3.86 14.09 2 12.06 2 9.6 2 6.24 4.7 3.5 8.02 3.5c1.65 0 3.13.7 4.16 1.8.5-.49 1.63-.78 2.34-.45 0 0 .95.23 1.7 1.05.27.29.5.62.66.98.32.7.47 1.48.47 2.32 0 1.06-.31 2.06-.85 2.93-.6.96-1.49 1.9-2.63 2.9l-3.52 3.1z" opacity="0.9" />
          </svg>
          <span>
            {hp}/{maxHp}
          </span>
        </span>

        <span
          className="flex items-center gap-1 px-2 py-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 text-[10px] font-sans font-bold"
          title={`Sylph: ${sylph}`}
        >
          <SylphIcon size={12} className="shrink-0" />
          <span>{sylph}</span>
        </span>

        <ImmersiveModeButton variant="mobile-bar" />
      </div>
    </header>
  );
}
