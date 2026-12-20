import { GATE as T } from "@/lib/celebration/timing";
import { clamp01, easeIn, easeInOut, easeOut, mix, pulse, smooth, span } from "@/lib/celebration/motion";
import { linear, rankSky } from "@/lib/celebration/rank-skies";
import { buildGate } from "./gate-mesh";
import { createGlyph, createLetters, glyphHeight } from "./glyph";
import { lookFrom } from "./camera";
import { COVER_VERTEX, type Kit } from "./kit";
import { createLens } from "./lens";
import { beside, glowOf, type Scene, type SceneInput } from "./scene";
import { STAR_POINT, createNightSky } from "./stars";

/**
 * Rank up, The Gate. Every star the scholar has earned falls into one point. The point drops, and lights a path to a closed gate.
 * Lanterns catch, one pair per rung of the ladder, the doors give way, and the camera is pulled through the light into the new rank.
 */

const PROJECT = `
uniform mat4 uView;
vec4 project(vec3 p) { return uView * vec4(p, 1.); }`;

const MESH_VERTEX = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec3 aColor; layout(location=3) in vec3 aExtra;
uniform float uDoor, uHinge;
out vec3 vPos, vNormal, vColor; out vec2 vExtra;
${PROJECT}
void main() {
  vec3 p = aPos, n = aNormal;
  if (aExtra.z != 0.) {
    float a = uDoor * -aExtra.z; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
    vec2 hinge = vec2(aExtra.z * uHinge, .2);
    p.xz = hinge + r * (p.xz - hinge); n.xz = r * n.xz;
  }
  vPos = p; vNormal = n; vColor = aColor; vExtra = aExtra.xy;
  gl_Position = project(p);
}`;

/** Air is shared by the blocks, the ground and the sky, so they meet without a seam. */
const AIR = `
uniform vec3 uEye, uLight, uDusk; uniform vec4 uPortal; uniform float uOpen; uniform sampler2D uNoise; uniform float uT;
vec3 air(vec3 ray) {
  float up = ray.y;
  vec3 c = mix(uDusk * 1.5 + .006, uDusk * .16, smoothstep(-.02, .5, up));
  vec3 toward = normalize(vec3(0., uPortal.x + uPortal.y * .5, 0.) - uEye);
  float near = max(dot(ray, toward), 0.);
  c += uDusk * 1.7 * pow(near, 10.);
  c += uLight * uOpen * (pow(near, 60.) * .16 + pow(near, 9.) * .028);
  return c;
}`;

const MESH_FRAGMENT = `
uniform float uLanterns[8]; uniform vec4 uRow; uniform float uGroundOnly;
in vec3 vPos, vNormal, vColor; in vec2 vExtra; out vec4 color;
${AIR}
void main() {
  vec3 n = normalize(vNormal), base = vColor;
  base *= .75 + .5 * texture(uNoise, (abs(n.y) > .5 ? vPos.xz : vPos.xy + vPos.zz) * .11).b;
  vec3 c = base * (uDusk * 5. + .012) * (.55 + .45 * n.y);
  for (int i = 0; i < 8; i++) {
    if (uLanterns[i] <= 0.) continue;
    for (int s = -1; s <= 1; s += 2) {
      vec3 l = vec3(float(s) * uRow.x, uRow.y, uRow.z - float(i) * uRow.w) - vPos; float d2 = dot(l, l);
      c += base * vec3(1., .56, .24) * uLanterns[i] * (max(dot(n, l) / sqrt(d2 + .02), 0.) * .85 + .15) * 5. / (1. + d2 * .9);
    }
  }
  for (int i = 0; i < 3; i++) {
    vec3 l = vec3(0., uPortal.x + uPortal.y * (.2 + .3 * float(i)), -.15) - vPos; float d2 = dot(l, l);
    c += base * uLight * uOpen * max(dot(n, l) / sqrt(d2 + .02), 0.) * uPortal.y * uPortal.y * .34 / (1. + d2 * .16);
  }
  if (vExtra.y >= 0.) c = vec3(1., .6, .26) * (.03 + uLanterns[int(vExtra.y)] * 3.2);
  else if (vExtra.x > 0.) c += vColor * vExtra.x * (.5 + uOpen);
  vec3 away = vPos - uEye; float far = length(away);
  float mist = 1. - exp(-far * far * .00042 - max(0., 1.4 - vPos.y) * far * .0042);
  color = vec4(mix(c, air(away / far), clamp(mist, 0., .96)), 1.);
}`;

const GROUND_VERTEX = `
out vec3 vPos, vNormal, vColor; out vec2 vExtra;
${PROJECT}
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vPos = vec3(q.x * 70., 0., q.y * 60. - 8.); vNormal = vec3(0., 1., 0.); vColor = vec3(.016, .019, .034); vExtra = vec2(0., -1.);
  gl_Position = project(vPos);
}`;

const HEAVEN_FRAGMENT = `
uniform vec3 uRight, uUp, uForward; uniform vec2 uLens;
in vec2 vUv; out vec4 color;
${AIR}
void main() {
  vec2 q = (vUv * 2. - 1.) * uLens;
  vec3 ray = normalize(uForward + uRight * q.x + uUp * q.y);
  vec3 c = air(ray);
  vec2 cell = ray.xy / max(ray.z * -1., .2) * 60.; vec2 id = floor(cell); vec2 f = fract(cell) - .5;
  float h = textureLod(uNoise, (id + .5) / 512., 0.).a;
  c += step(.93, h) * exp(-dot(f, f) * 60.) * (.5 + .5 * sin(uT * (1. + h * 3.) + h * 90.)) * smoothstep(.05, .5, ray.y) * .8;
  float ridge = texture(uNoise, vec2(ray.x * .35 + .2, .37)).r * .16 + texture(uNoise, vec2(ray.x * 1.6, .81)).b * .03 - .02;
  c = mix(c, air(vec3(ray.x, 0., ray.z)) * .55, smoothstep(.004, -.004, ray.y - ridge));
  color = vec4(c, 1.);
}`;

const PORTAL_VERTEX = `
uniform vec4 uPortal; uniform float uWide; out vec2 vUv;
${PROJECT}
void main() {
  vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = project(vec3((vUv.x - .5) * uWide, uPortal.x + vUv.y * uPortal.y, -.2));
}`;
const PORTAL_FRAGMENT = `
uniform vec3 uLight; uniform float uOpen, uT; uniform sampler2D uNoise; in vec2 vUv; out vec4 color;
void main() {
  float swirl = texture(uNoise, vUv * vec2(.5, .9) + vec2(0., -uT * .11)).r;
  color = vec4(uLight * uOpen * (2.6 + 3.4 * swirl) * (.8 + .4 * vUv.y), 1.);
}`;

/** Low mist that drifts across the path in front of everything. */
const MIST_FRAGMENT = `
uniform sampler2D uNoise; uniform float uT, uLow, uDensity; uniform vec3 uTint, uLight; uniform vec3 uGlowAt;
in vec2 vUv; in vec2 vP; out vec4 color;
void main() {
  float n = texture(uNoise, vec2(vP.x * .16 + uT * .012, vP.y * .34 - uT * .006)).r * .6 + texture(uNoise, vec2(vP.x * .31 - uT * .02, vP.y * .7)).r * .5;
  float a = smoothstep(.42, .95, n) * smoothstep(uLow + .55, uLow - .55, vP.y) * uDensity;
  vec3 c = uTint + uLight * uGlowAt.z * exp(-length((vP - uGlowAt.xy) * vec2(.9, 1.4)) * 1.7);
  color = vec4(c * a, a * .9);
}`;

const HALO_VERTEX = `
uniform float uLanterns[8]; uniform vec4 uRow; uniform float uPixels; out float vOn;
${PROJECT}
void main() {
  int pair = gl_VertexID >> 1; float side = float(gl_VertexID & 1) * 2. - 1.;
  vOn = uLanterns[pair];
  gl_Position = project(vec3(side * uRow.x, uRow.y, uRow.z - float(pair) * uRow.w));
  gl_PointSize = clamp(uPixels * 4.6 / max(gl_Position.w, .4), 1., 900.) * (.7 + .3 * vOn);
}`;
const HALO_FRAGMENT = `
in float vOn; out vec4 color;
void main() { float r = length(gl_PointCoord * 2. - 1.); float h = exp(-r * 4.6) * smoothstep(1., .4, r); color = vec4(vec3(1., .5, .2) * h * vOn * .34, 0.); }`;

/** Sparks blown out of the doorway toward the camera, and a few idle ones that were already there. */
const MOTE_VERTEX = `
uniform float uT, uWind, uPixels, uWide; uniform vec4 uPortal; uniform sampler2D uNoise; out float vOn; out float vWarm;
${PROJECT}
void main() {
  vec4 h = vec4(texelFetch(uNoise, ivec2(gl_VertexID % 512, 3), 0).a, texelFetch(uNoise, ivec2(gl_VertexID % 512, 71), 0).a, texelFetch(uNoise, ivec2(gl_VertexID % 512, 139), 0).a, texelFetch(uNoise, ivec2(gl_VertexID % 512, 211), 0).a);
  float idle = step(.84, h.w);
  float life = fract(uT * mix(.34 + .3 * h.z, .05, idle) + h.x);
  vec3 out1 = vec3((h.y - .5) * uWide * (1. + life * 5.), uPortal.x + uPortal.y * h.z * .9 + life * 2. + sin(uT * 2. + h.x * 30.) * .25, life * 27.);
  vec3 rest = vec3((h.y - .5) * 15., h.z * 6. + life * 2., h.x * 26.);
  vec3 p = mix(out1, rest, idle);
  vOn = mix(uWind * smoothstep(0., .08, life) * smoothstep(1., .6, life), .5 * smoothstep(0., .3, life) * smoothstep(1., .7, life), idle);
  vWarm = idle;
  gl_Position = project(p);
  gl_PointSize = clamp(uPixels * (.05 + .07 * h.y) / max(gl_Position.w, .3), 1., 60.);
}`;
const MOTE_FRAGMENT = `
uniform vec3 uLight; in float vOn; in float vWarm; out vec4 color;
void main() { float r = length(gl_PointCoord * 2. - 1.); color = vec4(mix(uLight, vec3(1., .6, .3), vWarm) * exp(-r * r * 4.) * vOn * 1.8, 0.); }`;

/** The far side: slow rays of the rank's own light, and rings that count its rung. */
const BEYOND_FRAGMENT = `
uniform sampler2D uNoise; uniform float uT, uTier, uRing, uGap; uniform vec2 uCenter; uniform vec3 uTop, uMiddle, uHorizon, uLight;
in vec2 vUv; in vec2 vP; out vec4 color;
void main() {
  vec2 p = vP - uCenter; float r = length(p), a = atan(p.y, p.x);
  float rays = texture(uNoise, vec2(a * .31831 * .5 + uT * .004, r * .05 - uT * .012)).r * .62 + texture(uNoise, vec2(a * .31831 * 1.5 - uT * .007, .3 + r * .03)).r * .38;
  rays = smoothstep(.36, .74, rays);
  float cloud = texture(uNoise, p * .2 + vec2(uT * .003, 0.)).r;
  vec3 c = mix(uMiddle * .34, uTop * .22, smoothstep(.15, 1.5, r + (cloud - .5) * .9));
  c += uHorizon * .6 * exp(-r * 2.1) * (.45 + .9 * rays);
  c += uMiddle * .3 * rays * exp(-r * .95);
  // A long name is thinner than a letter, so it needs a darker sky behind it.
  c = uGap > 0. ? c * .42 : c + uLight * exp(-r * r * 9.) * .34;
  // Eight marks on the ring, lit up to the rank that was reached.
  float spin = -1.5708; float ring = .64;
  float one = (r - ring) * 320., two = (r - ring * 1.07) * 420.;
  float line = exp(-one * one) * .55 + exp(-two * two) * .22;
  float sweep = fract((1.5708 - a) / 6.28318); line *= smoothstep(uRing + .002, uRing - .01, sweep);
  // A long rank name crosses the ring, so the ring gives way around it.
  float clear = smoothstep(uGap, uGap + .09, abs(p.y)); line *= clear;
  for (int i = 0; i < 8; i++) {
    float at = 1.5708 - (float(i) + .5) / 8. * 6.28318; vec2 q = p - vec2(cos(at), sin(at)) * ring;
    float lit = step(float(i) + .5, uTier), here = step(abs(float(i) + 1. - uTier), .1), on = smoothstep((float(i) + .5) / 8. - .02, (float(i) + .5) / 8. + .02, uRing);
    float gem = smoothstep(.0035, -.0035, abs(q.x) + abs(q.y) - mix(.012, .021, here));
    c = mix(c, mix(uMiddle * .3, uLight * mix(1.2, 3.6, here), lit), gem * on * smoothstep(uGap, uGap + .02, abs(q.y + sin(at) * ring)));
  }
  c += uLight * line;
  color = vec4(c, 1.);
}`;

export function createGateScene(kit: Kit, input: SceneInput): Scene {
  const { gl } = kit;
  const sky = rankSky(input.tier);
  const [top, middle, horizon, light] = [sky.top, sky.middle, sky.horizon, sky.light].map(linear);
  const accent = glowOf(input.accent);
  const dusk = [0.0085 + middle[0] * 0.04, 0.0095 + middle[1] * 0.04, 0.021 + middle[2] * 0.055];
  const beam = light.map((channel, i) => channel * 0.72 + horizon[i] * 0.5);

  const lens = createLens(kit, { depth: true, samples: true });
  const night = createNightSky(kit, input.stars, input.stars.length, accent, glowOf(beside(input.accent)));
  const letters = createLetters(kit);
  const oldRank = createGlyph(kit, input.previousRank, input.voice);
  const newRank = createGlyph(kit, input.rank, input.voice);

  const plan = buildGate(input.tier);
  const mesh = kit.geometry({ data: plan.vertices, sizes: [3, 3, 3, 3] });
  const bare = kit.geometry();
  const blocks = kit.program(MESH_VERTEX, MESH_FRAGMENT);
  const ground = kit.program(GROUND_VERTEX, MESH_FRAGMENT);
  const heaven = kit.program(COVER_VERTEX, HEAVEN_FRAGMENT);
  const portal = kit.program(PORTAL_VERTEX, PORTAL_FRAGMENT);
  const mist = kit.program(COVER_VERTEX, MIST_FRAGMENT);
  const halos = kit.program(HALO_VERTEX, HALO_FRAGMENT);
  const motes = kit.program(MOTE_VERTEX, MOTE_FRAGMENT);
  const beyond = kit.program(COVER_VERTEX, BEYOND_FRAGMENT);
  const seed = kit.program(`
uniform float uAspect, uPixels; uniform vec2 uSpot;
void main() { gl_Position = vec4(uSpot / vec2(uAspect, 1.), 0., 1.); gl_PointSize = uPixels; }`, `
uniform vec3 uTint; out vec4 color;
${STAR_POINT}
void main() { color = vec4(uTint * star(gl_PointCoord * 2. - 1., 1.), 0.); }`);

  let width = 1;
  let height = 1;
  const middleOf = { x: 0, y: 0.24 };

  /** Act one: the sky falls in. */
  const gather = (t: number, aspect: number) => {
    const scale = height / 900;
    const fall = span(t, T.collapse - 0.35, T.seed - 0.1);
    const drop = easeIn(span(t, T.seed - 0.04, T.reveal), 2.6);
    const spot: [number, number] = [0, mix(middleOf.y, -0.5, drop)];
    lens.scene.begin();
    gl.disable(gl.DEPTH_TEST);
    kit.blend("off");
    const dim = smooth(span(t, T.collapse, T.seed));
    night.air({ uAspect: aspect, uT: t, uCenter: [0, middleOf.y], uZoom: 1 + 0.22 * easeIn(span(t, 0.2, T.seed), 2), uGlow: 0.12 + 1.1 * easeIn(fall, 3), uAir: 1 - 0.85 * dim });
    night.stars({ aspect, t, scale: scale * 1.25, fall, into: [0, middleOf.y], alpha: smooth(span(t, 0.1, 0.7)) * 1.3, lines: 1 - span(t, T.collapse - 0.35, T.collapse) });
    const eat = span(t, T.collapse - 0.3, T.seed - 0.25);
    if (eat < 1) {
      const tall = glyphHeight(oldRank, aspect, 0.62) * mix(1, 0.72, easeIn(eat, 2));
      letters(oldRank, { aspect, x: 0, y: middleOf.y, height: tall, fill: [0.34, 0.34, 0.4], low: [0.1, 0.1, 0.14], rim: accent, light: [0.2, 0.95], alpha: smooth(span(t, 0.15, 0.65)), eat: eat > 0 ? mix(0.2, 1.05, eat) : 0 });
    }
    const point = smooth(span(t, T.collapse, T.seed));
    if (point > 0) {
      kit.blend("add");
      const tremble = 1 + 0.12 * Math.sin(t * 47) * span(t, T.seed - 0.3, T.seed);
      seed.set({ uAspect: aspect, uPixels: scale * 260 * point * tremble, uSpot: spot, uTint: [mix(1, beam[0], 0.5) * 2.4 * point, mix(1, beam[1], 0.5) * 2.4 * point, mix(1, beam[2], 0.5) * 2.4 * point] });
      bare.draw(gl.POINTS, 1);
    }
    kit.blend("off");
    lens.develop({
      aspect, time: t, bloom: 0.9 + point,
      shafts: { x: 0.5, y: spot[1] / 2 + 0.5, strength: 1.6 * easeIn(fall, 2), threshold: 1.2, color: accent },
      flash: easeIn(span(t, T.reveal - 0.07, T.reveal), 2) * 0.8, flashColor: beam,
    });
  };

  /** Act two: the path, the lanterns and the doors. */
  const approach = (t: number, aspect: number) => {
    const { opening, lantern } = plan;
    const lanterns = Array.from({ length: 8 }, (_, pair) => {
      if (pair >= plan.pairs) return 0;
      const at = mix(T.lanterns, T.lanternsEnd, plan.pairs === 1 ? 0 : pair / (plan.pairs - 1));
      const flicker = 0.92 + 0.08 * Math.sin(t * 11 + pair * 2.1) * Math.sin(t * 7.3 + pair);
      const lit = t < at ? 0 : (easeOut(span(t, at, at + 0.22)) + 1.6 * pulse(t, at, 0.5)) * flicker;
      return lit * (1 - 0.35 * span(t, T.open, T.opened));
    });
    const seam = smooth(span(t, T.seam, T.seam + 0.4));
    const swing = easeInOut(span(t, T.open, T.opened + 0.25));
    const open = seam * 0.5 + 0.9 * smooth(span(t, T.open, T.opened));
    const door = seam * 0.012 + swing * 1.82;

    // A long walk in, a pause at the doors, then no choice about it.
    const walk = easeOut(span(t, T.reveal, T.open + 0.4), 1.8);
    const pull = easeIn(span(t, T.open + 0.45, T.through), 3.1);
    const narrow = clamp01((1.25 - aspect) / 0.8);
    const fov = 0.86 + narrow * 0.2;
    // Stop where the whole gate stands in view, however big the rank made it and however narrow the screen is.
    const reach = Math.tan(fov / 2);
    const stop = Math.min(50, Math.max(22.5, (plan.height * 0.56) / reach, (plan.span * 0.66) / (reach * aspect)));
    const z = mix(mix(stop + 10.5, stop, walk), -0.1, pull);
    const rumble = 0.06 * span(t, T.seam - 0.1, T.seam + 0.3) * (1 - pull) + 0.1 * pulse(t, T.open, 0.9) + 0.05 * pull;
    const jolt = (s: number) => (Math.sin(t * 53 + s * 5.1) * 0.6 + Math.sin(t * 89 + s * 2.7) * 0.4) * rumble;
    const doorway = opening.floor + opening.height * 0.46;
    const eye = [jolt(1) + Math.sin(t * 0.5) * 0.12 * (1 - pull), mix(1.75, doorway, easeInOut(pull)) + jolt(2), z];
    const target = [0, mix(mix(plan.height * 0.4, plan.height * 0.43, walk), doorway, smooth(pull)) + jolt(3), -6];
    const camera = lookFrom(eye, target, mix(fov, 1.15, pull), aspect, jolt(4) * 0.12);
    const pixels = height / camera.lens[1] / 2;

    const shared = {
      uView: camera.view, uEye: camera.eye, uLight: beam, uDusk: dusk, uPortal: [opening.floor, opening.height, 0, 0], uOpen: open, uNoise: kit.noise, uT: t,
      uLanterns: lanterns, uRow: [lantern.x, lantern.y, lantern.near, lantern.step], uWide: opening.width, uPixels: pixels,
    };

    lens.scene.begin();
    gl.disable(gl.DEPTH_TEST);
    kit.blend("off");
    kit.cover(heaven, { ...shared, uAspect: aspect, uRight: camera.right, uUp: camera.up, uForward: camera.forward, uLens: camera.lens });
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    ground.set(shared);
    bare.draw(gl.TRIANGLE_STRIP, 4);
    blocks.set({ ...shared, uDoor: door, uHinge: opening.width / 2 });
    mesh.draw(gl.TRIANGLES, plan.count);
    portal.set(shared);
    bare.draw(gl.TRIANGLE_STRIP, 4);
    gl.depthMask(false);
    kit.blend("add");
    halos.set(shared);
    bare.draw(gl.POINTS, plan.pairs * 2);
    motes.set({ ...shared, uWind: span(t, T.seam + 0.15, T.open + 0.5) });
    bare.draw(gl.POINTS, 420);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // Where the doorway is on screen, so the shafts come from it.
    const v = camera.view;
    const w = v[7] * doorway + v[15];
    const at = [(v[4] * doorway + v[12]) / w, (v[5] * doorway + v[13]) / w];
    const ahead = w > 0.2;
    kit.blend("over");
    kit.cover(mist, { uAspect: aspect, uNoise: kit.noise, uT: t, uLow: -0.42, uDensity: 0.62 * (1 - pull), uTint: dusk.map((n) => n * 2.2), uLight: beam, uGlowAt: [at[0] * aspect, at[1] - 0.15, open * 0.3] });
    kit.blend("off");
    lens.develop({
      aspect, time: t, bloom: mix(0.62, 0.4, swing),
      shafts: { x: ahead ? clamp01(at[0] / 2 + 0.5) : 0.5, y: ahead ? clamp01(at[1] / 2 + 0.5) : 0.5, strength: open * mix(0.75, 0.4, swing), threshold: 1.9, color: [1, 1, 1] },
      flash: Math.max(0.62 * pulse(t, T.reveal, 0.5), easeIn(span(t, T.through - 0.42, T.through), 2.2)), flashColor: beam,
    });
  };

  /** Act three: the other side. */
  const arrive = (t: number, aspect: number) => {
    const scale = height / 900;
    const on = easeOut(span(t, T.rank - 0.05, T.rank + 0.9));
    const tall = glyphHeight(newRank, aspect, newRank.ratio > 2.2 ? 0.4 : 0.66, newRank.ratio > 2.2 ? 0.8 : 0.84);
    const grow = mix(1.75, 1, easeOut(span(t, T.through, T.rank + 1), 4));
    const hit = pulse(t, T.rank, 1.4);
    const wave = span(t, T.rank, T.rank + 1.3);
    const center: [number, number] = [middleOf.x, middleOf.y + 0.012 * Math.sin(t * 0.8) * on];
    lens.scene.begin();
    gl.disable(gl.DEPTH_TEST);
    kit.blend("off");
    kit.cover(beyond, { uAspect: aspect, uNoise: kit.noise, uT: t, uTier: input.tier, uGap: newRank.ratio > 2.2 ? tall * 0.62 : -1, uRing: easeInOut(span(t, T.rank + 0.35, T.rank + 1.5)) * 1.02, uCenter: center, uTop: top, uMiddle: middle, uHorizon: horizon, uLight: light });
    // The stars that were spent come back as the new sky.
    night.stars({ aspect, t, scale: scale * 1.2, fall: 1 - easeOut(span(t, T.through, T.rank + 1.5), 2.2), into: center, alpha: 1, lines: span(t, T.rank + 1.2, T.rank + 2) });
    letters(newRank, {
      aspect, x: center[0], y: center[1], height: tall * grow, alpha: on, light: [0.15, 0.95], rimWidth: 2.8,
      fill: [0.98, 0.97, 0.95], low: horizon.map((n, i) => n * 0.5 + light[i] * 0.22), rim: light, glow: 0.12 + 0.5 * hit, sweep: mix(-1.6, 1.7, easeInOut(span(t, T.rank + 0.6, T.rank + 1.8))),
    });
    kit.blend("off");
    lens.develop({
      aspect, time: t, bloom: 0.7 + 0.7 * hit,
      shafts: { x: center[0] / aspect / 2 + 0.5, y: center[1] / 2 + 0.5, strength: (newRank.ratio > 2.2 ? 0.2 : 0.5) + 2.4 * hit, threshold: 0.62, color: beam },
      wave: { x: center[0], y: center[1], radius: easeOut(wave, 2) * 2.6, strength: wave > 0 && wave < 1 ? (1 - wave) * 1.5 : 0 },
      flash: Math.pow(1 - span(t, T.through, T.through + 0.75), 2.2), flashColor: beam,
      streak: { y: center[1], strength: 1.1 * pulse(t, T.rank, 1), color: light }, floor: 0.55 * span(t, T.rank, T.rank + 0.6),
    });
  };

  return {
    resize(w, h) {
      width = w;
      height = h;
      lens.resize(w, h);
    },
    render(t) {
      const aspect = width / height;
      if (t < T.reveal) gather(t, aspect);
      else if (t < T.through) approach(t, aspect);
      else arrive(t, aspect);
    },
  };
}
