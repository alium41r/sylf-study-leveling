import { SKYBREAK as T } from "@/lib/celebration/timing";
import { easeInOut, easeOut, mix, pulse, seeded, shake, smooth, span } from "@/lib/celebration/motion";
import { linear, rankSky } from "@/lib/celebration/rank-skies";
import { lookFrom } from "./camera";
import { BLOCK, blockCount, blockFaces, buildClouds, CLOUD_STREAM, RANK_Z } from "./cloud-mesh";
import { createGlyph, createLetters, glyphHeight } from "./glyph";
import { COVER_VERTEX, float, type Kit } from "./kit";
import { createLens } from "./lens";
import type { Scene, SceneInput } from "./scene";
import { createStreaks } from "./stars";

/**
 * Rank up, Skybreak: what is behind the page. A sea of block clouds ripples up into place, the camera climbs over it, and the rank rises
 * through it until the sun stands exactly behind the letter. The page breaking in front of it is page-shards.ts, the blocks cloud-mesh.ts.
 */

const CENTER_Y = 0.2;

const SKY = `
uniform sampler2D uNoise; uniform float uT, uRise, uFlare, uEclipse, uAurora, uSunSize; uniform vec2 uSun;
uniform vec3 uTop, uMiddle, uHorizon, uLight, uLit;
in vec2 vUv; in vec2 vP; out vec4 color;
void main() {
  float y = vP.y + (1. - uRise) * .35;
  vec3 c = mix(uHorizon, uMiddle, smoothstep(-.35, .35, y)); c = mix(c, uTop, smoothstep(.1, 1.15, y)); c *= .72;
  vec2 q = vP - uSun; float r = length(q), a = atan(q.y, q.x);
  float streaky = texture(uNoise, vec2(a * .159 * 2. + uT * .002, r * .06 - uT * .01)).r;
  c += uLight * (exp(-r * 2.3) * .5 + exp(-r * r * 22.) * .5) * (1. - uEclipse);
  c += uLight * smoothstep(uSunSize, uSunSize - .012, r) * 4.5 * (1. - uEclipse);
  if (uAurora > 0.) {
    for (int k = 0; k < 2; k++) {
      float o = float(k), x = vP.x * (.16 + o * .07) + o * .37 + uT * .004;
      float foot = .2 + o * .22 + (texture(uNoise, vec2(x, .13 + o * .2)).r - .5) * 1.3;
      float fold = texture(uNoise, vec2(x * 3.1 + (vP.y - foot) * .05 - uT * .006, .41 + o * .3)).r;
      float glow = smoothstep(foot - .03, foot + .12, vP.y) * exp(-max(vP.y - foot, 0.) * 2.6) * (.35 + 1.5 * smoothstep(.35, .7, fold));
      c += mix(vec3(.10, .62, .50), uLit, smoothstep(foot, foot + .55, vP.y)) * glow * uAurora * .2;
    }
  }
  if (uEclipse > 0.) {
    float corona = exp(-max(r - uSunSize, 0.) * 6.5) * (.1 + 1.1 * smoothstep(.36, .72, streaky)) + exp(-max(r - uSunSize, 0.) * 40.) * 2.6;
    c += uLight * corona * uEclipse * (.6 + uFlare);
    c = mix(c, vec3(.0012, .001, .003), smoothstep(uSunSize + .004, uSunSize - .006, r) * uEclipse);
    vec2 cell = vP * 24., id = floor(cell), f = fract(cell) - .5; float h = textureLod(uNoise, (id + .5) / 512., 0.).a;
    f -= (vec2(textureLod(uNoise, (id + 33.5) / 512., 0.).a, textureLod(uNoise, (id + 71.5) / 512., 0.).a) - .5) * .8;
    c += step(.8, h) * (.25 + h * h * textureLod(uNoise, (id + 120.5) / 512., 0.).a) * exp(-dot(f, f) * 170.) * smoothstep(uSunSize, uSunSize + .2, r);
  }
  color = vec4(c, 1.);
}`;

const CLOUD_VERTEX = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec4 aBlock; layout(location=3) in vec3 aLook;
uniform mat4 uView; uniform float uT, uAspect;
out vec3 vPos, vNormal, vAt, vLook; out vec2 vP;
void main() {
  float far = length(aBlock.xz - vec2(0., ${float(RANK_Z)}));
  // Blocks land one after another, outward from where the rank will stand, each a little past its place and back.
  float o = clamp((uT - ${float(T.shatter + 0.1)} - far * .012 - aLook.x * .1) / .9, 0., 1.) - 1.;
  float settle = 1. + 2.7 * o * o * o + 1.7 * o * o;
  vec3 p;
  if (aLook.z > .5) {
    p = aBlock.xyz + vec3(aPos.x, aPos.y - .5, aPos.z) * ${float(BLOCK)} * settle;
    p += vec3(uT * .22, sin(uT * .5 + aBlock.z) * .25, 0.);
  } else {
    p = aBlock.xyz + vec3(aPos.x * ${float(BLOCK)}, (aPos.y - 1.) * aBlock.w, aPos.z * ${float(BLOCK)});
    p.y += (settle - 1.) * 16. + sin(uT * .7 + aBlock.x * .09 + aBlock.z * .07) * .22;
    // When the sun lines up, the shock runs out through the sea.
    float since = uT - ${float(T.flare)}, ring = (far - since * 40.) / 5.;
    if (since > 0.) p.y += 2.2 * exp(-ring * ring) * exp(-far * .012);
  }
  vPos = p; vNormal = aNormal; vLook = aLook;
  vAt = vec3(aPos.x + .5, (1. - aPos.y) * aBlock.w / ${float(BLOCK)}, aPos.z + .5);
  gl_Position = uView * vec4(p, 1.);
  vP = gl_Position.xy / max(gl_Position.w, .001) * vec2(uAspect, 1.);
}`;
const CLOUD_FRAGMENT = `
uniform vec3 uEye, uMiddle, uHorizon, uLight, uLit, uShade; uniform vec2 uSun; uniform float uEclipse, uFlare; uniform sampler2D uNoise;
in vec3 vPos, vNormal, vAt, vLook; in vec2 vP; out vec4 color;
void main() {
  float down = vAt.y, near = exp(-length((vP - uSun) * vec2(.75, 1.)) * 1.7), sunlight = 1. - uEclipse * .55;
  bool flat_ = abs(vNormal.y) > .5;
  // Each block is one tone, the way a painted block is.
  float tone = textureLod(uNoise, (floor(vec2(vPos.x / ${float(BLOCK)} + .5 + vLook.x * 64., down + vLook.x * 211.)) + .5) / 512., 0.).a - .5;
  vec3 c;
  if (vNormal.y > .5) {
    float path = exp(-abs(vP.x - uSun.x) * 2.6);
    c = mix(mix(uShade, uLit, .86 - vLook.y * .5), uLight, .22) + uLight * (path * .3 + near * .26) * (1. - vLook.y * .7) * sunlight;
  } else if (vNormal.y < -.5) c = uShade * .7;
  else {
    float toward = abs(vNormal.x) > .5 ? .3 + .22 * sign(-vNormal.x * (vPos.x + .01)) : .14;
    c = mix(uShade * .9, uLit, toward + near * .2);
    // Light soaks through the top of a heap and dies away inside it.
    c += uLight * exp(-down * 1.1) * (.05 + near * .42) * sunlight;
    c *= mix(1., .3, smoothstep(1., 8., down)) * (1. - vLook.y * .25);
  }
  c *= 1. + tone * .1;
  // A fine bevel, gone once blocks are too small to show one.
  vec2 at = flat_ ? vAt.xz : vec2(abs(vNormal.x) > .5 ? vAt.z : vAt.x, fract(down));
  vec2 cell = min(at, 1. - at), soft = fwidth(flat_ ? vAt.xz : vec2(vAt.x + vAt.z, down));
  float wide = max(soft.x, soft.y), line = 1. - smoothstep(.02, .045 + wide, min(cell.x, cell.y));
  c *= 1. + line * (vNormal.y > .5 ? .035 : -.07) * (1. - smoothstep(.12, .4, wide));
  c *= 1. + uFlare * near * .5;
  float far = length(vPos - uEye);
  vec3 haze = mix(uHorizon, uMiddle, smoothstep(-.35, .35, vP.y)) * .72 + uLight * near * .3 * (1. - uEclipse);
  color = vec4(mix(c, haze, (1. - exp(-far * far * .00011)) * (vLook.z > .5 ? .7 : 1.)), 1.);
}`;

const VEIL = `
uniform float uT, uWhite; uniform vec3 uLight, uLit; uniform sampler2D uNoise;
in vec2 vUv; in vec2 vP; out vec4 color;
void main() { float a = clamp(uWhite * (.82 + .36 * texture(uNoise, vP * .22 + uT * .03).r), 0., 1.); color = vec4(mix(uLit, uLight, .6) * 1.15 * a, a); }`;

export function createSkybreak(kit: Kit, input: SceneInput): Scene {
  const sky = rankSky(input.tier);
  const colors = { uTop: linear(sky.top), uMiddle: linear(sky.middle), uHorizon: linear(sky.horizon), uLight: linear(sky.light), uLit: linear(sky.cloudLit), uShade: linear(sky.cloudShade) };
  const { gl } = kit;
  const lens = createLens(kit, { depth: true, samples: true });
  const paint = kit.program(COVER_VERTEX, SKY);
  const puff = kit.program(CLOUD_VERTEX, CLOUD_FRAGMENT);
  const veil = kit.program(COVER_VERTEX, VEIL);
  const plan = buildClouds(input.tier);
  const faces = blockFaces();
  const clouds = (blocks: Float32Array) => {
    const mesh = kit.geometry({ data: faces, sizes: [3, 3] }, { data: blocks, sizes: CLOUD_STREAM, perInstance: true });
    return () => mesh.draw(gl.TRIANGLES, faces.length / 6, blockCount(blocks));
  };
  const behind = clouds(plan.far);
  const before = clouds(plan.near);
  const letters = createLetters(kit);
  const rank = createGlyph(kit, input.rank, input.voice);
  const long = rank.ratio > 2.2;
  const eclipsed = sky.eclipse > 0.5;

  // Splinters of glass that outrun the shards.
  const random = seeded(input.tier * 31 + 5);
  const splinters = createStreaks(kit, Array.from({ length: 90 }, () => {
    const angle = random() * Math.PI * 2;
    const far = 0.9 + random() * 2.1;
    const start = 0.05 + random() * 0.5;
    const flight = 0.7 + random() * 0.9;
    return {
      from: [Math.cos(angle) * start, Math.sin(angle) * start * 0.7], to: [Math.cos(angle) * far * 1.4, Math.sin(angle) * far - 0.9], bow: (random() - 0.5) * 0.1,
      arrive: T.shatter + random() * 0.15 + flight, flight, pace: 2, color: [1, 1, 1], light: 0.7 + random() * 1.4, width: 0.003 + random() * 0.004, tail: 0.05,
    } as const;
  }));

  let width = 1;
  let height = 1;
  return {
    resize(w, h) {
      width = w;
      height = h;
      lens.resize(w, h);
    },
    render(t) {
      const aspect = width / height;
      const rise = easeOut(span(t, T.shatter - 0.1, T.risen), 2.4);
      const climb = easeInOut(span(t, T.rise, T.risen));
      const flare = pulse(t, T.flare, 1.5);
      const lit = smooth(span(t, T.flare - 0.25, T.flare + 0.1));
      const tall = glyphHeight(rank, aspect, long ? 0.42 : 0.86, long ? 0.84 : 0.8);
      const jolt = [shake(t, T.shatter, 0.7, 3) * 0.02 + shake(t, T.flare, 0.5, 5) * 0.006, shake(t, T.shatter, 0.7, 4) * 0.02];
      const sun: [number, number] = [jolt[0], mix(-0.35, CENTER_Y, easeInOut(span(t, T.shatter, T.flare))) + jolt[1]];
      const y = mix(-1.25, CENTER_Y, climb) + 0.008 * Math.sin(t * 0.9) + jolt[1];
      const shared = {
        ...colors, uAspect: aspect, uNoise: kit.noise, uT: t, uRise: rise, uFlare: 0.3 + flare * 1.6, uEclipse: sky.eclipse, uAurora: sky.aurora * smooth(span(t, T.rise, T.risen + 0.4)),
        uSun: sun, uSunSize: eclipsed ? 0.46 : 0.12,
      };
      // Up from among the blocks, over the top, and a little way on.
      const narrow = Math.min(1, Math.max(0, (1.25 - aspect) / 0.8));
      const eye = [jolt[0] * 6 + Math.sin(t * 0.23) * 0.5, mix(-2.5, 6.6, rise) + jolt[1] * 6, mix(5, 0, easeOut(span(t, T.shatter, T.risen + 4), 2))];
      const camera = lookFrom(eye, [eye[0] * 0.6, eye[1] + 5, eye[2] - 50], mix(0.93, 1.12, narrow), aspect, jolt[0] * 0.5);
      const cloud = { ...shared, uView: camera.view, uEye: camera.eye, uFlare: flare };
      const solid = (draw: () => void) => {
        kit.blend("off");
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        puff.set(cloud);
        // Depth writes stay on: clearing the depth buffer for the next frame depends on them.
        draw();
        gl.disable(gl.DEPTH_TEST);
      };
      lens.scene.begin();
      kit.blend("off");
      gl.disable(gl.DEPTH_TEST);
      kit.cover(paint, shared);
      solid(behind);
      // Against a sun the letter is a silhouette with burning edges. In the eclipse it is the only thing alight.
      const dark = colors.uShade.map((n) => n * 0.06);
      letters(rank, {
        aspect, x: jolt[0], y, height: tall, light: [0, 0.2], rimWidth: 2.2,
        fill: eclipsed ? [0.95 * lit + 0.1, 0.93 * lit + 0.1, lit + 0.14] : dark.map((n, i) => n + colors.uShade[i] * 0.05),
        low: eclipsed ? colors.uLit.map((n) => n * (0.15 + 0.55 * lit)) : dark,
        rim: colors.uLight.map((n) => n * (0.7 + 0.9 * lit)), glow: eclipsed ? 0.1 + flare * 0.5 : 0, sweep: mix(-1.6, 1.8, easeInOut(span(t, T.flare + 0.1, T.flare + 1.2))),
      });
      solid(before);
      const white = 1 - smooth(span(t, T.shatter, T.shatter + 0.6));
      if (white > 0) {
        kit.blend("over");
        kit.cover(veil, { ...shared, uWhite: white });
      }
      kit.blend("add");
      splinters.draw({ aspect, t, origin: [0, 0.08] });
      kit.blend("off");

      const wave = span(t, T.flare, T.flare + 1.4);
      lens.develop({
        aspect, time: t, bloom: 0.42 + 0.5 * flare,
        shafts: { x: sun[0] / aspect / 2 + 0.5, y: sun[1] / 2 + 0.5, strength: (0.26 + 0.1 * lit + 1.4 * flare) * (eclipsed ? 0.35 : 1) * smooth(span(t, T.rise, T.risen)), threshold: eclipsed ? 0.9 : 1.2, color: colors.uLight },
        wave: { x: 0, y: CENTER_Y, radius: easeOut(wave, 2) * 2.6, strength: wave > 0 && wave < 1 ? (1 - wave) * 1.3 : 0 },
        flash: Math.max(0.6 * pulse(t, T.shatter, 0.4), 0.34 * pulse(t, T.flare, 0.5)), flashColor: colors.uLight,
        streak: { y: CENTER_Y, strength: 0.9 * flare, color: colors.uLight }, floor: 0.5 * smooth(span(t, T.risen - 0.5, T.flare + 0.4)),
      });
    },
  };
}
