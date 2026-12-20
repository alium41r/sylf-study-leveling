import { seeded } from "@/lib/celebration/motion";
import type { Kit, Program } from "./kit";

/** The number or rank, set in the theme's own voice typeface: as a texture to light, and as points for dust to land on. */

export interface Glyph {
  texture: WebGLTexture;
  /** Width over height of the letters themselves. */
  ratio: number;
  /** How much larger the texture is than the letters, each way. */
  pad: readonly [number, number];
  /** Places inside the letters, centered, where the letters are 1 tall. Edges come up more often than the fill. */
  scatter(count: number, seed: number): Float32Array;
}

const TALL = 420;
const WIDEST = 1900;

export function createGlyph(kit: Kit, text: string, family: string): Glyph {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D canvas for the letters");
  const font = (size: number) => `600 ${size}px ${family}`;
  context.font = font(TALL);
  const trial = context.measureText(text);
  const inkWidth = (box: TextMetrics) => box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
  const size = Math.min(TALL, (TALL * WIDEST) / Math.max(1, inkWidth(trial)));
  context.font = font(size);
  const box = context.measureText(text);
  const width = Math.max(1, inkWidth(box));
  const height = Math.max(1, box.actualBoundingBoxAscent + box.actualBoundingBoxDescent);
  const margin = Math.ceil(height * 0.22);
  canvas.width = Math.ceil(width) + margin * 2;
  canvas.height = Math.ceil(height) + margin * 2;
  context.font = font(size);
  context.fillStyle = "#fff";
  context.fillText(text, margin + box.actualBoundingBoxLeft, margin + box.actualBoundingBoxAscent);

  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const solid = (x: number, y: number) => data[(y * canvas.width + x) * 4 + 3] > 128;
  const fill: number[] = [];
  const edge: number[] = [];
  const stride = Math.max(2, Math.round(Math.sqrt((width * height) / 60000)));
  for (let y = margin; y < canvas.height - margin; y += stride) {
    for (let x = margin; x < canvas.width - margin; x += stride) {
      if (!solid(x, y)) continue;
      const inside = solid(x - stride, y) && solid(x + stride, y) && solid(x, y - stride) && solid(x, y + stride);
      (inside ? fill : edge).push(x, y);
    }
  }

  return {
    texture: kit.texture(canvas),
    ratio: width / height,
    pad: [canvas.width / width, canvas.height / height],
    scatter(count, seed) {
      const random = seeded(seed);
      const places = new Float32Array(count * 2);
      for (let index = 0; index < count; index += 1) {
        const pool = (index % 5 < 3 && edge.length > 0) || fill.length === 0 ? edge : fill;
        if (pool.length === 0) break;
        const pick = Math.floor(random() * (pool.length / 2)) * 2;
        places[index * 2] = (pool[pick] + (random() - 0.5) * stride - canvas.width / 2) / height;
        places[index * 2 + 1] = -(pool[pick + 1] + (random() - 0.5) * stride - canvas.height / 2) / height;
      }
      return places;
    },
  };
}

/** The tallest the letters can stand, in stage units, without running off a narrow screen. */
export const glyphHeight = (glyph: Glyph, aspect: number, tallest: number, share = 0.84): number => Math.min(tallest, (aspect * 2 * share) / glyph.ratio);

const LETTER_VERTEX = `
uniform float uAspect, uTurn; uniform vec4 uRect;
out vec2 vUv; out vec2 vAt;
void main() {
  vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vAt = (vUv * 2. - 1.) * uRect.zw;
  vec2 p = uRect.xy + mat2(cos(uTurn), sin(uTurn), -sin(uTurn), cos(uTurn)) * vAt;
  gl_Position = vec4(p / vec2(uAspect, 1.), 0., 1.);
}`;

/** uLight points from the letter toward the light, so faces turned that way catch it. uEat burns the letter away from 0 to 1. */
const LETTER_FRAGMENT = `
uniform sampler2D uGlyph, uNoise; uniform vec4 uRect; uniform vec3 uFill, uLow, uRim; uniform vec2 uLight; uniform float uAlpha, uEat, uSweep, uGlow, uRimWidth;
in vec2 vUv; in vec2 vAt; out vec4 color;
void main() {
  float a = texture(uGlyph, vUv).a;
  vec2 e = vec2(uRect.w / uRect.z, 1.) * .012;
  float lod = uRimWidth;
  vec2 slope = vec2(textureLod(uGlyph, vUv - vec2(e.x, 0.), lod).a - textureLod(uGlyph, vUv + vec2(e.x, 0.), lod).a, textureLod(uGlyph, vUv - vec2(0., e.y), lod).a - textureLod(uGlyph, vUv + vec2(0., e.y), lod).a);
  float rim = clamp(dot(slope, uLight) * 3.2, 0., 1.5);
  vec3 c = mix(uLow, uFill, smoothstep(.12, .88, vUv.y)) + uRim * rim;
  float across = (vAt.x + vAt.y * .35) / uRect.z - uSweep;
  float sweep = exp(-across * across * 60.);
  c += uRim * sweep * .9;
  float n = texture(uNoise, vAt * .9).r * .75 + texture(uNoise, vAt * 3.1).b * .25;
  float keep = smoothstep(uEat * 1.25 - .12, uEat * 1.25 - .06, n);
  float ember = uEat > .001 ? smoothstep(uEat * 1.25 + .08, uEat * 1.25 - .04, n) * keep : 0.;
  c += uRim * ember * 4.;
  float halo = textureLod(uGlyph, vUv, 5.6).a;
  float on = a * keep * uAlpha;
  color = vec4(c * on + uRim * halo * halo * uGlow * uAlpha * keep, on);
}`;

export interface LetterLook {
  aspect: number;
  x: number;
  y: number;
  height: number;
  fill: readonly number[];
  low?: readonly number[];
  rim: readonly number[];
  light?: readonly [number, number];
  alpha?: number;
  eat?: number;
  sweep?: number;
  glow?: number;
  turn?: number;
  /** Softer, wider edges as this grows. */
  rimWidth?: number;
}

export function createLetters(kit: Kit): (glyph: Glyph, look: LetterLook) => void {
  const program: Program = kit.program(LETTER_VERTEX, LETTER_FRAGMENT);
  const quad = kit.geometry();
  return (glyph, look) => {
    const half = look.height / 2;
    kit.blend("over");
    program.set({
      uAspect: look.aspect, uTurn: look.turn ?? 0, uRect: [look.x, look.y, half * glyph.ratio * glyph.pad[0], half * glyph.pad[1]],
      uGlyph: glyph.texture, uNoise: kit.noise, uFill: look.fill, uLow: look.low ?? look.fill, uRim: look.rim, uLight: look.light ?? [0, 1],
      uAlpha: look.alpha ?? 1, uEat: look.eat ?? 0, uSweep: look.sweep ?? 9, uGlow: look.glow ?? 0, uRimWidth: look.rimWidth ?? 2.4,
    });
    quad.draw(kit.gl.TRIANGLE_STRIP, 4);
  };
}
