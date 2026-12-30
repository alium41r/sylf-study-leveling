"use client";

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { LifeBuoy, LocateFixed, Minus, Plus } from "lucide-react";
import { Button, Marker } from "@/app/components/aloft/ui";
import { ISLAND_NAMES, type IslandId, type MapPicture, type WorldEngine } from "@/lib/world/contracts";
import { outline, outlinePath } from "@/lib/world/ui/map";
import { mapSky, type MapSky } from "@/lib/world/ui/sky-colours";
import { CHAPTERS } from "@/lib/world/story/chapters";
import type { IslandPicture, MapPlace } from "@/lib/world/ui/topdown";
import { useWorld } from "../useWorld";
import { followsPet, markAt } from "./story";
import { Sheet, Surface, Tool } from "./kit";
import styles from "../map.module.css";

/** Lower islands first, so Dawnreach lies over the heads of the stairs. */
const DRAWN: readonly IslandId[] = ["library", "market", "home", "dawnreach"];
const LISTED: readonly IslandId[] = ["dawnreach", "home", "library", "market"];

interface Box { x0: number; z0: number; x1: number; z1: number }
interface View { x: number; z: number; zoom: number }
const BOUNDS = Object.fromEntries(
  DRAWN.map((id) => {
    const xs = outline(id).map((p) => p[0]), zs = outline(id).map((p) => p[1]);
    return [id, { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) }];
  }),
) as Record<IslandId, Box>;
const WORLD: Box = {
  x0: Math.min(...DRAWN.map((id) => BOUNDS[id].x0)), z0: Math.min(...DRAWN.map((id) => BOUNDS[id].z0)),
  x1: Math.max(...DRAWN.map((id) => BOUNDS[id].x1)), z1: Math.max(...DRAWN.map((id) => BOUNDS[id].z1)),
};

/** CSS pixels to a metre. */
const CLOSEST = 24;
const PAN = 48;
const FADE = 320;
/** Room left round an island brought into view, in CSS pixels. */
const MARGIN = 16;
/** From this zoom the places on an island are named, and from the second the island's own name steps aside. */
const NAMED_FROM = 5.2;
const INSIDE_FROM = 11;

/** Flat pixel clouds, as [across, down] shares of the view; each letter of a row is one block. */
const CLOUDS: readonly (readonly [number, number])[] = [[0.06, 0.14], [0.72, 0.07], [0.83, 0.52], [0.12, 0.66], [0.46, 0.86]];
const CLOUD: readonly string[] = ["    ####      ", "  #######  ###", " #############", "##############", "  ##########  "];
const BLOCK_SIZE = 7;
const hex = (colour: number): string => `#${colour.toString(16).padStart(6, "0")}`;

function paintSky(ctx: CanvasRenderingContext2D, width: number, height: number, ratio: number, sky: MapSky) {
  const air = ctx.createLinearGradient(0, 0, 0, height);
  air.addColorStop(0, hex(sky.zenith));
  air.addColorStop(0.55, hex(sky.middle));
  air.addColorStop(1, hex(sky.horizon));
  ctx.fillStyle = air;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = hex(sky.cloud);
  ctx.globalAlpha = 0.42 - sky.night * 0.28;
  const block = BLOCK_SIZE * ratio;
  for (const [across, down] of CLOUDS)
    CLOUD.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === "#") ctx.fillRect(Math.round(across * width) + x * block, Math.round(down * height) + y * block, block, block);
    });
  ctx.globalAlpha = 1;
}

/** A picture ready to paint: itself, its soft shadow, and its shape for the chosen island's ring and the dark of night. */
interface Art { picture: MapPicture; image: HTMLCanvasElement; shadow: HTMLCanvasElement; ring: HTMLCanvasElement | null; dim: HTMLCanvasElement | null; since: number }

/** Whether the last thing the person used was the keyboard: only then does the map wear a focus ring when it takes focus. */
let byKeys = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => (byKeys = true), true);
  window.addEventListener("pointerdown", () => (byKeys = false), true);
}

function canvasOf(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  paint(ctx);
  return canvas;
}

/** The picture's shape in one colour, `shrink` times smaller. */
function silhouette(image: HTMLCanvasElement, colour: string, shrink: number): HTMLCanvasElement | null {
  return canvasOf(Math.ceil(image.width / shrink), Math.ceil(image.height / shrink), (ctx) => {
    ctx.drawImage(image, 0, 0, image.width / shrink, image.height / shrink);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  });
}

function prepare(picture: MapPicture, since: number): Art | null {
  if (!picture.width || !picture.height) return null;
  const image = canvasOf(picture.width, picture.height, (ctx) => ctx.putImageData(new ImageData(picture.rgba, picture.width, picture.height), 0, 0));
  // Shrunk hard, then enlarged smoothly when painted: a soft shadow for nothing.
  const shadow = image && silhouette(image, "black", 10);
  return image && shadow ? { picture, image, shadow, ring: null, dim: null, since } : null;
}

type Props = { engine: WorldEngine; onClose: () => void };

export function TravelPanel({ engine, onClose }: Props) {
  const island = useWorld(engine, (s) => s.island);
  const name = useWorld(engine, (s) => s.name);
  const pet = useWorld(engine, (s) => s.pet.name);
  const progress = useWorld(engine, (s) => s.story);
  const echoes = useWorld(engine, (s) => s.echoes);
  const reduced = useWorld(engine, (s) => s.settings.reducedMotion);
  // Coarse steps: a sky that drifts need not repaint the map every frame.
  const time = useWorld(engine, (s) => Math.round(s.time * 200) / 200);
  const [chosen, setChosen] = useState<IslandId | null>(null);
  /** Where the view is easing to. */
  const [glide, setGlide] = useState<View | null>(null);
  const [places, setPlaces] = useState<readonly MapPlace[]>([]);
  const nameOf = (id: IslandId) => (id === "home" ? name : ISLAND_NAMES[id]);

  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  /** The middle of the view in metres and its scale. Kept outside React: panning repaints, it does not re-render. */
  const view = useRef({ x: 0, z: 0, zoom: 0 });
  const size = useRef({ w: 0, h: 0 });
  const arts = useRef(new Map<IslandId, Art>());
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const fading = useRef(false);

  const farthest = () => Math.min(size.current.w / (WORLD.x1 - WORLD.x0 + 24), size.current.h / (WORLD.z1 - WORLD.z0 + 24));

  /** Where a world point lands in the view, in CSS pixels. */
  const screen = (x: number, z: number): [number, number] => {
    const { x: cx, z: cz, zoom } = view.current;
    return [size.current.w / 2 + (x - cx) * zoom, size.current.h / 2 + (z - cz) * zoom];
  };

  const paintMarkers = () => {
    const at = engine.whereabouts();
    const place = (node: HTMLElement | null, point: { x: number; z: number } | null | undefined, turn = 0) => {
      if (!node) return;
      node.hidden = !point;
      if (!point) return;
      const [x, y] = screen(point.x, point.z);
      node.style.transform = `translate(${x}px, ${y}px) rotate(${turn}rad)`;
    };
    // Yaw turns counter-clockwise from above and CSS turns clockwise.
    place(arrow.current, at, at ? -at.yaw : 0);
    place(dot.current, at?.pet);
    overlay.current?.querySelectorAll<HTMLElement>("[data-follow]").forEach((node) => {
      const to = markAt({ x: Number(node.dataset.x), z: Number(node.dataset.z), follows: true }, at?.pet);
      node.dataset.x = String(to.x);
      node.dataset.z = String(to.z);
      const [x, y] = screen(to.x, to.z);
      node.style.transform = `translate(${x}px, ${y}px)`;
    });
  };

  const paintLabels = () => {
    const { w, h } = size.current;
    const named = view.current.zoom >= NAMED_FROM;
    /** The zoom buttons and the legend, and then each island's name as it is placed: nothing else is written there. */
    const taken: Box[] = [...(host.current?.querySelectorAll<HTMLElement>("[data-fixed]") ?? [])].map((node) => ({
      x0: node.offsetLeft, z0: node.offsetTop, x1: node.offsetLeft + node.offsetWidth, z1: node.offsetTop + node.offsetHeight,
    }));
    const fixed = taken.length;
    const under = (box: Box) => taken.find((other) => box.x0 < other.x1 && box.x1 > other.x0 && box.z0 < other.z1 && box.z1 > other.z0);
    overlay.current?.querySelectorAll<HTMLElement>("[data-isle]").forEach((node) => {
      let [x, y] = screen(Number(node.dataset.x), Number(node.dataset.z));
      // An island's name slides along the edge of the view so long as some of the island is in it.
      const box = BOUNDS[node.dataset.isle as IslandId];
      const [left, top] = screen(box.x0, box.z0), [right, bottom] = screen(box.x1, box.z1);
      node.hidden = view.current.zoom >= INSIDE_FROM || right < 0 || bottom < 0 || left > w || top > h;
      if (node.hidden) return;
      const words = node.firstElementChild as HTMLElement;
      const half = words.offsetWidth / 2, tall = words.offsetHeight / 2;
      x = Math.max(half + 8, Math.min(w - half - 8, x));
      y = Math.max(18, Math.min(h - 18, y));
      const around = () => ({ x0: x - half, z0: y - tall, x1: x + half, z1: y + tall });
      // Clear of the buttons and the legend: sideways, toward the middle of the view.
      for (let n = 0, over = under(around()); over && n < fixed; n++, over = under(around())) x = x > w / 2 ? over.x0 - half - 6 : over.x1 + half + 6;
      taken.push(around());
      node.style.transform = `translate(${x}px, ${y}px)`;
    });
    overlay.current?.querySelectorAll<HTMLElement>("[data-x]:not([data-isle])").forEach((node) => {
      const [x, y] = screen(Number(node.dataset.x), Number(node.dataset.z));
      // The story's mark and found echoes are shown at every zoom.
      const echo = node.dataset.echo !== undefined || node.dataset.story !== undefined;
      node.hidden = (!echo && !named) || x < 0 || y < 0 || x > w || y > h;
      node.style.transform = `translate(${x}px, ${y}px)`;
      if (node.hidden || echo) return;
      const words = node.firstElementChild as HTMLElement;
      const wide = words.offsetWidth, tall = words.offsetHeight / 2;
      // A name that would run off the right edge sits to the left of its dot instead.
      const flip = x + wide > w;
      node.toggleAttribute("data-flip", flip);
      const start = flip ? x + 8 - wide : x - 8;
      node.hidden = !!under({ x0: start, z0: y - tall, x1: start + wide, z1: y + tall });
    });
  };

  const paint = () => {
    const node = canvas.current, ctx = node?.getContext("2d");
    const { w, h } = size.current;
    if (node && ctx && w) {
      const ratio = window.devicePixelRatio || 1;
      if (node.width !== Math.round(w * ratio) || node.height !== Math.round(h * ratio)) {
        node.width = Math.round(w * ratio);
        node.height = Math.round(h * ratio);
      }
      const { zoom } = view.current;
      const tokens = getComputedStyle(node);
      const now = performance.now();
      fading.current = false;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const sky = mapSky(time);
      paintSky(ctx, node.width, node.height, ratio, sky);
      for (const id of DRAWN) {
        const art = arts.current.get(id);
        const shown = art ? Math.min(1, (now - art.since) / FADE) : 0;
        if (shown < 1) {
          // The island's shape stands in until its picture is ready.
          const [x, y] = screen(0, 0);
          ctx.setTransform(zoom * ratio, 0, 0, zoom * ratio, x * ratio, y * ratio);
          ctx.globalAlpha = 1 - shown;
          const shape = new Path2D(outlinePath(id));
          ctx.fillStyle = tokens.getPropertyValue("--aloft-raised");
          ctx.fill(shape);
          ctx.lineWidth = (id === chosen ? 3 : 1.5) / zoom;
          ctx.strokeStyle = id === chosen ? tokens.color : tokens.getPropertyValue("--aloft-line-strong");
          ctx.stroke(shape);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          if (art) fading.current = true;
        }
        if (!art) continue;
        const { picture } = art;
        const [x, y] = screen(picture.x, picture.z);
        const scale = picture.metres * zoom;
        const paintAt = (image: CanvasImageSource, dx: number, dy: number) => ctx.drawImage(image, (x + dx) * ratio, (y + dy) * ratio, picture.width * scale * ratio, picture.height * scale * ratio);
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = 0.22 * shown;
        paintAt(art.shadow, zoom * 1.2, zoom * 2);
        ctx.globalAlpha = shown;
        // Hard pixels when enlarged; smoothed when shrunk, or thin things would break up.
        ctx.imageSmoothingEnabled = scale * ratio < 1;
        if (id === chosen) {
          art.ring ??= silhouette(art.image, tokens.color, 1);
          if (art.ring) for (let turn = 0; turn < 8; turn++) paintAt(art.ring, Math.cos((turn * Math.PI) / 4) * 3, Math.sin((turn * Math.PI) / 4) * 3);
        }
        paintAt(art.image, 0, 0);
        if (sky.night) {
          art.dim ??= silhouette(art.image, hex(mapSky(0).zenith), 1);
          ctx.globalAlpha = sky.night * 0.3 * shown;
          if (art.dim) paintAt(art.dim, 0, 0);
        }
        ctx.globalAlpha = 1;
      }
      ctx.globalAlpha = 1;
    }
    paintLabels();
    paintMarkers();
  };

  /** A view kept over the archipelago. Once everything fits across, that axis stays in the middle. */
  const within = (x: number, z: number, zoom: number): View => {
    const scale = Math.max(Math.min(farthest(), CLOSEST), Math.min(CLOSEST, zoom));
    const hold = (at: number, from: number, to: number, pixels: number) => {
      const half = pixels / 2 / scale;
      return half * 2 >= to - from ? (from + to) / 2 : Math.max(from + half / 2, Math.min(to - half / 2, at));
    };
    return { x: hold(x, WORLD.x0, WORLD.x1, size.current.w), z: hold(z, WORLD.z0, WORLD.z1, size.current.h), zoom: scale };
  };
  const show = (next: View) => {
    view.current = next;
    paint();
  };
  /** Puts the view there at once, ending any easing. */
  const move = (x: number, z: number, zoom: number) => {
    setGlide(null);
    show(within(x, z, zoom));
  };
  const ease = (x: number, z: number, zoom: number) => {
    if (reduced) move(x, z, zoom);
    else setGlide(within(x, z, zoom));
  };

  /** Zooms while the world point under (px, py) stays where it is. */
  const zoomBy = (factor: number, px = size.current.w / 2, py = size.current.h / 2) => {
    const { x, z, zoom } = view.current;
    const next = Math.max(farthest(), Math.min(CLOSEST, zoom * factor));
    const keep = 1 / zoom - 1 / next;
    move(x + (px - size.current.w / 2) * keep, z + (py - size.current.h / 2) * keep, next);
  };

  /** The person in the middle, with the whole of their island around them. */
  const centre = () => {
    const at = engine.whereabouts();
    const box = island ? BOUNDS[island] : WORLD;
    const x = at?.x ?? (box.x0 + box.x1) / 2, z = at?.z ?? (box.z0 + box.z1) / 2;
    const across = Math.max(x - box.x0, box.x1 - x) + 4, down = Math.max(z - box.z0, box.z1 - z) + 4;
    move(x, z, Math.min(size.current.w / (across * 2), size.current.h / (down * 2)));
  };

  const glideTo = useEffectEvent((from: View, to: View, part: number) =>
    // Zoom by ratio, so it feels even at every scale.
    show({ x: from.x + (to.x - from.x) * part, z: from.z + (to.z - from.z) * part, zoom: from.zoom * (to.zoom / from.zoom) ** part }));
  useEffect(() => {
    if (!glide) return;
    const from = view.current, start = performance.now();
    let frame = requestAnimationFrame(function step() {
      const t = Math.min(1, (performance.now() - start) / FADE);
      glideTo(from, glide, 1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [glide]);

  const repaint = useEffectEvent(paint);
  const measure = useEffectEvent(() => {
    const node = host.current;
    if (!node) return;
    size.current = { w: node.clientWidth, h: node.clientHeight };
    if (!view.current.zoom && size.current.w) centre();
    else move(view.current.x, view.current.z, view.current.zoom);
  });

  /** Collects pictures that have arrived or changed, and says whether anything on the map moved. */
  const last = useRef("");
  const look = useEffectEvent((): boolean => {
    let changed = false;
    for (const id of DRAWN) {
      const picture = engine.mapOf(id);
      if (!picture || arts.current.get(id)?.picture === picture) continue;
      // Only a first picture fades in.
      const art = prepare(picture, arts.current.has(id) || reduced ? -FADE : performance.now());
      if (!art) continue;
      arts.current.set(id, art);
      changed = true;
    }
    if (changed) setPlaces(DRAWN.flatMap((id) => (arts.current.get(id)?.picture as Partial<IslandPicture> | undefined)?.places ?? []));
    const at = engine.whereabouts();
    const where = at ? `${at.x} ${at.z} ${at.yaw} ${at.pet?.x} ${at.pet?.z}` : "";
    const moved = where !== last.current;
    last.current = where;
    if (changed || fading.current) paint();
    else if (moved) paintMarkers();
    return changed || fading.current || moved;
  });

  useEffect(() => {
    measure();
    // A frame loop while anything moves; once still, it only looks again now and then.
    let frame = 0, timer = 0, still = 0;
    const tick = () => {
      still = look() ? 0 : still + 1;
      if (still < 30) frame = requestAnimationFrame(tick);
      else timer = window.setTimeout(() => (frame = requestAnimationFrame(tick)), 500);
    };
    frame = requestAnimationFrame(tick);
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => measure());
    if (host.current) watch?.observe(host.current);
    // A new theme changes the colours the canvas reads, and the pixel font changes how wide names are.
    const theme = new MutationObserver(() => {
      arts.current.forEach((art) => (art.ring = null));
      repaint();
    });
    theme.observe(document.documentElement, { attributes: true });
    void document.fonts?.ready.then(() => repaint());
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      watch?.disconnect();
      theme.disconnect();
    };
  }, []);

  // New labels and another choice need a repaint.
  useEffect(() => repaint(), [places, chosen, echoes, name, time, progress]);

  const wheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const box = host.current!.getBoundingClientRect();
    zoomBy(Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0016)), event.clientX - box.left, event.clientY - box.top);
  });
  useEffect(() => {
    const node = host.current!;
    const listener = (event: WheelEvent) => wheel(event);
    node.addEventListener("wheel", listener, { passive: false });
    return () => node.removeEventListener("wheel", listener);
  }, []);

  /** The island drawn at a point of the view, topmost first. */
  const islandAt = (px: number, py: number): IslandId | null => {
    const { x, z, zoom } = view.current;
    const wx = x + (px - size.current.w / 2) / zoom, wz = z + (py - size.current.h / 2) / zoom;
    for (const id of [...DRAWN].reverse()) {
      const picture = arts.current.get(id)?.picture;
      if (picture) {
        const ix = Math.floor((wx - picture.x) / picture.metres), iz = Math.floor((wz - picture.z) / picture.metres);
        if (ix >= 0 && iz >= 0 && ix < picture.width && iz < picture.height && picture.rgba[(ix + picture.width * iz) * 4 + 3]) return id;
      } else {
        const box = BOUNDS[id];
        if (wx >= box.x0 && wx <= box.x1 && wz >= box.z0 && wz <= box.z1) return id;
      }
    }
    return null;
  };

  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("button")) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    setGlide(null);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
  };
  const slide = (event: PointerEvent) => {
    const from = drag.current;
    if (!from || from.id !== event.pointerId) return;
    const dx = event.clientX - from.x, dy = event.clientY - from.y;
    // A small wobble is still a press.
    if (!from.moved && Math.hypot(dx, dy) < 5) return;
    drag.current = { ...from, x: event.clientX, y: event.clientY, moved: true };
    move(view.current.x - dx / view.current.zoom, view.current.z - dy / view.current.zoom, view.current.zoom);
  };
  const release = (event: PointerEvent) => {
    const from = drag.current;
    drag.current = null;
    if (!from || from.moved || event.type === "pointercancel") return;
    const box = host.current!.getBoundingClientRect();
    const id = islandAt(event.clientX - box.left, event.clientY - box.top);
    if (id) reveal(id);
  };

  /** Chooses an island pressed on the map: the zoom stays, and the view moves only as far as it takes to show it all. */
  const reveal = (id: IslandId) => {
    setChosen(id);
    const box = BOUNDS[id], { x, z, zoom } = view.current;
    const nudge = (at: number, from: number, to: number, pixels: number) => {
      const half = pixels / 2 / zoom, room = MARGIN / zoom;
      return to - from + room * 2 > half * 2 ? (from + to) / 2 : Math.max(to + room - half, Math.min(from - room + half, at));
    };
    const nx = nudge(x, box.x0, box.x1, size.current.w), nz = nudge(z, box.z0, box.z1, size.current.h);
    if (nx !== x || nz !== z) ease(nx, nz, zoom);
  };

  const keys = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { x, z, zoom } = view.current;
    const step = PAN / zoom;
    const to: Record<string, () => void> = {
      ArrowLeft: () => move(x - step, z, zoom), ArrowRight: () => move(x + step, z, zoom),
      ArrowUp: () => move(x, z - step, zoom), ArrowDown: () => move(x, z + step, zoom),
      "+": () => zoomBy(1.4), "=": () => zoomBy(1.4), "-": () => zoomBy(1 / 1.4), c: centre, C: centre,
    };
    const run = to[event.key];
    if (!run) return;
    event.preventDefault();
    event.stopPropagation();
    run();
  };

  /** Chooses an island from the list: the view goes to where all of it fits. */
  const choose = (id: IslandId) => {
    setChosen(id);
    const box = BOUNDS[id];
    const zoom = Math.min(size.current.w / (box.x1 - box.x0 + 16), size.current.h / (box.z1 - box.z0 + 16));
    ease((box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2, zoom);
  };
  const go = () => {
    if (!chosen) return;
    engine.travel(chosen);
    onClose();
  };
  const found = places.filter((place) => place.kind !== "echo" || (!!place.echo && echoes.includes(place.echo)));
  const arrowShape = <path d="M0 -10L7.5 8.5L0 4.5L-7.5 8.5Z" />;
  // Where the open tasks of this chapter are, one mark to a place.
  const marks = [...new Map(
    (progress.startedAt && progress.levelMet ? CHAPTERS[progress.chapter - 1]?.tasks ?? [] : [])
      .filter((task) => task.at && (progress.tasks.find((entry) => entry.id === task.id)?.have ?? 0) < task.need)
      .map((task) => {
        const box = BOUNDS[task.at!.island];
        const at = { x: task.at!.x ?? (box.x0 + box.x1) / 2, z: task.at!.z ?? (box.z0 + box.z1) / 2, follows: followsPet(task) };
        return [at.follows ? "pet" : `${at.x} ${at.z}`, at] as const;
      }),
  ).entries()];

  return (
    <Sheet title="Map" wide onClose={onClose}>
      <div className={styles.panel} onKeyDown={(event) => { host.current!.dataset.ring = ""; keys(event); }}>
        <div ref={host} className={styles.sea} tabIndex={0} data-autofocus role="application" aria-label="Map of the islands. Arrow keys move it, plus and minus zoom, C centres on you."
          onPointerDown={(event) => { delete event.currentTarget.dataset.ring; press(event); }} onFocus={(event) => { if (byKeys) event.currentTarget.dataset.ring = ""; }} onPointerMove={slide} onPointerUp={release} onPointerCancel={release}>
          <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
          <div ref={overlay} className={styles.overlay} aria-hidden="true">
            {found.map((place) =>
              place.kind === "echo" ? (
                <span key={place.echo} className={styles.anchor} data-x={place.x} data-z={place.z} data-echo=""><span className={styles.echo} /></span>
              ) : (
                <span key={`${place.kind} ${place.x} ${place.z}`} className={styles.anchor} data-x={place.x} data-z={place.z}><span className={styles.place}><i />{place.label}</span></span>
              ),
            )}
            {marks.map(([key, mark]) => {
              const at = markAt(mark, engine.whereabouts()?.pet);
              return <span key={key} className={styles.anchor} data-x={at.x} data-z={at.z} data-story="" data-follow={mark.follows ? "" : undefined}><span className={styles.storyMark} /></span>;
            })}
            {LISTED.map((id) => {
              const box = BOUNDS[id];
              return (
                <span key={id} className={styles.anchor} data-x={(box.x0 + box.x1) / 2} data-z={id === "dawnreach" ? box.z0 - 10 : box.z1 + 3} data-isle={id}>
                  <span className={styles.isle} data-chosen={id === chosen || undefined}>{id === chosen ? <Marker /> : null}{nameOf(id)}</span>
                </span>
              );
            })}
            <div ref={dot} className={styles.anchor} hidden><span className={styles.dragon} /></div>
            <div ref={arrow} className={styles.anchor} hidden><svg className={styles.you} viewBox="-16 -16 32 32" width="38" height="38"><circle r="14" />{arrowShape}</svg></div>
          </div>
          <Surface className={styles.zoom} data-solid data-fixed>
            <Tool label="Zoom in" shortcut="+" side="left" icon={<Plus size={18} aria-hidden="true" />} onClick={() => zoomBy(1.4)} />
            <Tool label="Zoom out" shortcut="-" side="left" icon={<Minus size={18} aria-hidden="true" />} onClick={() => zoomBy(1 / 1.4)} />
            <Tool label="Centre on me" shortcut="C" side="left" icon={<LocateFixed size={18} aria-hidden="true" />} onClick={centre} />
          </Surface>
          <ul className={styles.legend} aria-hidden="true" data-fixed>
            <li><svg viewBox="-12 -12 24 24" width="14" height="14" className={styles.you}>{arrowShape}</svg>You</li>
            <li><span className={styles.dragon} />{pet}</li>
            {marks.length ? <li><span className={styles.storyMark} />Story</li> : null}
            {found.some((place) => place.kind === "echo") ? <li><span className={styles.echo} />Echo found</li> : null}
          </ul>
        </div>

        <div className={styles.choose}>
          <ul className={styles.islands} aria-label="Islands">
            {LISTED.map((id) => (
              <li key={id}>
                <Button size="small" aria-pressed={chosen === id} aria-current={id === island ? "location" : undefined} aria-describedby={id === island ? "world-map-here" : undefined} onClick={() => choose(id)}>
                  {chosen === id ? <Marker /> : null}{nameOf(id)}
                </Button>
                {id === island ? <small id="world-map-here">You are here</small> : null}
              </li>
            ))}
          </ul>
          <div className={styles.go} aria-live="polite">
            {chosen ? <Button variant="emphasis" onClick={go}>{`Go to ${nameOf(chosen)}`}</Button> : <p>Choose an island to travel there.</p>}
          </div>
        </div>

        <div className={styles.foot}>
          <Button icon={<LifeBuoy aria-hidden="true" />} onClick={() => { engine.unstick(); onClose(); }}>I am stuck</Button>
          <p>Takes you to safe ground. Nothing you built changes.</p>
        </div>
      </div>
    </Sheet>
  );
}
