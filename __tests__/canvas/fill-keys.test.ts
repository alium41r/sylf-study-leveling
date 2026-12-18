// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { render, cleanup } from "@testing-library/react";
import { dropZone } from "@/app/canvas/components/fill/drop-zone";
import { useWorkspaceKeys, type WorkspaceKeyActions } from "@/app/canvas/components/useWorkspaceKeys";

const tiles = { a: { x: 0, y: 0, width: 300, height: 300 }, b: { x: 300, y: 0, width: 300, height: 300 } };

describe("dropZone", () => {
  it("swaps in the middle third", () => expect(dropZone(tiles, "a", 450, 150)).toMatchObject({ target: "b", zone: "center", preview: tiles.b }));
  it("docks to the nearest edge", () => {
    expect(dropZone(tiles, "a", 310, 150)?.zone).toBe("left");
    expect(dropZone(tiles, "a", 590, 150)?.zone).toBe("right");
    expect(dropZone(tiles, "a", 450, 5)?.zone).toBe("top");
    expect(dropZone(tiles, "a", 450, 295)?.zone).toBe("bottom");
    expect(dropZone(tiles, "a", 310, 150)?.preview).toEqual({ x: 300, y: 0, width: 150, height: 300 });
    expect(dropZone(tiles, "a", 450, 295)?.preview).toEqual({ x: 300, y: 150, width: 300, height: 150 });
  });
  it("ignores the moving tile and empty space", () => {
    expect(dropZone(tiles, "a", 100, 100)).toBeNull();
    expect(dropZone(tiles, "a", 900, 100)).toBeNull();
  });
});

function setup() {
  const a: WorkspaceKeyActions = { openTool: vi.fn(), closeFocused: vi.fn(), minimizeFocused: vi.fn(), cycle: vi.fn(), layout: vi.fn(), fit: vi.fn(), reset: vi.fn(), frameFocused: vi.fn(), zoomIn: vi.fn(), zoomOut: vi.fn(), pan: vi.fn(), leaveFocus: vi.fn(() => false), hand: vi.fn() };
  const Host = () => { useWorkspaceKeys(a); return createElement("div"); };
  render(createElement(Host));
  return a;
}
const down = (init: KeyboardEventInit, target: EventTarget = window) => target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));

afterEach(() => { cleanup(); document.body.innerHTML = ""; });

describe("useWorkspaceKeys", () => {
  it("maps each combo", () => {
    const a = setup();
    down({ code: "Digit1", altKey: true }); expect(a.openTool).toHaveBeenLastCalledWith(0);
    down({ code: "Digit0", altKey: true }); expect(a.openTool).toHaveBeenLastCalledWith(9);
    down({ code: "KeyW", altKey: true }); expect(a.closeFocused).toHaveBeenCalled();
    down({ code: "KeyM", altKey: true }); expect(a.minimizeFocused).toHaveBeenCalled();
    down({ code: "BracketRight", altKey: true }); expect(a.cycle).toHaveBeenLastCalledWith(1);
    down({ code: "BracketLeft", altKey: true }); expect(a.cycle).toHaveBeenLastCalledWith(-1);
    down({ code: "KeyF", altKey: true }); expect(a.layout).toHaveBeenLastCalledWith("focus");
    down({ code: "KeyS", altKey: true }); expect(a.layout).toHaveBeenLastCalledWith("split");
    down({ code: "KeyA", altKey: true }); expect(a.layout).toHaveBeenLastCalledWith("assistant");
    down({ code: "KeyD", altKey: true }); expect(a.layout).toHaveBeenLastCalledWith("free");
    down({ code: "Digit1", shiftKey: true }); expect(a.fit).toHaveBeenCalled();
    down({ code: "Digit2", shiftKey: true }); expect(a.frameFocused).toHaveBeenCalled();
    down({ code: "Digit0", shiftKey: true }); expect(a.reset).toHaveBeenCalled();
    down({ key: "+" }); expect(a.zoomIn).toHaveBeenCalled();
    down({ key: "-" }); expect(a.zoomOut).toHaveBeenCalled();
    down({ key: "ArrowLeft" }); expect(a.pan).toHaveBeenLastCalledWith(-112, 0);
    down({ key: "ArrowDown" }); expect(a.pan).toHaveBeenLastCalledWith(0, 112);
  });
  it("Escape only claims the event when leaveFocus does", () => {
    const a = setup();
    expect(down({ key: "Escape" })).toBe(true);
    (a.leaveFocus as ReturnType<typeof vi.fn>).mockReturnValue(true);
    expect(down({ key: "Escape" })).toBe(false);
  });
  it("leaves Cmd/Ctrl combos to the app", () => {
    const a = setup();
    down({ code: "Digit1", altKey: true, metaKey: true }); down({ key: "-", ctrlKey: true });
    expect(a.openTool).not.toHaveBeenCalled(); expect(a.zoomOut).not.toHaveBeenCalled();
  });
  it("ignores typing and opted-out regions", () => {
    const a = setup();
    const input = document.createElement("input"); document.body.append(input); input.focus();
    down({ key: "+" }, input); down({ code: "Space" }, input);
    const ignore = document.createElement("div"); ignore.dataset.canvasKeys = "ignore"; const inner = document.createElement("button"); ignore.append(inner); document.body.append(ignore);
    down({ key: "ArrowLeft" }, inner);
    expect(a.zoomIn).not.toHaveBeenCalled(); expect(a.hand).not.toHaveBeenCalled(); expect(a.pan).not.toHaveBeenCalled();
  });
  it("Space toggles hand on keydown and keyup", () => {
    const a = setup();
    down({ code: "Space" }); expect(a.hand).toHaveBeenLastCalledWith(true);
    down({ code: "Space", repeat: true }); expect(a.hand).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space" })); expect(a.hand).toHaveBeenLastCalledWith(false);
  });
});
