"use client";

import { Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { IdentityTab } from "./IdentityTab";
import { ItemsTab } from "./ItemsTab";
import { AcousticsTab } from "./AcousticsTab";
import styles from "../Locker.module.css";

type LockerTab = "identity" | "items" | "acoustics";

const TABS: { id: LockerTab; label: string; icon: React.ReactNode }[] = [
  {
    id: "identity",
    label: "IDENTITY",
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    ),
  },
  {
    id: "items",
    label: "ITEMS",
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    ),
  },
  {
    id: "acoustics",
    label: "ACOUSTICS",
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
      </svg>
    ),
  },
];

function LockerContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const tabParam = searchParams.get("tab") as LockerTab;
  const activeTab: LockerTab = (tabParam && ["identity", "items", "acoustics"].includes(tabParam))
    ? tabParam
    : "identity";
  const isPixelStudio = activeTab === "identity" && searchParams.get("view") === "pixel-studio";

  const handleTabChange = (newTab: LockerTab) => {
    if (newTab === activeTab) return;
    router.replace(`/locker?tab=${newTab}`, { scroll: false });
  };

  return (
    <div className={`${styles.lockerContainer} ${isPixelStudio ? styles.studioContainer : ""}`}>
      {/* Ambient Starlight Background Glow Canvas */}
      <div className={styles.topGlow} aria-hidden="true" />

      <div className={isPixelStudio ? styles.studioOutlet : "relative z-10 px-3 sm:px-6 md:px-8 py-3.5 sm:py-6 max-w-6xl mx-auto min-h-screen w-full min-w-0"}>
        {!isPixelStudio && <header className="mb-3 sm:mb-6"><h1 className={styles.title}>Locker</h1></header>}
        {/* ─── Top Switcher Bar ──────────────────────────── */}
        {!isPixelStudio && <div className="w-full flex mb-3.5 sm:mb-8 justify-center">
          <div className={`${styles.tabSwitcher} max-w-full overflow-x-auto scrollbar-none`}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={`relative px-3 sm:px-8 py-1.5 sm:py-2.5 rounded-xl font-sans font-bold text-[11px] sm:text-sm tracking-widest uppercase transition-colors duration-200 z-10 shrink-0 flex items-center gap-1.5 sm:gap-2 ${
                  isActive
                    ? "text-[var(--accent-text,var(--text-primary))]"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="activeLockerTabPill"
                    className="absolute inset-0 bg-accent-primary-dim border border-accent-primary-mid rounded-xl shadow-[0_0_16px_var(--accent-primary-dim)]"
                    transition={{ type: "spring", stiffness: 450, damping: 32 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5 sm:gap-2">
                  {tab.icon}
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>}

      {/* ─── Tab Content Views with Smooth Crossfade/Slide ─ */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className={isPixelStudio ? "w-full h-full min-h-0 min-w-0" : "w-full min-w-0"}
        >
          {activeTab === "identity" && <IdentityTab />}
          {activeTab === "items" && <ItemsTab />}
          {activeTab === "acoustics" && <AcousticsTab />}
        </motion.div>
      </AnimatePresence>
      </div>
    </div>
  );
}

export function LockerScreen() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-text-muted font-sans">Accessing Locker...</div>}>
      <LockerContent />
    </Suspense>
  );
}

export default LockerScreen;
