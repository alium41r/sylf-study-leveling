"use client";

import { useCallback, useEffect, useId } from "react";
import { isWorldGamePath } from "@/lib/sylf-world";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { useSettings } from "./SettingsContext";
import { lockPageScroll } from "../../lib/scroll-lock";
import { motion, AnimatePresence } from "framer-motion";
import { MOTION_DURATION, modalDialogVariants } from "@/lib/motion";
import { SIMPLE_SETTINGS_SECTIONS } from "@/lib/super-simple";
import { useSuperSimple } from "./super-simple";
import styles from "./SettingsPanel.module.css";

/* ─── Settings Data ────────────────────────────────────────────── */

interface SettingsTile {
  key: string;
  label: string;
  icon: React.ReactNode;
  danger?: boolean;
  action?: "logout";
}

interface SettingsCategory {
  label: string;
  /** Tiles per row on a phone. From 640px cards are two across, and a third tile spans the row. */
  columns: 2 | 3;
  /** From 640px: spans both columns, with its tiles in one row. */
  wide?: boolean;
  tiles: SettingsTile[];
}

const ICON_SIZE = "w-6 h-6";

const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    label: "You",
    columns: 2,
    wide: true,
    tiles: [
      {
        key: "stats",
        label: "Stats",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 13h4v8H3zM10 9h4v12h-4zM17 5h4v16h-4z" />
          </svg>
        ),
      },
      {
        key: "rankings",
        label: "Rankings",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 17l6-6 4 4 8-8M14 7h7v7" />
          </svg>
        ),
      },
      {
        key: "collection",
        label: "Collection",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
          </svg>
        ),
      },
      {
        key: "achievements",
        label: "Achievements",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
          </svg>
        ),
      },
    ],
  },
  {
    label: "Style",
    columns: 3,
    tiles: [
      {
        key: "appearance",
        label: "Appearance",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
          </svg>
        ),
      },
      {
        key: "focus-backgrounds",
        label: "Backdrops",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        ),
      },
      {
        key: "modes",
        label: "Modes",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 3h6M12 3v2.5M12 9.5V13l2.5 2M19 8l-1.5 1.5" />
            <circle cx="12" cy="13.5" r="7" strokeWidth={1.5} />
          </svg>
        ),
      },
    ],
  },
  {
    label: "Config",
    columns: 3,
    tiles: [
      {
        key: "account",
        label: "Account",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
        ),
      },
      {
        key: "notifications",
        label: "Alerts",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
          </svg>
        ),
      },
      {
        key: "logout",
        label: "Logout",
        icon: (
          <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
        ),
        danger: true,
        action: "logout",
      },
    ],
  },
];

/** Shown to administrators only: who may open Resources, and the focus-background Studio. The pages and their APIs check the account again on the server. */
const ADMIN_CATEGORY: SettingsCategory = {
  label: "Admin",
  columns: 2,
  wide: true,
  tiles: [
    {
      key: "resources-access",
      label: "Resources access",
      icon: (
        <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4" />
        </svg>
      ),
    },
    {
      key: "studio",
      label: "Studio",
      icon: (
        <svg className={ICON_SIZE} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
  ],
};

/* The wrapper never fades itself: an ancestor below full opacity cuts the backdrop off, so the blur would pop in late.
   The blur layer, close button and dialog each fade on their own instead. */
const hubShellVariants = {
  initial: { pointerEvents: "none" },
  animate: { pointerEvents: "auto" },
  exit: { pointerEvents: "none" },
} as const;
const layerVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0, transition: { duration: MOTION_DURATION.micro, ease: "easeOut" } },
} as const;

/* ─── Component ────────────────────────────────────────────── */

// All navigable tile routes (excludes the logout action tile).
const PREFETCHABLE_TILE_KEYS = SETTINGS_CATEGORIES.flatMap((c) =>
  c.tiles.map((t) => t.key).filter((key) => key !== "logout")
);

export default function SettingsPanel() {
  const { isOpen, closeSettings, clearOriginRoute, originRoute } = useSettings();
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const titleId = useId();

  // Warm the router cache for every settings page the moment the hub opens,
  // so tapping a tile navigates instantly instead of waiting on the RSC fetch.
  useEffect(() => {
    if (!isOpen) return;
    for (const key of PREFETCHABLE_TILE_KEYS) {
      router.prefetch(`/settings/${key}`);
    }
    if (user?.isAdmin) {
      router.prefetch("/settings/resources-access");
      router.prefetch("/settings/studio");
    }
  }, [isOpen, router, user?.isAdmin]);
  const { simple } = useSuperSimple();
  const fullCategories = user?.isAdmin ? [...SETTINGS_CATEGORIES, ADMIN_CATEGORY] : SETTINGS_CATEGORIES;
  // Super Simple: one flat list of the essentials (plus role-gated admin tools), no category headings.
  const categories: SettingsCategory[] = simple
    ? [
        {
          label: "Settings",
          columns: 2,
          tiles: fullCategories
            .flatMap((category) =>
              category === ADMIN_CATEGORY
                ? category.tiles
                : category.tiles.filter((tile) => SIMPLE_SETTINGS_SECTIONS.includes(tile.key)),
            )
            .map((tile) => ({ ...tile })),
        },
      ]
    : fullCategories;
  const requests = user?.resourceRequests ?? 0;

  // Lock page scroll while the panel is open so only the panel scrolls —
  // the page behind (and its scroller) must not move. Uses a ref-counted
  // lock so overlapping overlays (e.g. the mobile drawer) can't unlock the
  // page prematurely; the panel itself is the only scroll container.
  useEffect(() => {
    if (!isOpen) return;
    return lockPageScroll();
  }, [isOpen]);

  const handleClose = useCallback(() => {
    closeSettings();
    // If we're currently on a /settings/* route, navigate back to the origin page
    const target = originRoute && !originRoute.startsWith("/settings") ? originRoute : "/dashboard";
    if (pathname.startsWith("/settings")) {
      router.push(target);
    }
    clearOriginRoute();
  }, [closeSettings, originRoute, pathname, router, clearOriginRoute]);

  // Close on Escape key press
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleClose]);

  // Don't render on public pages or when user is not logged in
  const PUBLIC_PATHS = ["/", "/companion-prototype", "/login", "/register", "/focus"];
  if (!user || PUBLIC_PATHS.includes(pathname) || isWorldGamePath(pathname)) return null;

  const handleTileClick = (tile: SettingsTile) => {
    if (tile.action === "logout") {
      closeSettings();
      router.push("/settings/logout");
      return;
    }
    closeSettings();
    router.push(`/settings/${tile.key}`);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="settings-backdrop"
          variants={hubShellVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className={`${styles.hubBackdrop} fixed inset-0 z-60 overflow-y-auto overscroll-contain`}
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose();
          }}
        >
          {/* Blurs and dims the page so only the hub is in focus */}
          <motion.div
            variants={layerVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={styles.backdropLayer}
            aria-hidden="true"
          />

          {/* Close button */}
          <motion.button
            type="button"
            variants={layerVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={styles.closeBtn}
            onClick={handleClose}
            aria-label="Close settings"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </motion.button>

          {/* ─── Settings Dialog ──────────────────────────── */}
          <motion.div
            key="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-testid="system-hub-dialog"
            variants={modalDialogVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={styles.dialogShell}
          >
            {/* Panel title */}
            <div className={styles.headerWrapper}>
              <h2 id={titleId} className={styles.title} aria-label={simple ? "Settings" : "SYSTEM HUB"}>
                {simple ? <span>Settings</span> : (<><span>SYSTEM</span> <em>HUB</em></>)}
              </h2>
            </div>

            {/* Stacked on phones; from 640px You spans the top with Style and Config side by side below */}
            <div className={`${styles.panelGrid} ${simple ? styles.panelGridSimple : ""}`}>
              {categories.map((category, catIdx) => (
                <motion.div
                  key={category.label}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: catIdx * 0.05, duration: 0.25 }}
                  className={`${styles.categoryCard} ${category.wide ? styles.categoryWide : ""}`}
                >
                  {!simple && (
                    <p className={styles.categoryLabel}>
                      {category.label}
                    </p>
                  )}
                  <div
                    className={`${styles.categoryTiles} ${simple ? styles.categoryTilesSimple : styles[`cols${category.columns}`]}`}
                  >
                    {category.tiles.map((tile) => (
                      <button
                        key={tile.key}
                        className={`${styles.tile} ${
                          tile.danger ? styles.tileDanger : ""
                        }`}
                        onClick={() => handleTileClick(tile)}
                        onMouseEnter={
                          tile.action !== "logout"
                            ? () => router.prefetch(`/settings/${tile.key}`)
                            : undefined
                        }
                        onTouchStart={
                          tile.action !== "logout"
                            ? () => router.prefetch(`/settings/${tile.key}`)
                            : undefined
                        }
                      >
                        <span className={styles.tileIcon}>
                          {tile.icon}
                        </span>
                        <span className={styles.tileLabel}>
                          {tile.label}
                          {tile.key === "resources-access" && requests > 0 && (
                            <span className={styles.tileBadge} aria-label={`${requests} waiting`}>{requests}</span>
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
