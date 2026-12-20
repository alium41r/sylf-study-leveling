import { INHALE as T } from "@/lib/celebration/timing";
import { seeded } from "@/lib/celebration/motion";

/**
 * The Inhale moves the real page: its cards, rows and headings are drawn into one point and blown back into place. Nothing about them is
 * changed. Each piece gets a paused animation that the celebration's clock seeks, and cancelling the animations puts the page back exactly.
 */

const MOST = 64;
const SKIP = new Set(["SCRIPT", "STYLE", "LINK", "TEMPLATE", "NOSCRIPT", "IFRAME", "HEAD"]);

/** The parts of the page to move: the largest boxes that still read as one thing. */
export function collectPieces(body: HTMLElement, stage: Element, width: number, height: number): HTMLElement[] {
  const found: { element: HTMLElement; area: number }[] = [];
  const screen = width * height;
  const queue: Element[] = [...body.children];
  for (let visited = 0; queue.length > 0 && visited < 1500; visited += 1) {
    const element = queue.shift()!;
    if (element === stage || SKIP.has(element.tagName) || !(element instanceof HTMLElement)) continue;
    const box = element.getBoundingClientRect();
    const inView = box.right > 0 && box.bottom > 0 && box.left < width && box.top < height;
    const empty = box.width < 1 || box.height < 1;
    if (!inView && !empty) continue;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") continue;
    const area = box.width * box.height;
    const whole = element.children.length === 0 || style.display.startsWith("inline") || [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim());
    if (!whole && (empty || area > screen * 0.13)) {
      queue.push(...element.children);
      continue;
    }
    // A bare backdrop the size of the screen is the page's air, not something on it.
    if (empty || area < 260 || area > screen * 0.5 || style.display === "inline") continue;
    found.push({ element, area });
  }
  return found.sort((a, b) => b.area - a.area).slice(0, MOST).map(({ element }) => element);
}

export interface PagePieces { seek(t: number): void; dispose(): void }

export function inhalePage(pieces: readonly HTMLElement[], center: { x: number; y: number }, reach: number): PagePieces {
  const random = seeded(17);
  const total = (T.back + 0.35) * 1000;
  const animations = pieces.flatMap((element) => {
    if (typeof element.animate !== "function") return [];
    const box = element.getBoundingClientRect();
    const x = center.x - (box.left + box.width / 2);
    const y = center.y - (box.top + box.height / 2);
    const far = Math.min(1, Math.hypot(x, y) / reach);
    const turn = (random() - 0.5) * 50 + (x > 0 ? -18 : 18);
    const at = (seconds: number) => Math.min(1, Math.max(0, (seconds * 1000) / total));
    // Near things go first, and the wave reaches near things first on the way back.
    const leaves = T.pull + far * 0.3 - 0.12;
    const gone = Math.min(T.gone, leaves + 0.5);
    const returns = T.burst + 0.02 + far * 0.3;
    const move = (share: number, scale: number, spin: number) => `translate(${(x * share).toFixed(1)}px, ${(y * share).toFixed(1)}px) rotate(${spin.toFixed(1)}deg) scale(${scale})`;
    const shown = getComputedStyle(element).opacity;
    const options: KeyframeAnimationOptions = { duration: total, fill: "both" };
    return [
      element.animate([
        { transform: move(0, 1, 0), offset: 0, easing: "ease-in-out" },
        { transform: move(-0.018, 1.012, turn * -0.02), offset: at(leaves), easing: "cubic-bezier(.7,0,.9,.35)" },
        { transform: move(1, 0.03, turn), offset: at(gone), easing: "steps(1, end)" },
        { transform: move(0.72, 0.4, turn * -0.35), offset: at(returns), easing: "cubic-bezier(.12,.8,.3,1)" },
        { transform: move(-0.045, 1.03, turn * 0.05), offset: at(returns + 0.4), easing: "cubic-bezier(.4,0,.3,1)" },
        { transform: move(0, 1, 0), offset: at(returns + 0.8) },
        { transform: move(0, 1, 0), offset: 1 },
      ], { ...options, composite: "add" }),
      element.animate([
        { opacity: shown, offset: 0 },
        { opacity: shown, offset: at(gone - 0.1) },
        { opacity: 0, offset: at(gone) },
        { opacity: 0, offset: at(returns) },
        { opacity: shown, offset: at(returns + 0.22) },
        { opacity: shown, offset: 1 },
      ], options),
    ];
  });
  for (const animation of animations) animation.pause();
  return {
    seek(t) {
      for (const animation of animations) animation.currentTime = Math.min(total, t * 1000);
    },
    dispose() {
      for (const animation of animations) animation.cancel();
    },
  };
}
