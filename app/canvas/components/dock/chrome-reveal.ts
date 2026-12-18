// Ported from native/apps/sylf/src/spaces/workspace/chrome-reveal.ts.
// While Workspace hides its chrome (Focus and full screen), pulling up "Tools" brings back the Command Center and, with it, whatever
// other chrome the shell hides alongside. The shell reads this to show them; nothing else keeps a copy.
import { useSyncExternalStore } from "react";

let revealed = false;
const listeners = new Set<() => void>();

export function setChromeRevealed(next: boolean) {
  if (next !== revealed) { revealed = next; listeners.forEach((listener) => listener()); }
}

export const useChromeRevealed = () =>
  useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => revealed, () => false);
