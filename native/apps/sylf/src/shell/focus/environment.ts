// Whether the Focus environment is open, and where the person came from. A shell service like the session: it belongs to no Space, so leaving it
// returns to exactly where they were. It holds no time. Leaving is not ending: the session keeps going, and the dock shows it again.
import { useSyncExternalStore } from "react";

let open = false;
// Whether the environment has painted over the Space beneath it. Opening only asks for it; the environment's chunk may
// still be loading, and until it covers the screen the Space must stay drawn.
let covered = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const focusEnvironment = {
  isOpen: () => open,
  isCovering: () => open && covered,
  open() { if (!open) { open = true; notify(); } },
  close() { if (open) { open = false; notify(); } },
  /** Called by the environment itself when it mounts over the Space and when it leaves. */
  setCovering(next: boolean) { if (covered !== next) { covered = next; notify(); } },
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};

export const useFocusEnvironmentOpen = () => useSyncExternalStore(focusEnvironment.subscribe, focusEnvironment.isOpen, focusEnvironment.isOpen);
/** True while the environment fills the screen, so everything beneath it can rest: drawn nowhere, reading nothing. */
export const useFocusEnvironmentCovering = () => useSyncExternalStore(focusEnvironment.subscribe, focusEnvironment.isCovering, focusEnvironment.isCovering);
