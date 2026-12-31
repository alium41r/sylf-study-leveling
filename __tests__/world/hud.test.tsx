/** @vitest-environment jsdom */
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlayView from "@/app/world/components/PlayView";
import { WorldInterface } from "@/app/world/components/WorldInterface";
import { DEFAULT_SETTINGS } from "@/lib/world/ui/settings";
import { fake, progress } from "./fake-engine";

const mocks = vi.hoisted(() => ({ loadEngine: vi.fn(), playing: false, toggle: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ refreshStats: async () => {} }) }));
vi.mock("@/app/world/useCompany", () => ({ useCompany: () => "connected" }));
vi.mock("@/app/world/components/desk/Desk", () => ({ default: ({ title }: { title: string }) => <p>Timer at the {title}</p> }));
vi.mock("@/app/world/loadEngine", () => ({ loadEngine: mocks.loadEngine }));
vi.mock("@/app/components/AcousticsContext", () => ({
  useAcoustics: () => ({ isPlaying: mocks.playing, activeTrack: { title: "Rain" }, togglePlay: mocks.toggle }),
}));
vi.mock("@/app/components/CustomAudioContext", () => ({ useCustomAudio: () => ({ isPlaying: false }) }));

const show = (world: ReturnType<typeof fake>) =>
  render(
    <WorldInterface engine={world.typed} userKey="7" playerName="Mira" elsewhere={false} history={{ list: async () => [], restore: async () => true }}
      onHome={vi.fn()} onGate={vi.fn()} onReload={vi.fn()} />,
  );
const press = (key: string) => fireEvent.keyDown(document.activeElement ?? window, { key });

beforeEach(() => {
  localStorage.clear();
  mocks.playing = false;
});
afterEach(cleanup);

const bag = { earth: 1200, timber: 30, stone: 20, lumen: 4 };
// Chapter 1 with the promise written and nothing else.
const under = progress({ tasks: [{ id: "promise", have: 1, need: 1 }] });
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
    const world = fake({ island: "home", story: under, save: "device", toast: { id: 1, text: "You found an echo", tone: "good" } });
    show(world);
    const steps = () => screen.queryByRole("region", { name: "Story" });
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

  it("opens the Book, the Market and the Locker by key, with room beside the last two", () => {
    const world = fake();
    show(world);
    press("j");
    expect(screen.getByRole("dialog", { name: "The Book" })).toBeInTheDocument();
    expect(world.engine.setPaused).toHaveBeenLastCalledWith(true);
    press("Escape");
    press("k");
    expect(screen.getByRole("dialog", { name: "Market" })).toBeInTheDocument();
    expect(world.engine.setInsets).toHaveBeenLastCalledWith(expect.objectContaining({ right: expect.any(Number) }));
    expect(world.engine.setPaused).toHaveBeenLastCalledWith(false);
    press("Escape");
    press("l");
    expect(screen.getByRole("dialog", { name: "Locker" })).toBeInTheDocument();
    expect(world.engine.setInsets).toHaveBeenLastCalledWith(expect.objectContaining({ right: 432 }));
    press("Escape");
    expect(world.engine.setInsets).toHaveBeenLastCalledWith(expect.objectContaining({ right: 0 }));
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
    const load = { doc: null, revision: 0, player: { name: "M", level: 1, rank: "E", studyMinutes: 0 }, allowance: { earth: 1, timber: 1, stone: 1, lumen: 1 }, progress: progress() };
    const view = render(<StrictMode><PlayView load={load} userKey="7" settings={{ ...DEFAULT_SETTINGS }} atDesk={false} elsewhere={false} onGate={vi.fn()} /></StrictMode>);
    await waitFor(() => expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument());
    expect(document.querySelectorAll("canvas")).toHaveLength(1);
    view.unmount();
    expect(worlds.length).toBeGreaterThan(0);
    for (const world of worlds) expect(world.engine.dispose).toHaveBeenCalled();
  });
});

describe("studying at a desk", () => {
  it("puts the timer over the desk and everything else away", async () => {
    const world = fake({ desk: { id: "library-long-1-c", title: "Long table" }, seated: true });
    show(world);
    expect(await screen.findByText("Timer at the Long table")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "World tools" })).not.toBeInTheDocument();
    // The timer has the keys: M is its mixer here, not the map.
    for (const key of ["m", "k", "f", "t"]) press(key);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(world.engine.takeDesk).not.toHaveBeenCalled();
    world.set({ desk: null, seated: false });
    expect(screen.queryByText("Timer at the Long table")).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "World tools" })).toBeInTheDocument();
  });

  it("is one key away", () => {
    const world = fake();
    show(world);
    press("t");
    expect(world.engine.takeDesk).toHaveBeenCalledTimes(1);
  });
});

describe("friends", () => {
  const friend = (patch: Record<string, unknown>) => ({ id: 2, name: "Hana", island: "library", seated: true, study: null, ...patch });

  it("says who is here and what they are doing, and goes to them", () => {
    const now = Date.now();
    const world = fake({ friends: [
      friend({ study: { phase: "focus", paused: false, seconds: 1500, at: now } }),
      friend({ id: 3, name: "Bilal", study: { phase: "focus", paused: true, seconds: 60, at: now } }),
      friend({ id: 4, name: "Aki", island: "home", seated: false }),
    ] });
    show(world);
    fireEvent.click(screen.getByRole("button", { name: "Friends, 3 here" }));
    expect(screen.getByText(/^Studying, 25:0/)).toBeInTheDocument();
    expect(screen.getByText("Paused at 1:00")).toBeInTheDocument();
    expect(screen.getByText("On their own island")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go to Aki" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Hana" }));
    expect(world.engine.visit).toHaveBeenCalledWith(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says so when nobody is", () => {
    show(fake());
    press("f");
    expect(screen.getByText("None of your friends are in Sylf World right now.")).toBeInTheDocument();
  });
});
