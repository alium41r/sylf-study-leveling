"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { DEFAULT_PRESET_ID, fromWebAccount, type ThemeAxes } from "@/lib/aloft";
import { useAuth } from "@/app/components/AuthProvider";
import { invalidateClientKeys } from "@/lib/client-data-cache";
import { runOptimisticMutation } from "@/lib/client-optimistic-queue";
import { useAloft } from "./AloftProvider";

// The account stores only two appearance values: the accent and the ground of the mode in use. Everything else in a theme
// stays on the device, which is how Sylf Native behaves too. This component reconciles those two values with the account
// and reports whether the last push worked, so the Studio can say "applied here, not yet saved to your account".

const MARKER_KEY = "sylf.aloft.synced.v1";
const PUSH_DELAY_MS = 700;

export type SyncStatus = "idle" | "saving" | "saved" | "failed";
interface SyncState { status: SyncStatus }
interface Marker { userId: number; accent: string; ground: string }

const IDLE_SYNC_STATE: SyncState = { status: "idle" };
let state: SyncState = IDLE_SYNC_STATE;
const listeners = new Set<() => void>();
const setState = (next: SyncState) => { state = next; listeners.forEach((listener) => listener()); };
let retryHandler: (() => void) | null = null;

function subscribeSync(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const getSyncSnapshot = () => state;
const getServerSyncSnapshot = () => IDLE_SYNC_STATE;
const triggerSyncRetry = () => retryHandler?.();

export function useAloftSync(): SyncState & { retry: () => void } {
  const current = useSyncExternalStore(subscribeSync, getSyncSnapshot, getServerSyncSnapshot);
  return { status: current.status, retry: triggerSyncRetry };
}

function readMarker(userId: number): Marker | null {
  try {
    const raw = window.localStorage.getItem(MARKER_KEY);
    const value = raw ? (JSON.parse(raw) as Marker) : null;
    return value && value.userId === userId ? value : null;
  } catch { return null; }
}
const writeMarker = (marker: Marker) => { try { window.localStorage.setItem(MARKER_KEY, JSON.stringify(marker)); } catch { /* Optional. */ } };
const same = (a: string | undefined, b: string | undefined) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();

const groundFor = (axes: ThemeAxes, mode: "light" | "dark") => (mode === "light" ? axes.groundDay : axes.groundNight);

export function AloftAccountSync() {
  const { user, mutateUser } = useAuth();
  const { store, axes, mode, snapshot } = useAloft();
  const pushing = useRef(false);
  const userId = user?.id;
  const accent = axes.accentHex;
  const ground = groundFor(axes, mode);
  const pristine = Object.keys(snapshot.preference.overrides).length === 0 && snapshot.preference.themeId === DEFAULT_PRESET_ID && snapshot.preference.saved.length === 0;
  const latest = useRef({ accent, ground, pristine, mode });
  useEffect(() => { latest.current = { accent, ground, pristine, mode }; });

  const push = useCallback(async (target: { accent: string; ground: string }) => {
    if (userId === undefined || pushing.current) return;
    pushing.current = true;
    setState({ status: "saving" });
    try {
      const outcome = await runOptimisticMutation<Record<string, unknown> | undefined, boolean>({
        kind: "update_preferences",
        ownerId: userId,
        cacheKey: "/api/user/stats",
        patch: (current) => (current ? { ...current, activeTheme: target.accent, activeBackground: target.ground } : undefined),
        execute: async () => {
          const responses = await Promise.all([
            fetch("/api/cosmetics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category: "THEME", itemKey: target.accent }) }),
            fetch("/api/cosmetics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category: "BACKGROUND", itemKey: target.ground }) }),
          ]);
          if (responses.some((response) => !response.ok)) throw new Error("Account sync failed");
          return true;
        },
      });
      if (!outcome.ok) throw new Error("Account sync failed");
      writeMarker({ userId, ...target });
      mutateUser({ activeTheme: target.accent, activeBackground: target.ground });
      invalidateClientKeys(["/api/user/stats", "/api/dashboard/bootstrap", `dashboard_bootstrap:${userId}`]);
      setState({ status: "saved" });
    } catch {
      setState({ status: "failed" });
    } finally {
      pushing.current = false;
    }
  }, [userId, mutateUser]);

  useEffect(() => {
    retryHandler = () => { void push({ accent: latest.current.accent, ground: latest.current.ground }); };
    return () => { retryHandler = null; };
  }, [push]);

  // Reconcile once the account is known, then whenever the committed accent or ground changes.
  useEffect(() => {
    if (userId === undefined || !user) return;
    const marker = readMarker(userId);
    const remote = fromWebAccount({ activeTheme: user.activeTheme, activeBackground: user.activeBackground });
    const remoteAccent = remote.overrides.accentHex;
    const remoteGround = latest.current.mode === "light" ? remote.overrides.groundDay : remote.overrides.groundNight;
    const hasRemote = remoteAccent !== undefined || remoteGround !== undefined;
    const localChanged = !marker || !same(marker.accent, accent) || !same(marker.ground, ground);
    const remoteChanged = hasRemote && (!marker || !same(marker.accent, remoteAccent ?? marker.accent) || !same(marker.ground, remoteGround ?? marker.ground));

    // Another device changed the account while this one did not: take its theme.
    if (hasRemote && remoteChanged && (!localChanged || (!marker && latest.current.pristine))) {
      const patch: Partial<ThemeAxes> = { ...remote.overrides };
      store.tweak(patch);
      writeMarker({ userId, accent: remoteAccent ?? accent, ground: remoteGround ?? ground });
      return;
    }
    if (!localChanged) return;
    if (!marker && !hasRemote && latest.current.pristine) { writeMarker({ userId, accent, ground }); return; }
    // The account already holds exactly these two values (an unset value is not a match): nothing to send.
    if (remoteAccent !== undefined && remoteGround !== undefined && same(accent, remoteAccent) && same(ground, remoteGround)) { writeMarker({ userId, accent, ground }); return; }
    const timer = window.setTimeout(() => { void push({ accent, ground }); }, PUSH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [userId, user, accent, ground, store, push]);

  return null;
}
