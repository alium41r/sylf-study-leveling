import { INHALE as T } from "@/lib/celebration/timing";
import { easeIn, easeOut, mix, pulse, seeded, smooth, span } from "@/lib/celebration/motion";
import { COVER_VERTEX, type Kit } from "./kit";
import type { Scene } from "./scene";
import { createStreaks, type Streak } from "./stars";

/**
 * Level up, The Inhale: the wind. Everything here is drawn over the live page with nothing behind it, so it works in display color, adds
 * light on a dark page and lays down ink on a light one. The page itself is moved by page-pieces.ts.
 */

export interface InhaleInput { level: number; accent: readonly [number, number, number]; ink: readonly [number, number, number]; lightPage: boolean }

/** Where the number stands, as a share of the stage height above the middle. */
export const INHALE_CENTER_Y = 0.2;

const AIR = `
uniform float uT, uPoint, uPulse, uLight; uniform vec4 uRings; uniform vec2 uCenter; uniform vec3 uAccent, uHot; uniform sampler2D uNoise;
in vec2 vUv; in vec2 vP; out vec4 color;
void main() {
  vec2 p = vP - uCenter; float r = length(p), a = atan(p.y, p.x);
  float gust = smoothstep(.25, .75, texture(uNoise, vec2(a * .31831 * 1.5, r * .1 - uT * .05)).r);
  float from = (r - uRings.x) / (.012 + uRings.x * .035), behind = (r - uRings.z) / (.006 + uRings.z * .012), reach = max(uRings.x, .001);
  // A crisp front with the air still torn behind it.
  float ring = (from > 0. ? exp(-from * from * 14.) : exp(from * 1.15) * (.18 + 1.5 * gust * gust)) * smoothstep(0., .08, r) * uRings.y;
  float wake = (1. - smoothstep(reach * .35, reach, r)) * smoothstep(0., reach * .6, r) * uRings.y * .16 * gust;
  float second = exp(-behind * behind) * uRings.w * .6;
  float still = min(uPulse, 1.);
  float heart = exp(-r * r / (.00006 + .0022 * uPulse)) * uPoint + exp(-r * (26. - 14. * still)) * uPoint * .5;
  float arms = exp(-abs(p.y) * 260.) * exp(-abs(p.x) * (7. - 3. * still)) * uPoint * .8;
  vec3 c = uAccent * (ring + wake + second) + mix(uAccent, uHot, .75) * heart + uAccent * arms;
  float cover = clamp(ring + wake + second + heart + arms, 0., 1.);
  float peak = max(c.r, max(c.g, c.b));
  // On a dark page this is light, on a light page it is ink that covers what is under it.
  color = uLight > .5 ? vec4(c * min(1., cover / max(peak, .001)), cover) : vec4(min(c, vec3(1.)), min(peak, 1.));
}`;

export function createInhale(kit: Kit, input: InhaleInput): Scene {
  const random = seeded(input.level * 53 + 3);
  const { accent, ink } = input;
  const air = kit.program(COVER_VERTEX, AIR);
  const tint = (amount: number): [number, number, number] => (input.lightPage
    ? [mix(accent[0], ink[0], amount * 0.5), mix(accent[1], ink[1], amount * 0.5), mix(accent[2], ink[2], amount * 0.5)]
    : [mix(accent[0], 1, amount), mix(accent[1], 1, amount), mix(accent[2], 1, amount)]);
  const spread = Array.from({ length: 96 }, (_, i): Streak => {
    const angle = random() * Math.PI * 2;
    const far = 1.3 + random() * 1.1;
    return {
      from: [Math.cos(angle) * far * 1.35, Math.sin(angle) * far], to: [0, 0], bow: 0.2 + random() * 0.22, arrive: mix(T.pull + 0.1, T.gone + 0.14, Math.sqrt(i / 95)), flight: 0.5 + random() * 0.35, pace: 0,
      color: tint(random() * 0.6), light: 0.3 + random() * 0.5, width: 0.002 + random() * 0.005, tail: 0.14 + random() * 0.1,
    };
  });
  const blast = Array.from({ length: 120 }, (): Streak => {
    const angle = random() * Math.PI * 2;
    const far = 0.8 + random() * 2;
    const flight = 0.55 + random() * 0.8;
    return {
      from: [0, 0], to: [Math.cos(angle) * far * 1.3, Math.sin(angle) * far], bow: 0.06 + random() * 0.16, arrive: T.burst + random() * 0.08 + flight, flight, pace: 2,
      color: tint(random() * 0.7), light: 0.35 + random() * 0.65, width: 0.002 + random() * 0.006, tail: 0.12 + random() * 0.1,
    };
  });
  const inward = createStreaks(kit, spread);
  const outward = createStreaks(kit, blast);

  let width = 1;
  let height = 1;
  return {
    resize(w, h) {
      width = w;
      height = h;
    },
    render(t) {
      const aspect = width / height;
      const origin: [number, number] = [0, INHALE_CENTER_Y];
      const before = t < T.burst;
      // It swells as the page arrives, then goes almost out: the held breath.
      const swell = smooth(span(t, T.pull + 0.25, T.gone));
      const hush = smooth(span(t, T.gone, T.gone + 0.2));
      const first = span(t, T.burst, T.burst + 1.05);
      const later = span(t, T.burst + 0.12, T.burst + 1.4);
      kit.screen(width, height);
      kit.blend("add");
      const solid = input.lightPage ? 1 : 0;
      if (solid) kit.blend("over");
      kit.cover(air, {
        uAspect: aspect, uT: t, uNoise: kit.noise, uCenter: origin, uAccent: accent, uHot: input.lightPage ? accent : [1, 1, 1], uLight: solid,
        uPoint: before ? swell * mix(1, 0.72 + 0.1 * Math.sin(t * 38), hush) : 1.6 * pulse(t, T.burst, 0.5), uPulse: before ? swell * (1 - hush) : easeOut(span(t, T.burst, T.burst + 0.25)) * 4,
        uRings: [easeOut(first, 2) * 2.5, first > 0 && first < 1 ? Math.pow(1 - first, 1.4) : 0, easeOut(later, 2.4) * 1.9, later > 0 && later < 1 ? Math.pow(1 - later, 2) : 0],
      });
      if (before) inward.draw({ aspect, t, origin, solid, alpha: 1 - easeIn(hush) });
      else outward.draw({ aspect, t, origin, solid });
      kit.blend("off");
    },
  };
}
