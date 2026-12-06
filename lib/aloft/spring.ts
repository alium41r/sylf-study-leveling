// A damped spring, integrated exactly. Fluid motion is not an easing curve laid over a transition: a pressed pane
// really is a mass on a spring, and it rings and settles as one. Pure maths, so every platform plays the same motion.
import type { SpringTokens } from "./axes";

export interface SpringRun {
  /** Position at each sample, from `from` toward `to`. */
  values: number[];
  /** Time between samples, in milliseconds. */
  step: number;
  /** Total time until the spring is at rest, in milliseconds. */
  duration: number;
}

/**
 * Samples the motion of a spring released from `from` with velocity `velocity` (units per second) toward `to`. Underdamped
 * springs overshoot and ring, as water does; critically damped and overdamped ones glide in. The closed-form solution is
 * used (no stepping error), and sampling stops when the motion is below `rest` for good.
 */
export function simulateSpring({ damping, stiffness, mass }: SpringTokens, from: number, to: number, velocity = 0, { step = 1000 / 60, rest = 0.0005, limit = 1600 }: { step?: number; rest?: number; limit?: number } = {}): SpringRun {
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const x0 = from - to;
  const position = (t: number): number => {
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      const envelope = Math.exp(-zeta * w0 * t);
      return to + envelope * (x0 * Math.cos(wd * t) + ((velocity + zeta * w0 * x0) / wd) * Math.sin(wd * t));
    }
    if (zeta === 1) return to + Math.exp(-w0 * t) * (x0 + (velocity + w0 * x0) * t);
    const root = w0 * Math.sqrt(zeta * zeta - 1);
    const r1 = -zeta * w0 + root;
    const r2 = -zeta * w0 - root;
    const c2 = (velocity - r1 * x0) / (r2 - r1);
    const c1 = x0 - c2;
    return to + c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t);
  };
  const values: number[] = [];
  let calm = 0;
  let last = 0;
  for (let ms = 0; ms <= limit; ms += step) {
    const value = position(ms / 1000);
    values.push(value);
    last = ms;
    calm = Math.abs(value - to) < rest ? calm + 1 : 0;
    // Ringing crosses the target, so only a sustained rest counts.
    if (calm >= 6) break;
  }
  values.push(to);
  return { values, step, duration: last + step };
}
