// Lets what sits beside the Command Center keep it as it is while the pointer is there. Moving from the tools to Sylvie's ask bar
// would otherwise shrink the tools and slide the ask bar out from under the pointer; arriving at the ask bar from the canvas must
// not grow them either, for the same reason. One Command Center is on screen at a time, so one set of handlers is enough.
interface DockHover { hold(): void; release(): void }

let current: DockHover | null = null;

export function registerDockHover(handlers: DockHover) {
  current = handlers;
  return () => { if (current === handlers) current = null; };
}

export const holdDock = () => current?.hold();
export const releaseDock = () => current?.release();
