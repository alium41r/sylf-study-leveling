"use client";

import React, { createContext, useContext, useState, useCallback, useMemo } from "react";

export type ProfileModalMode = "view" | "customize";

export interface OpenProfileOptions {
  mode?: ProfileModalMode;
}

interface ProfileModalContextType {
  isOpen: boolean;
  username: string | null;
  mode: ProfileModalMode;
  setMode: (mode: ProfileModalMode) => void;
  openProfile: (username: string, options?: OpenProfileOptions) => void;
  closeProfile: () => void;
}

const ProfileModalContext = createContext<ProfileModalContextType | undefined>(undefined);

export function ProfileModalProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const [mode, setMode] = useState<ProfileModalMode>("view");

  const openProfile = useCallback((name: string, options?: OpenProfileOptions) => {
    setUsername(name);
    setMode(options?.mode ?? "view");
    setIsOpen(true);
  }, []);

  const closeProfile = useCallback(() => {
    setIsOpen(false);
    setUsername(null);
    setMode("view");
  }, []);

  const value = useMemo(
    () => ({ isOpen, username, mode, setMode, openProfile, closeProfile }),
    [isOpen, username, mode, openProfile, closeProfile]
  );

  return (
    <ProfileModalContext.Provider value={value}>
      {children}
    </ProfileModalContext.Provider>
  );
}

export function useProfileModal() {
  const context = useContext(ProfileModalContext);
  if (!context) {
    throw new Error("useProfileModal must be used within a ProfileModalProvider");
  }
  return context;
}
