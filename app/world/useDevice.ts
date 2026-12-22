"use client";

import { useSyncExternalStore } from "react";
import { isPhoneAgent, worldAccess, type WorldAccess } from "@/lib/world/ui/device";

let webgl2: boolean | null = null;

function hasWebgl2(): boolean {
  if (webgl2 !== null) return webgl2;
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    webgl2 = !!context;
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl2 = false;
  }
  return webgl2;
}

function measure(): WorldAccess {
  const facts = {
    width: window.innerWidth,
    height: window.innerHeight,
    coarseOnly: window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches,
    mobileUa: isPhoneAgent(navigator.userAgent),
    webgl2: true,
  };
  const access = worldAccess(facts);
  // Only a machine that could otherwise play is asked for a graphics context.
  return access === "ok" ? worldAccess({ ...facts, webgl2: hasWebgl2() }) : access;
}

function subscribe(listener: () => void) {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}

/** Null on the server and during hydration, so nothing wrong flashes before the first measurement. */
export const useDevice = (): WorldAccess | null => useSyncExternalStore<WorldAccess | null>(subscribe, measure, () => null);
