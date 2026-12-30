/** Shared pieces of the characters: chamfered voxel parts, springs and a small seeded random. */
import * as THREE from "three";

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const finite = (v: number, fallback = 0): number => (Number.isFinite(v) ? v : fallback);

/** A spring that eases to its target. Damping 1 never overshoots; less than 1 bounces once. */
export class Spring {
  v = 0;
  constructor(public x = 0) {}
  to(target: number, omega: number, dt: number, damping = 1): number {
    if (damping >= 1) {
      // Exact critically damped step, stable for any frame length.
      const off = this.x - target;
      const drive = this.v + off * omega;
      const decay = Math.exp(-omega * dt);
      this.x = target + (off + drive * dt) * decay;
      this.v = (this.v - drive * omega * dt) * decay;
      return this.x;
    }
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += ((target - this.x) * omega * omega - this.v * 2 * damping * omega) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Boxes written in model space, merged into one geometry around a joint. */
export class Part {
  private position: number[] = [];
  private normal: number[] = [];
  private color: number[] = [];
  private boxes = 0;
  constructor(private px = 0, private py = 0, private pz = 0, private chamfer = 0.008) {}

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number): this {
    const lo = [x0 - this.px, y0 - this.py, z0 - this.pz];
    const hi = [x1 - this.px, y1 - this.py, z1 - this.pz];
    const c = Math.min(this.chamfer, (x1 - x0) / 4, (y1 - y0) / 4, (z1 - z0) / 4);
    const base = new THREE.Color(hex);
    // A barely visible difference between neighbouring blocks keeps layered hair and cloth readable.
    const tone = 1 + (((this.boxes++ * 7) % 5) - 2) * 0.012;
    // The point of corner (i, j, k) that lies on the face of the given axis.
    const at = (i: number, j: number, k: number, axis: number): number[] => {
      const side = [i, j, k];
      return side.map((s, a) => (s ? hi[a] - (a === axis ? 0 : c) : lo[a] + (a === axis ? 0 : c)));
    };
    const mid = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
    const face = (points: number[][]): void => {
      const [a, b, d] = points;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const length = Math.hypot(n[0], n[1], n[2]) || 1;
      n = n.map((value) => value / length);
      const out = [0, 1, 2].map((axis) => points.reduce((sum, p) => sum + p[axis], 0) / points.length - mid[axis]);
      if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) {
        n = n.map((value) => -value);
        points.reverse();
      }
      const shade = tone * (n[1] < -0.5 ? 0.78 : n[1] < -0.2 ? 0.88 : 1);
      for (let t = 1; t + 1 < points.length; t++) {
        for (const p of [points[0], points[t], points[t + 1]]) {
          this.position.push(p[0], p[1], p[2]);
          this.normal.push(n[0], n[1], n[2]);
          this.color.push(base.r * shade, base.g * shade, base.b * shade);
        }
      }
    };
    for (const s of [0, 1]) {
      face([at(s, 0, 0, 0), at(s, 1, 0, 0), at(s, 1, 1, 0), at(s, 0, 1, 0)]);
      face([at(0, s, 0, 1), at(1, s, 0, 1), at(1, s, 1, 1), at(0, s, 1, 1)]);
      face([at(0, 0, s, 2), at(1, 0, s, 2), at(1, 1, s, 2), at(0, 1, s, 2)]);
    }
    // A sharp box needs no edges or corners, a quarter of the triangles.
    for (const a of c > 0 ? [0, 1] : []) {
      for (const b of [0, 1]) {
        face([at(a, b, 0, 0), at(a, b, 1, 0), at(a, b, 1, 1), at(a, b, 0, 1)]);
        face([at(a, 0, b, 0), at(a, 1, b, 0), at(a, 1, b, 2), at(a, 0, b, 2)]);
        face([at(0, a, b, 1), at(1, a, b, 1), at(1, a, b, 2), at(0, a, b, 2)]);
        for (const d of [0, 1]) face([at(a, b, d, 0), at(a, b, d, 1), at(a, b, d, 2)]);
      }
    }
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export const voxelMaterial = (): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ vertexColors: true });

export function partMesh(part: Part, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(part.geometry(), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Several parts as one draw. Vertices keep their order, so a caller knows which range came from which part. */
export function joinGeometry(geometries: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const joined = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const arrays = geometries.map((geometry) => geometry.getAttribute(name).array as Float32Array);
    const all = new Float32Array(arrays.reduce((sum, array) => sum + array.length, 0));
    arrays.reduce((at, array) => (all.set(array, at), at + array.length), 0);
    joined.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  for (const geometry of geometries) geometry.dispose();
  joined.computeBoundingSphere();
  return joined;
}

/** A second shape for the same vertices, to blend towards. `move` rewrites one point in place. */
export function morphOf(geometry: THREE.BufferGeometry, move: (point: THREE.Vector3, index: number) => void): THREE.Float32BufferAttribute {
  const from = geometry.getAttribute("position");
  const to = new THREE.Float32BufferAttribute(new Float32Array(from.count * 3), 3);
  const point = new THREE.Vector3();
  for (let i = 0; i < from.count; i++) {
    move(point.fromBufferAttribute(from, i), i);
    to.setXYZ(i, point.x, point.y, point.z);
  }
  return to;
}
