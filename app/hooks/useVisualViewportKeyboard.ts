"use client";

import { useEffect } from "react";

export interface KeyboardChangeDetail {
  isOpen: boolean;
  height: number;
  viewportHeight: number;
}

/** Consumers share the global CSS vars; only the last one to unmount resets them. */
let activeConsumers = 0;

function isEditableFocused(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.activeElement;
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/**
 * Tracks the live mobile visual viewport (`window.visualViewport`) so full-height
 * chat interfaces stay 100% visible above the iOS Safari / Android Chrome virtual
 * keyboard without pushing the header off-screen or burying the composer.
 *
 * Sets on `<html>`:
 *  - `--vvh`: live visual viewport height in px
 *  - `--vv-offset-top`: live visual viewport vertical offset in px (iOS scroll guard)
 *  - `--keyboard-inset`: estimated virtual keyboard height in px
 *  - `data-keyboard-open="true"` while virtual keyboard is open
 *
 * Emits `window` CustomEvent `"sylf-keyboard-change"` on open/close/resize.
 */
export function useVisualViewportKeyboard(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    activeConsumers += 1;
    const root = document.documentElement;
    const vv = window.visualViewport;

    let baselineHeight = Math.max(window.innerHeight, vv?.height ?? window.innerHeight);
    let lastOrientationWidth = window.innerWidth;
    let lastIsOpen = false;
    let lastHeight = 0;
    let rafId: number | null = null;

    const resetStyles = () => {
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vv-offset-top");
      root.style.removeProperty("--keyboard-inset");
      delete root.dataset.keyboardOpen;
    };

    const sync = () => {
      rafId = null;
      if (window.innerWidth >= 768) {
        if (lastIsOpen || root.style.getPropertyValue("--vvh")) {
          lastIsOpen = false;
          resetStyles();
        }
        return;
      }

      // Reset baseline on orientation change
      if (Math.abs(window.innerWidth - lastOrientationWidth) > 80) {
        lastOrientationWidth = window.innerWidth;
        baselineHeight = Math.max(window.innerHeight, vv?.height ?? window.innerHeight);
      }

      const rawHeight = vv ? vv.height : window.innerHeight;
      const offsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
      const vvh = Math.max(200, Math.round(rawHeight));

      // Grow baseline when keyboard is not focused or viewport expands (e.g. URL bar hides)
      if (!isEditableFocused() && vvh > baselineHeight) {
        baselineHeight = vvh;
      } else if (vvh > baselineHeight) {
        baselineHeight = vvh;
      }

      const deltaFromWindow = Math.max(0, Math.round(window.innerHeight - rawHeight - offsetTop));
      const deltaFromBaseline = Math.max(0, Math.round(baselineHeight - rawHeight));
      const keyboardInset = Math.max(deltaFromWindow, deltaFromBaseline);

      // Distinguish genuine virtual keyboard (>100px while input focused, or >140px)
      // from browser URL-bar chrome changes (~40-70px)
      const isOpen = (keyboardInset > 100 && isEditableFocused()) || keyboardInset > 140;

      root.style.setProperty("--vvh", `${vvh}px`);
      root.style.setProperty("--vv-offset-top", `${offsetTop}px`);
      root.style.setProperty("--keyboard-inset", `${isOpen ? keyboardInset : 0}px`);

      if (isOpen) {
        root.dataset.keyboardOpen = "true";
        // Keep iOS Safari from pushing the fixed chat header off the top of the visual viewport
        if (offsetTop > 0) {
          window.scrollTo(0, 0);
        }
      } else {
        delete root.dataset.keyboardOpen;
      }

      if (isOpen !== lastIsOpen || (isOpen && Math.abs(vvh - lastHeight) > 4)) {
        lastIsOpen = isOpen;
        lastHeight = vvh;
        window.dispatchEvent(
          new CustomEvent<KeyboardChangeDetail>("sylf-keyboard-change", {
            detail: { isOpen, height: isOpen ? keyboardInset : 0, viewportHeight: vvh },
          })
        );
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(sync);
    };

    sync();

    vv?.addEventListener("resize", scheduleSync);
    vv?.addEventListener("scroll", scheduleSync);
    window.addEventListener("resize", scheduleSync);
    window.addEventListener("orientationchange", scheduleSync);
    document.addEventListener("focusin", scheduleSync);
    document.addEventListener("focusout", scheduleSync);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      vv?.removeEventListener("resize", scheduleSync);
      vv?.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("orientationchange", scheduleSync);
      document.removeEventListener("focusin", scheduleSync);
      document.removeEventListener("focusout", scheduleSync);
      activeConsumers = Math.max(0, activeConsumers - 1);
      if (activeConsumers === 0) resetStyles();
    };
  }, [enabled]);
}
