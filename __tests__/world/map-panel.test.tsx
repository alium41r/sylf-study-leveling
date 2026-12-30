import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TravelPanel } from "@/app/world/components/MapPanel";
import type { IslandId, SkyState, WorldEngine, WorldUiState } from "@/lib/world/contracts";
import { SKY_KEYS, createSkySample, sampleSky } from "@/lib/world/render/sky";
import { outline } from "@/lib/world/ui/map";
import { MAP_SKY_KEYS, mapSky } from "@/lib/world/ui/sky-colours";

const PROGRESS = { chapter: 1, startedAt: null, tasks: [], levelMet: true, ready: false, sylph: 0, level: 1, rank: "RANK E", currentXp: 0, xpToNextLevel: 100, owned: [], quests: [], questsDone: [], job: null, jobsDone: 0 };
const WIDTH = 800, HEIGHT = 500;

beforeAll(() => {
  // jsdom has no pointer events, layout or canvas.
  window.PointerEvent = class extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  } as typeof PointerEvent;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(WIDTH);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(HEIGHT);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(cleanup);

/** The map open on a person in the middle of Dawnreach, and where their arrow is drawn. */
function open(reducedMotion = true, mapOf: WorldEngine["mapOf"] = () => null) {
  const state = { island: "dawnreach", name: "Home", pet: { kind: "dragon", name: "Ember", mode: "home", at: null, wear: [] }, story: PROGRESS, echoes: [], time: 0.5, settings: { reducedMotion } } as unknown as WorldUiState;
  const engine = { getState: () => state, subscribe: () => () => {}, mapOf, whereabouts: () => ({ x: 0, z: 4, yaw: 0, pet: null, petIsland: null }), travel: vi.fn(), unstick: vi.fn() } as unknown as WorldEngine;
  render(<TravelPanel engine={engine} onClose={() => {}} />);
  const map = screen.getByRole("application");
  const arrow = () => {
    const node = [...map.querySelectorAll<HTMLElement>("div")].find((div) => div.style.transform.includes("rotate"))!;
    return node.style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number);
  };
  return { map, arrow };
}
/** Enough of a canvas for pictures to be taken up: every call does nothing. */
function canvas() {
  const nothing: object = new Proxy(() => nothing, { get: () => nothing });
  vi.stubGlobal("ImageData", class {});
  vi.stubGlobal("Path2D", class {});
  const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(nothing as never);
  return () => {
    spy.mockReturnValue(null);
    vi.unstubAllGlobals();
  };
}
const pointer = (map: HTMLElement, from: [number, number], to: [number, number]) => {
  fireEvent.pointerDown(map, { button: 0, clientX: from[0], clientY: from[1] });
  fireEvent.pointerMove(map, { clientX: to[0], clientY: to[1] });
  fireEvent.pointerUp(map, { clientX: to[0], clientY: to[1] });
};

describe("using the map with a mouse", () => {
  it("chooses the island pressed, even with a small wobble", () => {
    const { map, arrow } = open();
    const before = arrow();
    pointer(map, [WIDTH / 2, HEIGHT / 2], [WIDTH / 2 + 3, HEIGHT / 2 + 2]);
    expect(arrow()).toEqual(before);
    expect(screen.getByRole("button", { name: "Go to Dawnreach" })).toBeInTheDocument();
  });

  it("pans on a drag without choosing", () => {
    const { map, arrow } = open();
    const [x, y] = arrow();
    pointer(map, [400, 250], [340, 280]);
    expect(arrow()[0]).toBeCloseTo(x - 60);
    expect(arrow()[1]).toBeCloseTo(y + 30);
    expect(screen.queryByRole("button", { name: /^Go to/ })).not.toBeInTheDocument();
  });

  it("zooms on the wheel about the pointer", () => {
    const { map, arrow } = open();
    const [x, y] = arrow();
    const at = [x - 100, y - 50];
    fireEvent.wheel(map, { deltaY: -200, clientX: at[0], clientY: at[1] });
    const factor = Math.exp(200 * 0.0016);
    expect(arrow()[0]).toBeCloseTo(at[0] + 100 * factor, 1);
    expect(arrow()[1]).toBeCloseTo(at[1] + 50 * factor, 1);
  });

  it("wears its focus ring for the keyboard only", () => {
    const { map } = open();
    fireEvent.pointerDown(map, { button: 0 });
    expect(map).not.toHaveAttribute("data-ring");
    fireEvent.keyDown(map, { key: "ArrowLeft" });
    expect(map).toHaveAttribute("data-ring");
  });
});

/** Where a label is drawn, and whether it is. */
const spot = (map: HTMLElement, selector: string) => {
  const node = map.querySelector<HTMLElement>(selector)!;
  const [x, y] = node.style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number);
  return { x, y, hidden: node.hidden };
};
/** The outline of an island, as edges in the view: the arrow stands at (0, 4) in the world, which fixes the offset. */
function edges(id: IslandId, arrow: number[], zoom: number) {
  const xs = outline(id).map((p) => p[0]), zs = outline(id).map((p) => p[1]);
  return [arrow[0] + Math.min(...xs) * zoom, arrow[1] + (Math.min(...zs) - 4) * zoom, arrow[0] + Math.max(...xs) * zoom, arrow[1] + (Math.max(...zs) - 4) * zoom];
}
/** Pixels to a metre, read off two island names that have not had to slide. */
const scale = (map: HTMLElement) => {
  const isle = (id: string) => map.querySelector<HTMLElement>(`[data-isle="${id}"]`)!;
  return (spot(map, '[data-isle="market"]').x - spot(map, '[data-isle="library"]').x) / (Number(isle("market").dataset.x) - Number(isle("library").dataset.x));
};
const inView = ([left, top, right, bottom]: number[]) => left >= 0 && top >= 0 && right <= WIDTH && bottom <= HEIGHT;

describe("bringing an island into view", () => {
  const zoomed = (map: HTMLElement, key: string, times: number) => {
    for (let n = 0; n < times; n++) fireEvent.keyDown(map, { key });
  };

  it("fits the whole of one chosen from the list", () => {
    const { map, arrow } = open();
    zoomed(map, "+", 3);
    expect(inView(edges("dawnreach", arrow(), 24))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Dawnreach" }));
    zoomed(map, "-", 0);
    const box = outline("dawnreach");
    const wide = Math.max(...box.map((p) => p[0])) - Math.min(...box.map((p) => p[0]));
    const deep = Math.max(...box.map((p) => p[1])) - Math.min(...box.map((p) => p[1]));
    expect(inView(edges("dawnreach", arrow(), Math.min(WIDTH / (wide + 16), HEIGHT / (deep + 16))))).toBe(true);
  });

  it("eases there when motion is welcome", async () => {
    const { arrow } = open(false);
    const start = arrow();
    fireEvent.click(screen.getByRole("button", { name: "Market Isle" }));
    expect(arrow()).toEqual(start);
    await waitFor(() => expect(arrow()).not.toEqual(start));
  });

  it("keeps the zoom for a press on the map, and moves only when the island is partly outside", () => {
    const { map, arrow } = open();
    zoomed(map, "-", 8);
    const whole = arrow();
    const zoom = scale(map);
    pointer(map, [whole[0], whole[1]], [whole[0], whole[1]]);
    expect(arrow()).toEqual(whole);
    zoomed(map, "+", 2);
    pointer(map, [700, 250], [290, 250]);
    const before = scale(map);
    const at = arrow();
    expect(before).toBeGreaterThan(zoom);
    expect(inView(edges("dawnreach", at, before))).toBe(false);
    const on: [number, number] = [Math.max(5, at[0]), at[1]];
    pointer(map, on, on);
    expect(scale(map)).toBeCloseTo(before);
    expect(inView(edges("dawnreach", arrow(), before))).toBe(true);
  });
});

describe("names on the map", () => {
  /** Every label 100 by 20; the buttons in the top right corner and the legend in the bottom left. */
  const lay = () => {
    const box = (node: HTMLElement) => (node.className.includes("zoom") ? [750, 10, 40, 120] : node.className.includes("legend") ? [10, 466, 200, 24] : [0, 0, 100, 20]);
    const spies = (["offsetLeft", "offsetTop", "offsetWidth", "offsetHeight"] as const).map((name, i) =>
      vi.spyOn(HTMLElement.prototype, name, "get").mockImplementation(function (this: HTMLElement) { return box(this)[i]; }));
    return () => spies.forEach((spy) => spy.mockRestore());
  };
  const picture = (places: unknown[]) => ((id: IslandId) => (id === "dawnreach" ? { island: id, x: 0, z: 0, width: 1, height: 1, metres: 0.25, rgba: new Uint8ClampedArray(4), version: 1, places } : null)) as WorldEngine["mapOf"];

  it("keeps them out of the buttons and the legend, and off each other", () => {
    const restore = lay();
    try {
      const { map } = open(true, picture([]));
      for (let n = 0; n < 40; n++) {
        fireEvent.keyDown(map, { key: n < 20 ? "ArrowRight" : "ArrowDown" });
        for (const node of map.querySelectorAll<HTMLElement>("[data-isle]:not([hidden])")) {
          const { x, y } = spot(map, `[data-isle="${node.dataset.isle}"]`);
          expect(x + 50 > 750 && y - 10 < 130).toBe(false);
          expect(x - 50 < 210 && y + 10 > 466).toBe(false);
        }
      }
    } finally {
      restore();
    }
  });

  it("hides a place label that an island's name covers", async () => {
    const restore = lay(), uncanvas = canvas();
    try {
      const box = outline("dawnreach");
      const middle = (Math.min(...box.map((p) => p[0])) + Math.max(...box.map((p) => p[0]))) / 2;
      const north = Math.min(...box.map((p) => p[1])) - 10;
      const { map } = open(true, picture([
        { kind: "shrine", label: "Under the name", x: middle, z: north },
        { kind: "tree", label: "In the open", x: 0, z: 4 },
      ]));
      await waitFor(() => expect(map.querySelectorAll("[data-x]:not([data-isle])")).toHaveLength(2));
      await waitFor(() => expect(map.querySelector<HTMLElement>(`[data-x="${middle}"][data-z="${north}"]:not([data-isle])`)!.style.transform).not.toBe(""));
      expect(map.querySelector<HTMLElement>(`[data-z="${north}"]:not([data-isle])`)!.hidden).toBe(true);
      expect(map.querySelector<HTMLElement>('[data-x="0"][data-z="4"]')!.hidden).toBe(false);
    } finally {
      uncanvas();
      restore();
    }
  });
});

describe("the map's sky", () => {
  it("holds the world's own colours", () => {
    for (const [state, key] of Object.entries(MAP_SKY_KEYS)) {
      const world = SKY_KEYS[state as SkyState];
      expect(key).toEqual({ zenith: world.zenith.getHex(), middle: world.middle.getHex(), horizon: world.horizon.getHex(), cloud: world.cloudLight.getHex(), night: world.night });
    }
  });

  it("blends through the day as the world does", () => {
    const sample = createSkySample();
    for (let time = 0; time < 1; time += 0.013) {
      sampleSky(time, "clear", sample);
      const sky = mapSky(time);
      for (const [mine, theirs] of [[sky.zenith, sample.zenith.getHex()], [sky.middle, sample.middle.getHex()], [sky.horizon, sample.horizon.getHex()]])
        for (const shift of [16, 8, 0]) expect(Math.abs(((mine >> shift) & 255) - ((theirs >> shift) & 255))).toBeLessThanOrEqual(1);
    }
  });
});
