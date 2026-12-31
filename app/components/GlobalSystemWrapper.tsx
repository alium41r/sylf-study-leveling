"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";
import { useHeartbeat } from "../hooks/useHeartbeat";
import { SettingsProvider, useSettings } from "./SettingsContext";
import { AcousticsProvider } from "./AcousticsContext";
import { CustomAudioProvider } from "./CustomAudioContext";
import { AloftAccountSync } from "./aloft/AloftAccountSync";
import { useOptionalAloft } from "./aloft/AloftProvider";

const TopRightBar = dynamic(() => import("./TopRightBar"), { ssr: false });
const TimerSyncWorker = dynamic(() => import("./TimerSyncWorker"), { ssr: false });
const MinimizedFocusRoomCard = dynamic(
  () => import("./MinimizedFocusRoomCard").then((m) => m.MinimizedFocusRoomCard),
  { ssr: false }
);

const SessionInviteToast = dynamic(
  () => import("./SessionInviteToast").then((m) => m.SessionInviteToast),
  { ssr: false }
);
const SessionEndToast = dynamic(() => import("./SessionEndToast"), { ssr: false });
const SettingsPanel = dynamic(() => import("./SettingsPanel"), { ssr: false });
const AcousticsDynamicIsland = dynamic(
  () => import("./AcousticsDynamicIsland").then((m) => m.AcousticsDynamicIsland),
  { ssr: false }
);
const CalendarReminderAgent = dynamic(
  () => import("../calendar/components/CalendarReminderAgent"),
  { ssr: false }
);
const PublicProfileModal = dynamic(
  () => import("./PublicProfileModal").then((m) => m.PublicProfileModal),
  { ssr: false }
);

import { ProfileModalProvider, useProfileModal } from "./ProfileModalContext";
import { useAuth } from "./AuthProvider";
import { SystemAIProvider } from "./system/SystemAIProvider";
import { LevelUpProvider } from "./LevelUpProvider";
import { ImmersiveModeProvider } from "./ImmersiveModeContext";

function DeferredGlobalModals() {
  const { isOpen: isProfileOpen } = useProfileModal();
  const { isOpen: isSettingsOpen } = useSettings();
  const [hasOpenedProfile, setHasOpenedProfile] = useState(false);
  const [hasOpenedSettings, setHasOpenedSettings] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isProfileOpen) setHasOpenedProfile(true);
  }, [isProfileOpen]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isSettingsOpen) setHasOpenedSettings(true);
  }, [isSettingsOpen]);

  return (
    <>
      {(isProfileOpen || hasOpenedProfile) && <PublicProfileModal />}
      {(isSettingsOpen || hasOpenedSettings) && <SettingsPanel />}
    </>
  );
}

export function GlobalSystemWrapper({ children }: { children: React.ReactNode }) {
  useHeartbeat();
  const { user } = useAuth();
  const hasAloft = useOptionalAloft() !== null;
  const pathname = usePathname();
  const isPublicAuthRoute =
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/onboarding" ||
    Boolean(pathname?.startsWith("/onboarding/"));
  const isFocusSurfaceRoute =
    pathname === "/focus" ||
    Boolean(pathname?.startsWith("/focus/")) ||
    Boolean(pathname?.startsWith("/focus-party"));

  return (
    <MotionConfig reducedMotion="user">
      <ImmersiveModeProvider>
        {hasAloft ? <AloftAccountSync /> : null}
        {user && !isPublicAuthRoute ? <TimerSyncWorker /> : null}
        {user && !isPublicAuthRoute ? <CalendarReminderAgent /> : null}
        <AcousticsProvider>
          <CustomAudioProvider>
          <SettingsProvider>
            <ProfileModalProvider>
              <SystemAIProvider>
                {/* Wallpaper layer: in-flow, absolutely positioned against this
                    relative wrapper so it spans the full document height and
                    scrolls with the content — see applyGlobalBackground. */}
                <LevelUpProvider>
                  <div className="relative isolate min-h-screen w-full">
                    <div
                      id="app-bg-layer"
                      aria-hidden="true"
                      style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: -10,
                        pointerEvents: "none",
                        // Aloft paints the ground as one solid color; the theme compiler owns --app-canvas.
                        background: "var(--app-canvas)",
                      }}
                    />
                    {children}
                  </div>
                </LevelUpProvider>
              </SystemAIProvider>
              <DeferredGlobalModals />
              {user && !isPublicAuthRoute ? <AcousticsDynamicIsland /> : null}
              {user && !isPublicAuthRoute ? <SessionInviteToast /> : null}
              {user && !isPublicAuthRoute ? <SessionEndToast /> : null}
              {user && !isPublicAuthRoute && !isFocusSurfaceRoute ? <MinimizedFocusRoomCard roomsOnly={pathname === "/world"} /> : null}
              {user && !isPublicAuthRoute ? <TopRightBar /> : null}
            </ProfileModalProvider>
          </SettingsProvider>
          </CustomAudioProvider>
        </AcousticsProvider>
      </ImmersiveModeProvider>
    </MotionConfig>
  );
}

