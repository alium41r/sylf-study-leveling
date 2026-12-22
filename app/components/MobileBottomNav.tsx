"use client";

import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Mountain } from "lucide-react";
import {
  SPACE_LABELS,
  destinationsFor,
  spaceInDevelopment,
  spaceNeedsComputer,
  type SpaceDestination,
  type SpaceId,
} from "@/lib/spaces-navigation";
import { prefetchRouteData } from "@/lib/client-prefetch";
import { simpleDestinationsFor } from "@/lib/super-simple";
import { useSuperSimple } from "@/app/components/super-simple";
import { useSettings } from "./SettingsContext";
import { useSocialUnreadIndicator } from "@/app/hooks/useSocialUnreadIndicator";
import { SpaceGlyph } from "./spaces/SpaceGlyph";
import { DESTINATION_ICONS } from "./Sidebar";

export interface MobileBottomNavProps {
  space: SpaceId;
  activeDestination: SpaceDestination | null;
  isAdmin: boolean;
  resources: boolean;
  userId?: number;
  onSelectSpace: (space: SpaceId) => void;
  /** Super Simple only: add a System Hub tab (used where the top bar, which normally holds it, is not drawn). */
  showSettingsTab?: boolean;
}

/**
 * Fixed horizontal bottom navigation bar for mobile (< 768px).
 * Dynamically displays the destinations of the currently selected Space
 * (Home, Workspace, or a short note for Sylf World, which opens on a computer).
 */
export default function MobileBottomNav({
  space,
  activeDestination,
  isAdmin,
  resources,
  userId,
  onSelectSpace,
  showSettingsTab = false,
}: MobileBottomNavProps) {
  const reduced = useReducedMotion() ?? false;
  const { simple } = useSuperSimple();
  const { openSettings } = useSettings();
  const socialUnread = useSocialUnreadIndicator(userId);
  // /world needs a computer, so this bar explains it instead of linking to it.
  const destinations = (simple ? simpleDestinationsFor(space, { isAdmin, resources }) : destinationsFor(space, { isAdmin, resources })).filter(
    (destination) => destination.id !== "explore"
  );
  const needsComputer = spaceNeedsComputer(space);
  const note = needsComputer ? "Sylf World is on a computer" : spaceInDevelopment(space) ? `${SPACE_LABELS[space]} — In development` : null;

  return (
    <nav
      aria-label={`${SPACE_LABELS[space]} navigation`}
      data-testid="mobile-bottom-nav"
      data-space={space}
      className="fixed inset-x-0 bottom-0 z-40 md:hidden border-t border-[var(--sidebar-border,var(--border-subtle))] liquid-glass-sidebar"
      style={{
        height: "calc(var(--mobile-bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      }}
    >
      <div className="h-full w-full flex items-center px-1.5">
        {/* Keyed by mode: Super Simple resolves only after hydration, and a "wait" exit would otherwise strand the Space tabs. */}
        <AnimatePresence key={simple ? "simple" : "spaces"} mode="wait" initial={false}>
          {note ? (
            <motion.div
              key={`${space}-note`}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              data-space-in-development={!needsComputer || undefined}
              data-space-needs-computer={needsComputer || undefined}
              className="flex w-full items-center justify-between gap-2 px-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary-dim)] text-[var(--accent-text,var(--accent-primary))]">
                  <Mountain size={15} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-sans text-xs font-semibold text-[var(--text-primary)]">
                    {note}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectSpace("home")}
                className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2.5 py-1 font-sans text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-raised)] transition-colors"
              >
                Home
              </button>
            </motion.div>
          ) : (
            <motion.div
              key={space}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="flex w-full items-center justify-around gap-1"
            >
              {destinations.map((destination) => {
                const selected = destination.id === activeDestination?.id;
                return (
                  <Link
                    key={destination.id}
                    href={destination.href}
                    draggable={false}
                    data-destination={destination.id}
                    aria-current={selected ? "page" : undefined}
                    onTouchStart={() => prefetchRouteData(destination.href, userId)}
                    onFocus={() => prefetchRouteData(destination.href, userId)}
                    className={`relative flex flex-1 min-w-0 h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
                      selected
                        ? "bg-[var(--accent-primary-dim)] text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {selected ? (
                      <span
                        aria-hidden="true"
                        className="absolute top-0.5 h-[2.5px] w-6 rounded-full bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-primary)]"
                      />
                    ) : null}
                    <span
                      className={`relative flex h-5 w-5 items-center justify-center [&>svg]:w-[18px] [&>svg]:h-[18px] ${
                        selected
                          ? "text-[var(--accent-text,var(--accent-primary))]"
                          : "text-[var(--sidebar-fg,var(--text-secondary))]"
                      }`}
                    >
                      {DESTINATION_ICONS[destination.id]}
                      {destination.id === "social" && socialUnread.hasUnread ? (
                        <span
                          aria-hidden="true"
                          data-testid="social-unread-dot"
                          className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--aloft-accent,var(--accent-primary))] ring-2 ring-[var(--surface-1)]"
                        />
                      ) : null}
                      {destination.adminOnly ? (
                        <span
                          aria-hidden="true"
                          className="absolute -right-1 -top-0.5 h-1.5 w-1.5 rounded-full bg-amber-500"
                        />
                      ) : null}
                    </span>
                    <span className="max-w-full truncate font-sans text-[10px] font-bold leading-none tracking-tight">
                      {destination.label}
                      {destination.id === "social" && socialUnread.hasUnread ? (
                        <span className="sr-only"> Unread messages or pings</span>
                      ) : null}
                    </span>
                  </Link>
                );
              })}
              {simple && showSettingsTab ? (
                <button
                  type="button"
                  onClick={openSettings}
                  aria-label="Open System Hub"
                  data-destination="settings"
                  className="relative flex flex-1 min-w-0 h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
                >
                  <span className="relative flex h-5 w-5 items-center justify-center text-[var(--sidebar-fg,var(--text-secondary))]">
                    <SpaceGlyph name="settings" size={18} />
                  </span>
                  <span className="max-w-full truncate font-sans text-[10px] font-bold leading-none tracking-tight">Settings</span>
                </button>
              ) : null}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </nav>
  );
}
