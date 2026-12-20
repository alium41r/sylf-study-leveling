import { SKYBREAK as T } from "@/lib/celebration/timing";
import { clamp01, easeOut, pulse, seeded, smooth, span } from "@/lib/celebration/motion";
import type { Fracture, Shard } from "@/lib/celebration/fracture";

/**
 * Skybreak breaks the page that is really on screen. Each shard is a copy of the page clipped to the shard's outline, holding only the
 * elements that outline can show. The copies are inert, carry no ids, and are gone when the sequence ends. The page is never touched.
 */

/** Above this many elements the copies would cost more than they are worth, so the glass falls without its picture. */
const MOST_ELEMENTS = 3200;
const LEFT_OUT = new Set(["SCRIPT", "STYLE", "LINK", "TEMPLATE", "NOSCRIPT", "HEAD"]);
const FRAMES = new Set(["IFRAME", "VIDEO", "EMBED", "OBJECT"]);

interface Bounds { left: number; top: number; right: number; bottom: number }
type Boxes = Map<Element, DOMRect>;

const boxOf = (boxes: Boxes, element: Element): DOMRect => {
  let box = boxes.get(element);
  if (!box) boxes.set(element, (box = element.getBoundingClientRect()));
  return box;
};

/** Pins a copy to the size the original has on screen, whatever is missing from inside it. */
function pin(copy: HTMLElement, source: Element, box: DOMRect): void {
  // Layout size, not the painted box: a scaled element would otherwise be scaled twice.
  const [width, height] = source instanceof HTMLElement ? [source.offsetWidth, source.offsetHeight] : [box.width, box.height];
  copy.style.setProperty("box-sizing", "border-box", "important");
  for (const side of ["width", "min-width", "max-width"]) copy.style.setProperty(side, `${Math.abs(width - box.width) < 1 ? box.width : width}px`, "important");
  for (const side of ["height", "min-height", "max-height"]) copy.style.setProperty(side, `${Math.abs(height - box.height) < 1 ? box.height : height}px`, "important");
}

/** A stand-in that takes the same room and shows nothing, so what is left keeps its place. */
function hold(source: Element, box: DOMRect): HTMLElement {
  const copy = source.cloneNode(false) as HTMLElement;
  for (const name of ["id", "src", "srcdoc", "data", "autoplay"]) copy.removeAttribute(name);
  copy.style.setProperty("visibility", "hidden", "important");
  pin(copy, source, box);
  return copy;
}

function copyInto(source: Element, bounds: Bounds, boxes: Boxes, after: (() => void)[]): Node | null {
  if (LEFT_OUT.has(source.tagName)) return null;
  const box = boxOf(boxes, source);
  const sized = box.width > 0 && box.height > 0;
  const clear = 48;
  const outside = sized && (box.right < bounds.left - clear || box.left > bounds.right + clear || box.bottom < bounds.top - clear || box.top > bounds.bottom + clear);
  // Only whole branches are left out. A lone label costs nothing to copy, and an emptied one would collapse its line.
  if (outside && source.childElementCount > 0 && source instanceof HTMLElement && !getComputedStyle(source).display.startsWith("inline")) return hold(source, box);
  if (FRAMES.has(source.tagName)) return hold(source, box);
  if (source instanceof SVGElement) {
    const copy = source.cloneNode(true) as SVGElement;
    copy.removeAttribute("id");
    return copy;
  }
  const copy = source.cloneNode(false) as HTMLElement;
  copy.removeAttribute("id");
  copy.removeAttribute("autofocus");
  if (source instanceof HTMLCanvasElement && copy instanceof HTMLCanvasElement) {
    try {
      copy.getContext("2d")?.drawImage(source, 0, 0);
    } catch { /* A canvas that cannot be read stays blank. */ }
  } else if (source instanceof HTMLInputElement && copy instanceof HTMLInputElement) {
    copy.removeAttribute("name");
    if (source.type !== "file") copy.value = source.type === "password" ? "" : source.value;
    copy.checked = source.checked;
  } else if (source instanceof HTMLTextAreaElement && copy instanceof HTMLTextAreaElement) {
    copy.value = source.value;
    return copy;
  } else if (source instanceof HTMLImageElement && copy instanceof HTMLImageElement) {
    copy.loading = "eager";
    copy.decoding = "sync";
  }
  let partial = false;
  for (const child of source.childNodes) {
    if (child.nodeType === 3) copy.append(child.cloneNode());
    else if (child instanceof Element) {
      const made = copyInto(child, bounds, boxes, after);
      if (made) copy.append(made);
      partial ||= made instanceof HTMLElement && made.style.visibility === "hidden";
    }
  }
  if (partial && sized) pin(copy, source, box);
  if (source.scrollTop !== 0 || source.scrollLeft !== 0) after.push(() => { copy.scrollTop = source.scrollTop; copy.scrollLeft = source.scrollLeft; });
  if (getComputedStyle(source).position === "sticky") {
    after.push(() => {
      const now = copy.getBoundingClientRect();
      const [x, y] = [box.left - now.left, box.top - now.top];
      if (Math.abs(x) > 1 || Math.abs(y) > 1) copy.style.translate = `${x}px ${y}px`;
    });
  }
  return copy;
}

/** The color and picture painted behind the page. */
function pageGround(): string {
  for (const element of [document.body, document.documentElement]) {
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    if (backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(backgroundColor)) return backgroundImage === "none" ? backgroundColor : `${backgroundImage}, ${backgroundColor}`;
  }
  return getComputedStyle(document.documentElement).getPropertyValue("--aloft-ground") || "#100e17";
}

export interface PageShards { seek(t: number): void; dispose(): void }

export function shatterPage(layer: HTMLElement, stage: Element, glass: Fracture, width: number, height: number): PageShards {
  const random = seeded(4242);
  const ground = pageGround();
  const withPicture = document.body.getElementsByTagName("*").length <= MOST_ELEMENTS;
  const boxes: Boxes = new Map();
  const after: (() => void)[] = [];
  const tops = [...document.body.children].filter((child) => child !== stage && !LEFT_OUT.has(child.tagName));
  const down = Math.max(width, height);

  const pieces = glass.shards.map((shard: Shard) => {
    const outline = shard.points.map((point) => `${point.x.toFixed(1)}px ${point.y.toFixed(1)}px`).join(", ");
    const element = document.createElement("div");
    element.dataset.shard = "";
    element.style.clipPath = `polygon(${outline})`;
    element.style.transformOrigin = `${shard.center.x}px ${shard.center.y}px`;
    element.style.background = ground;
    if (withPicture) {
      for (const top of tops) {
        const box = boxOf(boxes, top);
        const made = copyInto(top, shard.bounds, boxes, after);
        if (!made) continue;
        if (getComputedStyle(top).position === "fixed") {
          element.append(made);
          continue;
        }
        const place = document.createElement("div");
        place.style.cssText = `position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
        (made as HTMLElement).style?.setProperty("margin", "0", "important");
        place.append(made);
        element.append(place);
      }
    }
    const edge = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    edge.setAttribute("width", String(width));
    edge.setAttribute("height", String(height));
    edge.style.cssText = "position:absolute;inset:0;overflow:visible";
    const line = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    line.setAttribute("points", shard.points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" "));
    line.setAttribute("fill", `rgba(255,255,255,${(0.02 + random() * 0.1).toFixed(3)})`);
    line.setAttribute("stroke", "rgba(255,255,255,0.75)");
    line.setAttribute("stroke-width", "2.5");
    edge.append(line);
    element.append(edge);

    const way = Math.atan2(shard.center.y - glass.impact.y, shard.center.x - glass.impact.x);
    const force = 1 - shard.distance;
    return {
      shard, element, edge,
      // Pieces at the impact are thrown hardest and toward the viewer. The far ones hang a moment, then drop.
      delay: shard.distance * 0.34 + random() * 0.07,
      x: Math.cos(way) * down * (0.1 + force * 0.34 + random() * 0.08), y: Math.sin(way) * down * (0.06 + force * 0.2) - down * 0.12 * random(),
      z: 160 + force * 620 * (0.4 + random()) - shard.distance * 260,
      spin: [(random() - 0.5) * 260, (random() - 0.5) * 260, (random() - 0.5) * 110],
      slip: [(random() - 0.5) * 2, (random() - 0.5) * 2, (random() - 0.5) * 0.9],
    };
  });
  layer.replaceChildren(...pieces.map(({ element }) => element));
  for (const run of after) run();

  return {
    seek(t) {
      const on = t >= T.cracks[0] && t < T.fallen + 0.4;
      layer.style.visibility = on ? "visible" : "hidden";
      if (!on) return;
      for (const piece of pieces) {
        const { shard, element, edge, slip } = piece;
        const fall = t - T.shatter - piece.delay;
        if (fall <= 0) {
          // Each strike loosens the pieces it has reached a little more, and lets the light behind them through.
          const loose = T.cracks.reduce((sum, at, strike) => sum + (shard.distance < 0.3 + strike * 0.38 ? easeOut(span(t, at, at + 0.1)) * (0.5 + strike * 0.45) : 0), 0);
          const kick = T.cracks.reduce((sum, at) => sum + pulse(t, at, 0.22), 0) + span(t, T.leak, T.shatter) * 0.6;
          const buzz = Math.sin(t * 90 + shard.distance * 20) * kick;
          element.style.transform = loose + kick === 0 ? "none" : `translate(${(slip[0] * loose + buzz * 1.4).toFixed(2)}px, ${(slip[1] * loose + buzz).toFixed(2)}px) rotate(${(slip[2] * loose * 0.28).toFixed(3)}deg) scale(${(1 - loose * 0.0016).toFixed(4)})`;
          edge.style.opacity = String(Math.min(0.55, loose * 0.16 + kick * 0.2));
          element.style.opacity = "1";
          continue;
        }
        const ease = easeOut(clamp01(fall / 1.3), 2);
        const drop = 0.5 * down * 1.55 * fall * fall;
        element.style.transform = `translate3d(${(slip[0] + piece.x * ease * 1.5).toFixed(1)}px, ${(slip[1] + piece.y * ease + drop).toFixed(1)}px, ${(piece.z * ease).toFixed(1)}px) rotateX(${(piece.spin[0] * fall).toFixed(1)}deg) rotateY(${(piece.spin[1] * fall).toFixed(1)}deg) rotateZ(${(piece.spin[2] * fall).toFixed(1)}deg)`;
        edge.style.opacity = "1";
        element.style.opacity = String(1 - smooth(span(fall, 1.05, 1.5)));
      }
    },
    dispose() {
      layer.replaceChildren();
    },
  };
}

/** The cracks themselves: bright hairlines that run outward with each strike, then let the light behind them through. */
export function drawCracks(canvas: HTMLCanvasElement, glass: Fracture, t: number, light: string, ratio: number): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (t < T.cracks[0] || t > T.shatter + 0.05) return;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const grown = T.cracks.reduce((sum, at, strike) => Math.max(sum, easeOut(span(t, at, at + 0.16), 4) * (0.34 + strike * 0.36)), 0);
  const leak = smooth(span(t, T.leak, T.shatter));
  const flash = T.cracks.reduce((sum, at) => sum + pulse(t, at, 0.3), 0);

  context.beginPath();
  glass.cracks.forEach((crack, index) => {
    // Not every crack runs as far as the last one.
    const share = clamp01((grown * (0.8 + ((index * 37) % 10) * 0.04) - crack.from) / (crack.to - crack.from));
    if (share <= 0) return;
    const [first, ...rest] = crack.points;
    const lengths = rest.map((point, i) => Math.hypot(point.x - crack.points[i].x, point.y - crack.points[i].y));
    let left = lengths.reduce((sum, length) => sum + length, 0) * share;
    context.moveTo(first.x, first.y);
    rest.forEach((point, i) => {
      if (left <= 0) return;
      const part = Math.min(1, left / Math.max(1, lengths[i]));
      context.lineTo(crack.points[i].x + (point.x - crack.points[i].x) * part, crack.points[i].y + (point.y - crack.points[i].y) * part);
      left -= lengths[i];
    });
  });
  context.lineJoin = "round";
  context.strokeStyle = "rgba(0,0,0,0.35)";
  context.lineWidth = 3;
  context.stroke();
  context.globalCompositeOperation = "lighter";
  // Soft light spilling out of the gaps. Shadows are measured in real pixels, whatever the transform.
  context.strokeStyle = light;
  context.shadowColor = light;
  for (const [size, blur, strength] of [[2 + leak * 2, 30, 0.35], [1.5 + leak, 9, 0.6]] as const) {
    context.globalAlpha = Math.min(1, strength * (0.2 + leak * 1.5 + flash * 0.7));
    context.shadowBlur = blur * (0.4 + leak) * ratio;
    context.lineWidth = size;
    context.stroke();
  }
  context.shadowBlur = 0;
  context.globalAlpha = 1;
  context.strokeStyle = "#fff";
  context.lineWidth = 1 + leak * 1.1;
  context.stroke();
  context.globalCompositeOperation = "source-over";
}
