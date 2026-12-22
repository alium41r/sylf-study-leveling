"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { useSettings } from "./SettingsContext";
import { useReaderOpen } from "./reader-presence";
import { ImmersiveModeButton } from "./ImmersiveModeButton";
import { useSuperSimple } from "@/app/components/super-simple";
import { isWorldGamePath } from "@/lib/sylf-world";

import { StreakFlameIcon, SylphIcon } from "@/app/components/icons";

const INLINE_HEADER_PREFIXES = [
  "/planner",
  "/system",
  "/social",
  "/shop",
  "/inventory",
  "/focus",
  "/focus-party",
  "/login",
  "/register",
  "/onboarding",
  "/companion-prototype",
];

export default function TopRightBar() {
  const { user } = useAuth();
  const { simple } = useSuperSimple();
  const { isOpen: isSettingsModalOpen } = useSettings();
  const [justExtendedStreak, setJustExtendedStreak] = useState(false);
  const [testAnimation, setTestAnimation] = useState(false);
  const prevStreakRef = useRef<number | null>(null);
  const testTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isPixelStudioView, setIsPixelStudioView] = useState(false);
  const pathname = usePathname();
  // A PDF reader has fullscreen in its own bar (app/components/pdf-reader), like the routes in INLINE_HEADER_PREFIXES.
  const readerOpen = useReaderOpen();
  const userStreakDays = user?.streakDays ?? null;

  useEffect(() => {
    return () => {
      if (testTimerRef.current) {
        clearTimeout(testTimerRef.current);
        testTimerRef.current = null;
      }
    };
  }, []);

  // Check for streak extension animation
  useEffect(() => {
    if (userStreakDays === null) return;
    const prev = prevStreakRef.current;
    prevStreakRef.current = userStreakDays;
    if (prev !== null && userStreakDays > prev) {
      const startTimer = setTimeout(() => setJustExtendedStreak(true), 0);
      const endTimer = setTimeout(() => setJustExtendedStreak(false), 3000);
      return () => {
        clearTimeout(startTimer);
        clearTimeout(endTimer);
      };
    }
  }, [userStreakDays]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncStudioAttr = () => {
      setIsPixelStudioView(
        document.documentElement.getAttribute("data-pixel-studio") === "true"
      );
    };
    const syncTabHiddenAttr = () => {
      if (document.hidden || document.visibilityState === "hidden") {
        document.documentElement.setAttribute("data-tab-hidden", "true");
      } else {
        document.documentElement.removeAttribute("data-tab-hidden");
      }
    };
    syncStudioAttr();
    syncTabHiddenAttr();
    const observer = new MutationObserver(syncStudioAttr);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-pixel-studio"],
    });
    document.addEventListener("visibilitychange", syncTabHiddenAttr);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", syncTabHiddenAttr);
      document.documentElement.removeAttribute("data-tab-hidden");
    };
  }, []);

  if (!user || !pathname || pathname === "/" || isSettingsModalOpen || isPixelStudioView) {
    return null;
  }

  const hasInlineHeaderControl = INLINE_HEADER_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (hasInlineHeaderControl || readerOpen || isWorldGamePath(pathname)) {
    return null;
  }

  const isDashboard = pathname === "/dashboard";
  const isSettingsRoute =
    pathname === "/settings" || pathname.startsWith("/settings/");

  const handleTestAnimation = () => {
    setTestAnimation(true);
    if (testTimerRef.current) clearTimeout(testTimerRef.current);
    testTimerRef.current = setTimeout(() => {
      testTimerRef.current = null;
      setTestAnimation(false);
    }, 2000);
  };

  const isAnimating = justExtendedStreak || testAnimation;

  return (
    <div
      className={`${
        isSettingsRoute ? "flex" : "hidden md:flex"
      } fixed z-40 flex-row items-center gap-3 transition-opacity duration-300 opacity-100`}
      style={{
        top: "calc(1.25rem + env(safe-area-inset-top, 0px))",
        right: "max(1.25rem, env(safe-area-inset-right, 0px))",
      }}
    >
      {isDashboard && !simple && (
        <>
          {/* ─── Sylph Badge ───────────────────────────────────── */}
          <div
            title="Sylph (System Currency)"
            className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-full border border-border-subtle bg-bg-panel/40 backdrop-blur-md shadow-sm transition-colors duration-200 hover:border-accent-primary hover:shadow-[0_0_15px_var(--accent-primary-dim)] cursor-default"
          >
            <SylphIcon size={20} className="shrink-0 text-accent-text-light" />
            <span className="text-lg font-bold font-sans tracking-wide text-accent-text-light">
              {user.sylph || 0}
            </span>
          </div>

          {/* ─── Weekly Streak Badge ────────────────────────────── */}
          <div
            onClick={handleTestAnimation}
            title={`Weekly Streak: ${user.streakDays || 0} consecutive week${
              user.streakDays === 1 ? "" : "s"
            } hitting the 3h milestone`}
            className={`pointer-events-auto cursor-pointer flex items-center gap-1.5 px-3 py-1.5 rounded-full border bg-bg-panel/40 backdrop-blur-md shadow-lg transition-colors duration-200 ${
              isAnimating
                ? "animate-streak-bounce border-yellow-400/80 shadow-yellow-500/50"
                : "border-border-subtle hover:border-yellow-400/50 hover:shadow-lg"
            }`}
          >
            <StreakFlameIcon
              size={16}
              className={`shrink-0 ${
                user.streakDays > 0 || isAnimating ? "text-yellow-400" : "text-text-muted"
              } ${isAnimating ? "drop-shadow-[0_0_8px_rgba(250,204,21,0.8)]" : ""}`}
            />
            <span
              className={`font-bold font-sans tracking-wide text-sm ${
                user.streakDays > 0 ? "text-yellow-400" : "text-text-secondary"
              }`}
            >
              {user.streakDays}{" "}
              <span className="text-[10px] uppercase font-semibold text-text-muted">wks</span>
            </span>
          </div>
        </>
      )}

      {/* ─── Global Immersive Fullscreen Toggle ──────────────── */}
      <div className="pointer-events-auto">
        <ImmersiveModeButton variant="top-bar" />
      </div>
    </div>
  );
}

