// One ResizeObserver for every card on the layer, instead of one per card. Each card registers a callback for its element.
const handlers = new WeakMap<Element, () => void>();
let shared: ResizeObserver | null = null;

/** Calls `onResize` whenever the element's size changes (and once on registering). Returns the cleanup. */
export function observeSize(node: Element, onResize: () => void): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};
  shared ??= new ResizeObserver((entries) => {
    for (const entry of entries) handlers.get(entry.target)?.();
  });
  handlers.set(node, onResize);
  shared.observe(node);
  return () => {
    handlers.delete(node);
    shared?.unobserve(node);
  };
}
