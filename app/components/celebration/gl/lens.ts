import { COVER_VERTEX, type Kit, type Target } from "./kit";

/**
 * The camera every full-screen scene is seen through: bloom, light shafts, the shockwave's refraction, flashes and the final
 * grade. A scene draws linear light into `scene`, with anything brighter than 1 treated as a light source.
 */

export interface LensFrame {
  aspect: number;
  time: number;
  bloom?: number;
  /** Light shafts from a point in 0..1 screen space. `threshold` is how bright something must be to cast them. */
  shafts?: { x: number; y: number; strength: number; threshold: number; color: readonly number[] };
  /** A ring of bent light, in stage units around a point. */
  wave?: { x: number; y: number; radius: number; strength: number };
  flash?: number;
  flashColor?: readonly number[];
  /** A thin horizontal flare through a point. */
  streak?: { y: number; strength: number; color: readonly number[] };
  /** Darkens the lower part of the frame, where the words sit. */
  floor?: number;
  /** 0..1 over the page underneath. */
  opacity?: number;
}

export interface Lens { scene: Target; resize(width: number, height: number): void; develop(frame: LensFrame): void }

const BRIGHT = `
uniform sampler2D uSource; uniform vec2 uTexel; uniform float uThreshold;
in vec2 vUv; out vec4 color;
void main() {
  vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) c += min(texture(uSource, vUv + uTexel * (vec2(i & 1, i >> 1) * 2. - 1.)).rgb, vec3(24.));
  c *= .25;
  float l = max(c.r, max(c.g, c.b));
  color = vec4(c * smoothstep(uThreshold, uThreshold + .7, l), 1.);
}`;

const BLUR = `
uniform sampler2D uSource; uniform vec2 uStep;
in vec2 vUv; out vec4 color;
void main() {
  vec3 c = texture(uSource, vUv).rgb * .227;
  c += (texture(uSource, vUv + uStep * 1.385).rgb + texture(uSource, vUv - uStep * 1.385).rgb) * .316;
  c += (texture(uSource, vUv + uStep * 3.231).rgb + texture(uSource, vUv - uStep * 3.231).rgb) * .0703;
  color = vec4(c, 1.);
}`;

const SHAFTS = `
uniform sampler2D uSource, uNoise; uniform vec2 uLight; uniform float uReach;
in vec2 vUv; out vec4 color;
void main() {
  vec2 stride = (uLight - vUv) * uReach / 40.;
  vec2 at = vUv + stride * texture(uNoise, gl_FragCoord.xy / 512.).a;
  vec3 sum = vec3(0.); float weight = 1.;
  for (int i = 0; i < 40; i++) { sum += texture(uSource, at).rgb * weight; at += stride; weight *= .962; }
  color = vec4(sum / 40., 1.);
}`;

const DEVELOP = `
uniform sampler2D uScene, uBloomA, uBloomB, uBloomC, uShafts, uNoise;
uniform float uAspect, uT, uBloom, uShaft, uFlash, uFloor, uOpacity;
uniform vec3 uShaftColor, uFlashColor, uStreakColor; uniform vec2 uStreak; uniform vec4 uWave;
in vec2 vUv; in vec2 vP; out vec4 color;
vec3 film(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec2 away = vP - uWave.xy; float r = length(away);
  float from = (r - uWave.z) / (.03 + uWave.z * .05), ring = exp(-from * from) * uWave.w;
  vec2 bend = -normalize(away + 1e-5) * ring * .05 / vec2(uAspect, 1.);
  vec2 uv = vUv + bend;
  vec3 c = vec3(texture(uScene, uv + bend * .35).r, texture(uScene, uv).g, texture(uScene, uv - bend * .35).b);
  vec3 bloom = texture(uBloomA, uv).rgb * .5 + texture(uBloomB, uv).rgb * .62 + texture(uBloomC, uv).rgb * .8;
  c += bloom * uBloom;
  c += texture(uShafts, uv).rgb * uShaftColor * uShaft;
  c += uStreakColor * uStreak.y * (exp(-abs(vP.y - uStreak.x) * 46.) + .25 * exp(-abs(vP.y - uStreak.x) * 9.)) * exp(-abs(vP.x) * 1.1);
  c += uFlashColor * ring * (.02 + .5 * dot(bloom, vec3(.33)));
  c *= 1. - .42 * smoothstep(.55, 1.5, length(vP / vec2(max(uAspect, 1.), 1.)));
  c *= 1. - uFloor * smoothstep(.08, -.75, vP.y);
  c += uFlashColor * uFlash * (uFlash * 5. + .25);
  c = pow(max(film(c), vec3(0.)), vec3(1. / 2.2));
  c += (texture(uNoise, gl_FragCoord.xy / 512. + fract(uT * 7.13)).a - .5) * .022;
  color = vec4(clamp(c, 0., 1.) * uOpacity, uOpacity);
}`;

export function createLens(kit: Kit, sceneOptions: { depth?: boolean; samples?: boolean } = {}): Lens {
  const bright = kit.program(COVER_VERTEX, BRIGHT);
  const blur = kit.program(COVER_VERTEX, BLUR);
  const rays = kit.program(COVER_VERTEX, SHAFTS);
  const develop = kit.program(COVER_VERTEX, DEVELOP);
  const scene = kit.target(sceneOptions);
  const levels = [4, 8, 20].map((divide) => ({ divide, a: kit.target(), b: kit.target() }));
  const shaft = { a: kit.target(), b: kit.target() };
  let size = { width: 1, height: 1 };

  const pass = (into: Target, draw: () => void) => {
    into.begin();
    draw();
  };

  return {
    scene,
    resize(width, height) {
      size = { width, height };
      scene.resize(width, height);
      for (const { divide, a, b } of levels) for (const each of [a, b]) each.resize(Math.max(2, Math.round(width / divide)), Math.max(2, Math.round(height / divide)));
      for (const each of [shaft.a, shaft.b]) each.resize(Math.max(2, Math.round(width / 3)), Math.max(2, Math.round(height / 3)));
    },
    develop(frame) {
      scene.finish();
      kit.blend("off");
      let source = scene;
      levels.forEach(({ a, b }, index) => {
        pass(a, () => kit.cover(bright, { uSource: source.texture, uTexel: [1 / source.width, 1 / source.height], uThreshold: index === 0 ? 0.55 : -1 }));
        for (let round = 0; round < 2; round += 1) {
          const wide = 1 + round * 1.2;
          pass(b, () => kit.cover(blur, { uSource: a.texture, uStep: [wide / a.width, 0] }));
          pass(a, () => kit.cover(blur, { uSource: b.texture, uStep: [0, wide / a.height] }));
        }
        source = a;
      });
      const { shafts } = frame;
      const lit = shafts !== undefined && shafts.strength > 0.001;
      if (lit) {
        pass(shaft.a, () => kit.cover(bright, { uSource: scene.texture, uTexel: [1 / scene.width, 1 / scene.height], uThreshold: shafts.threshold }));
        pass(shaft.b, () => kit.cover(rays, { uSource: shaft.a.texture, uNoise: kit.noise, uLight: [shafts.x, shafts.y], uReach: 0.92 }));
        pass(shaft.a, () => kit.cover(rays, { uSource: shaft.b.texture, uNoise: kit.noise, uLight: [shafts.x, shafts.y], uReach: 0.16 }));
      }
      kit.screen(size.width, size.height);
      kit.cover(develop, {
        uScene: scene.texture, uBloomA: levels[0].a.texture, uBloomB: levels[1].a.texture, uBloomC: levels[2].a.texture, uShafts: shaft.a.texture, uNoise: kit.noise,
        uAspect: frame.aspect, uT: frame.time, uBloom: frame.bloom ?? 0.8,
        uShaft: lit ? shafts.strength : 0, uShaftColor: shafts?.color ?? [1, 1, 1],
        uFlash: frame.flash ?? 0, uFlashColor: frame.flashColor ?? [1, 1, 1],
        uStreak: [frame.streak?.y ?? 0, frame.streak?.strength ?? 0], uStreakColor: frame.streak?.color ?? [1, 1, 1],
        uWave: frame.wave ? [frame.wave.x, frame.wave.y, frame.wave.radius, frame.wave.strength] : [0, 0, 0, 0],
        uFloor: frame.floor ?? 0, uOpacity: frame.opacity ?? 1,
      });
    },
  };
}
