/** @vitest-environment jsdom */
import { StrictMode, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Desk from "@/app/world/components/desk/Desk";
import { fake } from "./fake-engine";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  primary: { current: true },
  acquire: vi.fn(),
  release: vi.fn(),
  openPicker: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: 7 }, mutateUser: vi.fn() }) }));
vi.mock("@/app/components/AcousticsContext", () => ({ AcousticsProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/api-transport", async (original) => ({ ...(await original<typeof import("@/lib/api-transport")>()), apiFetch: mocks.api }));
vi.mock("@/app/focus/hooks/useFocusBackground", () => ({ useFocusBackground: () => ({ isClassic: true, openPicker: mocks.openPicker }) }));
vi.mock("@/app/focus/hooks/useFocusEyeComfort", () => ({ useFocusEyeComfort: () => ({ isDimActive: true, isLightMode: true }) }));
vi.mock("@/app/focus/hooks/useScreenWakeLock", () => ({ useScreenWakeLock: () => ({}) }));
vi.mock("@/app/focus/hooks/useTimerLeadership", () => ({
  useTimerLeadership: () => ({ isPrimary: true, isMirror: false, isPrimaryRef: mocks.primary, acquireLeadership: mocks.acquire, releaseLeadership: mocks.release }),
}));
vi.mock("@/app/focus/components/FocusToolsContext", () => ({
  FocusToolsProvider: ({ children }: { children: ReactNode }) => children,
  useFocusTools: () => ({ openTools: [], dockedTools: {}, isDockExpanded: false, sylvieInvisible: false, closeTool: () => {} }),
}));
vi.mock("@/app/focus/components/FocusToolsDock", () => ({ default: ({ dimControl }: { dimControl?: unknown }) => <div>tools{dimControl ? " with dim" : ""}</div> }));
vi.mock("@/app/focus/components/FocusToolWindow", () => ({ default: () => null }));
vi.mock("@/app/focus/components/FocusBackgroundRenderer", () => ({ FocusBackgroundRenderer: () => <div>backdrop</div> }));
vi.mock("@/app/focus/components/FocusBackgroundPicker", () => ({ default: () => <div>backdrop picker</div> }));

const cacheKey = "runningTimerState_5_none_7";
const stored = () => JSON.parse(localStorage.getItem(cacheKey) ?? "null");
const world = () => {
  const made = fake();
  const engine = made.typed;
  engine.setStudy = vi.fn();
  engine.standUp = vi.fn();
  return engine;
};
const show = (engine = world()) => ({ engine, ...render(<Desk engine={engine} userId={7} title="Library desk" />) });
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const click = async (name: string | RegExp) => { fireEvent.click(screen.getByRole("button", { name })); await flush(); };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T09:00:00.000Z"));
  localStorage.clear();
  sessionStorage.clear();
  mocks.acquire.mockReset().mockResolvedValue(true);
  mocks.api.mockReset().mockImplementation(async (path: string) =>
    Response.json(path === "/api/subjects" ? [{ id: 5, name: "Physics", todaySeconds: 0 }] : path === "/api/quests" ? [{ id: 9, title: "Old quest", status: "COMPLETED" }] : {}));
});
afterEach(async () => {
  cleanup();
  await flush();
  vi.useRealTimers();
});

describe("the desk in Sylf World", () => {
  it("opens on the first subject, and Enter starts the real timer", async () => {
    const { engine } = show();
    await flush();
    const physics = screen.getByRole("button", { name: "Physics" });
    expect(physics).toHaveFocus();
    expect(screen.queryByRole("button", { name: /Old quest/ })).toBeNull();
    fireEvent.keyDown(physics, { key: "Enter" });
    await wait(2000);
    expect(screen.getByRole("region", { name: "Study timer" })).toHaveTextContent("Physics");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(stored()).toMatchObject({ isPaused: false });
    expect(engine.setStudy).toHaveBeenCalledWith(expect.objectContaining({ phase: "focus", paused: false, seconds: 0 }));
    await click("Pause");
    expect(engine.setStudy).toHaveBeenLastCalledWith(expect.objectContaining({ paused: true, seconds: 2 }));
  });

  it("offers no backdrop picker, backdrop or dimming", async () => {
    show();
    await flush();
    await click("Start");
    expect(screen.queryByText("backdrop picker")).toBeNull();
    expect(screen.queryByText("backdrop")).toBeNull();
    expect(screen.queryByTestId("focus-dim-overlay")).toBeNull();
    expect(screen.queryByText("tools with dim")).toBeNull();
    expect(screen.getByText("tools")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /backdrop/i })).toBeNull();
  });

  it("goes straight to a stored session and keeps it as it was", async () => {
    localStorage.setItem(cacheKey, JSON.stringify({ v: 2, cacheVersion: 3, ownerId: 7, focusMs: 90_000, breakMs: 0, runningSinceMs: null,
      isPaused: true, phase: "focus", remainingMs: 1_410_000, timestamp: Date.now() }));
    show();
    await wait(1000);
    expect(screen.queryByText("What are you studying?")).toBeNull();
    expect(screen.getByTestId("desk-digits")).toHaveTextContent("00:23:30");
    expect(screen.getByRole("region", { name: "Study timer" })).toHaveTextContent("Physics");
    expect(screen.getByRole("button", { name: "Resume" })).toBeInTheDocument();
  });

  it("pauses before standing up", async () => {
    const { engine } = show();
    await flush();
    await click("Start");
    await wait(3000);
    let atStandUp: unknown;
    vi.mocked(engine.standUp).mockImplementation(() => { atStandUp = stored(); });
    await click("Stand up, pauses the timer");
    expect(stored()).toMatchObject({ isPaused: true, focusMs: 3000 });
    await wait(300);
    expect(engine.standUp).toHaveBeenCalledOnce();
    expect(atStandUp).toMatchObject({ isPaused: true });
    expect(engine.setStudy).toHaveBeenLastCalledWith(null);
  });

  it("leaves the timer paused when the desk unmounts for any other reason", async () => {
    const { engine, unmount } = show();
    await flush();
    await click("Start");
    await wait(2000);
    unmount();
    await flush();
    expect(stored()).toMatchObject({ isPaused: true, focusMs: 2000 });
    expect(engine.setStudy).toHaveBeenLastCalledWith(null);
  });

  it("does not pause when React replays effects", async () => {
    render(<StrictMode><Desk engine={world()} userId={7} title="Library desk" /></StrictMode>);
    await flush();
    await click("Start");
    await wait(2000);
    expect(stored()).toMatchObject({ isPaused: false });
  });

  it("shows what was studied after End, then returns to the start", async () => {
    const { engine } = show();
    await flush();
    await click("Start");
    await wait(65_000);
    await click("End");
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent("Session saved");
    expect(screen.getByRole("region", { name: "Study timer" })).toHaveTextContent("1:05");
    expect(engine.setStudy).toHaveBeenLastCalledWith(null);
    expect(stored()).toBeNull();
    await wait(6000);
    expect(screen.getByText("What are you studying?")).toBeInTheDocument();
  });

  it("stands up with Escape from the start", async () => {
    const { engine } = show();
    await flush();
    fireEvent.keyDown(window, { key: "Escape" });
    await wait(300);
    expect(engine.standUp).toHaveBeenCalledOnce();
  });

  it("switches the study mode through the Modes screen's storage", async () => {
    show();
    await flush();
    await click("Free Flow");
    expect(JSON.parse(localStorage.getItem("study_mode_config")!).modes.find((mode: { isActive: boolean }) => mode.isActive).id).toBe("freeflow");
    await click("Start");
    await wait(1000);
    expect(screen.getByTestId("desk-digits")).toHaveTextContent("00:00:01");
    expect(screen.getByRole("button", { name: "Take break" })).toBeInTheDocument();
  });

  it("still lets them focus when subjects cannot be loaded", async () => {
    mocks.api.mockImplementation(async () => new Response(null, { status: 500 }));
    show();
    await flush();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load your subjects.");
    await click(/Just focus/);
    await click("Start");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });
});

describe("the desk on a countdown break", () => {
  it("offers the break and skip, without a React warning", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    show();
    await flush();
    await click("Start");
    await wait(25 * 60_000 + 1000);
    expect(screen.getByRole("button", { name: "Skip break" })).toBeInTheDocument();
    await click("Skip break");
    expect(screen.queryByRole("button", { name: "Skip break" })).toBeNull();
    expect(screen.getByRole("img", { name: /Session 2 of 4/ })).toBeInTheDocument();
    expect(error.mock.calls.filter((call) => String(call[0]).includes("update a component"))).toEqual([]);
    error.mockRestore();
  });
});
