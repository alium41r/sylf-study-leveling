// Paper drawing for exports and the page studio, and pure ink hit tests. Pages on screen draw through the shared reader
// (lib/notes/reader InkScene and app/components/pdf-reader InkCanvas/PaperCanvas).
import { inkOutline, paperGeometry, paperLabelColor } from "./ink-outline";
import { strokePieces } from "./ink-geometry";
import type { InkStroke, InkPaper } from "./ink";
export { inkOutline, paperGeometry, paperLabelColor };
export interface InkViewport {
  zoom: number;
  x: number;
  y: number;
}
export interface InkRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const intersects = (a: InkRect, b: InkRect) =>
  a.x <= b.x + b.width &&
  a.x + a.width >= b.x &&
  a.y <= b.y + b.height &&
  a.y + a.height >= b.y;
export function drawPaper(
  ctx: CanvasRenderingContext2D,
  paper: InkPaper,
  width: number,
  height: number,
  gallery = false
) {
  ctx.fillStyle = paper.color;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = paper.rule;
  ctx.fillStyle = paper.rule;
  ctx.lineWidth = gallery
    ? Math.max(0.65, 0.5 / Math.abs(ctx.getTransform().a))
    : 0.65;
  const transform = ctx.getTransform();
  const { lines, dots, labels } = paperGeometry(paper, width, height, {
    x: -transform.e / transform.a,
    y: -transform.f / transform.d,
    width: ctx.canvas.width / transform.a,
    height: ctx.canvas.height / transform.d,
  });
  if (!gallery && paper.spacing * Math.abs(ctx.getTransform().a) < 3) return;
  ctx.beginPath();
  for (const [x, y, x2, y2] of lines) {
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  ctx.beginPath();
  for (const [x, y] of dots) {
    ctx.moveTo(x + 0.9, y);
    ctx.arc(x, y, 0.9, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.fillStyle = paperLabelColor(paper);
  ctx.font = `500 ${gallery ? 19 : 13}px Arial, sans-serif`;
  for (const [text, x, y] of labels) ctx.fillText(text, x, y);
}
export function distanceToSegment(
  x: number,
  y: number,
  a: readonly number[],
  b: readonly number[]
) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = Math.max(
      0,
      Math.min(
        1,
        ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)
      )
    );
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
export function hitInk(
  stroke: InkStroke,
  x: number,
  y: number,
  radius: number
) {
  const r = radius + stroke.style.width;
  if (
    !intersects(stroke.bounds, {
      x: x - r,
      y: y - r,
      width: r * 2,
      height: r * 2,
    })
  )
    return false;
  return strokePieces(stroke).some((points) =>
    points.some(
      (p, i) => distanceToSegment(x, y, p, points[Math.max(0, i - 1)]) <= r
    )
  );
}
export function insidePolygon(
  x: number,
  y: number,
  polygon: readonly { x: number; y: number }[]
) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}
export function lassoInk(
  stroke: InkStroke,
  polygon: readonly { x: number; y: number }[]
) {
  if (polygon.length < 3) return false;
  const xs = polygon.map((p) => p.x),
    ys = polygon.map((p) => p.y),
    x = Math.min(...xs),
    y = Math.min(...ys);
  if (
    !intersects(stroke.bounds, {
      x,
      y,
      width: Math.max(...xs) - x,
      height: Math.max(...ys) - y,
    })
  )
    return false;
  for (const points of strokePieces(stroke)) {
    if (points.some((p) => insidePolygon(p[0], p[1], polygon))) return true;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        dx = b[0] - a[0],
        dy = b[1] - a[1];
      for (let j = 0; j < polygon.length; j++) {
        const c = polygon[j],
          d = polygon[(j + 1) % polygon.length],
          ex = d.x - c.x,
          ey = d.y - c.y,
          den = dx * ey - dy * ex;
        if (!den) continue;
        const t = ((c.x - a[0]) * ey - (c.y - a[1]) * ex) / den,
          u = ((c.x - a[0]) * dy - (c.y - a[1]) * dx) / den;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
      }
    }
  }
  return false;
}
