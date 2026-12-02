// True while Home is the active Space, this Home destination is the one on screen, and the app is in the foreground.
// Anything that polls or animates asks this first, so a hidden Space or mounted destination does no work in the background.
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import type { HomeDestination, SpaceId } from "@sylf/spaces";
import { useHomeNavigation, useSpaces } from "../../../shell/context";

export function isDestinationSeen(
  activeSpace: SpaceId,
  currentDestination: HomeDestination,
  targetDestination: HomeDestination,
  foreground: boolean,
): boolean {
  return activeSpace === "home" && currentDestination === targetDestination && foreground;
}

export function useDestinationSeen(destination: HomeDestination): boolean {
  const { state: { activeSpace } } = useSpaces();
  const navigation = useHomeNavigation();
  const current = useSyncExternalStore(navigation.subscribe, () => navigation.destination(), () => navigation.destination());
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  useEffect(() => { const subscription = AppState.addEventListener("change", (state) => setForeground(state === "active")); return () => subscription.remove(); }, []);
  return isDestinationSeen(activeSpace, current, destination, foreground);
}
