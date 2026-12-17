"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { SUPER_SIMPLE_ATTRIBUTE, SUPER_SIMPLE_STORAGE_KEY, parseSuperSimple, serializeSuperSimple } from "@/lib/super-simple";

/*
 * Module-level external store, not a context: Super Simple works anywhere with no provider. The state is read lazily from
 * localStorage on the client; the server snapshot is always false so hydration matches (CSS hooks cover the pre-hydration
 * paint through the boot script's attribute).
 */

let current: boolean | null = null;
const listeners = new Set<() => void>();
let attached = false;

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
  if (next === current) return;
  current = next;
  applyAttribute(next);
  emit();
}

export function getSuperSimple(): boolean {
  if (typeof window === "undefined") return false;
  if (current === null) current = readStored();
  return current;
}

export function setSuperSimple(on: boolean): void {
  if (typeof window === "undefined") return;
  current = on;
  try {
    window.localStorage.setItem(SUPER_SIMPLE_STORAGE_KEY, serializeSuperSimple(on));
  } catch {
    /* Storage can be blocked; the mode still applies for this page. */
  }
  applyAttribute(on);
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!attached) {
    attached = true;
    window.addEventListener("storage", onStorage);
    // Make sure the attribute matches storage on the first client subscribe.
    applyAttribute(getSuperSimple());
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && attached) {
      attached = false;
      window.removeEventListener("storage", onStorage);
    }
  };
}

const getServerSnapshot = () => false;

export function useSuperSimple(): { simple: boolean; setSimple: (on: boolean) => void; toggle: () => void } {
  const simple = useSyncExternalStore(subscribe, getSuperSimple, getServerSnapshot);
  return { simple, setSimple: setSuperSimple, toggle: () => setSuperSimple(!getSuperSimple()) };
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
