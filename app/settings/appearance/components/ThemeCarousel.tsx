"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { ThemeScope, useAloft } from "@/app/components/aloft/AloftProvider";
import { SylfMark } from "@/app/components/aloft/SylfMark";
import { Button, IconButton, Marker, ProgressBar } from "@/app/components/aloft/ui";
import type { ThemeAxes } from "@/lib/aloft";
import { Ring } from "../../components/hub";
import styles from "./ThemeCarousel.module.css";

export interface Slide {
  id: string;
  name: string;
  axes: ThemeAxes;
}

/** The scrollLeft that centres slide `i`. */
function centreOf(el: HTMLElement | null, i: number): number | null {
  const child = el?.children[i];
  if (!el || !(child instanceof HTMLElement)) return null;
  return child.offsetLeft + child.offsetWidth / 2 - el.clientWidth / 2;
}

/** A small Sylf: real components, resolved by the real engine in this theme's scope. */
function Mini({ name, current }: { name: string; current: boolean }) {
  return (
    <div className={styles.mini} inert>
      <div className={styles.miniTop}>
        <SylfMark size={18} />
        {current ? <Marker /> : null}
      </div>
      <h2 className={styles.miniName}>{name}</h2>
      <Ring value={3} max={5} size="min(30vw, 6.5rem)" stroke={10} color="var(--aloft-accent)" label="Preview">
        <span className={styles.miniTime}>24:08</span>
      </Ring>
      <div className={`aloft-surface ${styles.miniCard}`} data-level="raised">
        <ProgressBar value={0.62} label="Focus" showValue />
        <Button variant="emphasis" size="small" tabIndex={-1}>Begin</Button>
      </div>
    </div>
  );
}

function Placeholder({ slide, dark }: { slide: Slide; dark: boolean }) {
  return (
    <div className={styles.placeholder} style={{ background: dark ? slide.axes.groundNight : slide.axes.groundDay }}>
      <i style={{ background: slide.axes.accentHex }} />
      <span>{slide.name}</span>
    </div>
  );
}

/**
 * Swipe through themes. Only the centred slide and its neighbours are rendered for real; the rest are flat placeholders,
 * so a long list of saved themes costs nothing. Landing on a slide previews it here and nowhere else.
 */
export function ThemeCarousel({ slides, index, onIndex, activeId, liveAxes, trailing }: { slides: Slide[]; index: number; onIndex: (next: number) => void; activeId: string; liveAxes: ThemeAxes; trailing?: ReactNode }) {
  const { mode } = useAloft();
  const track = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const quiet = useRef<number | null>(null);
  const moving = useRef(false);
  const mounted = useRef(false);

  // Follow requested changes (a dot, an arrow, a saved disc, undo) by scrolling there. A swipe in progress is left alone.
  useEffect(() => {
    const el = track.current;
    const left = centreOf(el, index);
    if (el && left !== null && !moving.current && Math.abs(el.scrollLeft - left) > 2) {
      const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const behavior: ScrollBehavior = mounted.current && !calm ? "smooth" : "auto";
      if (typeof el.scrollTo === "function") el.scrollTo({ left, behavior });
      else el.scrollLeft = left;
    }
    const strip = dots.current;
    const dot = strip?.children[index];
    if (strip && dot instanceof HTMLElement) strip.scrollLeft = dot.offsetLeft + dot.offsetWidth / 2 - strip.clientWidth / 2;
    mounted.current = true;
  }, [index, slides.length]);

  useEffect(() => () => {
    if (frame.current) cancelAnimationFrame(frame.current);
    if (quiet.current !== null) window.clearTimeout(quiet.current);
  }, []);

  const onScroll = () => {
    moving.current = true;
    if (quiet.current !== null) window.clearTimeout(quiet.current);
    quiet.current = window.setTimeout(() => { moving.current = false; }, 160);
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = track.current;
      if (!el) return;
      let best = 0;
      let distance = Infinity;
      for (let i = 0; i < el.children.length; i += 1) {
        const left = centreOf(el, i);
        if (left !== null && Math.abs(el.scrollLeft - left) < distance) {
          distance = Math.abs(el.scrollLeft - left);
          best = i;
        }
      }
      onIndex(best);
    });
  };

  const step = (by: number, focusDot = false) => {
    const next = Math.min(slides.length - 1, Math.max(0, index + by));
    onIndex(next);
    if (focusDot) requestAnimationFrame(() => { const dot = dots.current?.children[next]; if (dot instanceof HTMLElement) dot.focus(); });
  };
  const onKeys = (event: KeyboardEvent<HTMLElement>, focusDot: boolean) => {
    if (event.key === "ArrowRight") { event.preventDefault(); step(1, focusDot); }
    else if (event.key === "ArrowLeft") { event.preventDefault(); step(-1, focusDot); }
    else if (event.key === "Home") { event.preventDefault(); onIndex(0); }
    else if (event.key === "End") { event.preventDefault(); onIndex(slides.length - 1); }
  };

  const dark = mode === "dark";
  return (
    <div className={styles.carousel}>
      <div className={styles.viewport}>
        <div
          ref={track}
          className={styles.track}
          role="group"
          aria-roledescription="carousel"
          aria-label="Theme previews"
          tabIndex={0}
          onScroll={onScroll}
          onKeyDown={(event) => onKeys(event, false)}
        >
          {slides.map((slide, i) => {
            const near = Math.abs(i - index) <= 1;
            return (
              <div key={slide.id} className={styles.slide} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`} data-current={i === index ? "true" : "false"}>
                {near ? (
                  <ThemeScope axes={slide.id === activeId ? liveAxes : slide.axes} className={styles.scope}>
                    <Mini name={slide.name} current={slide.id === activeId} />
                  </ThemeScope>
                ) : <Placeholder slide={slide} dark={dark} />}
              </div>
            );
          })}
        </div>
        <IconButton label="Previous theme" icon={<ChevronLeft size={20} aria-hidden="true" />} className={`${styles.arrow} ${styles.prev}`} disabled={index <= 0} onClick={() => step(-1)} />
        <IconButton label="Next theme" icon={<ChevronRight size={20} aria-hidden="true" />} className={`${styles.arrow} ${styles.next}`} disabled={index >= slides.length - 1} onClick={() => step(1)} />
      </div>
      <div className={styles.dotRow}>
      <div ref={dots} role="radiogroup" aria-label="Themes" className={styles.dots} onKeyDown={(event) => onKeys(event, true)}>
        {slides.map((slide, i) => (
          <button key={slide.id} type="button" role="radio" aria-checked={i === index} aria-label={slide.name} title={slide.name} tabIndex={i === index ? 0 : -1} className={styles.dot} onClick={() => onIndex(i)}>
            <i style={{ background: slide.axes.accentHex }} />
          </button>
        ))}
      </div>
      {trailing}
      </div>
    </div>
  );
}
