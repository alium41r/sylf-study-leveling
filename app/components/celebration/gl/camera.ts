export interface Camera { view: Float32Array; eye: number[]; right: number[]; up: number[]; forward: number[]; lens: [number, number] }

/** A camera at `eye` looking at `at`. `lens` is the tangent of half the view, across and up. */
export function lookFrom(eye: number[], at: number[], fov: number, aspect: number, roll: number): Camera {
  const norm = (v: number[]) => { const l = Math.hypot(...v) || 1; return v.map((n) => n / l); };
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const forward = norm([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
  const right = norm(cross(forward, [Math.sin(roll), Math.cos(roll), 0]));
  const up = cross(right, forward);
  const tall = Math.tan(fov / 2);
  const [near, far] = [0.1, 160];
  const [sx, sy] = [1 / (tall * aspect), 1 / tall];
  const [a, b] = [-(far + near) / (far - near), (-2 * far * near) / (far - near)];
  const tx = -dot(right, eye);
  const ty = -dot(up, eye);
  const tz = dot(forward, eye);
  const view = new Float32Array([
    right[0] * sx, up[0] * sy, -forward[0] * a, forward[0],
    right[1] * sx, up[1] * sy, -forward[1] * a, forward[1],
    right[2] * sx, up[2] * sy, -forward[2] * a, forward[2],
    tx * sx, ty * sy, tz * a + b, -tz,
  ]);
  return { view, eye, right, up, forward, lens: [tall * aspect, tall] };
}
