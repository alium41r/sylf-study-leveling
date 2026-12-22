/** Automatic quality: steps down when frames stay slow, steps up only after a long smooth spell, and never ping-pongs. */
import type { Quality } from "../contracts";

export type Level = 0 | 1 | 2;
interface Preset { name: Exclude<Quality, "auto">; dpr: number; propDistance: number }

export const PRESETS: readonly [Preset, Preset, Preset] = [
  { name: "low", dpr: 1, propDistance: 60 },
  { name: "medium", dpr: 1.5, propDistance: 75 },
  { name: "high", dpr: 2, propDistance: 90 },
];

/** Smoothing window, in seconds. */
const WINDOW = 3;
const SLOW_MS = 21;
const SMOOTH_MS = 17.6;
const SLOW_FOR = 3;
const SMOOTH_FOR = 12;
/** After a change, the new level gets this long before it is judged. */
const SETTLE = 4;

interface QualityGovernor {
  readonly level: Level;
  /** Applies a chosen setting and returns the level in force. */
  choose(setting: Quality): Level;
  /** One frame. Returns the new level when it changes, otherwise null. */
  frame(dt: number): Level | null;
}

export function createQualityGovernor(setting: Quality): QualityGovernor {
  let auto = setting === "auto";
  let level: Level = setting === "low" ? 0 : setting === "high" ? 2 : 1;
  /** The highest level worth trying: lowered for good once a level has proved too slow. */
  let ceiling: Level = 2;
  let average = 1000 / 60;
  let slow = 0;
  let smooth = 0;
  let settle = SETTLE;

  const move = (next: Level): Level => {
    level = next;
    slow = smooth = 0;
    settle = SETTLE;
    average = 1000 / 60;
    return next;
  };

  return {
    get level() {
      return level;
    },
    choose(next) {
      auto = next === "auto";
      ceiling = 2;
      return move(next === "low" ? 0 : next === "high" ? 2 : 1);
    },
    frame(dt) {
      // A hidden tab or a long hitch says nothing about how hard the scene is.
      if (!auto || dt <= 0 || dt > 0.25) return null;
      if (settle > 0) {
        settle -= dt;
        return null;
      }
      average += (dt * 1000 - average) * Math.min(1, dt / (WINDOW / 3));
      slow = average > SLOW_MS ? slow + dt : 0;
      smooth = average < SMOOTH_MS ? smooth + dt : 0;
      if (slow >= SLOW_FOR && level > 0) {
        ceiling = (level - 1) as Level;
        return move(ceiling);
      }
      if (smooth >= SMOOTH_FOR && level < ceiling) return move((level + 1) as Level);
      return null;
    },
  };
}
