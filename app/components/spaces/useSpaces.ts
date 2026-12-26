"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  destinationForPath,
  hrefForSpace,
  parseSpacesMemory,
  rememberPath,
  spaceForPath,
  spaceForShortcut,
  spacesMemoryKey,
  type SpaceId,
  type SpacesMemory,
} from "@/lib/spaces-navigation";
import { simpleDestinationsFor } from "@/lib/super-simple";
import { useSuperSimple } from "@/app/components/super-simple";

function readMemory(key: string): SpacesMemory {
  try {
    return parseSpacesMemory(window.localStorage.getItem(key));
  } catch {
    return {};
  }
}

function writeMemory(key: string, memory: SpacesMemory) {
  try {
    window.localStorage.setItem(key, JSON.stringify(memory));
  } catch {
    /* Storage can be blocked; the Spaces still work, they just open on their first page. */
  }
}

/**
 * The current Space and destination, derived from the URL, plus where each Space leads. Each Space remembers the
 * destination last opened in it (per account, on this device), so choosing a Space returns to where the person was.
 */
export function useSpaces({ userId, isAdmin = false, resources = false }: { userId: string | number | null | undefined; isAdmin?: boolean; resources?: boolean }) {
  const pathname = usePathname();
  const { simple } = useSuperSimple();
  const key = spacesMemoryKey(userId);
  const [memory, setMemory] = useState<SpacesMemory>({});

  useEffect(() => {
    const stored = readMemory(key);
    const next = rememberPath(stored, pathname);
    if (next !== stored) writeMemory(key, next);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage is only readable after hydration
    setMemory(next);
  }, [key, pathname]);

  const hrefFor = useCallback(
    (space: SpaceId) =>
      hrefForSpace(space, memory, {
        isAdmin,
        resources,
        allowedDestinations: simple ? simpleDestinationsFor(space, { isAdmin, resources }) : undefined,
      }),
    [memory, isAdmin, resources, simple]
  );

  return {
    pathname,
    space: spaceForPath(pathname),
    destination: destinationForPath(pathname),
    hrefFor,
  };
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/**
 * Alt + 1, 2 or 3 goes straight to Home, Workspace or Sylf World. It stands aside while someone types and waits behind
 * an open modal, as Native's shortcuts do.
 */
export function useSpaceShortcuts(enabled: boolean, hrefFor: (space: SpaceId) => string, current: SpaceId, onSwitch?: (space: SpaceId) => void) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      const space = spaceForShortcut(event);
      if (!space) return;
      if (isEditable(event.target)) return;
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return;
      event.preventDefault();
      onSwitch?.(space);
      if (space !== current) router.push(hrefFor(space));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, hrefFor, current, router, onSwitch]);
}
