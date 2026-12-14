"use client";

// Liquid Glass on the web. Two behaviors the stylesheet cannot express:
//
// 1. Optics. Floating glass bends the backdrop where its rim curves (lib/aloft/lens.ts draws the bend; lens-dom.ts hosts
//    it). A light follows the pointer across the surface, as it does on a wet pane.
// 2. Physics. A pressed control is a mass on a spring: it flattens and widens under the finger and, on release, rings back
//    out of phase (taller as it gets narrower, volume held roughly constant) before it settles. The motion is sampled from
//    the exact solution of a damped oscillator (lib/aloft/spring.ts) and played with the Web Animations API on the
//    individual `scale` property, so it composes with whatever transform a component already has.
//
// Everything is gated: no lens without a live backdrop and a browser that can bend one, no physics under reduced motion
// or the Still intensity. The theme never changes what components are, only what they are made of.
import { useEffect } from "react";
import { INTENSITIES, MOTION_CHARACTERS, simulateSpring, type IntensityId, type MotionId, type ResolvedGlass } from "@/lib/aloft";
import { lensFor, lensSupported, retain } from "./lens-dom";

const SURFACES = '.liquid-glass-floating, .liquid-glass-dock, .liquid-glass-sidebar, .aloft-surface[data-level="float"], [data-aloft-lens]';
const PRESSABLE = 'button, [role="button"], [role="tab"], [role="radio"], [role="switch"], summary, .liquid-glass-dock-btn, [data-aloft-press]';

interface Props { glass: ResolvedGlass | null; motion: MotionId; intensity: IntensityId; reduced: boolean }

interface Tracked { release: () => void; key: string | null; w: number; h: number; r: number; timer?: number }

function radiusOf(el: HTMLElement, w: number, h: number): number {
  const raw = getComputedStyle(el).borderTopLeftRadius;
  const value = parseFloat(raw) || 0;
  const px = raw.endsWith("%") ? (value / 100) * Math.min(w, h) : value;
  return Math.min(px, Math.min(w, h) / 2);
}

function useLens(glass: ResolvedGlass | null) {
  useEffect(() => {
    if (!glass?.lens || !lensSupported()) return;
    const tracked = new Map<HTMLElement, Tracked>();

    const clear = (el: HTMLElement) => {
      el.style.removeProperty("backdrop-filter");
      el.style.removeProperty("-webkit-backdrop-filter");
      el.style.removeProperty("background-color");
      el.style.removeProperty("background-image");
      el.style.removeProperty("--lens-x");
      el.style.removeProperty("--lens-y");
    };

    const refresh = (el: HTMLElement) => {
      const state = tracked.get(el);
      if (!state) return;
      if (!el.isConnected) { state.release(); window.clearTimeout(state.timer); resizer.unobserve(el); tracked.delete(el); return; }
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (w < 8 || h < 8) return;
      const r = Math.round(radiusOf(el, w, h));
      if (state.key && state.w === w && state.h === h && state.r === r) return;
      const lens = lensFor(w, h, r, glass);
      if (!lens) return;
      state.release();
      state.release = retain(lens.key);
      state.key = lens.key; state.w = w; state.h = h; state.r = r;
      el.style.setProperty("backdrop-filter", lens.backdropFilter);
      el.style.setProperty("-webkit-backdrop-filter", lens.backdropFilter);
      el.style.setProperty("background-color", lens.backgroundColor);
      el.style.setProperty("background-image", lens.backgroundImage);
    };

    // A surface that resizes under a spring would rebuild its lens every frame: wait for it to settle.
    const resizer = new ResizeObserver((records) => {
      for (const { target } of records) {
        const el = target as HTMLElement;
        const state = tracked.get(el);
        if (!state) continue;
        window.clearTimeout(state.timer);
        state.timer = window.setTimeout(() => refresh(el), state.key ? 90 : 0);
      }
    });

    let frame = 0;
    let lit: HTMLElement | null = null;

    const detach = (el: HTMLElement) => {
      const state = tracked.get(el);
      if (!state) return;
      window.clearTimeout(state.timer);
      resizer.unobserve(el);
      state.release();
      clear(el);
      tracked.delete(el);
      if (lit === el) lit = null;
    };

    const attach = (el: HTMLElement) => {
      if (tracked.has(el)) return;
      tracked.set(el, { release: () => undefined, key: null, w: 0, h: 0, r: 0 });
      resizer.observe(el);
      refresh(el);
    };
    const scan = (root: ParentNode) => {
      if (root instanceof HTMLElement && root.matches(SURFACES)) attach(root);
      root.querySelectorAll<HTMLElement>(SURFACES).forEach(attach);
    };
    const unscan = (root: Node) => {
      if (!(root instanceof HTMLElement)) return;
      if (!root.isConnected && tracked.has(root)) detach(root);
      root.querySelectorAll<HTMLElement>(SURFACES).forEach((el) => {
        if (!el.isConnected) detach(el);
      });
    };

    scan(document.body);
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        record.removedNodes.forEach(unscan);
        record.addedNodes.forEach((node) => { if (node instanceof HTMLElement) scan(node); });
      }
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    // The light follows the pointer, one frame at a time.
    let pending: { x: number; y: number; target: EventTarget | null } | null = null;
    const move = (event: PointerEvent) => {
      pending = { x: event.clientX, y: event.clientY, target: event.target };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const at = pending;
        pending = null;
        const surface = at?.target instanceof Element ? at.target.closest<HTMLElement>(SURFACES) : null;
        if (lit && lit !== surface) { lit.style.removeProperty("--lens-x"); lit.style.removeProperty("--lens-y"); lit = null; }
        if (!surface || !at || !tracked.has(surface)) return;
        const box = surface.getBoundingClientRect();
        surface.style.setProperty("--lens-x", `${Math.round(at.x - box.left)}px`);
        surface.style.setProperty("--lens-y", `${Math.round(at.y - box.top)}px`);
        lit = surface;
      });
    };
    document.addEventListener("pointermove", move, { passive: true });

    return () => {
      document.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
      mutations.disconnect();
      resizer.disconnect();
      for (const [el, state] of tracked) { window.clearTimeout(state.timer); state.release(); clear(el); }
      tracked.clear();
    };
  }, [glass]);
}

/** Non-shrinking fluid release swell: keeps both axes >= 1 so a pressed control never shrinks out from under the pointer. */
const swellFrame = (q: number) => {
  const s = Math.max(0, q);
  return `${+(1 + 0.55 * s).toFixed(4)} ${+(1 + 0.35 * s).toFixed(4)}`;
};

function useFluid(motion: MotionId, intensity: IntensityId, reduced: boolean) {
  useEffect(() => {
    const character = MOTION_CHARACTERS[motion];
    const amount = INTENSITIES[intensity].amount;
    if (reduced || amount === 0 || character.liquid === 0) return;
    // The more liquid the motion, the less damped the ring: water keeps moving after the finger leaves.
    const ring = { damping: character.lift.damping * (1 - 0.62 * character.liquid), stiffness: character.lift.stiffness * 1.25, mass: character.lift.mass };
    const held = new Map<Element, number>();
    const activeAnimations = new WeakMap<Element, Animation>();

    const cancelActive = (el: Element) => {
      const prev = activeAnimations.get(el);
      if (prev) {
        prev.cancel();
        activeAnimations.delete(el);
      }
    };

    const playRelease = (el: Element, amplitude: number) => {
      if (typeof el.animate !== "function") return;
      cancelActive(el);
      const run = simulateSpring(ring, amplitude, 0);
      const keyframes = [
        { scale: "1 1" },
        ...run.values.map((q) => ({ scale: swellFrame(q >= 0 ? q : -q * 0.25) })),
        { scale: "1 1" },
      ];
      const animation = el.animate(keyframes, { duration: run.duration, easing: "linear", fill: "none" });
      activeAnimations.set(el, animation);
      const clearIfCurrent = () => {
        if (activeAnimations.get(el) === animation) activeAnimations.delete(el);
      };
      animation.onfinish = clearIfCurrent;
      animation.oncancel = clearIfCurrent;
    };

    const down = (event: PointerEvent) => {
      if (event.button > 0 || !(event.target instanceof Element)) return;
      const el = event.target.closest(PRESSABLE);
      if (!el || el.matches(":disabled, [aria-disabled='true'], [aria-hidden='true'], [data-no-fluid]") || held.has(el)) return;
      const box = el.getBoundingClientRect();
      // Keep the hit-box completely static during pointerdown so mouseup never misses the element's edges.
      const amplitude = Math.min(0.05, Math.max(0.008, 2.5 / Math.max(1, Math.min(box.width, box.height))) * amount);
      held.set(el, amplitude);
    };
    const up = () => {
      for (const [el, amplitude] of held) {
        if (el.isConnected) playRelease(el, amplitude);
      }
      held.clear();
    };
    const cancel = () => {
      for (const el of held.keys()) cancelActive(el);
      held.clear();
    };
    document.addEventListener("pointerdown", down, { passive: true });
    document.addEventListener("pointerup", up, { passive: true });
    document.addEventListener("pointercancel", cancel, { passive: true });
    window.addEventListener("blur", cancel);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, [motion, intensity, reduced]);
}

export function LiquidGlass({ glass, motion, intensity, reduced }: Props) {
  useLens(glass);
  useFluid(motion, intensity, reduced);
  return null;
}
