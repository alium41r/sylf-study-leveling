"use client";

// Router and auth access that tolerate rendering outside the App Router or
// AuthProvider (unit tests render Focus Room pieces on their own).

import { useRouter } from "next/navigation";
import type { SelectedPixelCompanion } from "@/lib/pixel-companion-contract";
import { useAuth } from "@/app/components/AuthProvider";

export interface FocusRoomFriend {
  id: number;
  name: string | null;
  username: string;
  hunterRank?: string;
  level?: number;
  companion?: SelectedPixelCompanion;
  avatarUrl?: string | null;
  isOnline?: boolean;
  isStudying?: boolean;
}

export function useSafeRouter() {
  try {
    return useRouter();
  } catch {
    return null;
  }
}

export function useSafeAuth() {
  try {
    return useAuth();
  } catch {
    return null;
  }
}

export function useSafeUser() {
  return useSafeAuth()?.user ?? null;
}

export function useSafeUserId(): number | null {
  return useSafeUser()?.id ?? null;
}
