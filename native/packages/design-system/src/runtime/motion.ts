// The one way anything moves. Every animation in the system goes through move(), so a theme's character, the user's
// intensity and reduced motion apply everywhere without any component knowing about them.
import { Easing, ReduceMotion, withSpring, withTiming } from "react-native-reanimated";
import type { ResolvedMotion } from "../theme/resolve";

export type MotionKind = "settle" | "lift" | "glide";

const STEP_DURATION: Record<MotionKind, number> = { settle: 170, lift: 250, glide: 330 };

export function move(to: number, motion: ResolvedMotion, kind: MotionKind = "settle") {
  "worklet";
  if (motion.amount === 0) return withTiming(to, { duration: motion.fade.quick, reduceMotion: ReduceMotion.Never });
  if (motion.steps > 0) {
    const duration = STEP_DURATION[kind];
    return withTiming(to, { duration, easing: Easing.steps(Math.max(2, Math.round((duration / 1000) * motion.steps))), reduceMotion: ReduceMotion.Never });
  }
  return withSpring(to, { ...motion[kind], reduceMotion: ReduceMotion.Never });
}

export function fade(to: number, motion: ResolvedMotion, duration: "quick" | "base" = "quick") {
  "worklet";
  return withTiming(to, { duration: motion.fade[duration], reduceMotion: ReduceMotion.Never });
}

/**
 * Opacity for a floating surface as it comes and goes. Live glass is never faded: in Chromium any ancestor below full
 * opacity cuts the backdrop off, so glass would show what is behind it unblurred and snap to glass when the fade ended.
 * It is shown whole from its first frame and grows into place instead (see `emergeScale`).
 */
export function surfaceOpacity(progress: number, whole: boolean, rate = 1.6) {
  "worklet";
  return whole ? (progress > 0.002 ? 1 : 0) : Math.min(1, progress * rate);
}

/**
 * The scale of a floating surface as it comes and goes. `emerge` is the live-glass start scale (ResolvedGlass.emerge):
 * it then swells like a drop, drawn slightly out along `axis` mid-way while it fills. Otherwise the theme's enterScale.
 */
export function emergeScale(progress: number, motion: ResolvedMotion, emerge: number | null, axis: "x" | "y" | null = null) {
  "worklet";
  const from = 1 - (1 - (emerge ?? motion.enterScale)) * motion.amount;
  const base = from + (1 - from) * progress;
  if (emerge === null || axis === null) return { scaleX: base, scaleY: base };
  const p = Math.min(1, Math.max(0, progress));
  const pull = 0.07 * Math.sin(p * Math.PI) * motion.liquid * motion.amount;
  return axis === "y" ? { scaleX: base * (1 - pull * 0.5), scaleY: base * (1 + pull) } : { scaleX: base * (1 + pull), scaleY: base * (1 - pull * 0.5) };
}
