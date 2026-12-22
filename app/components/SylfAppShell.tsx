"use client";

import React, { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import SidebarWrapper from "./SidebarWrapper";
import { showsSpacesNavigation, spaceForPath, type SpaceId } from "@/lib/spaces-navigation";
import { isWorldGamePath } from "@/lib/sylf-world";
import { useVisualViewportKeyboard } from "@/app/hooks/useVisualViewportKeyboard";

export interface SylfAppShellProps {
  children: React.ReactNode;
}

/**
 * Route classifier for screens that must NEVER allow document-level scroll.
 * These screens are full-viewport application surfaces (timers, chat workspaces, 3D canvases).
 */
export function isStaticViewportRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname === "/focus" ||
    pathname.startsWith("/focus/") ||
    pathname.startsWith("/focus-party/") ||
    isWorldGamePath(pathname) ||
    pathname === "/planner" ||
    pathname.startsWith("/planner/") ||
    pathname === "/system" ||
    pathname.startsWith("/system/") ||
    pathname === "/social" ||
    pathname.startsWith("/social/") ||
    pathname === "/notes" ||
    pathname === "/canvas" ||
    pathname.startsWith("/canvas/") ||
    pathname.startsWith("/resources/read/")
  );
}

/**
 * Cross-Space entrance fade. Uses opacity-only animation so `<main>` never shifts early click targets or temporarily
 * becomes a containing block for `position: fixed` descendants.
 */
function useSpaceEntrance(pathname: string | null) {
  const mainRef = useRef<HTMLElement>(null);
  const previous = useRef<{ space: SpaceId; shows: boolean } | null>(null);

  useLayoutEffect(() => {
    const current = { space: spaceForPath(pathname), shows: showsSpacesNavigation(pathname) };
    const before = previous.current;
    previous.current = current;
    if (!before || !before.shows || !current.shows || before.space === current.space) return;
    const node = mainRef.current;
    if (!node || typeof node.animate !== "function") return;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animation = node.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: reduced ? 100 : 180,
      easing: "cubic-bezier(0.16, 1, 0.3, 1)",
    });
    return () => animation.cancel();
  }, [pathname]);

  return mainRef;
}

/**
 * Canonical Application Shell — Shared between Next.js Web and Mobile Client.
 *
 * Provides the persistent structural container:
 *   • SidebarWrapper (Spaces switcher + rail on desktop, top bar + Spaces drawer on mobile)
 *   • Main content outlet with centralized safe-area padding
 *   • Static viewport locking for immersive fullscreen pages (Focus timer, AI system chat)
 *   • The Space entrance motion when navigation crosses between Home, Workspace and Sylf World
 */
export function SylfAppShell({ children }: SylfAppShellProps) {
  const pathname = usePathname();
  const isStatic = isStaticViewportRoute(pathname);
  // Focus and /world fill the window and handle their own padding.
  const isFullScreen = pathname === "/focus" || pathname?.startsWith("/focus/") || isWorldGamePath(pathname);
  const mainRef = useSpaceEntrance(pathname);
  useVisualViewportKeyboard(isStatic);

  const isSettingsScreen =
    pathname === "/settings" || Boolean(pathname?.startsWith("/settings/"));
  const isChatScreen = Boolean(pathname?.startsWith("/social/chat"));
  const hasSpacesNav = showsSpacesNavigation(pathname);
  const needsFloatingFabClearance =
    !isStatic && !isFullScreen && hasSpacesNav;
  const needsStaticBottomNavClearance =
    isStatic && !isFullScreen && hasSpacesNav && !isChatScreen;

  // Lock <html> and <body> while on static viewport routes
  useEffect(() => {
    if (!isStatic) return;

    document.documentElement.classList.add("static-viewport");
    document.body.classList.add("static-viewport");

    return () => {
      document.documentElement.classList.remove("static-viewport");
      document.body.classList.remove("static-viewport");
    };
  }, [isStatic]);

  return (
    <div
      data-sylf-shell
      className={
        isStatic
          ? "h-[100dvh] max-h-[100dvh] w-full bg-transparent text-foreground flex flex-col md:flex-row overflow-hidden overscroll-none"
          : "min-h-screen min-h-[100dvh] w-full bg-transparent text-foreground flex flex-col md:flex-row overflow-x-clip"
      }
    >
      <SidebarWrapper />
      <main
        ref={mainRef}
        className={
          isStatic
            ? "flex-1 w-full min-w-0 flex flex-col h-full min-h-0 overflow-hidden overscroll-none"
            : "flex-1 w-full min-w-0 flex flex-col"
        }
        style={{
          // Full-screen pages handle their own padding; scrollable authenticated pages reserve clearance for the floating companion
          paddingTop: isSettingsScreen ? "env(safe-area-inset-top, 0px)" : "0px",
          paddingBottom: isFullScreen
            ? "0px"
            : needsFloatingFabClearance
              ? "calc(var(--mobile-bottom-nav-height, 0px) + 5.5rem + env(safe-area-inset-bottom, 0px))"
              : needsStaticBottomNavClearance
                ? "calc(var(--mobile-bottom-nav-height, 0px) + env(safe-area-inset-bottom, 0px))"
                : "env(safe-area-inset-bottom, 0px)",
          paddingLeft: isFullScreen ? "0px" : "env(safe-area-inset-left, 0px)",
          paddingRight: isFullScreen ? "0px" : "env(safe-area-inset-right, 0px)",
        }}
      >
        {children}
      </main>
    </div>
  );
}

export default SylfAppShell;
