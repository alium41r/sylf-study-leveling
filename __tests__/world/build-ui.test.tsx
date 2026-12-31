/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorldInterface } from "@/app/world/components/WorldInterface";
import { B } from "@/lib/world/blocks";
import type { BuildUi, WorldEngine, WorldUiState } from "@/lib/world/contracts";
import { coverage, createQuiet, lineFields, placeBar, placeCard, placeChip } from "@/lib/world/ui/build";
import { assign, choose, defaultHotbar, hotbarKey, parseHotbar, touch } from "@/lib/world/ui/hotbar";
import { DEFAULT_SETTINGS } from "@/lib/world/ui/settings";
import { thumbnail } from "@/lib/world/ui/thumbs";

vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ refreshStats: async () => {} }) }));
vi.mock("@/app/components/LevelUpProvider", () => ({ useLevelUp: () => ({ isLevelUpVisible: false }) }));
vi.mock("@/app/world/useCompany", () => ({ useCompany: () => "off" }));
vi.mock("@/app/world/components/Market", () => ({ Market: ({ item }: { item: string }) => <p>Market at {item}</p> }));
vi.mock("@/app/components/AcousticsContext", () => ({ useAcoustics: () => ({ isPlaying: false }) }));
vi.mock("@/app/components/CustomAudioContext", () => ({ useCustomAudio: () => ({ isPlaying: false }) }));

const BUILD: BuildUi = {
  category: "build", action: "place", piece: "wall", block: B.plank, terrain: "raise", terrainBlock: B.grass, prop: "bench", blueprint: null, rot: 0,
  size: { w: 4, h: 6, d: 1 }, snap: 0.5, brush: 2, brushShape: "round", draft: false, camera: "orbit", canUndo: true, canRedo: false,
  hover: null, selection: null, project: null, pending: null, resumable: null,
};

function show(build: Partial<BuildUi> = {}, extra: Partial<WorldUiState> = {}) {
  let state = {
    phase: "ready", mode: "build", island: "home", name: "Aurelia", dialog: null, toast: null, save: "saved", echoes: [], guide: [],
    bag: { earth: 0, timber: 28, stone: 40, lumen: 0 }, savedBlueprints: [], settings: { ...DEFAULT_SETTINGS }, ...extra, build: { ...BUILD, ...build },
  } as unknown as WorldUiState;
  const listeners = new Set<() => void>();
  const engine = {
    getState: () => state,
    subscribe: (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener)),
    setPaused: vi.fn(), setInsets: vi.fn(), anchor: vi.fn(() => null), mapOf: vi.fn(() => null), whereabouts: vi.fn(() => null),
    exitBuild: vi.fn(() => true), undo: vi.fn(), redo: vi.fn(), buildOp: vi.fn(), deleteBlueprint: vi.fn(), saveBlueprint: vi.fn(() => true), saveNow: vi.fn(),
    setBuild: vi.fn((patch: Partial<BuildUi>) => act(() => {
      state = { ...state, build: { ...state.build, ...patch } };
      listeners.forEach((listener) => listener());
    })),
  };
  const view = render(
    <WorldInterface engine={engine as unknown as WorldEngine} userKey="7" elsewhere={false} history={{ list: async () => [], restore: async () => true }}
      onHome={vi.fn()} playerName="Ada" onGate={vi.fn()} onReload={vi.fn()} />,
  );
  const change = (next: Partial<WorldUiState>) => act(() => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  });
  return { ...engine, view, change };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (code: string, key: string, shiftKey = false, target: Element | Window = window) => fireEvent.keyDown(target, { code, key, shiftKey });
const digit = (n: number, shift = false, target?: Element) => press(`Digit${n}`, `${n}`, shift, target);
const options = () => screen.queryByRole("group", { name: "Tool options" });
const stored = () => JSON.parse(window.localStorage.getItem(hotbarKey("7"))!) as ReturnType<typeof defaultHotbar>;
const shelfOf = (name: string) => screen.getByRole("region", { name });

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("the view comes first", () => {
  it("keeps the resting chrome inside the budget", () => {
    expect(coverage({ width: 1440, height: 900 })).toBeLessThanOrEqual(0.07);
    expect(coverage({ width: 1280, height: 720 })).toBeLessThanOrEqual(0.09);
  });

  it("tells the camera what it covers, and more while the shelf is up", () => {
    const engine = show();
    const bottom = () => (engine.setInsets.mock.lastCall as unknown as [{ bottom: number }])[0].bottom;
    const resting = bottom();
    fireEvent.click(button("Open the shelf"), { detail: 1 });
    expect(bottom()).toBeGreaterThan(resting);
  });
});

describe("the hotbar", () => {
  it("gives each category seven slots with something useful in them", () => {
    const bars = defaultHotbar(["cottage"]);
    expect(bars.build.slots).toHaveLength(7);
    expect(bars.build.slots.every(Boolean)).toBe(true);
    expect(bars.blueprints.slots).toEqual(["cottage", null, null, null, null, null, null]);
  });

  it("puts a new pick where nothing has been reached for the longest", () => {
    const bar = touch(defaultHotbar().build, 6);
    expect(choose(bar, "pillar").slots[5]).toBe("pillar");
    expect(choose(choose(bar, "pillar"), "fence").slots[4]).toBe("fence");
    // Something already there stays where it is.
    expect(choose(bar, "wall").slots).toEqual(bar.slots);
  });

  it("keeps a pick within the slots a narrow window shows", () => {
    const bar = defaultHotbar().build;
    expect(choose(bar, "pillar", 5).slots.indexOf("pillar")).toBeLessThan(5);
    const hidden = choose(bar, bar.slots[6]!, 5);
    expect(hidden.slots.indexOf(bar.slots[6])).toBeLessThan(5);
    expect(new Set(hidden.slots).size).toBe(7);
  });

  it("swaps rather than doubles when something is sent to a slot", () => {
    expect(assign(defaultHotbar().build, "block", 2).slots.slice(0, 3)).toEqual(["window", "wall", "block"]);
  });

  it("survives stored nonsense", () => {
    const fallback = defaultHotbar();
    for (const raw of [null, "", "{", "7", "[]", "null", JSON.stringify({ build: { slots: "wall" } })]) expect(parseHotbar(raw)).toEqual(fallback);
    const read = parseHotbar(JSON.stringify({ build: { slots: ["wall", "wall", "dragon", "roof"], used: ["x"] } }));
    expect(read.build.slots).toEqual(["wall", null, null, "roof", null, null, null]);
    expect(read.objects).toEqual(fallback.objects);
  });
});

describe("keys", () => {
  it("takes a slot with its digit, and a category with Shift", () => {
    const engine = show();
    digit(5);
    expect(engine.setBuild).toHaveBeenLastCalledWith(expect.objectContaining({ piece: "floor", action: "place" }));
    expect(button("Floor, slot 5")).toHaveAttribute("aria-pressed", "true");
    digit(2, true);
    expect(engine.setBuild).toHaveBeenLastCalledWith({ category: "terrain", action: "place" });
    digit(1);
    expect(engine.setBuild).toHaveBeenLastCalledWith({ terrain: "raise", action: "place" });
  });

  it("sends the card under the pointer to a slot while the shelf is open, even from the search field", () => {
    const engine = show();
    press("KeyC", "c");
    const search = screen.getByRole("searchbox");
    expect(search).toHaveFocus();
    const card = within(shelfOf("Build menu")).getByRole("button", { name: "Pillar" });
    fireEvent.focus(card);
    engine.setBuild.mockClear();
    digit(3, false, search);
    expect(engine.setBuild).not.toHaveBeenCalled();
    expect(stored().build.slots[2]).toBe("pillar");
    expect(button("Pillar, slot 3")).toBeInTheDocument();
  });

  it("switches slots with the shelf open when no card is aimed at", () => {
    const engine = show();
    fireEvent.click(button("Open the shelf"), { detail: 1 });
    expect(screen.getByRole("searchbox")).not.toHaveFocus();
    digit(1);
    expect(engine.setBuild).toHaveBeenLastCalledWith(expect.objectContaining({ piece: "block" }));
  });

  it("closes the shelf after a pick unless it is pinned", () => {
    show();
    press("KeyC", "c");
    fireEvent.click(within(shelfOf("Build menu")).getByRole("button", { name: "Fence" }));
    expect(screen.queryByRole("region", { name: "Build menu" })).not.toBeInTheDocument();
    expect(stored().build.slots).toContain("fence");
  });

  it("hides the interface with H and says how to bring it back", () => {
    const { view } = show();
    const hidden = () => view.container.querySelector("[data-hidden]");
    press("KeyH", "h");
    expect(hidden()).not.toBeNull();
    expect(screen.getByText("Press H to bring the tools back")).toBeInTheDocument();
    press("KeyH", "h");
    expect(hidden()).toBeNull();
  });

  it("walks the dock with the arrows without changing anything", () => {
    const engine = show();
    const dock = screen.getByRole("toolbar", { name: "Build tools" });
    const first = within(dock).getByRole("radio", { name: "Build" });
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(within(dock).getByRole("radio", { name: "Terrain" })).toHaveFocus();
    expect(engine.setBuild).not.toHaveBeenCalled();
    expect([...dock.querySelectorAll<HTMLButtonElement>("button:not([disabled])")].filter((item) => item.tabIndex === 0)).toHaveLength(1);
  });
});

describe("the line over the dock", () => {
  it("offers only what the tool in hand can change", () => {
    expect(lineFields(BUILD)).toEqual(["material", "size", "rotation", "snap", "cost"]);
    expect(lineFields({ ...BUILD, piece: "block" })).toEqual(["material", "snap", "cost"]);
    expect(lineFields({ ...BUILD, action: "paint" })).toEqual(["material", "snap", "cost"]);
    expect(lineFields({ ...BUILD, category: "terrain" })).toEqual(["brush", "shape", "ground", "cost"]);
    expect(lineFields({ ...BUILD, category: "objects" })).toEqual(["rotation", "snap", "cost"]);
    expect(lineFields({ ...BUILD, action: "select" })).toEqual([]);
  });

  it("is not there at all while selecting", () => {
    show({ action: "select" });
    expect(options()).not.toBeInTheDocument();
  });

  it("changes a value where it is shown", () => {
    const engine = show();
    fireEvent.click(button(/^Size:/));
    fireEvent.click(button("More width"));
    expect(engine.setBuild).toHaveBeenLastCalledWith({ size: { w: 5, h: 6, d: 1 } });
  });

  it("shows what an object costs and says when there is not enough", () => {
    show({ category: "objects" });
    expect(options()).toHaveTextContent("6 timber28 left");
    cleanup();
    show({ hover: { ok: false, reason: "You need 12 more timber.", cost: { timber: 40 } } });
    expect(options()).toHaveTextContent("12 short");
  });

  it("says in words why a placement is not allowed", () => {
    show({ hover: { ok: false, reason: "Something is already there.", cost: {} } });
    expect(screen.getAllByText("Something is already there.").length).toBeGreaterThan(0);
  });
});

describe("a refused click", () => {
  const hover = { ok: false, reason: "Something is already here.", cost: {} };

  it("does not say the same words twice", () => {
    const engine = show({ hover });
    engine.change({ toast: { id: 1, text: hover.reason, tone: "warn" } });
    // The note by the pointer and its spoken copy, and no toast.
    expect(screen.getAllByText(hover.reason)).toHaveLength(2);
    expect(document.querySelector("[data-nudge]")).not.toBeNull();
    engine.change({ build: { ...BUILD, hover: null } });
    expect(screen.queryAllByText(hover.reason).filter((node) => node.closest("[data-tone]"))).toHaveLength(0);
  });

  it("leaves other toasts alone", () => {
    const engine = show({ hover });
    engine.change({ toast: { id: 2, text: "Your island is nearly full.", tone: "warn" } });
    expect(screen.getByText("Your island is nearly full.")).toBeInTheDocument();
    expect(document.querySelector("[data-nudge]")).toBeNull();
  });
});

describe("hints", () => {
  afterEach(() => vi.useRealTimers());
  const hint = () => screen.queryByRole("note");

  it("goes by itself after eight seconds, and the next waits for something else in hand", () => {
    vi.useFakeTimers();
    const engine = show();
    expect(hint()).toHaveTextContent("Hold and drag to draw a wall");
    act(() => void vi.advanceTimersByTime(8000));
    expect(hint()).not.toBeInTheDocument();
    engine.setBuild({ piece: "door" });
    expect(hint()).toHaveTextContent("R rotates");
  });

  it("goes as soon as the person does what it says", () => {
    const engine = show({ piece: "door" });
    expect(hint()).toHaveTextContent("R rotates");
    engine.setBuild({ rot: 1 });
    expect(hint()).not.toBeInTheDocument();
    cleanup();
    window.localStorage.clear();
    show();
    const canvas = document.body.appendChild(document.createElement("canvas"));
    fireEvent(canvas, new MouseEvent("pointerdown", { bubbles: true, clientX: 0, clientY: 0 }));
    fireEvent(canvas, new MouseEvent("pointerup", { bubbles: true, clientX: 40, clientY: 0 }));
    expect(hint()).not.toBeInTheDocument();
    canvas.remove();
  });
});

describe("category tips", () => {
  it("shows on keyboard focus too", async () => {
    show();
    const terrain = screen.getByRole("radio", { name: "Terrain" });
    const matches = terrain.matches.bind(terrain);
    // jsdom has no notion of how focus arrived.
    terrain.matches = (selector) => selector === ":focus-visible" || matches(selector);
    act(() => terrain.focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Terrain");
    act(() => terrain.blur());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});

describe("quiet hands", () => {
  afterEach(() => vi.useRealTimers());

  it("steps back for a drag, a held press or flight, not for a click", () => {
    vi.useFakeTimers();
    const change = vi.fn();
    const quiet = createQuiet(change);
    quiet.press(0, 0);
    quiet.release();
    vi.advanceTimersByTime(1000);
    expect(change).not.toHaveBeenCalled();
    quiet.press(0, 0);
    quiet.move(20, 0);
    expect(change).toHaveBeenLastCalledWith(true);
    quiet.release();
    vi.advanceTimersByTime(349);
    expect(change).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(change).toHaveBeenLastCalledWith(false);
    quiet.fly("KeyW", true);
    expect(change).toHaveBeenLastCalledWith(true);
    quiet.dispose();
  });

  it("listens to the world, not to its own buttons", () => {
    const { view } = show();
    const canvas = document.body.appendChild(document.createElement("canvas"));
    const root = view.container.querySelector<HTMLElement>('[style*="--dock-w"]')!;
    const drag = (target: Element) => {
      fireEvent(target, new MouseEvent("pointerdown", { bubbles: true, clientX: 0, clientY: 0 }));
      fireEvent(target, new MouseEvent("pointermove", { bubbles: true, clientX: 30, clientY: 0 }));
    };
    drag(button("Undo"));
    expect(root.dataset.quiet).toBeUndefined();
    drag(canvas);
    expect(root.dataset.quiet).toBe("true");
    canvas.remove();
  });
});

describe("things that follow the world", () => {
  const free = { left: 10, top: 60, right: 990, bottom: 500 };

  it("sits above the selection, flips below when it must, and never leaves the free area", () => {
    expect(placeBar({ x: 500, top: 300, bottom: 400 }, { width: 200, height: 40 }, free)).toEqual({ x: 400, y: 250, below: false });
    expect(placeBar({ x: 500, top: 80, bottom: 200 }, { width: 200, height: 40 }, free)).toEqual({ x: 400, y: 210, below: true });
    expect(placeBar({ x: -50, top: -200, bottom: 900 }, { width: 200, height: 40 }, free)).toMatchObject({ x: 10, y: 60 });
  });

  it("puts the plan card beside the project, on whichever side has room", () => {
    expect(placeCard({ x: 400, top: 100, bottom: 300 }, { width: 200, height: 100 }, free)).toEqual({ x: 540, y: 150, side: "right" });
    expect(placeCard({ x: 800, top: 100, bottom: 300 }, { width: 200, height: 100 }, free).side).toBe("left");
  });

  it("keeps the cursor note off the target and inside the window", () => {
    const view = { width: 1000, height: 600 };
    expect(placeChip({ x: 100, y: 100 }, { width: 200, height: 30 }, view)).toEqual({ x: 118, y: 118 });
    expect(placeChip({ x: 990, y: 590 }, { width: 200, height: 30 }, view)).toEqual({ x: 772, y: 542 });
  });

  it("offers what can be done with a selection, in words a person knows", () => {
    const engine = show({ action: "select", selection: { label: "Structure", cells: 148, props: 2, cost: { timber: 96 } } });
    const bar = screen.getByRole("toolbar", { name: "Selection" });
    expect(bar).toHaveTextContent("2 objects · 96 timber");
    expect(bar).not.toHaveTextContent("148");
    fireEvent.click(within(bar).getByRole("button", { name: "Duplicate" }));
    expect(engine.buildOp).toHaveBeenCalledWith("duplicate");
    fireEvent.click(within(bar).getByRole("button", { name: "Save as design" }));
    fireEvent.change(screen.getByLabelText("Design name"), { target: { value: "Tea house" } });
    fireEvent.click(button("Save design"));
    expect(engine.saveBlueprint).toHaveBeenCalledWith("Tea house");
  });
});

describe("saved designs", () => {
  it("takes two presses to delete one, since nothing brings it back", () => {
    const engine = show({ category: "blueprints" }, { savedBlueprints: [{ id: "mine", name: "Tea house" }] });
    press("KeyC", "c");
    fireEvent.click(button("Delete Tea house"));
    expect(engine.deleteBlueprint).not.toHaveBeenCalled();
    fireEvent.click(button("Delete for good?"));
    expect(engine.deleteBlueprint).toHaveBeenCalledWith("mine");
  });
});

describe("guided building", () => {
  const project = {
    id: "p", blueprint: "cottage", name: "Cozy cottage", step: 1, steps: ["Footing", "Walls"], percent: 50, canBuild: true,
    needs: [{ resource: "timber" as const, need: 40, have: 28 }, { resource: "earth" as const, need: 24, have: 0 }],
  };
  // The card is out of sight until the frame loop has somewhere to put it, which it never does here.
  const card = () => screen.getByRole("group", { name: "Plan: Cozy cottage", hidden: true });

  it("holds the next step back while materials are short, and says which", () => {
    show({ category: "blueprints", project });
    expect(card()).toHaveTextContent("Walls, 2 of 2");
    expect(within(card()).getByRole("button", { name: "Build walls", hidden: true })).toBeDisabled();
    expect(card()).toHaveTextContent("Needs 12 timber and 24 earth.");
    expect(within(card()).queryByRole("list", { hidden: true })).not.toBeInTheDocument();
    fireEvent.click(within(card()).getByRole("button", { name: "Materials and more", hidden: true }));
    expect(within(card()).getByRole("list", { name: "Materials checklist", hidden: true })).toHaveTextContent("28 / 40");
  });

  it("lets a draft build ahead and says when it is charged", () => {
    const engine = show({ category: "blueprints", project, draft: true });
    fireEvent.click(within(card()).getByRole("button", { name: "Build walls", hidden: true }));
    expect(engine.buildOp).toHaveBeenCalledWith("next-step");
    expect(card()).toHaveTextContent("only charged if you keep it");
  });
});

describe("drafts", () => {
  it("offers a draft left from an earlier visit", () => {
    const engine = show({ resumable: { cells: 12, savedAt: 0 } });
    expect(screen.getByText("You left a draft here")).toBeInTheDocument();
    fireEvent.click(button("Continue"));
    expect(engine.buildOp).toHaveBeenLastCalledWith("resume-draft");
    fireEvent.click(button("Discard"));
    expect(engine.buildOp).toHaveBeenLastCalledWith("drop-draft");
  });

  it("turns Done into keeping or discarding while changes are undecided", () => {
    const engine = show({ draft: true, pending: { cells: 5, affordable: true } });
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    fireEvent.click(button("Keep draft"));
    expect(engine.buildOp).toHaveBeenLastCalledWith("keep-draft");
    fireEvent.click(button("Discard"));
    expect(engine.buildOp).not.toHaveBeenCalledWith("discard-draft");
    fireEvent.click(button("Discard for good?"));
    expect(engine.buildOp).toHaveBeenLastCalledWith("discard-draft");
  });

  it("asks before leaving, and will not keep what cannot be paid for", () => {
    const engine = show({ draft: true, pending: { cells: 5, affordable: false } });
    press("KeyB", "b");
    expect(engine.exitBuild).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Keep your draft?" });
    expect(within(dialog).getByRole("button", { name: "Keep draft" })).toBeDisabled();
    expect(engine.setPaused).toHaveBeenLastCalledWith(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard draft" }));
    expect(engine.exitBuild).toHaveBeenCalledWith("discard");
  });

  it("leaves straight away when nothing is pending", () => {
    const engine = show();
    fireEvent.click(button("Done"));
    expect(engine.exitBuild).toHaveBeenCalledWith();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("goods from the Market", () => {
  const story = (...owned: string[]) => ({ story: { owned } } as unknown as Partial<WorldUiState>);

  it("lists what is not theirs after the pieces, leading to the Market and never taken in hand", () => {
    const engine = show({}, story());
    press("KeyC", "c");
    const mirror = button(/^Mirror, in the Market for 3,500/);
    expect(button(/^Night set, in the Market/)).toBeInTheDocument();
    expect(mirror).not.toHaveAttribute("aria-pressed");
    expect(screen.queryByRole("button", { name: "Mirror" })).not.toBeInTheDocument();
    engine.setBuild.mockClear();
    fireEvent.click(mirror);
    expect(engine.setBuild).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Build menu" })).not.toBeInTheDocument();
    expect(screen.getByText("Market at tool:mirror")).toBeInTheDocument();
  });

  it("offers owned tools where they are used", () => {
    const engine = show({ action: "paint" }, story("tool:mirror", "tool:roller"));
    fireEvent.click(button("Paint the whole face"));
    expect(engine.setBuild).toHaveBeenLastCalledWith({ roller: true });
    fireEvent.click(button("Mirror: off"));
    fireEvent.click(screen.getByRole("radio", { name: "East to west" }));
    expect(engine.setBuild).toHaveBeenLastCalledWith({ mirror: { axis: "x", at: -1 } });
    fireEvent.click(button("Set on the island"));
    expect(engine.setBuild).toHaveBeenLastCalledWith({ placingMirror: true });
  });

  it("keeps unbought blocks out of the materials until the set is theirs", () => {
    show({}, story());
    fireEvent.click(button(/^Material:/));
    expect(screen.queryByRole("button", { name: "White marble" })).not.toBeInTheDocument();
    expect(button(/Marble setIn the Market/)).toBeInTheDocument();
    cleanup();
    show({}, story("blocks:marble"));
    fireEvent.click(button(/^Material:/));
    expect(button("White marble")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Marble setIn the Market/ })).not.toBeInTheDocument();
  });

  it("shows no tools to someone who has not bought them", () => {
    show({ action: "paint" }, story());
    expect(screen.queryByRole("button", { name: "Paint the whole face" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Mirror:/ })).not.toBeInTheDocument();
  });
});

describe("with a panel over Build Mode", () => {
  it("keeps every build key from the world until it closes", () => {
    const engine = show();
    // Stands for the world's own listener, which hears keys as they bubble up.
    const world = vi.fn();
    window.addEventListener("keydown", world);
    const keys = () => {
      for (const [code, key, ctrlKey] of [["Digit3", "3", false], ["KeyB", "b", false], ["BracketLeft", "[", false], ["Delete", "Delete", false], ["KeyZ", "z", true]] as const) {
        fireEvent.keyDown(document.body, { code, key, ctrlKey });
      }
    };
    const panel = document.body.appendChild(document.createElement("div"));
    panel.setAttribute("aria-modal", "true");
    keys();
    expect(world).not.toHaveBeenCalled();
    expect(engine.setBuild).not.toHaveBeenCalled();
    expect(engine.exitBuild).not.toHaveBeenCalled();
    panel.remove();
    keys();
    expect(world).toHaveBeenCalledTimes(5);
    expect(engine.setBuild).toHaveBeenCalled();
    window.removeEventListener("keydown", world);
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
