// Whether a PDF reader is on screen. The reader carries its own fullscreen button in its bar, so the app's floating top-right
// bar (TopRightBar) stands aside while one is open instead of covering the reader's controls.
import { useSyncExternalStore } from "react";

let open = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Marks a reader as open; call the returned function when it closes. */
export function markReaderOpen(): () => void {
  open += 1;
  emit();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    open -= 1;
    emit();
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function useReaderOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open > 0, () => false);
}
