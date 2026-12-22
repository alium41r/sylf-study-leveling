/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorldInterface } from "@/app/world/components/WorldInterface";
import { B } from "@/lib/world/blocks";
import type { BuildUi, WorldEngine, WorldUiState } from "@/lib/world/contracts";
import { DEFAULT_SETTINGS } from "@/lib/world/ui/settings";
import { thumbnail } from "@/lib/world/ui/thumbs";

vi.mock("@/app/components/AcousticsContext", () => ({ useAcoustics: () => ({ isPlaying: false }) }));
vi.mock("@/app/components/CustomAudioContext", () => ({ useCustomAudio: () => ({ isPlaying: false }) }));

const BUILD: BuildUi = {
  category: "build", action: "place", piece: "wall", block: B.plank, terrain: "raise", terrainBlock: B.grass, prop: "bench", blueprint: null, rot: 0,
  size: { w: 4, h: 6, d: 1 }, snap: 0.5, brush: 2, brushShape: "round", draft: false, camera: "orbit", canUndo: true, canRedo: false,
  hover: null, selection: null, project: null, pending: null,
};

function show(build: Partial<BuildUi> = {}) {
  let state = {
    phase: "ready", mode: "build", island: "home", name: "Aurelia", dialog: null, toast: null, save: "saved", echoes: [], guide: [],
    bag: { earth: 0, timber: 28, stone: 40, lumen: 0 }, savedBlueprints: [], settings: { ...DEFAULT_SETTINGS }, build: { ...BUILD, ...build },
  } as unknown as WorldUiState;
  const listeners = new Set<() => void>();
  const engine = {
    getState: () => state,
    subscribe: (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener)),
    setPaused: vi.fn(), exitBuild: vi.fn(() => true), undo: vi.fn(), redo: vi.fn(), buildOp: vi.fn(),
    setBuild: vi.fn((patch: Partial<BuildUi>) => act(() => {
      state = { ...state, build: { ...state.build, ...patch } };
      listeners.forEach((listener) => listener());
    })),
  };
  render(
    <WorldInterface engine={engine as unknown as WorldEngine} userKey="7" session={null} history={{ list: async () => [], restore: async () => true }}
      onHome={vi.fn()} onGate={vi.fn()} onStudy={vi.fn()} onReload={vi.fn()} />,
  );
  return engine;
}

const inspector = () => screen.getByRole("region", { name: /^Inspector/ });
const field = (name: string) => screen.queryByRole("group", { name });

afterEach(cleanup);

describe("the inspector shows only what matters", () => {
  it("gives a wall its material, rotation, sides and precision", () => {
    show();
    for (const name of ["Material", "Rotation", "Dimensions", "Precision"]) expect(field(name)).toBeInTheDocument();
    expect(field("Brush shape")).not.toBeInTheDocument();
    expect(inspector()).toHaveTextContent("Height");
  });

  it("gives terrain a brush and no dimensions", () => {
    show({ category: "terrain" });
    expect(field("Brush shape")).toBeInTheDocument();
    expect(field("Terrain material")).toBeInTheDocument();
    expect(field("Rotation")).not.toBeInTheDocument();
    expect(field("Dimensions")).not.toBeInTheDocument();
  });

  it("gives an object rotation and cost, not material", () => {
    show({ category: "objects" });
    expect(field("Rotation")).toBeInTheDocument();
    expect(field("Material")).not.toBeInTheDocument();
    expect(inspector()).toHaveTextContent("6 Timber");
  });

  it("says in words why a placement is not allowed", () => {
    show({ hover: { ok: false, reason: "Something is already there.", cost: {} } });
    expect(inspector()).toHaveTextContent("Something is already there.");
  });

  it("changes category from the rail", () => {
    const engine = show();
    fireEvent.click(screen.getByRole("button", { name: "Terrain" }));
    expect(engine.setBuild).toHaveBeenCalledWith({ category: "terrain", action: "place" });
    expect(screen.getByRole("region", { name: "Terrain tools" })).toBeInTheDocument();
  });
});

describe("guided building", () => {
  const project = {
    id: "p", name: "Cozy cottage", step: 1, steps: ["Footing", "Walls"], percent: 50, canBuild: true,
    needs: [{ resource: "timber" as const, need: 40, have: 28 }, { resource: "earth" as const, need: 24, have: 0 }],
  };

  it("holds the next step back while materials are short, and says which", () => {
    show({ category: "blueprints", project });
    expect(screen.getByRole("button", { name: "Build next step" })).toBeDisabled();
    expect(inspector()).toHaveTextContent("Needs 12 timber and 24 earth.");
  });

  it("lets a draft build ahead and says when it is charged", () => {
    const engine = show({ category: "blueprints", project, draft: true });
    fireEvent.click(screen.getByRole("button", { name: "Build next step" }));
    expect(engine.buildOp).toHaveBeenCalledWith("next-step");
    expect(inspector()).toHaveTextContent("only charged if you keep it");
  });
});

describe("leaving with a draft", () => {
  it("asks first, blocks keeping what cannot be paid for, and discards on request", () => {
    const engine = show({ draft: true, pending: { cells: 5, affordable: false } });
    fireEvent.click(screen.getByRole("button", { name: "Leave Build Mode" }));
    expect(engine.exitBuild).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Keep your draft?" })).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: "Keep draft" })).toBeDisabled();
    expect(engine.setPaused).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
    expect(engine.exitBuild).toHaveBeenCalledWith("discard");
  });

  it("leaves straight away when nothing is pending", () => {
    const engine = show();
    fireEvent.keyDown(window, { key: "b" });
    expect(engine.exitBuild).toHaveBeenCalledWith();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("card pictures", () => {
  it("draws one block as three flat faces", () => {
    const picture = thumbnail({ nx: 1, ny: 1, nz: 1, data: Uint8Array.of(B.stone) });
    expect(picture.paths).toHaveLength(3);
    // Each face is a single four-cornered outline.
    for (const path of picture.paths) expect(path.d.match(/[ML]/g)).toHaveLength(4);
  });
});
