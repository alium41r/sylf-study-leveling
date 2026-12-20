"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { RANK_LADDER } from "@/lib/game-engine";
import styles from "./LevelUpOverlay.module.css";
import { useSuperSimple } from "@/app/components/super-simple";
import CelebrationStage from "./celebration/CelebrationStage";
import { canUseWebGL } from "./celebration/gl/kit";
import { useCelebrationStyle } from "./celebration/preference";
import { useAloftReducedMotion } from "./celebration/reduced-motion";
import type { CelebrationStyle } from "@/lib/celebration/styles";

/* ============================================================================
   LEVEL UP & RANK UP OVERLAY
   ----------------------------------------------------------------------------
   `LevelUpOverlay` plays the scholar's chosen celebration (see
   documentation/design/celebrations.md): Starfall and The Gate, or The Inhale
   and Skybreak. `StillCelebration` below is what reduced motion gets, and the
   fallback for a browser that cannot draw the others.

   STILL CELEBRATION — "Meridian Step" & "Threshold Seal"
   Pure Aloft motion-graphic celebration surface driven by `LevelUpProvider`.
   Read-only presentation: never mutates XP, levels, ranks, or stats.

   Two cohesive horological compositions sharing one semantic token vocabulary:

   1. LEVEL UP — "Meridian Step" (4.2s auto-dismiss)
      0.00s  atmospheric ground veil & subtle radial sheen settle
      0.06s  horizontal datum wings extend; outer fillet & dial ring draw
      0.14s  tracked mono eyebrow (`SYLF · ELEVATION`) & cardinal ticks resolve
      0.22s  signature upper-left accent arc sweeps toward zenith (12 o'clock)
      0.40s  PEAK TRANSIT: old serif numeral glides up out of the aperture mask;
             new serif numeral rises cleanly into center; zenith diamond pip
             snaps lit (0.50s); single hairline echo ring expands & fades
      0.58s  editorial serif `Level Up` reveals cleanly from baseline clip mask;
             hairline divider opens outward (0.66s)
      0.74s  `LV. old → LV. new` mono readout & optional `+XP` pill settle
      0.90s  1px accent progress rail sweeps across; `Continue` button ready

   2. RANK UP — "Threshold Seal" (5.8s auto-dismiss)
      0.00s  atmospheric veil & airy architectural corner brackets frame stage
      0.10s  double-fillet bezel, degree ticks & 8-tier crown pips appear
      0.18s  dormant previous rank holds; twin symmetrical accent arcs climb
             upward from nadir along left and right edges toward zenith
      0.62s  inscribed hairline diamond rotates 45° toward cardinal lock
      0.84s  THRESHOLD SHIFT: razor-thin vertical meridian needle passes center;
             dormant rank parts behind meridian as new serif monogram emerges
             (0.90s); twin arcs kiss apex; zenith diamond & newly earned tier
             pip ignite; two staggered hairline echo rings expand & fade
      1.04s  editorial serif `Rank Up` & diamond-knot divider settle
      1.18s  level progression row & framed `Rank Promoted` plaque arrive
      1.34s  1px accent progress rail sweeps across; `Continue` button ready

   Reduced motion (`prefers-reduced-motion: reduce` or Aloft's Still setting
   `data-aloft-motion-reduced="true"`): base CSS states equal the final resting
   composition, so motion-off renders the crisp static seal immediately with no
   element trapped at zero opacity.
   ========================================================================== */

const LEVEL_HOLD_MS = 4200;
const RANK_HOLD_MS = 5800;

export interface LevelUpOverlayProps {
  show: boolean;
  newLevel: number;
  newRank?: string;
  /** Level before the promotion — enables the vertical meridian numeral transit. */
  previousLevel?: number;
  /** Rank before the promotion — enables the ceremonial threshold shift. */
  previousRank?: string;
  /** Explicit promotion flag from the reward payload; derived when omitted. */
  didRankUp?: boolean;
  /** XP awarded by the action that caused the level-up. */
  xpGained?: number;
  /** Replays the sequence from the top while the overlay is already open. */
  runId?: number;
  /** Plays this style instead of the chosen one, for previews. */
  celebration?: CelebrationStyle;
  onClose: () => void;
}

/* ─── Deterministic SVG geometry (center 140,140 in viewBox 12 12 256 256) ── */

const CX = 140;
const CY = 140;

function polar(radius: number, angleDeg: number): readonly [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [
    Number((CX + Math.cos(rad) * radius).toFixed(2)),
    Number((CY + Math.sin(rad) * radius).toFixed(2)),
  ] as const;
}

function describeArc(
  radius: number,
  startDeg: number,
  endDeg: number,
  sweep: 0 | 1,
  largeArc: 0 | 1 = 0
): string {
  const [x1, y1] = polar(radius, startDeg);
  const [x2, y2] = polar(radius, endDeg);
  return `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${x2} ${y2}`;
}

function diamondPoints(cx: number, cy: number, half: number): string {
  return `${cx},${cy - half} ${cx + half},${cy} ${cx},${cy + half} ${cx - half},${cy}`;
}

/** 4 crisp cardinal dial indices (N, E, S, W) inset inside the Level Up ring. */
const LEVEL_CARDINALS = [-90, 0, 90, 180].map((deg, index) => {
  const [x1, y1] = polar(69.5, deg);
  const [x2, y2] = polar(79, deg);
  return { id: index, x1, y1, x2, y2 };
});

/** 8 whisper-fine intermediate hour ticks (skipping cardinals) for Level Up. */
const LEVEL_MINOR_TICKS = [30, 60, 120, 150, 210, 240, 300, 330].map((deg, index) => {
  const [x1, y1] = polar(75.5, deg);
  const [x2, y2] = polar(79, deg);
  return { id: index, x1, y1, x2, y2 };
});

/** Signature upper-left quadrant calibration arc for Level Up (9 o'clock → 11:42). */
const LEVEL_CALIBRATION_ARC = describeArc(95, 180, 261, 1, 0);

/** Delicate 48-tick horological chapter ring inside the Rank Up bezel. */
const RANK_DEGREE_TICKS = Array.from({ length: 48 }, (_, i) => {
  const deg = -90 + i * (360 / 48);
  const isCardinal = i % 12 === 0;
  const isMajor = i % 4 === 0;
  const inner = isCardinal ? 71.5 : isMajor ? 74.5 : 77;
  const [x1, y1] = polar(inner, deg);
  const [x2, y2] = polar(80, deg);
  return { id: i, x1, y1, x2, y2, isMajor: isCardinal || isMajor };
});

/** Twin symmetrical vernier arcs climbing from nadir toward zenith on Rank Up. */
const RANK_ARC_LEFT = describeArc(96, 112, 265, 1, 0);
const RANK_ARC_RIGHT = describeArc(96, 68, 275, 0, 0);

/** Upper shoulder resting arcs that subtly anchor the settled Rank Up seal. */
const RANK_SHOULDER_LEFT = describeArc(96, 204, 265, 1, 0);
const RANK_SHOULDER_RIGHT = describeArc(96, 336, 275, 0, 0);

/** Inscribed 45° hairline diamond touching the inner fillet bezel (r=80). */
const RANK_DIAMOND_OUTER = diamondPoints(CX, CY, 80);
const RANK_DIAMOND_INNER = diamondPoints(CX, CY, 73.5);
const RANK_DIAMOND_VERTICES = [
  polar(80, -90),
  polar(80, 0),
  polar(80, 90),
  polar(80, 180),
];

/** Canonical 8-tier ascending order (`E` = 1 ... `MONARCH` = 8) from `RANK_LADDER`. */
const ASCENDING_RANKS: readonly string[] = [...RANK_LADDER]
  .reverse()
  .map((r) => r.display);

/** 8 symmetric crown pips (4 left, zenith diamond at -90°, 4 right) at r=112. */
const CROWN_PIP_ANGLES = [-136, -124.5, -113, -101.5, -78.5, -67, -55.5, -44];
const CROWN_PIPS = CROWN_PIP_ANGLES.map((deg, index) => {
  const [cx, cy] = polar(112, deg);
  return {
    tier: index + 1,
    rank: ASCENDING_RANKS[index] ?? String(index + 1),
    cx,
    cy,
  };
});

function tierNumberForRank(rank?: string): number {
  if (!rank) return 0;
  const normalized = rank.trim().toUpperCase();
  const idx = ASCENDING_RANKS.findIndex((entry) => entry === normalized);
  return idx >= 0 ? idx + 1 : 0;
}

/* ─── Component ──────────────────────────────────────────────────────────── */

export default function LevelUpOverlay(props: LevelUpOverlayProps) {
  const { show, newLevel, newRank, previousLevel, previousRank, didRankUp, xpGained, runId = 0, celebration, onClose } = props;
  const still = useAloftReducedMotion();
  const { simple } = useSuperSimple();
  const [chosen] = useCelebrationStyle();
  const [unavailable, setUnavailable] = useState(() => !canUseWebGL());
  const giveUp = useCallback(() => setUnavailable(true), []);

  if (!show || simple || still || unavailable) return <StillCelebration {...props} />;
  const before = previousRank ?? newRank ?? "E";
  const rankUp = Boolean(newRank) && (didRankUp ?? before !== newRank);
  return (
    <CelebrationStage
      key={runId}
      style={celebration ?? chosen}
      kind={rankUp ? "rank" : "level"}
      newLevel={newLevel}
      previousLevel={previousLevel ?? Math.max(1, newLevel - 1)}
      newRank={newRank ?? "E"}
      previousRank={before}
      xpGained={xpGained}
      onClose={onClose}
      onUnavailable={giveUp}
    />
  );
}

function StillCelebration({
  show,
  newLevel,
  newRank,
  previousLevel,
  previousRank,
  didRankUp,
  xpGained,
  runId = 0,
  onClose,
}: LevelUpOverlayProps) {
  const reduceMotion = useAloftReducedMotion();
  const { simple } = useSuperSimple();
  const stageRef = useRef<HTMLDivElement>(null);
  const dismissedRunRef = useRef<number | null>(null);
  const descId = useId();

  const rankPromoted =
    didRankUp ?? Boolean(newRank && previousRank && newRank !== previousRank);
  const isRank = Boolean(rankPromoted && newRank);
  const holdMs = isRank ? RANK_HOLD_MS : LEVEL_HOLD_MS;

  const hasLevelStep =
    typeof previousLevel === "number" && previousLevel !== newLevel;
  const hasRankStep = Boolean(
    isRank && previousRank && newRank && previousRank !== newRank
  );
  const hasXpReward = typeof xpGained === "number" && xpGained > 0;

  const prevTier = tierNumberForRank(previousRank);
  const nextTier = tierNumberForRank(newRank);

  // Reset single-fire guard whenever a new celebration run opens.
  useEffect(() => {
    if (show) {
      dismissedRunRef.current = null;
    }
  }, [show, runId]);

  const dismissOnce = useCallback(() => {
    if (dismissedRunRef.current === runId) return;
    dismissedRunRef.current = runId;
    onClose();
  }, [onClose, runId]);

  // Auto-dismiss countdown keyed by `runId` so replays get a fresh timer.
  useEffect(() => {
    if (!show) return;
    const timer = window.setTimeout(dismissOnce, holdMs);
    return () => window.clearTimeout(timer);
  }, [show, runId, holdMs, dismissOnce]);

  // Focus entry, restore focus on close, and handle Escape / Enter / Space.
  useEffect(() => {
    if (!show) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    stageRef.current?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "Escape") {
        event.preventDefault();
        dismissOnce();
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        dismissOnce();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [show, runId, dismissOnce]);

  const handleContinueClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      dismissOnce();
    },
    [dismissOnce]
  );

  // Super Simple: no blocking celebration. Acknowledge immediately so the
  // provider clears its pending level-up and never re-triggers it.
  useEffect(() => {
    if (simple && show) dismissOnce();
  }, [simple, show, dismissOnce]);

  if (!show || simple) return null;

  const railDelayS = reduceMotion ? 0 : isRank ? 1.34 : 0.9;
  const railDurationS = Math.max(0.4, holdMs / 1000 - railDelayS);

  const levelStr = String(newLevel);
  const prevLevelStr = hasLevelStep ? String(previousLevel) : "";
  const numeralSizeClass =
    levelStr.length >= 4
      ? styles.numeralCompact
      : levelStr.length === 3
        ? styles.numeralDense
        : "";
  const prevNumeralSizeClass =
    prevLevelStr.length >= 4
      ? styles.numeralCompact
      : prevLevelStr.length === 3
        ? styles.numeralDense
        : "";

  const displayRank = newRank ?? "";
  const prevRankStr = previousRank ?? "";
  const monogramSizeClass =
    displayRank.length > 2
      ? styles.monogramLong
      : displayRank.length === 2
        ? styles.monogramMid
        : "";
  const prevMonogramSizeClass =
    prevRankStr.length > 2
      ? styles.monogramLong
      : prevRankStr.length === 2
        ? styles.monogramMid
        : "";

  const ariaLabel =
    isRank && newRank
      ? `Level up. Level ${newLevel}, rank ${newRank}.`
      : `Level up. Level ${newLevel}.`;

  return (
    <div
      className={`${styles.root} ${isRank ? styles.rootRank : styles.rootLevel}`}
      data-motion={reduceMotion ? "reduced" : "full"}
      data-variant={isRank ? "rank" : "level"}
      onClick={dismissOnce}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-describedby={descId}
    >
      {/* Atmospheric veil anchored strictly to Aloft `--aloft-ground` polarity */}
      <div className={styles.veil} aria-hidden="true" />

      {/* Subtle warm radial sheen behind center dial — never neon blur soup */}
      <div className={styles.sheen} aria-hidden="true" />

      {/* Re-keyed on `runId` so replays restart every CSS keyframe cleanly */}
      <div
        key={runId}
        ref={stageRef}
        tabIndex={-1}
        className={styles.stage}
        style={
          {
            "--lu-rail-delay": `${railDelayS}s`,
            "--lu-rail-duration": `${railDurationS.toFixed(2)}s`,
          } as CSSProperties
        }
      >
        {/* Airy architectural corner registration marks (Rank Up only) */}
        {isRank && (
          <div className={styles.frame} aria-hidden="true">
            <span className={`${styles.corner} ${styles.cornerTL}`} />
            <span className={`${styles.corner} ${styles.cornerTR}`} />
            <span className={`${styles.corner} ${styles.cornerBL}`} />
            <span className={`${styles.corner} ${styles.cornerBR}`} />
          </div>
        )}

        <div className={styles.composition}>
          {/* ── Micro Eyebrow ──────────────────────────────────────────── */}
          <p className={styles.eyebrow}>
            {isRank ? (
              <>
                <span className={styles.eyebrowDiamond} aria-hidden="true" />
                <span>Threshold Reached</span>
                <span className={styles.eyebrowDiamond} aria-hidden="true" />
              </>
            ) : (
              <>
                <span>Sylf</span>
                <span className={styles.eyebrowDot} aria-hidden="true" />
                <span>Elevation</span>
              </>
            )}
          </p>

          {/* ── Central Horological Instrument ─────────────────────────── */}
          <div className={styles.dial} aria-hidden="true">
            {/* Full-width horizontal datum wings, cleanly gapped outside dial */}
            <span className={`${styles.horizonWing} ${styles.horizonLeft}`} />
            <span className={`${styles.horizonWing} ${styles.horizonRight}`} />

            {isRank ? (
              <>
                {/* Two staggered razor-thin concentric echo ripples */}
                <span className={`${styles.ripple} ${styles.rankRippleOne}`} />
                <span className={`${styles.ripple} ${styles.rankRippleTwo}`} />

                {/* Vertical meridian eclipse needle & soft slit sheen */}
                <span className={styles.meridianSheen} />
                <span className={styles.meridianNeedle} />

                <svg
                  className={styles.svg}
                  viewBox="12 12 256 256"
                  focusable="false"
                >
                  {/* 8-tier canonical crown pip index (E=1 … MONARCH=8) */}
                  <g className={styles.crownGroup}>
                    {CROWN_PIPS.map((pip) => {
                      const wasLit = hasRankStep && pip.tier <= prevTier;
                      const isLitNow = pip.tier <= nextTier;
                      const isNewlyLit = isLitNow && !wasLit;
                      const pipClass = wasLit
                        ? styles.pipLit
                        : isNewlyLit
                          ? styles.pipIgnite
                          : styles.pipHollow;
                      return (
                        <circle
                          key={pip.tier}
                          cx={pip.cx}
                          cy={pip.cy}
                          r={isLitNow ? 3.5 : 3.2}
                          className={pipClass}
                        />
                      );
                    })}
                    {/* Zenith diamond pip seated at crown apex (12 o'clock) */}
                    <polygon
                      points={diamondPoints(CX, 28, 5.2)}
                      className={styles.rankZenith}
                    />
                  </g>

                  {/* Tiny hairline bridge connecting bezel apex to crown zenith */}
                  <line
                    x1={CX}
                    y1={42}
                    x2={CX}
                    y2={35}
                    className={styles.zenithBridge}
                  />

                  {/* Subtle resting upper shoulder arcs */}
                  <path
                    d={RANK_SHOULDER_LEFT}
                    pathLength={100}
                    className={styles.rankShoulderArc}
                  />
                  <path
                    d={RANK_SHOULDER_RIGHT}
                    pathLength={100}
                    className={styles.rankShoulderArc}
                  />

                  {/* Twin symmetrical climbing vernier arcs (nadir → zenith) */}
                  <path
                    d={RANK_ARC_LEFT}
                    pathLength={100}
                    className={styles.rankClimbArc}
                  />
                  <path
                    d={RANK_ARC_RIGHT}
                    pathLength={100}
                    className={styles.rankClimbArc}
                  />

                  {/* Tiny bezel apex tick where twin arcs meet */}
                  <polygon
                    points={diamondPoints(CX, 44, 2.5)}
                    className={styles.rankApexPip}
                  />

                  {/* Double-fillet precision bezel circles */}
                  <circle
                    cx={CX}
                    cy={CY}
                    r={87.5}
                    pathLength={100}
                    transform={`rotate(-90 ${CX} ${CY})`}
                    className={styles.rankOuterRing}
                  />
                  <circle
                    cx={CX}
                    cy={CY}
                    r={80}
                    pathLength={100}
                    transform={`rotate(-90 ${CX} ${CY})`}
                    className={styles.rankInnerRing}
                  />

                  {/* Subtle radial seal face tint */}
                  <circle cx={CX} cy={CY} r={79} className={styles.sealFace} />

                  {/* Fine 48-division horological degree ticks */}
                  <g className={styles.degreeRing}>
                    {RANK_DEGREE_TICKS.map((tick) => (
                      <line
                        key={tick.id}
                        x1={tick.x1}
                        y1={tick.y1}
                        x2={tick.x2}
                        y2={tick.y2}
                        className={
                          tick.isMajor ? styles.degreeMajor : styles.degreeMinor
                        }
                      />
                    ))}
                  </g>

                  {/* Whisper-thin companion lozenge (counter-rotates into poise) */}
                  <g className={styles.diamondSecondary}>
                    <polygon
                      points={RANK_DIAMOND_INNER}
                      className={styles.diamondSecondaryStroke}
                    />
                  </g>

                  {/* Primary inscribed 45° hairline diamond touching N/E/S/W */}
                  <g className={styles.diamondPrimary}>
                    <polygon
                      points={RANK_DIAMOND_OUTER}
                      pathLength={100}
                      className={styles.diamondPrimaryStroke}
                    />
                  </g>

                  {/* 4 cardinal contact pins where diamond kisses inner bezel */}
                  {RANK_DIAMOND_VERTICES.map(([x, y], i) => (
                    <circle
                      key={i}
                      cx={x}
                      cy={y}
                      r={1.7}
                      className={styles.diamondPin}
                    />
                  ))}
                </svg>

                {/* Rank monogram core: meridian split wipe (oldRank → newRank) */}
                <div className={styles.rankCore}>
                  {hasRankStep && !reduceMotion && (
                    <span
                      className={`${styles.monogram} ${styles.monogramPrev} ${prevMonogramSizeClass}`}
                    >
                      {prevRankStr}
                    </span>
                  )}
                  <span
                    className={`${styles.monogram} ${
                      hasRankStep ? styles.monogramNext : styles.monogramSolo
                    } ${monogramSizeClass}`}
                  >
                    {displayRank}
                  </span>
                </div>
              </>
            ) : (
              <>
                {/* Single hairline echo ripple on transit lock */}
                <span className={`${styles.ripple} ${styles.levelRipple}`} />

                <svg
                  className={styles.svg}
                  viewBox="12 12 256 256"
                  focusable="false"
                >
                  {/* Transient full-circumference calibration trace */}
                  <circle
                    cx={CX}
                    cy={CY}
                    r={95}
                    pathLength={100}
                    transform={`rotate(180 ${CX} ${CY})`}
                    className={styles.levelSweepTrace}
                  />

                  {/* Signature resting upper-left accent arc (9 o'clock → zenith) */}
                  <path
                    d={LEVEL_CALIBRATION_ARC}
                    pathLength={100}
                    className={styles.levelCalibrationArc}
                  />

                  {/* Single point of light: zenith diamond pip at 12 o'clock */}
                  <polygon
                    points={diamondPoints(CX, 45, 5)}
                    className={styles.levelZenith}
                  />

                  {/* Outer whisper-thin companion fillet ring */}
                  <circle
                    cx={CX}
                    cy={CY}
                    r={86}
                    pathLength={100}
                    transform={`rotate(-90 ${CX} ${CY})`}
                    className={styles.levelOuterRing}
                  />

                  {/* Primary precision dial ring */}
                  <circle
                    cx={CX}
                    cy={CY}
                    r={79}
                    pathLength={100}
                    transform={`rotate(-90 ${CX} ${CY})`}
                    className={styles.levelPrimaryRing}
                  />

                  {/* Subtle intermediate ticks */}
                  <g className={styles.levelMinorGroup}>
                    {LEVEL_MINOR_TICKS.map((tick) => (
                      <line
                        key={tick.id}
                        x1={tick.x1}
                        y1={tick.y1}
                        x2={tick.x2}
                        y2={tick.y2}
                        className={styles.levelMinorTick}
                      />
                    ))}
                  </g>

                  {/* 4 crisp cardinal index marks (N, E, S, W) */}
                  <g className={styles.levelCardinalGroup}>
                    {LEVEL_CARDINALS.map((tick) => (
                      <line
                        key={tick.id}
                        x1={tick.x1}
                        y1={tick.y1}
                        x2={tick.x2}
                        y2={tick.y2}
                        className={styles.levelCardinalTick}
                      />
                    ))}
                  </g>
                </svg>

                {/* Masked vertical meridian aperture for serif numeral transit */}
                <div className={styles.levelAperture}>
                  {hasLevelStep && !reduceMotion && (
                    <span
                      className={`${styles.numeral} ${styles.numeralPrev} ${prevNumeralSizeClass}`}
                    >
                      {prevLevelStr}
                    </span>
                  )}
                  <span
                    className={`${styles.numeral} ${
                      hasLevelStep ? styles.numeralNext : styles.numeralSolo
                    } ${numeralSizeClass}`}
                  >
                    {levelStr}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* ── Editorial Serif Headline ───────────────────────────────── */}
          <div className={styles.titleClip}>
            <h1 className={styles.title}>{isRank ? "Rank Up" : "Level Up"}</h1>
          </div>

          {/* ── Architectural Divider Rule ─────────────────────────────── */}
          {isRank ? (
            <div className={styles.ruleKnot} aria-hidden="true">
              <span className={`${styles.ruleHalf} ${styles.ruleHalfLeft}`} />
              <span className={styles.knotDiamond} />
              <span className={`${styles.ruleHalf} ${styles.ruleHalfRight}`} />
            </div>
          ) : (
            <span className={styles.ruleSingle} aria-hidden="true" />
          )}

          {/* ── Progression Readout & Reward Strip ─────────────────────── */}
          <div id={descId} className={styles.meta}>
            <div className={styles.levelRow}>
              {hasLevelStep && (
                <>
                  <span className={styles.levelPrev}>LV. {previousLevel}</span>
                  <span className={styles.levelArrow} aria-hidden="true">
                    →
                  </span>
                </>
              )}
              <span className={styles.levelNew}>LV. {newLevel}</span>
            </div>

            {/* Reward strip: Rank Promoted plaque and/or XP pill.
                Note for future Sylph reward pills: mount `<SylphIcon />` in an
                adjacent `.xpPill` inside `.rewardGroup` below. */}
            {(isRank || hasXpReward) && (
              <div className={styles.rewardGroup}>
                {isRank && newRank && (
                  <div className={styles.rankPlaque}>
                    <span
                      className={`${styles.plaqueBadge} ${
                        newRank.length > 2 ? styles.plaqueBadgeWide : ""
                      }`}
                      aria-hidden="true"
                    >
                      {newRank}
                    </span>
                    <span className={styles.plaqueDivider} aria-hidden="true" />
                    <span className={styles.plaqueCopy}>
                      <span className={styles.plaqueLabel}>Rank Promoted</span>
                      <span className={styles.plaqueTransition}>
                        {previousRank ? `${previousRank}-Rank → ` : ""}
                        {newRank}-Rank
                      </span>
                    </span>
                  </div>
                )}

                {hasXpReward && (
                  <div className={styles.xpPill}>
                    <span className={styles.xpPip} aria-hidden="true" />
                    <span className={styles.xpValue}>+{xpGained} XP</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Footer: Razor-Thin Progress Rail + Continue Control ────── */}
          <div className={styles.foot}>
            <span className={styles.rail} aria-hidden="true">
              <span className={styles.railFill} />
            </span>
            <button
              type="button"
              className={styles.continueBtn}
              onClick={handleContinueClick}
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
