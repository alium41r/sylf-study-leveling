import { createKit } from "@/app/components/celebration/gl/kit";
import { createGateScene } from "@/app/components/celebration/gl/gate";
import { createSkybreak } from "@/app/components/celebration/gl/skybreak";
import { createStarfall } from "@/app/components/celebration/gl/starfall";
import type { Scene, SceneInput } from "@/app/components/celebration/gl/scene";
import { linear } from "@/lib/celebration/rank-skies";
import { rankTier } from "@/lib/celebration/styles";
import { skyStars, studySky } from "@/lib/celebration/sky";
import { rankForLevel } from "@/lib/game-engine";

const SCENES: Record<string, (kit: NonNullable<ReturnType<typeof createKit>>, input: SceneInput) => Scene> = { starfall: createStarfall, gate: createGateScene, skybreak: createSkybreak };

/** A contact sheet: one scene drawn at many moments, so a whole sequence can be judged in a single look. */
export const RANK_LEVELS = [10, 25, 50, 75, 100, 125, 150];

export async function sheet(query: URLSearchParams, root: HTMLElement) {
  const name = query.get("sheet") ?? query.get("cost") ?? "starfall";
  const level = Number(query.get("level") ?? 25);
  const times = (query.get("t") ?? "0.3,0.9,1.4,1.8,2.0,2.06,2.2,2.5,3.3,4.2").split(",").map(Number);
  const width = Number(query.get("w") ?? 960);
  const height = Number(query.get("h") ?? 600);
  const shown = Number(query.get("shown") ?? 480);
  const voice = getComputedStyle(document.documentElement).getPropertyValue("--aloft-font-voice") || "serif";
  await document.fonts.load(`600 100px ${voice}`, "0123456789");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const kit = createKit(canvas);
  if (!kit) throw new Error("no webgl");
  const colors = ["#6E5BE6", "#22c55e", "#f59e0b", "#3b82f6", null];
  const study = studySky(Array.from({ length: 24 }, (_, i) => ({ durationSeconds: 900 + ((i * 977) % 4200), subjectColor: colors[i % 5] })));
  const rank = query.get("rank") ?? rankForLevel(level);
  const began = performance.now();
  const scene = SCENES[name](kit, {
    level, previousLevel: level - 1, rank, previousRank: rankForLevel(level - 1), tier: rankTier(rank), voice,
    accent: linear(query.get("accent") ?? "#8f7df2"), stars: skyStars(level), study: () => study.stars,
  });
  scene.resize(width, height);
  if (query.has("cost")) {
    root.textContent = `cost ${JSON.stringify(cost(kit.gl, scene, times, began))}`;
    return;
  }
  root.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;background:#333;padding:4px";
  for (const t of times) {
    scene.render(t);
    const cell = document.createElement("canvas");
    cell.width = width;
    cell.height = height;
    cell.style.cssText = `width:${shown}px;height:${(shown * height) / width}px`;
    cell.getContext("2d")!.drawImage(canvas, 0, 0);
    root.append(cell);
  }
  const error = kit.gl.getError();
  if (error) console.error("GL error", error);
  const done = document.createElement("p");
  done.textContent = "sheet done";
  done.style.cssText = "width:100%;margin:0;color:#999;font:11px sans-serif";
  root.append(done);
}

/**
 * What a frame really costs, drawn back to back and waited for. Unlike ?measure it does not need the page to be on screen, where browsers
 * hold frames back, so it is the number to trust when the window is covered. A frame has 16.7 ms at 60 a second.
 */
function cost(gl: WebGL2RenderingContext, scene: Scene, times: number[], began: number) {
  const pixel = new Uint8Array(4);
  const draw = (t: number) => {
    const start = performance.now();
    scene.render(t);
    const script = performance.now() - start;
    // Reading a pixel back waits until the GPU has finished.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return { script, whole: performance.now() - start };
  };
  const round = (ms: number) => Math.round(ms * 10) / 10;
  draw(times[0]);
  const ready = round(performance.now() - began);
  const frames = times.map((t) => {
    const first = draw(t).whole;
    const runs = Array.from({ length: 40 }, (_, i) => draw(t + i / 60));
    const whole = runs.map((run) => run.whole).sort((a, b) => a - b);
    const script = runs.map((run) => run.script).sort((a, b) => a - b);
    return { t, first: round(first), median: round(whole[20]), worst: round(whole[39]), script: round(script[20]) };
  });
  return { size: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`, ready, frames };
}
