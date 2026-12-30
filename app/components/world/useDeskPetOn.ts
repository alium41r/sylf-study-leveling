"use client";

import { useSyncExternalStore } from "react";
import { DESK_PET_KEY } from "@/lib/world/desk-pet";

const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(DESK_PET_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setDeskPetOn(on: boolean): void {
  try {
    window.localStorage.setItem(DESK_PET_KEY, on ? "on" : "off");
  } catch {
    // Storage can be blocked; the switch then does not stick.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useDeskPetOn = () => useSyncExternalStore(subscribe, read, () => true);
