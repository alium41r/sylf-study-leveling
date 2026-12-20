"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { fetchCachedJSON } from "@/lib/client-data-cache";
import { speakStudyTime, studySky, type StudySky } from "@/lib/celebration/sky";
import type { CelebrationKind, CelebrationStyle } from "@/lib/celebration/styles";
import { celebrationTiming } from "@/lib/celebration/timing";
import { createShow, voiceReady, type Show } from "./show";
import styles from "./celebration.module.css";

/**
 * Plays one celebration over the whole page. It keeps the only clock: time passes only while frames are drawn, so a level earned in a
 * background tab is celebrated when the scholar comes back to it.
 */

export interface CelebrationStageProps {
  style: CelebrationStyle;
  kind: CelebrationKind;
  newLevel: number;
  previousLevel: number;
  newRank: string;
  previousRank: string;
  xpGained?: number;
  onClose: () => void;
  /** This browser cannot draw it; the caller shows the still version instead. */
  onUnavailable: () => void;
}

const LEAVE_SECONDS = 0.45;
const EMPTY: StudySky = { stars: [], sessions: 0, seconds: 0 };

export default function CelebrationStage({ style, kind, newLevel, previousLevel, newRank, previousRank, xpGained, onClose, onUnavailable }: CelebrationStageProps) {
  const root = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const shards = useRef<HTMLDivElement>(null);
  const cracks = useRef<HTMLCanvasElement>(null);
  const numeral = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const words = useId();

  const [spoken, setSpoken] = useState(false);
  const [study, setStudy] = useState<StudySky>(EMPTY);
  const studyRef = useRef<StudySky>(EMPTY);
  const clock = useRef({ t: 0, leaving: 0 });
  const finish = useRef({ onClose, onUnavailable });
  useEffect(() => { finish.current = { onClose, onUnavailable }; }, [onClose, onUnavailable]);

  const timing = celebrationTiming(style, kind);
  const usesStudy = style === "starfall" && kind === "level";

  useEffect(() => {
    if (!usesStudy) return;
    let gone = false;
    void fetchCachedJSON<{ sessions?: unknown }>("/api/sessions?limit=36", { credentials: "include" }, { ttlMs: 5_000 })
      .then((data) => {
        if (gone) return;
        studyRef.current = studySky(data?.sessions);
        setStudy(studyRef.current);
      })
      .catch(() => { /* The sky falls without them. */ });
    return () => { gone = true; };
  }, [usesStudy]);

  const leave = useCallback(() => { if (clock.current.leaving === 0) clock.current.leaving = 1e-6; }, []);
  /** The first press lands the sequence, the next one closes it, so nobody loses a once-ever moment to a stray click. */
  const advance = useCallback(() => {
    if (clock.current.t < timing.settled) clock.current.t = timing.settled;
    else leave();
  }, [leave, timing.settled]);

  useEffect(() => {
    let show: Show | null = null;
    let frame = 0;
    let stopped = false;
    let last = 0;
    let slow = 0;
    const time = clock.current;
    time.t = 0;
    time.leaving = 0;

    const step = (now: number) => {
      if (stopped || !show) return;
      const gap = last === 0 ? 0 : (now - last) / 1000;
      last = now;
      time.t += Math.min(gap, 0.1);
      // Three slow frames in a row means this screen is asking too much of the machine.
      slow = gap > 0.03 && gap < 0.5 ? slow + 1 : 0;
      if (slow >= 3 && show.relax()) slow = -12;
      show.seek(time.t);
      setSpoken(time.t >= timing.words);
      if (time.t >= timing.end) leave();
      if (time.leaving > 0) {
        time.leaving += Math.min(gap, 0.1);
        const left = Math.max(0, 1 - time.leaving / LEAVE_SECONDS);
        if (root.current) root.current.style.opacity = String(left * left * (3 - 2 * left));
        if (left === 0) {
          stopped = true;
          finish.current.onClose();
          return;
        }
      }
      frame = requestAnimationFrame(step);
    };
    const onResize = () => show?.resize();

    void voiceReady(`${previousLevel}${newLevel}${previousRank}${newRank}`).then((voice) => {
      const stage = { root: root.current, glass: glass.current, veil: veil.current, shards: shards.current, cracks: cracks.current, numeral: numeral.current };
      if (stopped || !stage.root || !stage.glass || !stage.veil || !stage.shards || !stage.cracks || !stage.numeral) return;
      show = createShow(stage as Parameters<typeof createShow>[0], { style, kind, level: newLevel, previousLevel, rank: newRank, previousRank, study: () => studyRef.current.stars }, voice);
      if (!show) {
        stopped = true;
        finish.current.onUnavailable();
        return;
      }
      window.addEventListener("resize", onResize);
      frame = requestAnimationFrame(step);
    });

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
      show?.dispose();
    };
  }, [style, kind, newLevel, previousLevel, newRank, previousRank, timing, leave]);

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        event.preventDefault();
        button.current?.focus({ preventScroll: true });
        return;
      }
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== "Escape" && event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") leave();
      else advance();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [advance, leave]);

  const rankUp = kind === "rank";
  const level = String(newLevel);
  return createPortal(
    <div
      ref={root}
      className={styles.root}
      data-style={style}
      data-kind={kind}
      data-spoken={spoken ? "true" : "false"}
      role="dialog"
      aria-modal="true"
      aria-label={rankUp ? `Rank up. Level ${newLevel}, rank ${newRank}.` : `Level up. Level ${newLevel}.`}
      aria-describedby={words}
      tabIndex={-1}
      onClick={advance}
    >
      <div ref={veil} className={styles.veil} aria-hidden="true" />
      <div ref={glass} className={styles.glass} aria-hidden="true" />
      <div ref={shards} className={styles.shards} aria-hidden="true" inert />
      <canvas ref={cracks} className={styles.cracks} aria-hidden="true" />
      <div ref={numeral} className={styles.numeral} aria-hidden="true" style={{ "--cel-digits": level.length } as CSSProperties}>{level}</div>
      <div className={styles.words}>
        <h1 className={styles.title}>{rankUp ? "Rank up" : "Level up"}</h1>
        <p id={words} className={styles.step}>
          {rankUp ? <><span>{previousRank}</span><i aria-hidden="true" /><b>{newRank}</b><span>Level {newLevel}</span></> : <><span>{previousLevel}</span><i aria-hidden="true" /><b>{newLevel}</b>{xpGained ? <span>+{xpGained} XP</span> : null}</>}
        </p>
        {usesStudy && study.sessions > 0 ? <p className={styles.note}>Made from your last {study.sessions === 1 ? "session" : `${study.sessions} sessions`}, {speakStudyTime(study.seconds)} of study</p> : null}
        <button ref={button} type="button" className={styles.next} onClick={(event) => { event.stopPropagation(); leave(); }}>Continue</button>
      </div>
    </div>,
    document.body
  );
}
