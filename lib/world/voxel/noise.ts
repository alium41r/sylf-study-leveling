/** Seeded noise for generation and models. Pure: the same inputs always give the same world. All results are 0 to 1. */

function mix(value: number): number {
  let h = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return h ^ (h >>> 16);
}

export function hash2(x: number, y: number, seed = 0): number {
  return (mix(mix(mix(seed | 0) + Math.floor(x)) + Math.floor(y)) >>> 0) / 4294967296;
}

export function hash3(x: number, y: number, z: number, seed = 0): number {
  return (mix(mix(mix(mix(seed | 0) + Math.floor(x)) + Math.floor(y)) + Math.floor(z)) >>> 0) / 4294967296;
}

/** Smooth noise with one feature per unit. */
export function valueNoise2(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = hash2(ix, iy, seed) + (hash2(ix + 1, iy, seed) - hash2(ix, iy, seed)) * sx;
  const bottom = hash2(ix, iy + 1, seed) + (hash2(ix + 1, iy + 1, seed) - hash2(ix, iy + 1, seed)) * sx;
  return top + (bottom - top) * sy;
}

/** Several octaves of value noise: big shapes first, then smaller detail at half the strength each time. */
export function fbm2(x: number, y: number, seed = 0, octaves = 4): number {
  let sum = 0;
  let weight = 0;
  let amplitude = 1;
  let scale = 1;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2(x * scale, y * scale, seed + i * 1013) * amplitude;
    weight += amplitude;
    amplitude *= 0.5;
    scale *= 2;
  }
  return weight > 0 ? sum / weight : 0;
}
