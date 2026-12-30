"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import {
  MOBILE_SIMPLE_MEDIA_QUERY,
  SUPER_SIMPLE_ATTRIBUTE,
  SUPER_SIMPLE_STORAGE_KEY,
  parseSuperSimple,
  serializeSuperSimple,
} from "@/lib/super-simple";

/*
 * Module-level external store, not a context: Super Simple works anywhere with no provider.
 * On mobile viewports (< 768px), Simple Mode is always enabled and cannot be toggled off.
 * On desktop viewports (>= 768px), the user's localStorage choice applies.
 */

let storedCurrent: boolean | null = null;
const listeners = new Set<() => void>();
let attached = false;
let mediaQuery: MediaQueryList | null = null;

function isMobileViewport(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(MOBILE_SIMPLE_MEDIA_QUERY).matches;
}

function readStored(): boolean {
  try {
    return parseSuperSimple(window.localStorage.getItem(SUPER_SIMPLE_STORAGE_KEY));
  } catch {
    return false;
  }
}

function applyAttribute(on: boolean) {
  if (typeof document === "undefined") return;
  if (on) document.documentElement.setAttribute(SUPER_SIMPLE_ATTRIBUTE, "on");
  else document.documentElement.removeAttribute(SUPER_SIMPLE_ATTRIBUTE);
}

function emit() {
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== SUPER_SIMPLE_STORAGE_KEY) return;
  const next = readStored();
  if (next === storedCurrent) return;
  storedCurrent = next;
  applyAttribute(getSuperSimple());
  emit();
}

function onViewportChange() {
  applyAttribute(getSuperSimple());
  emit();
}

export function isMobileSimpleForced(): boolean {
  return isMobileViewport();
}

export function getSuperSimple(): boolean {
  if (typeof window === "undefined") return false;
  if (isMobileViewport()) return true;
  if (storedCurrent === null) storedCurrent = readStored();
  return storedCurrent;
}

export function setSuperSimple(on: boolean): void {
  if (typeof window === "undefined") return;
  storedCurrent = on;
  try {
    window.localStorage.setItem(SUPER_SIMPLE_STORAGE_KEY, serializeSuperSimple(on));
  } catch {
    /* Storage can be blocked; the mode still applies for this page. */
  }
  applyAttribute(getSuperSimple());
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!attached) {
    attached = true;
    window.addEventListener("storage", onStorage);
    if (typeof window.matchMedia === "function") {
      mediaQuery = window.matchMedia(MOBILE_SIMPLE_MEDIA_QUERY);
      if (typeof mediaQuery.addEventListener === "function") {
        mediaQuery.addEventListener("change", onViewportChange);
      }
    }
    // Make sure the attribute matches mobile/storage on the first client subscribe.
    applyAttribute(getSuperSimple());
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && attached) {
      attached = false;
      window.removeEventListener("storage", onStorage);
      if (mediaQuery && typeof mediaQuery.removeEventListener === "function") {
        mediaQuery.removeEventListener("change", onViewportChange);
      }
      mediaQuery = null;
    }
  };
}

const getServerSnapshot = () => false;

export function useSuperSimple(): {
  simple: boolean;
  setSimple: (on: boolean) => void;
  toggle: () => void;
  isMobileForced: boolean;
} {
  const simple = useSyncExternalStore(subscribe, getSuperSimple, getServerSnapshot);
  const isMobileForced = useSyncExternalStore(subscribe, isMobileSimpleForced, getServerSnapshot);
  return {
    simple,
    setSimple: setSuperSimple,
    toggle: () => setSuperSimple(!getSuperSimple()),
    isMobileForced,
  };
}

/** Renders nothing in Super Simple. */
export function SimpleHide({ children }: { children: ReactNode }) {
  return useSuperSimple().simple ? null : <>{children}</>;
}

/** Renders only in Super Simple. */
export function SimpleOnly({ children }: { children: ReactNode }) {
  return useSuperSimple().simple ? <>{children}</> : null;
}

/** `simple` content in Super Simple, otherwise `children`. */
export function SimpleSwap({ simple, children }: { simple: ReactNode; children: ReactNode }) {
  return <>{useSuperSimple().simple ? simple : children}</>;
}
