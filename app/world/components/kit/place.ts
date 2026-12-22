export type Side = "top" | "bottom" | "left" | "right";

const GAP = 8;

/** Puts a fixed box beside an anchor, turning to the other side when there is no room and never leaving the window. */
export function place(box: HTMLElement, anchor: Element, side: Side) {
  const a = anchor.getBoundingClientRect();
  const w = box.offsetWidth, h = box.offsetHeight;
  const fits = { top: a.top - h - GAP >= GAP, bottom: a.bottom + h + GAP <= window.innerHeight - GAP, left: a.left - w - GAP >= GAP, right: a.right + w + GAP <= window.innerWidth - GAP };
  const turned = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;
  const at = fits[side] ? side : turned[side];
  const x = at === "left" ? a.left - w - GAP : at === "right" ? a.right + GAP : a.left + (a.width - w) / 2;
  const y = at === "top" ? a.top - h - GAP : at === "bottom" ? a.bottom + GAP : a.top + (a.height - h) / 2;
  box.style.left = `${Math.round(Math.max(GAP, Math.min(window.innerWidth - w - GAP, x)))}px`;
  box.style.top = `${Math.round(Math.max(GAP, Math.min(window.innerHeight - h - GAP, y)))}px`;
  box.dataset.side = at;
}

/** Floating parts leave their clipping parents for the world's root, where the theme and quality still apply. */
export const layerFor = (node: Element): HTMLElement => node.closest<HTMLElement>("[data-world-root]") ?? document.body;
