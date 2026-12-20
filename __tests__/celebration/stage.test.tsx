import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShowInput } from "@/app/components/celebration/show";
import { celebrationTiming } from "@/lib/celebration/timing";

/* jsdom cannot draw, so the show is a stand-in here. What is under test is the stage: its clock, its keys and how it closes. */

const show = { seek: vi.fn(), resize: vi.fn(), relax: vi.fn(() => false), dispose: vi.fn() };
const createShow = vi.fn<(stage: unknown, input: ShowInput) => typeof show | null>(() => show);
vi.mock("@/app/components/celebration/show", () => ({ createShow: (stage: unknown, input: ShowInput) => createShow(stage, input), voiceReady: () => Promise.resolve("serif") }));
vi.mock("@/app/components/celebration/gl/kit", () => ({ canUseWebGL: () => true }));
const fetchCachedJSON = vi.fn();
vi.mock("@/lib/client-data-cache", () => ({ fetchCachedJSON: (...args: unknown[]) => fetchCachedJSON(...args) }));

const { default: LevelUpOverlay } = await import("@/app/components/LevelUpOverlay");

let frames: FrameRequestCallback[] = [];
let now = 0;
/** Lets the sequence run for some seconds of drawn frames. */
const play = (seconds: number) => act(() => {
  for (let i = 0; i < Math.ceil(seconds / 0.05); i += 1) {
    now += 50;
    for (const run of frames.splice(0)) run(now);
  }
});
const open = async (props: Partial<React.ComponentProps<typeof LevelUpOverlay>> = {}) => {
  const onClose = vi.fn();
  render(<><button type="button">before</button><LevelUpOverlay show newLevel={27} previousLevel={26} newRank="D" previousRank="D" xpGained={240} celebration="skybreak" onClose={onClose} {...props} /></>);
  await act(async () => { await Promise.resolve(); });
  return onClose;
};
const at = () => show.seek.mock.calls.at(-1)?.[0] as number;

beforeEach(() => {
  frames = [];
  now = 0;
  vi.clearAllMocks();
  createShow.mockImplementation(() => show);
  fetchCachedJSON.mockResolvedValue({ sessions: [{ durationSeconds: 3600 }, { durationSeconds: 1800 }] });
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the celebration stage", () => {
  it("plays the chosen style for what happened and closes by itself at the end", async () => {
    const onClose = await open({ newRank: "C", previousLevel: 49, newLevel: 50 });
    expect(createShow.mock.calls[0][1]).toMatchObject({ style: "skybreak", kind: "rank", level: 50, rank: "C", previousRank: "D" });
    const { end } = celebrationTiming("skybreak", "rank");
    play(end - 0.5);
    expect(onClose).not.toHaveBeenCalled();
    play(1.6);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("lands on the first press and closes on the second", async () => {
    const onClose = await open();
    play(0.5);
    fireEvent.click(screen.getByRole("dialog"));
    play(0.1);
    expect(at()).toBeGreaterThanOrEqual(celebrationTiming("skybreak", "level").settled);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Enter" });
    play(0.7);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape at any moment", async () => {
    const onClose = await open();
    play(0.3);
    fireEvent.keyDown(window, { key: "Escape" });
    play(0.7);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not run ahead while the tab is hidden and no frames are drawn", async () => {
    await open();
    play(0.5);
    const before = at();
    now += 60_000;
    play(0.05);
    expect(at() - before).toBeLessThan(0.25);
  });

  it("keeps focus inside and gives it back", async () => {
    const onClose = vi.fn();
    const view = render(<button type="button">before</button>);
    screen.getByRole("button", { name: "before" }).focus();
    view.rerender(<><button type="button">before</button><LevelUpOverlay show newLevel={27} celebration="starfall" onClose={onClose} /></>);
    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(window, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);
    view.rerender(<><button type="button">before</button><LevelUpOverlay show={false} newLevel={27} celebration="starfall" onClose={onClose} /></>);
    expect(show.dispose).toHaveBeenCalledTimes(createShow.mock.calls.length);
  });

  it("says which sessions the stars came from, and only for Starfall's level-up", async () => {
    await open({ celebration: "starfall" });
    expect(screen.getByText(/last 2 sessions/)).toBeDefined();
    cleanup();
    fetchCachedJSON.mockClear();
    await open({ celebration: "skybreak" });
    expect(fetchCachedJSON).not.toHaveBeenCalled();
    expect(screen.queryByText(/sessions/)).toBeNull();
  });

  it("falls back to the still version when the browser cannot draw", async () => {
    createShow.mockImplementation(() => null);
    const onClose = await open();
    expect(screen.getByRole("dialog").hasAttribute("data-spoken")).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("stays still when motion is reduced", async () => {
    document.documentElement.setAttribute("data-aloft-motion-reduced", "true");
    await open();
    expect(createShow).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeDefined();
    document.documentElement.removeAttribute("data-aloft-motion-reduced");
  });
});
