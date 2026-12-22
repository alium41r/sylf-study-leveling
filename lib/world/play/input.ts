/** Keyboard, mouse and trackpad as one small mutable state the frame loop reads. Nothing here moves anything. */

export interface Delta { x: number; y: number }
export interface PointerInfo {
  /** Pixels from the element's top left. */
  x: number;
  y: number;
  /** The same as -1..1 with y up, ready for a raycaster. */
  nx: number;
  ny: number;
  inside: boolean;
  leftDown: boolean;
}
export interface InputState {
  /** -1..1: right and forward. */
  moveX: number;
  moveY: number;
  /** E minus Q, for free flight. */
  rise: number;
  run: boolean;
  jumpHeld: boolean;
  /** True from the press until the next endFrame, so a quick tap is never missed. */
  jumpPressed: boolean;
  /** Pixels dragged since the last endFrame, by button. Nothing is reported until a press has become a drag. */
  left: Delta;
  middle: Delta;
  right: Delta;
  /** Mouse movement while the pointer is locked. */
  lock: Delta;
  /** Wheel steps since the last endFrame, positive is farther away. */
  zoom: number;
  pointer: PointerInfo;
}
export interface KeyPress { code: string; shift: boolean; command: boolean; repeat: boolean }
export interface Click { x: number; y: number; nx: number; ny: number; button: "left" | "middle" | "right"; shift: boolean }
export interface InputHandlers {
  /** Every key that is not typing into the interface. Return true when it was used. */
  onKey?: (press: KeyPress) => boolean | void;
  onClick?: (click: Click) => void;
}
export interface Input {
  state: InputState;
  /** Call once at the end of each frame. */
  endFrame(): void;
  setPaused(paused: boolean): void;
  requestLock(): void;
  exitLock(): void;
  dispose(): void;
}

const CLICK_PIXELS = 5;
const CLICK_MS = 300;
const HELD = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight", "Space"]);
const BUTTONS = ["left", "middle", "right"] as const;
/** Widgets that steer themselves with the arrows, Space and Enter. */
const COMPOSITE = '[role="slider"],[role="radio"],[role="tab"],[role="menuitem"],[role="option"],[role="listbox"]';

/** True when the key belongs to whatever has focus, not to the world. */
function belongsToInterface(code: string): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return false;
  if (active.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[aria-modal="true"]')) return true;
  const activates = code === "Space" || code === "Enter" || code === "NumpadEnter";
  if (activates && active.closest('button,a[href],summary,[role="button"]')) return true;
  return (activates || code.startsWith("Arrow")) && !!active.closest(COMPOSITE);
}

export function createInput(element: HTMLElement, handlers: InputHandlers = {}): Input {
  const state: InputState = {
    moveX: 0, moveY: 0, rise: 0, run: false, jumpHeld: false, jumpPressed: false,
    left: { x: 0, y: 0 }, middle: { x: 0, y: 0 }, right: { x: 0, y: 0 }, lock: { x: 0, y: 0 },
    zoom: 0,
    pointer: { x: 0, y: 0, nx: 0, ny: 0, inside: false, leftDown: false },
  };
  const held = new Set<string>();
  let paused = false;
  /** The press in progress, from first button down to last button up. */
  let press: { id: number; x: number; y: number; lastX: number; lastY: number; at: number; button: number; dragging: boolean; chord: boolean } | null = null;

  const any = (a: string, b: string): number => (held.has(a) || held.has(b) ? 1 : 0);
  const refresh = (): void => {
    state.moveX = any("KeyD", "ArrowRight") - any("KeyA", "ArrowLeft");
    state.moveY = any("KeyW", "ArrowUp") - any("KeyS", "ArrowDown");
    state.rise = (held.has("KeyE") ? 1 : 0) - (held.has("KeyQ") ? 1 : 0);
    state.run = any("ShiftLeft", "ShiftRight") === 1;
    state.jumpHeld = held.has("Space");
  };
  const clearDeltas = (): void => {
    state.left.x = state.left.y = state.middle.x = state.middle.y = 0;
    state.right.x = state.right.y = state.lock.x = state.lock.y = 0;
    state.zoom = 0;
    state.jumpPressed = false;
  };
  const clear = (): void => {
    held.clear();
    press = null;
    state.pointer.leftDown = false;
    clearDeltas();
    refresh();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (paused || event.defaultPrevented || event.isComposing) return;
    // macOS swallows the key up of anything released while Command is held.
    if (event.code.startsWith("Meta")) {
      held.clear();
      refresh();
      return;
    }
    if (belongsToInterface(event.code)) return;
    const command = event.ctrlKey || event.metaKey;
    let used = false;
    if (!command && !event.altKey && HELD.has(event.code)) {
      if (event.code === "Space" && !event.repeat) state.jumpPressed = true;
      held.add(event.code);
      refresh();
      used = !event.code.startsWith("Shift");
    }
    if (handlers.onKey?.({ code: event.code, shift: event.shiftKey, command, repeat: event.repeat }) === true) used = true;
    if (used) event.preventDefault();
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (held.delete(event.code)) refresh();
  };

  const locate = (event: MouseEvent): void => {
    const box = element.getBoundingClientRect();
    const pointer = state.pointer;
    pointer.x = event.clientX - box.left;
    pointer.y = event.clientY - box.top;
    pointer.nx = box.width ? (pointer.x / box.width) * 2 - 1 : 0;
    pointer.ny = box.height ? 1 - (pointer.y / box.height) * 2 : 0;
  };
  const locked = (): boolean => document.pointerLockElement === element;

  const onPointerDown = (event: PointerEvent): void => {
    if (paused || event.button > 2) return;
    event.preventDefault();
    element.focus({ preventScroll: true });
    // Focus stays on a text field when the canvas cannot take it, which would keep the keys from the world.
    if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
    locate(event);
    state.pointer.inside = true;
    if (press) {
      press.chord = true;
      state.pointer.leftDown = false;
      return;
    }
    state.pointer.leftDown = event.button === 0;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, at: event.timeStamp, button: event.button, dragging: false, chord: false };
    element.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (paused) return;
    if (locked()) {
      state.lock.x += event.movementX;
      state.lock.y += event.movementY;
      return;
    }
    locate(event);
    state.pointer.inside = true;
    if (!press || press.id !== event.pointerId) return;
    // A second button joining or leaving arrives here, not as a down or up.
    const buttons = event.buttons;
    if (buttons === 0) {
      press = null;
      state.pointer.leftDown = false;
      return;
    }
    if ((buttons & (buttons - 1)) !== 0) press.chord = true;
    // Two buttons together steer the camera, so the tool must not act.
    state.pointer.leftDown = buttons === 1;
    if (!press.dragging && Math.hypot(event.clientX - press.x, event.clientY - press.y) < CLICK_PIXELS) return;
    press.dragging = true;
    const into = buttons & 2 ? state.right : buttons & 4 ? state.middle : state.left;
    into.x += event.clientX - press.lastX;
    into.y += event.clientY - press.lastY;
    press.lastX = event.clientX;
    press.lastY = event.clientY;
  };
  const onPointerUp = (event: PointerEvent): void => {
    if (event.button === 0) state.pointer.leftDown = false;
    if (!press || press.id !== event.pointerId) return;
    const done = press;
    press = null;
    state.pointer.leftDown = false;
    if (paused || done.dragging || done.chord || event.timeStamp - done.at >= CLICK_MS) return;
    if (Math.hypot(event.clientX - done.x, event.clientY - done.y) >= CLICK_PIXELS) return;
    locate(event);
    const { x, y, nx, ny } = state.pointer;
    handlers.onClick?.({ x, y, nx: locked() ? 0 : nx, ny: locked() ? 0 : ny, button: BUTTONS[done.button], shift: event.shiftKey });
  };
  const onPointerCancel = (): void => {
    press = null;
    state.pointer.leftDown = false;
  };
  const onPointerLeave = (): void => {
    state.pointer.inside = false;
  };
  const onWheel = (event: WheelEvent): void => {
    if (paused) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 400 : 1;
    // A pinch arrives as tiny deltas with ctrl held. A wheel notch is about 100 pixels, a trackpad sends many small ones.
    const pixels = event.deltaY * unit * (event.ctrlKey ? 8 : 1);
    state.zoom = Math.max(-3, Math.min(3, state.zoom + Math.max(-100, Math.min(100, pixels)) / (Math.abs(pixels) < 50 ? 160 : 100)));
  };
  const onContextMenu = (event: Event): void => event.preventDefault();
  const onVisibility = (): void => clear();

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", onVisibility);
  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("pointermove", onPointerMove);
  element.addEventListener("pointerup", onPointerUp);
  element.addEventListener("pointercancel", onPointerCancel);
  element.addEventListener("lostpointercapture", onPointerCancel);
  element.addEventListener("pointerleave", onPointerLeave);
  element.addEventListener("wheel", onWheel, { passive: false });
  element.addEventListener("contextmenu", onContextMenu);

  return {
    state,
    endFrame: clearDeltas,
    setPaused(next) {
      paused = next;
      if (next) clear();
    },
    requestLock() {
      // Browsers may refuse, for instance just after the person left the lock.
      void Promise.resolve(element.requestPointerLock?.()).catch(() => undefined);
    },
    exitLock() {
      if (locked()) document.exitPointerLock();
    },
    dispose() {
      this.exitLock();
      clear();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", onVisibility);
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", onPointerUp);
      element.removeEventListener("pointercancel", onPointerCancel);
      element.removeEventListener("lostpointercapture", onPointerCancel);
      element.removeEventListener("pointerleave", onPointerLeave);
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("contextmenu", onContextMenu);
    },
  };
}
