/** @vitest-environment jsdom */
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlayView from "@/app/world/components/PlayView";
import { WorldInterface } from "@/app/world/components/WorldInterface";
import type { WorldEngine, WorldUiState } from "@/lib/world/contracts";
import { DEFAULT_LOOK } from "@/lib/world/actors/looks";
import { DEFAULT_SETTINGS } from "@/lib/world/ui/settings";

const mocks = vi.hoisted(() => ({ loadEngine: vi.fn(), playing: false, toggle: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/world/loadEngine", () => ({ loadEngine: mocks.loadEngine }));
vi.mock("@/app/components/AcousticsContext", () => ({
  useAcoustics: () => ({ isPlaying: mocks.playing, activeTrack: { title: "Rain" }, togglePlay: mocks.toggle }),
}));
vi.mock("@/app/components/CustomAudioContext", () => ({ useCustomAudio: () => ({ isPlaying: false }) }));

function fake(patch: Partial<WorldUiState> = {}) {
  let state = {
    phase: "ready", progress: 1, progressLabel: "", error: null, mode: "explore", paused: false, island: "dawnreach",
    prompt: null, dialog: null, toast: null, save: "saved", bag: { earth: 1200, timber: 30, stone: 20, lumen: 4 }, echoes: [], guide: [],
    name: "Aurelia", avatar: { ...DEFAULT_LOOK }, dragon: "Ember", savedBlueprints: [], settings: { ...DEFAULT_SETTINGS },
    build: { pending: null, draft: false },
    ...patch,
  } as unknown as WorldUiState;
  const listeners = new Set<() => void>();
  const engine = {
    getState: () => state,
    subscribe: (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener)),
    start: vi.fn(async () => {}), dispose: vi.fn(), setPaused: vi.fn(), interact: vi.fn(), closeDialog: vi.fn(), travel: vi.fn(),
    setSettings: vi.fn(), setAvatar: vi.fn(), rename: vi.fn(), unstick: vi.fn(), setInsets: vi.fn(), anchor: vi.fn(() => null), mapOf: vi.fn(() => null), whereabouts: vi.fn(() => null), setBuild: vi.fn(),
    enterBuild: vi.fn(), saveNow: vi.fn(async () => {}), resolveConflict: vi.fn(async () => {}),
  };
  const set = (next: Partial<WorldUiState>) => act(() => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  });
  return { engine, set, typed: engine as unknown as WorldEngine };
}

const show = (world: ReturnType<typeof fake>) =>
  render(
    <WorldInterface engine={world.typed} userKey="7" session={null} history={{ list: async () => [], restore: async () => true }}
      onHome={vi.fn()} onGate={vi.fn()} onStudy={vi.fn()} onReload={vi.fn()} />,
  );
const press = (key: string) => fireEvent.keyDown(document.activeElement ?? window, { key });

beforeEach(() => {
  localStorage.clear();
  mocks.playing = false;
});
afterEach(cleanup);

const bag = { earth: 1200, timber: 30, stone: 20, lumen: 4 };
const guide = [
  { id: "a", label: "Walk to the golden tree", hint: "Take the stairs.", done: true },
  { id: "b", label: "Greet your dragon", hint: "Stand close and interact.", done: false },
];
const after = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("the explore view", () => {
  it("shows little until there is something to say", () => {
    vi.useFakeTimers();
    const world = fake();
    show(world);
    expect(screen.getByText("Dawnreach")).toBeInTheDocument();
    after(3000);
    expect(screen.queryByText("Dawnreach")).not.toBeInTheDocument();
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Materials you have" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Build" })).not.toBeInTheDocument();

    world.set({ bag: { ...bag, earth: 1300 } });
    expect(screen.getByRole("list", { name: "Materials you have" })).toHaveTextContent("1,300");
    after(4000);
    expect(screen.queryByRole("list", { name: "Materials you have" })).not.toBeInTheDocument();

    world.set({ island: "home", prompt: { id: "a", text: "Sit on the bench" } });
    expect(screen.getByText("Aurelia")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Sit on the bench/ }));
    expect(world.engine.interact).toHaveBeenCalled();
    press("b");
    expect(world.engine.enterBuild).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("lets at most two things speak at once, the save problem first", () => {
    vi.useFakeTimers();
    const world = fake({ island: "home", guide, save: "device", toast: { id: 1, text: "You found an echo", tone: "good" } });
    show(world);
    const steps = () => screen.queryByRole("region", { name: "First steps" });
    expect(screen.getByText("Saved on this device")).toBeInTheDocument();
    expect(screen.queryByText("You found an echo")).not.toBeInTheDocument();
    expect(screen.queryByText("Aurelia")).not.toBeInTheDocument();
    expect(steps()).not.toBeInTheDocument();
    after(4000);
    expect(screen.getByText("You found an echo")).toBeInTheDocument();
    expect(screen.queryByText("Aurelia")).not.toBeInTheDocument();
    after(5000);
    // The toast has had its time, so the island's name takes its turn, and the steps wait behind it.
    expect(screen.getByText("Aurelia")).toBeInTheDocument();
    world.set({ save: "saved" });
    expect(steps()).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("keeps first steps to one line, opens them on demand and remembers when they are dismissed", () => {
    vi.useFakeTimers();
    show(fake({ guide }));
    after(3000);
    const line = screen.getByRole("button", { name: /Greet your dragon/ });
    expect(line).toHaveTextContent("1/2");
    expect(screen.queryByText("Stand close and interact.")).not.toBeInTheDocument();
    fireEvent.click(line);
    expect(screen.getByText("Stand close and interact.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hide first steps" }));
    expect(screen.queryByRole("region", { name: "First steps" })).not.toBeInTheDocument();
    expect(localStorage.getItem("sylf:world:7:steps-hidden")).toBe("1");
    vi.useRealTimers();
  });

  it("opens the journal and the wardrobe, and asks the camera for room beside them", () => {
    const world = fake({ echoes: ["echo-1"], guide });
    show(world);
    press("j");
    expect(screen.getByRole("dialog", { name: "Journal" })).toHaveTextContent("1,200");
    expect(world.engine.setInsets).toHaveBeenLastCalledWith(expect.objectContaining({ right: 432 }));
    press("Escape");
    expect(world.engine.setInsets).toHaveBeenLastCalledWith(expect.objectContaining({ right: 0 }));

    fireEvent.click(screen.getByRole("button", { name: "Wardrobe" }));
    fireEvent.click(screen.getByRole("radio", { name: /Long/ }));
    expect(world.engine.setAvatar).toHaveBeenLastCalledWith(expect.objectContaining({ hairStyle: 2 }));
    fireEvent.click(screen.getByRole("radio", { name: "Clothes" }));
    fireEvent.click(screen.getByRole("button", { name: "Tunic: Teal" }));
    expect(world.engine.setAvatar).toHaveBeenLastCalledWith(expect.objectContaining({ tunic: 0x6f98a0 }));
    fireEvent.click(screen.getByRole("radio", { name: "Names" }));
    fireEvent.change(screen.getByLabelText("Your dragon's name"), { target: { value: "Moss" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Rename" })[0]);
    expect(world.engine.rename).toHaveBeenCalledWith({ dragon: "Moss" });
  });

  it("travels from the map", () => {
    const world = fake();
    show(world);
    press("m");
    expect(screen.getByRole("button", { name: "Dawnreach" })).toHaveAttribute("aria-current", "location");
    fireEvent.click(screen.getByRole("button", { name: "Market Isle" }));
    expect(world.engine.travel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Go to Market Isle" }));
    expect(world.engine.travel).toHaveBeenCalledWith("market");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens one thing per Escape, holds focus, gives it back and pauses the world", () => {
    const world = fake();
    show(world);
    const menu = screen.getByRole("button", { name: "Menu" });
    menu.focus();
    press("Escape");
    expect(screen.getByRole("dialog", { name: "Paused" })).toHaveAttribute("aria-modal", "true");
    const resume = screen.getByRole("button", { name: "Resume" });
    expect(resume).toHaveFocus();
    expect(world.engine.setPaused).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
    press("Escape");
    expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Paused" })).toBeInTheDocument();
    press("Escape");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menu).toHaveFocus();
    expect(world.engine.setPaused).toHaveBeenLastCalledWith(false);
  });

  it("keeps Tab inside a dialog", () => {
    show(fake());
    press("m");
    const dialog = screen.getByRole("dialog", { name: "Map" });
    const buttons = [...dialog.querySelectorAll("button")];
    buttons.at(-1)!.focus();
    press("Tab");
    expect(buttons[0]).toHaveFocus();
    fireEvent.keyDown(buttons[0], { key: "Tab", shiftKey: true });
    expect(buttons.at(-1)).toHaveFocus();
  });

  it("closes the world's own dialog before anything else", () => {
    const world = fake({ dialog: { kind: "echo", title: "The first rope", text: "A rope." } });
    show(world);
    press("Escape");
    expect(world.engine.closeDialog).toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Paused" })).not.toBeInTheDocument();
  });

  it("offers to pause Sylf's audio only when something is playing", () => {
    show(fake());
    press("Escape");
    expect(screen.queryByRole("group", { name: "Sylf audio" })).not.toBeInTheDocument();
    press("Escape");
    mocks.playing = true;
    press("Escape");
    fireEvent.click(screen.getByRole("button", { name: "Pause Rain" }));
    expect(mocks.toggle).toHaveBeenCalled();
  });
});

describe("saving", () => {
  it("offers Retry after a failure and warns before leaving", () => {
    const world = fake();
    show(world);
    const leaving = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(leaving()).toBe(false);
    world.set({ save: "failed" });
    expect(leaving()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(world.engine.saveNow).toHaveBeenCalled();
  });

  it("lets the person choose when the island changed elsewhere", () => {
    const world = fake({ save: "conflict" });
    show(world);
    fireEvent.click(screen.getByRole("button", { name: "Use the other one" }));
    expect(world.engine.resolveConflict).toHaveBeenCalledWith("theirs");
    fireEvent.click(screen.getByRole("button", { name: "Keep this version" }));
    expect(world.engine.resolveConflict).toHaveBeenCalledWith("mine");
  });
});

describe("the engine's life", () => {
  it("survives a double mount and disposes every engine it made", async () => {
    const worlds: ReturnType<typeof fake>[] = [];
    mocks.loadEngine.mockResolvedValue(() => (worlds.push(fake()), worlds.at(-1)!.typed));
    const load = { doc: null, revision: 0, player: { name: "M", level: 1, rank: "E", studyMinutes: 0 }, allowance: { earth: 1, timber: 1, stone: 1, lumen: 1 } };
    const view = render(<StrictMode><PlayView load={load} userKey="7" settings={{ ...DEFAULT_SETTINGS }} session={null} onGate={vi.fn()} /></StrictMode>);
    await waitFor(() => expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument());
    expect(document.querySelectorAll("canvas")).toHaveLength(1);
    view.unmount();
    expect(worlds.length).toBeGreaterThan(0);
    for (const world of worlds) expect(world.engine.dispose).toHaveBeenCalled();
  });
});
