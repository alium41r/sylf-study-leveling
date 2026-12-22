import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TravelPanel } from "@/app/world/components/MapPanel";
import type { SkyState, WorldEngine, WorldUiState } from "@/lib/world/contracts";
import { SKY_KEYS, createSkySample, sampleSky } from "@/lib/world/render/sky";
import { MAP_SKY_KEYS, mapSky } from "@/lib/world/ui/sky-colours";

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
function open() {
  const state = { island: "dawnreach", name: "Home", dragon: "Ember", echoes: [], time: 0.5, settings: { reducedMotion: true } } as unknown as WorldUiState;
  const engine = { getState: () => state, subscribe: () => () => {}, mapOf: () => null, whereabouts: () => ({ x: 0, z: 4, yaw: 0, dragon: null }), travel: vi.fn(), unstick: vi.fn() } as unknown as WorldEngine;
  render(<TravelPanel engine={engine} onClose={() => {}} />);
  const map = screen.getByRole("application");
  const arrow = () => {
    const node = [...map.querySelectorAll<HTMLElement>("div")].find((div) => div.style.transform.includes("rotate"))!;
    return node.style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number);
  };
  return { map, arrow };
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
