import { constellationLines, type SkyStar } from "@/lib/celebration/sky";
import { COVER_VERTEX, type Kit, type Uniforms } from "./kit";

/** The night sky shared by Starfall and The Gate: the air, the scholar's own stars, and light that flies along a curve. */

const NIGHT = `
uniform float uT, uGlow, uZoom, uAir; uniform vec2 uCenter; uniform vec3 uAccent, uBeside; uniform sampler2D uNoise;
in vec2 vUv; in vec2 vP; out vec4 color;
float field(vec2 p, float scale, float rare) {
  vec2 g = p * scale, i = floor(g), f = fract(g) - .5;
  vec4 h = texture(uNoise, (i + .5) / 512.); float b = textureLod(uNoise, (i.yx + 91.5) / 512., 0.).a;
  vec2 o = (vec2(textureLod(uNoise, (i + 33.5) / 512., 0.).a, textureLod(uNoise, (i + 57.5) / 512., 0.).a) - .5) * .7;
  float twinkle = .65 + .35 * sin(uT * (1. + 3. * b) + b * 40.);
  return step(rare, textureLod(uNoise, (i + .5) / 512., 0.).a) * b * b * exp(-dot(f - o, f - o) * 190.) * twinkle;
}
void main() {
  vec2 p = (vP - uCenter) / uZoom; float r = length(p);
  vec3 c = mix(vec3(.0035, .0035, .011), vec3(.011, .010, .027), smoothstep(.9, -1.1, vP.y));
  vec2 q = p * .15 + vec2(.31, .12);
  float warp = texture(uNoise, q * .8 + vec2(uT * .0016, 0.)).r;
  float a = texture(uNoise, q + warp * .24 + vec2(0., uT * .0022)).r;
  float b = texture(uNoise, q * 2.1 - warp * .3).b;
  float air = smoothstep(.44, .86, a * .74 + b * .34);
  c += mix(uBeside, uAccent, smoothstep(.35, .7, a)) * air * air * .26 * uAir;
  c += uAccent * .012 * uAir;
  c += vec3(.8, .86, 1.) * (field(p, 13., .72) * .9 + field(p * 1.31 + 4.7, 24., .7) * .55) * uAir;
  c += uAccent * uGlow * (exp(-r * r * 9.) * .5 + exp(-r * 2.6) * .14);
  color = vec4(c, 1.);
}`;

/** uFall pulls every star along a spiral into uInto; 1 is gone. */
const SKY_VERTEX = `
layout(location=0) in vec4 aStar; layout(location=1) in vec2 aOrder;
uniform float uAspect, uT, uScale, uFall, uNewest; uniform vec2 uInto;
out float vLight; out float vSpike;
void main() {
  vec2 p = aStar.xy * vec2(uAspect, 1.);
  float late = fract(aStar.w * 7.31) * .35;
  float f = pow(clamp((uFall - late) / (1. - late), 0., 1.), 2.4);
  vec2 d = p - uInto; float turn = f * (1.4 + aStar.w);
  p = uInto + mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * d * (1. - f);
  float newest = step(uNewest - .5, aOrder.x) ;
  vLight = (.8 + .25 * sin(uT * (1.2 + aStar.w * 2.) + aStar.w * 50.)) * aStar.z * (1. + f * 2.) * smoothstep(1., .985, uFall) * aOrder.y;
  vSpike = smoothstep(.9, 1.3, aStar.z);
  gl_Position = vec4(p / vec2(uAspect, 1.), 0., 1.);
  gl_PointSize = uScale * (9. + 15. * aStar.z) * mix(1., .6, f);
}`;

export const STAR_POINT = `
float star(vec2 p, float spike) {
  float r2 = dot(p, p);
  float core = exp(-r2 * 90.) * 2.4 + exp(-r2 * 16.) * .22;
  float arms = (exp(-abs(p.y) * 60.) * exp(-abs(p.x) * 6.) + exp(-abs(p.x) * 60.) * exp(-abs(p.y) * 6.)) * .55 * spike;
  return (core + arms) * smoothstep(1., .7, sqrt(r2));
}`;

const SKY_FRAGMENT = `
uniform vec3 uAccent; uniform float uAlpha;
in float vLight; in float vSpike; out vec4 color;
${STAR_POINT}
void main() {
  float s = star(gl_PointCoord * 2. - 1., vSpike) * vLight * uAlpha;
  color = vec4(mix(vec3(1.), uAccent, .35) * s, 0.);
}`;

const LINE_VERTEX = `
layout(location=0) in vec2 aAt;
uniform float uAspect;
void main() { gl_Position = vec4(aAt, 0., 1.); }`;
const LINE_FRAGMENT = `
uniform vec3 uAccent; uniform float uAlpha; out vec4 color;
void main() { color = vec4(uAccent * uAlpha, 0.); }`;

/**
 * A light in flight from aPath.xy to aPath.zw, bowed sideways by aShape.x, arriving at aShape.y after aShape.z seconds.
 * aShape.w picks the pace: 0 falls faster and faster, 1 eases both ways, 2 bursts out and slows.
 */
const STREAK_VERTEX = `
layout(location=0) in vec4 aPath; layout(location=1) in vec4 aShape; layout(location=2) in vec4 aColor; layout(location=3) in vec2 aBody;
uniform float uAspect, uT, uWidth; uniform vec2 uOrigin;
out vec2 vAt; out vec3 vColor; out float vOn;
float pace(float s) { s = clamp(s, 0., 1.); return aShape.w < .5 ? s * s * s : aShape.w < 1.5 ? s * s * (3. - 2. * s) : 1. - pow(1. - s, 3.); }
vec2 along(float s) {
  float e = pace(s); vec2 d = aPath.zw - aPath.xy;
  return uOrigin + mix(aPath.xy, aPath.zw, e) + vec2(-d.y, d.x) * aShape.x * sin(e * 3.14159);
}
void main() {
  float u = float(gl_VertexID >> 1) / 12., side = float(gl_VertexID & 1) * 2. - 1.;
  float s = (uT - (aShape.y - aShape.z)) / aShape.z;
  float at = s - u * aBody.y;
  vec2 p = along(at), n = along(at + .012) - along(at - .012);
  n = length(n) > 1e-6 ? normalize(vec2(-n.y, n.x)) : vec2(0.);
  float w = aBody.x * uWidth * (1. - u * .75);
  gl_Position = vec4((p + n * side * w) / vec2(uAspect, 1.), 0., 1.);
  vAt = vec2(u, side); vColor = aColor.rgb * aColor.a;
  vOn = step(0., s) * smoothstep(1. + aBody.y, 1., s) * step(0., at + aBody.y);
}`;
const STREAK_FRAGMENT = `
uniform float uAlpha, uSolid;
in vec2 vAt; in vec3 vColor; in float vOn; out vec4 color;
void main() {
  // The nose is round: the light narrows to a point over the first part of the tail.
  float y = vAt.y / max(sqrt(clamp(vAt.x / .09, 0., 1.)), .04);
  float l = (exp(-y * y * 9.) + exp(-y * y * 90.) * 1.6) * pow(max(1. - vAt.x, 0.), 1.7) * smoothstep(0., .03, vAt.x + .02) * vOn * uAlpha;
  vec3 c = vColor * l;
  // Over the live page a color without alpha is dropped, so light always carries its own.
  color = vec4(c, max(min(l, 1.) * uSolid, min(1., max(c.r, max(c.g, c.b)))));
}`;

export interface Streak {
  from: readonly [number, number];
  to: readonly [number, number];
  bow: number;
  arrive: number;
  flight: number;
  pace: 0 | 1 | 2;
  color: readonly [number, number, number];
  light: number;
  width: number;
  /** Tail length as a share of the flight. */
  tail: number;
}

export interface Streaks { draw(values: { aspect: number; t: number; origin: readonly [number, number]; alpha?: number; solid?: number; width?: number }): void }

export function createStreaks(kit: Kit, streaks: readonly Streak[]): Streaks {
  const program = kit.program(STREAK_VERTEX, STREAK_FRAGMENT);
  const data = new Float32Array(streaks.flatMap((s) => [...s.from, ...s.to, s.bow, s.arrive, s.flight, s.pace, ...s.color, s.light, s.width, s.tail]));
  const strips = kit.geometry({ data, sizes: [4, 4, 4, 2], perInstance: true });
  return {
    draw({ aspect, t, origin, alpha = 1, solid = 0, width = 1 }) {
      if (streaks.length === 0 || alpha <= 0) return;
      program.set({ uAspect: aspect, uT: t, uWidth: width, uOrigin: origin, uAlpha: alpha, uSolid: solid });
      strips.draw(kit.gl.TRIANGLE_STRIP, 26, streaks.length);
    },
  };
}

export interface NightSky {
  air(values: Uniforms): void;
  stars(values: { aspect: number; t: number; scale: number; fall?: number; into?: readonly [number, number]; alpha?: number; lines?: number }): void;
}

/** `shown` is how many of the stars are already hung; a level-up hangs the rest itself. */
export function createNightSky(kit: Kit, all: readonly SkyStar[], shown: number, accent: readonly number[], second: readonly number[]): NightSky {
  const { gl } = kit;
  const stars = all.slice(0, shown);
  const night = kit.program(COVER_VERTEX, NIGHT);
  const points = kit.program(SKY_VERTEX, SKY_FRAGMENT);
  const lines = kit.program(LINE_VERTEX, LINE_FRAGMENT);
  const dots = kit.geometry({ data: new Float32Array(stars.flatMap((star, index) => [star.x, star.y, star.size, (index * 0.618) % 1, index, 1])), sizes: [4, 2] });
  const joins = constellationLines(stars);
  const threads = kit.geometry({ data: new Float32Array(joins.flatMap(([a, b]) => [stars[a].x, stars[a].y, stars[b].x, stars[b].y])), sizes: [2] });
  return {
    air: (values) => kit.cover(night, { uNoise: kit.noise, uAccent: accent, uBeside: second, uCenter: [0, 0], uZoom: 1, uGlow: 0, uAir: 1, ...values }),
    stars({ aspect, t, scale, fall = 0, into = [0, 0], alpha = 1, lines: thread = 1 }) {
      if (stars.length === 0 || alpha <= 0) return;
      kit.blend("add");
      if (joins.length > 0 && thread > 0) {
        lines.set({ uAspect: aspect, uAccent: accent, uAlpha: 0.11 * thread * alpha });
        threads.draw(gl.LINES, joins.length * 2);
      }
      points.set({ uAspect: aspect, uT: t, uScale: scale, uFall: fall, uInto: into, uAccent: accent, uAlpha: alpha, uNewest: stars.length });
      dots.draw(gl.POINTS, stars.length);
    },
  };
}
