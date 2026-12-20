import { fracture, type Fracture } from "@/lib/celebration/fracture";
import { rankSky, linear } from "@/lib/celebration/rank-skies";
import { skyStars, type StudyStar } from "@/lib/celebration/sky";
import { rankTier, type CelebrationKind, type CelebrationStyle } from "@/lib/celebration/styles";
import { INHALE, SKYBREAK } from "@/lib/celebration/timing";
import { easeOut, smooth, span } from "@/lib/celebration/motion";
import { createGateScene } from "./gl/gate";
import { INHALE_CENTER_Y, createInhale } from "./gl/inhale";
import { createKit, type Kit } from "./gl/kit";
import type { Scene, SceneInput } from "./gl/scene";
import { createSkybreak } from "./gl/skybreak";
import { createStarfall } from "./gl/starfall";
import { collectPieces, inhalePage, type PagePieces } from "./page-pieces";
import { drawCracks, shatterPage, type PageShards } from "./page-shards";

/** One celebration, ready to play. It owns no clock: whoever holds it seeks it, so it can be paused, skipped and inspected. */

export interface ShowStage {
  root: HTMLElement;
  /** Holds the drawing. Each show brings its own canvas, because a released WebGL context cannot be used again. */
  glass: HTMLElement;
  veil: HTMLElement;
  shards: HTMLElement;
  cracks: HTMLCanvasElement;
  numeral: HTMLElement;
}

export interface ShowInput {
  style: CelebrationStyle;
  kind: CelebrationKind;
  level: number;
  previousLevel: number;
  rank: string;
  previousRank: string;
  study: () => readonly StudyStar[];
}

export interface Show {
  seek(t: number): void;
  resize(): void;
  /** Draws fewer pixels from now on. Returns false when there is nothing left to give. */
  relax(): boolean;
  dispose(): void;
}

const MOST_PIXELS = 2_300_000;

/** Any CSS color as display channels in 0..1. */
function channels(color: string): [number, number, number] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [1, 1, 1];
  context.fillStyle = "#8f7df2";
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}
const hex = (rgb: readonly number[]) => `#${rgb.map((n) => Math.round(n * 255).toString(16).padStart(2, "0")).join("")}`;

/** Waits for the voice typeface, but never long enough to be felt. */
export async function voiceReady(text: string): Promise<string> {
  const voice = getComputedStyle(document.documentElement).getPropertyValue("--aloft-font-voice").trim() || "Georgia, serif";
  const load = document.fonts?.load(`600 100px ${voice}`, text).catch(() => undefined);
  await Promise.race([load, new Promise((resolve) => setTimeout(resolve, 350))]);
  return voice;
}

/** Builds the sequence, or returns null when this browser cannot draw it. */
export function createShow(stage: ShowStage, input: ShowInput, voice: string): Show | null {
  const { glass: holder, veil, root, numeral, cracks } = stage;
  const canvas = document.createElement("canvas");
  holder.replaceChildren(canvas);
  const theme = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => channels(theme.getPropertyValue(name).trim() || fallback);
  const accent = read("--aloft-accent-mote", "#8f7df2");
  const ground = read("--aloft-ground", "#100e17");
  const inhale = input.style === "skybreak" && input.kind === "level";
  const skybreak = input.style === "skybreak" && input.kind === "rank";

  let width = window.innerWidth;
  let height = window.innerHeight;
  let quality = Math.min(window.devicePixelRatio || 1, 1.75);
  let kit: Kit | null = null;
  let scene: Scene;
  let pieces: PagePieces | null = null;
  let shards: PageShards | null = null;
  let glass: Fracture | null = null;

  const size = () => {
    const ratio = Math.min(quality, Math.sqrt(MOST_PIXELS / Math.max(1, width * height)));
    const [w, h] = [Math.max(2, Math.round(width * ratio)), Math.max(2, Math.round(height * ratio))];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    scene.resize(w, h);
  };

  const undo = () => {
    pieces?.dispose();
    shards?.dispose();
    kit?.dispose();
    canvas.remove();
  };

  try {
    kit = createKit(canvas);
    if (!kit) {
      undo();
      return null;
    }
    const sceneInput: SceneInput = {
      level: input.level, previousLevel: input.previousLevel, rank: input.rank, previousRank: input.previousRank, tier: rankTier(input.rank),
      voice, accent: linear(hex(accent)), stars: skyStars(input.level), study: input.study,
    };
    if (inhale) scene = createInhale(kit, { level: input.level, accent, ink: read("--aloft-ink", "#ffffff"), lightPage: ground[0] * 0.3 + ground[1] * 0.6 + ground[2] * 0.1 > 0.5 });
    else if (skybreak) scene = createSkybreak(kit, sceneInput);
    else if (input.kind === "rank") scene = createGateScene(kit, sceneInput);
    else scene = createStarfall(kit, sceneInput);
    size();

    if (inhale) {
      const center = { x: width / 2, y: (height / 2) * (1 - INHALE_CENTER_Y) };
      pieces = inhalePage(collectPieces(document.body, root, width, height), center, Math.hypot(width, height) / 2);
    }
    if (skybreak) {
      glass = fracture(width, height, { x: width * 0.5, y: height * 0.44 }, width < 700 ? 7 : 9, input.level + 3);
      shards = shatterPage(stage.shards, root, glass, width, height);
      // Compile and warm the sky now, so nothing hitches on the frame the glass breaks.
      scene.render(SKYBREAK.shatter);
    }
  } catch (error) {
    console.error("The celebration could not start", error);
    undo();
    return null;
  }
  const light = rankSky(rankTier(input.rank)).light;
  const crackRatio = Math.min(window.devicePixelRatio || 1, 2);

  return {
    seek(t) {
      if (skybreak && glass) {
        const behind = t >= SKYBREAK.cracks[0];
        canvas.style.opacity = behind ? "1" : "0";
        if (cracks.width !== Math.round(width * crackRatio)) {
          cracks.width = Math.round(width * crackRatio);
          cracks.height = Math.round(height * crackRatio);
        }
        drawCracks(cracks, glass, t, light, crackRatio);
        shards?.seek(t);
        if (behind) scene.render(t);
        return;
      }
      if (inhale) {
        canvas.style.opacity = "1";
        pieces?.seek(t);
        const hold = smooth(span(t, INHALE.pull + 0.3, INHALE.gone + 0.08));
        const rest = smooth(span(t, INHALE.burst + 0.1, INHALE.burst + 0.8));
        veil.style.opacity = String(hold * (1 - rest * 0.06));
        root.style.setProperty("--cel-clear", String(rest));
        const pop = span(t, INHALE.burst, INHALE.burst + 0.62);
        const back = 1 + 2.4 * Math.pow(pop - 1, 3) + 1.4 * Math.pow(pop - 1, 2);
        numeral.style.opacity = String(easeOut(span(t, INHALE.burst, INHALE.burst + 0.12)));
        numeral.style.transform = `scale(${(0.04 + 0.96 * back).toFixed(4)})`;
      } else {
        canvas.style.opacity = String(smooth(span(t, 0, 0.45)));
      }
      scene.render(t);
    },
    resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      size();
    },
    relax() {
      if (quality <= 0.6) return false;
      quality = Math.max(0.6, quality * 0.78);
      size();
      return true;
    },
    dispose: undo,
  };
}
