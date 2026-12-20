import { STARFALL as T } from "@/lib/celebration/timing";
import { easeIn, easeInOut, easeOut, mix, pulse, seeded, shake, smooth, span } from "@/lib/celebration/motion";
import { linear } from "@/lib/celebration/rank-skies";
import { createGlyph, createLetters, glyphHeight } from "./glyph";
import { float, type Kit } from "./kit";
import { createLens } from "./lens";
import { beside, glowOf, type Scene, type SceneInput } from "./scene";
import { STAR_POINT, createNightSky, createStreaks, type Streak, type Streaks } from "./stars";

/**
 * Level up, Starfall. The old number comes apart into dust, study sessions fall out of the sky into one point, and the point bursts
 * into the new number. Then one new star leaves the number and takes its place in the scholar's sky.
 */

const CENTER: readonly [number, number] = [0, 0.2];
const DUST = 2600;
const HEROES = 44;

const DUST_VERTEX = `
layout(location=0) in vec4 aPlaces; layout(location=1) in vec4 aSeed;
uniform float uAspect, uT, uScale, uOld, uNew; uniform vec2 uCenter;
out float vLight; out float vTint; out float vSpike;
mat2 turn(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
void main() {
  float hero = step(.5, aSeed.w), t = uT;
  float loose = smoothstep(${float(T.loosen)} + aSeed.x * .25, ${float(T.gather)} + .35, t);
  float g = clamp((t - ${float(T.gather)} - aSeed.x * .3) / (${float(T.impact)} - .05 - ${float(T.gather)} - aSeed.x * .3), 0., 1.); g = g * g * g;
  vec2 from = aPlaces.xy * uOld;
  vec2 out1 = normalize(from + (aSeed.yz - .5) * .25 + 1e-4);
  vec2 p = from + out1 * loose * (.12 + .5 * aSeed.y) + vec2(sin(t * 1.7 + aSeed.x * 40.), cos(t * 1.3 + aSeed.y * 40.)) * .012 * (1. + loose * 2.);
  p = turn(loose * (.5 + .5 * aSeed.z) + g * (3. + 2. * aSeed.y)) * p * (1. - g);
  vLight = (.55 + .45 * aSeed.z) * mix(.75, .95, loose) * (1. + g * 2.5) * smoothstep(.05, .5, t) * (1. - hero);
  if (t >= ${float(T.impact)}) {
    float spark = step(.76, aSeed.x) * (1. - hero);
    float e = clamp((t - ${float(T.impact)}) / (.42 + .42 * aSeed.y), 0., 1.);
    float o = e - 1., back = 1. + 2.5 * o * o * o + 1.5 * o * o;
    vec2 way = vec2(cos(aSeed.z * 6.2832), sin(aSeed.z * 6.2832));
    vec2 home = aPlaces.zw * uNew * back + way * sin(e * 3.14159) * (.1 + .3 * aSeed.x) * (1. - hero * .6);
    home += vec2(sin(t * 1.1 + aSeed.x * 50.), cos(t * .9 + aSeed.y * 50.)) * .0035;
    float far = 1. - pow(1. - clamp((t - ${float(T.impact)}) / 1.9, 0., 1.), 3.5);
    p = mix(home, way * far * (.5 + 1.7 * aSeed.y) - vec2(0., far * far * .12), spark);
    float rest = mix(.5, .85, hero) * (.75 + .25 * sin(t * (1. + 2.5 * aSeed.y) + aSeed.z * 40.));
    vLight = mix(mix(3.2, rest, smoothstep(0., .9, t - ${float(T.impact)})), (1. - far) * 2.6, spark) * (.55 + .45 * aSeed.z);
  }
  p += uCenter;
  vTint = aSeed.y; vSpike = hero;
  gl_Position = vec4(p / vec2(uAspect, 1.), 0., 1.);
  gl_PointSize = uScale * mix(4. + 6.5 * aSeed.z * aSeed.z, 22. + 22. * aSeed.y, hero);
}`;
const DUST_FRAGMENT = `
uniform vec3 uAccent, uBeside; uniform float uAlpha;
in float vLight; in float vTint; in float vSpike; out vec4 color;
${STAR_POINT}
void main() {
  vec3 tint = mix(mix(vec3(1.), uAccent, .75), uBeside + .15, smoothstep(.7, 1., vTint));
  color = vec4(tint * star(gl_PointCoord * 2. - 1., vSpike) * vLight * uAlpha, 0.);
}`;

export function createStarfall(kit: Kit, input: SceneInput): Scene {
  const { gl } = kit;
  const accent = glowOf(input.accent);
  const second = glowOf(beside(input.accent));
  const lens = createLens(kit);
  const before = createGlyph(kit, String(input.previousLevel), input.voice);
  const after = createGlyph(kit, String(input.level), input.voice);
  const letters = createLetters(kit);
  const gained = Math.max(1, Math.min(input.stars.length, input.level - input.previousLevel));
  const sky = createNightSky(kit, input.stars, input.stars.length - gained, accent, second);

  const random = seeded(input.level * 977 + 13);
  const total = DUST + HEROES;
  const from = before.scatter(total, 11);
  const to = after.scatter(total, 23);
  const dustData = new Float32Array(total * 8);
  for (let i = 0; i < total; i += 1) {
    dustData.set([from[i * 2], from[i * 2 + 1], to[i * 2], to[i * 2 + 1], random(), random(), random(), i < DUST ? 0 : 1], i * 8);
  }
  const dust = kit.geometry({ data: dustData, sizes: [4, 4] });
  const dustProgram = kit.program(DUST_VERTEX, DUST_FRAGMENT);

  /** Sessions may arrive from the network while the sequence starts, so the falling stars are built on the last frame before they show. */
  let falling: Streaks | null = null;
  const buildFalling = (): Streaks => {
    const study = input.study();
    const count = study.length > 0 ? Math.max(14, study.length) : 22;
    const streaks: Streak[] = Array.from({ length: count }, (_, i) => {
      const star = study.length > 0 ? study[i % study.length] : { weight: 0.4 + random() * 0.5, color: null };
      const tint = star.color ? glowOf(linear(star.color)) : random() < 0.7 ? accent : second;
      // They fall: most come from above, a few from the sides.
      const angle = Math.PI * (0.5 + (random() - 0.5) * 1.25);
      const far = 1.9 + random() * 0.9;
      const order = i / Math.max(1, count - 1);
      return {
        from: [Math.cos(angle) * far * 1.25, Math.sin(angle) * far], to: [0, 0], bow: (random() - 0.5) * 0.5,
        arrive: mix(T.gather + 0.05, T.impact - 0.02, Math.pow(order, 0.7)), flight: 0.72 + random() * 0.3, pace: 0,
        color: [mix(1, tint[0], 0.7), mix(1, tint[1], 0.7), mix(1, tint[2], 0.7)], light: 1.1 + star.weight * 2.2, width: 0.008 + star.weight * 0.015, tail: 0.15,
      };
    });
    return createStreaks(kit, streaks);
  };

  let width = 1;
  let height = 1;
  let hanging: { streaks: Streaks; aspect: number; spots: [number, number][] } | null = null;
  const buildHanging = (aspect: number) => {
    const spots = input.stars.slice(-gained).map((star): [number, number] => [star.x * aspect, star.y]);
    const streaks = createStreaks(kit, spots.map(([x, y], i) => ({
      from: [CENTER[0], CENTER[1] + 0.12], to: [x, y], bow: x > 0 ? 0.24 : -0.24, arrive: T.hung - (i % 5) * 0.06, flight: T.hung - T.hang, pace: 1,
      color: [1, 1, 1], light: 2.4, width: 0.011, tail: 0.28,
    })));
    return { streaks, aspect, spots };
  };
  const flareProgram = kit.program(`
uniform float uAspect, uScale; uniform vec3 uSpot;
void main() { gl_Position = vec4(uSpot.xy / vec2(uAspect, 1.), 0., 1.); gl_PointSize = uScale * uSpot.z; }`, `
uniform vec3 uAccent; uniform float uAlpha; out vec4 color;
${STAR_POINT}
void main() { color = vec4(mix(vec3(1.), uAccent, .3) * star(gl_PointCoord * 2. - 1., 1.) * uAlpha, 0.); }`);
  const single = kit.geometry();

  return {
    resize(w, h) {
      width = w;
      height = h;
      lens.resize(w, h);
    },
    render(t) {
      const aspect = width / height;
      const scale = height / 900;
      const tall = glyphHeight(after, aspect, 0.66);
      const oldTall = glyphHeight(before, aspect, 0.66);
      const jolt = [shake(t, T.impact, 0.55, 1) * 0.022, shake(t, T.impact, 0.55, 2) * 0.022];
      const center: [number, number] = [CENTER[0] + jolt[0], CENTER[1] + jolt[1]];
      const gather = t < T.impact ? easeIn(span(t, T.gather, T.impact), 2.4) : 0;
      const hit = pulse(t, T.impact, 1.1);
      // Everything holds its breath just before it lands.
      const hush = smooth(span(t, T.impact - 0.1, T.impact - 0.02)) * (t < T.impact ? 1 : 0);
      const zoom = 1 + 0.05 * easeInOut(span(t, 0, T.impact)) + 0.12 * gather - (t > T.impact ? 0.17 * easeOut(span(t, T.impact, T.impact + 0.8)) : 0) + 0.01 * Math.max(0, t - T.impact);

      falling ??= t > T.gather - 0.65 || t > 0.5 ? buildFalling() : null;
      if (!hanging || Math.abs(hanging.aspect - aspect) > 0.01) hanging = buildHanging(aspect);

      lens.scene.begin();
      kit.blend("off");
      sky.air({ uAspect: aspect, uT: t, uCenter: center, uZoom: zoom, uGlow: 0.1 + gather * 1.3 * (1 - hush * 0.8) + hit * 1.5 + 0.12 * span(t, T.impact, T.number), uAir: 1 - hush * 0.55 });
      sky.stars({ aspect, t, scale, alpha: smooth(span(t, 0.15, 0.9)) * (1 - hush * 0.6) });

      kit.blend("add");
      falling?.draw({ aspect, t, origin: center, alpha: 1 });
      dustProgram.set({ uAspect: aspect, uT: t, uScale: scale, uOld: oldTall, uNew: tall, uCenter: center, uAccent: accent, uBeside: second, uAlpha: 1 });
      dust.draw(gl.POINTS, total);

      const solid = smooth(span(t, T.impact + 0.2, T.number + 0.25));
      if (solid > 0) {
        letters(after, {
          aspect, x: center[0], y: center[1], height: tall, alpha: solid, light: [0.35, 0.9], rimWidth: 2.6,
          fill: [0.92, 0.92, 1], low: [accent[0] * 0.55, accent[1] * 0.55, accent[2] * 0.55], rim: [accent[0] * 0.5 + 0.5, accent[1] * 0.5 + 0.5, accent[2] * 0.5 + 0.5],
          glow: 0.16 + 0.5 * hit, sweep: mix(-1.5, 1.6, easeInOut(span(t, T.number, T.number + 1))),
        });
        kit.blend("add");
      }

      hanging.streaks.draw({ aspect, t, origin: [0, 0] });
      for (const [x, y] of hanging.spots.slice(-6)) {
        const on = span(t, T.hung - 0.05, T.hung);
        if (on <= 0) continue;
        flareProgram.set({ uAspect: aspect, uScale: scale, uSpot: [x, y, 46 + 120 * pulse(t, T.hung, 0.9)], uAccent: accent, uAlpha: on * (0.9 + 2 * pulse(t, T.hung, 0.9)) });
        single.draw(gl.POINTS, 1);
      }
      kit.blend("off");

      const ring = span(t, T.impact, T.impact + 1.1);
      lens.develop({
        aspect, time: t, bloom: 0.85 + hit * 0.8,
        shafts: { x: center[0] / aspect / 2 + 0.5, y: center[1] / 2 + 0.5, strength: 1.2 * gather + 3 * hit, threshold: 1.1, color: accent },
        wave: { x: center[0], y: center[1], radius: easeOut(ring, 2) * 2.5, strength: ring > 0 && ring < 1 ? (1 - ring) * 1.6 : 0 },
        flash: 0.85 * pulse(t, T.impact, 0.3), flashColor: [mix(1, accent[0], 0.35), mix(1, accent[1], 0.35), mix(1, accent[2], 0.35)],
        streak: { y: center[1], strength: 1.7 * pulse(t, T.impact, 0.75), color: accent },
        floor: 0.25 * span(t, T.number, T.number + 0.5),
      });
    },
  };
}
