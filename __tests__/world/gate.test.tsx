/** @vitest-environment jsdom */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorldScreen from "@/app/world/WorldScreen";
import WorldPage, { metadata } from "@/app/world/page";
import { Gate } from "@/app/world/components/Gate";
import { readBackup, writeBackup } from "@/lib/world/client";
import { defaultDoc } from "@/lib/world/doc";
import { worldAccess } from "@/lib/world/ui/device";
import { openSession } from "@/lib/world/ui/session";
import { DEFAULT_SETTINGS } from "@/lib/world/ui/settings";
import { progress } from "./fake-engine";

const mocks = vi.hoisted(() => ({ enabled: true, loadWorld: vi.fn(), loadEngine: vi.fn(), local: vi.fn(), replace: vi.fn() }));
const user = { id: 7, activeSessionStartedAt: null as string | null };
const refreshStats = async () => {};

vi.mock("@/lib/sylf-world", () => ({ get WORLD_GAME_ENABLED() { return mocks.enabled; } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
  notFound: () => { throw new Error("not found"); },
}));
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ user, isLoading: false, refreshStats }) }));
vi.mock("@/app/canvas/components/tools/TimerTool", () => ({ readPersistedSession: mocks.local }));
vi.mock("@/app/world/loadEngine", () => ({ loadEngine: mocks.loadEngine }));
vi.mock("@/app/components/AcousticsContext", () => ({ useAcoustics: () => ({ isPlaying: false }) }));
vi.mock("@/app/components/CustomAudioContext", () => ({ useCustomAudio: () => ({ isPlaying: false }) }));
vi.mock("@/lib/world/client", async (original) => ({ ...(await original<typeof import("@/lib/world/client")>()), loadWorld: mocks.loadWorld }));

const load = {
  doc: null,
  revision: 3,
  player: { name: "Mira", level: 4, rank: "E", studyMinutes: 90 },
  allowance: { earth: 3000, timber: 2000, stone: 1500, lumen: 50 },
  progress: progress(),
};

function windowSize(width: number, height: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}

beforeEach(() => {
  localStorage.clear();
  mocks.enabled = true;
  mocks.loadWorld.mockReset().mockResolvedValue({ status: "loaded", load });
  mocks.loadEngine.mockReset().mockReturnValue(new Promise(() => {}));
  mocks.local.mockReset().mockReturnValue(null);
  user.activeSessionStartedAt = null;
  windowSize(1440, 900);
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({ getExtension: () => null }) as never;
});
afterEach(cleanup);

describe("who can open the world", () => {
  const computer = { width: 1440, height: 900, coarseOnly: false, mobileUa: false, webgl2: true };
  it.each([
    ["a laptop", {}, "ok"],
    ["a phone", { mobileUa: true }, "mobile"],
    ["a tablet without a mouse", { coarseOnly: true }, "mobile"],
    ["a narrow window", { width: 959 }, "small"],
    ["a short window", { height: 559 }, "small"],
    ["the smallest allowed window", { width: 960, height: 560 }, "ok"],
    ["no 3D graphics", { webgl2: false }, "no-webgl"],
    ["a phone without 3D graphics", { mobileUa: true, webgl2: false }, "mobile"],
  ])("%s", (_name, change, expected) => {
    expect(worldAccess({ ...computer, ...change })).toBe(expected);
  });

  it("never loads the island or the engine in a small window, and updates when it grows", async () => {
    windowSize(800, 600);
    render(<WorldScreen />);
    expect(screen.getByRole("heading", { name: "Make this window larger" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/dashboard");
    expect(mocks.loadWorld).not.toHaveBeenCalled();
    windowSize(1280, 720);
    fireEvent(window, new Event("resize"));
    expect(await screen.findByRole("button", { name: "Enter" })).toBeInTheDocument();
  });
});

describe("the engine stays out until Enter", () => {
  it("is loaded only after the person presses Enter", async () => {
    render(<WorldScreen />);
    const enter = await screen.findByRole("button", { name: "Enter" });
    expect(mocks.loadEngine).not.toHaveBeenCalled();
    fireEvent.click(enter);
    expect(mocks.loadEngine).toHaveBeenCalledTimes(1);
  });

  it("has no static import of the 3D code anywhere under app/world", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]));
    const heavy = /^\s*import\s(?!type\s)[^;]*?from\s+["'](?:three|@\/lib\/world\/(?:engine|render|actors\/(?!looks)|play|audio|build))/m;
    const sources = files(join(process.cwd(), "app/world")).filter((file) => /\.tsx?$/.test(file));
    expect(sources.length).toBeGreaterThan(10);
    expect(sources.filter((file) => heavy.test(readFileSync(file, "utf8")))).toEqual([]);
  });
});

describe("a running study session", () => {
  it("on this device goes straight to a desk", async () => {
    mocks.local.mockReturnValue({ snapshot: { isPaused: false, timestamp: Date.now() }, subjectId: "5", questId: null });
    render(<WorldScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "Take your desk" }));
    expect(mocks.loadEngine).toHaveBeenCalledTimes(1);
  });

  it("on another device has to be finished there", () => {
    render(<Gate load={load} userKey="7" deviceOnly={false} session={{ href: "/timer", here: false }} settings={{ ...DEFAULT_SETTINGS }} onSettings={() => {}} onEnter={() => {}} />);
    expect(screen.getByRole("link", { name: "Go to your session" })).toHaveAttribute("href", "/timer");
    expect(screen.queryByRole("button", { name: "Enter" })).not.toBeInTheDocument();
  });

  it.each([
    ["nothing", null, null, null],
    ["a paused timer", { paused: true, updatedAt: 1000, subjectId: null, questId: null }, null, null],
    ["a paused timer the server still calls running", { paused: true, updatedAt: 1000, subjectId: null, questId: null }, "2026-01-01T00:00:00Z", null],
    ["an abandoned timer", { paused: false, updatedAt: -13 * 3600_000, subjectId: null, questId: null }, null, null],
    ["a running timer", { paused: false, updatedAt: 1000, subjectId: null, questId: null }, null, { href: "/focus", here: true }],
    ["a session on another device", null, "2026-01-01T00:00:00Z", { href: "/timer", here: false }],
  ])("%s", (_name, local, server, expected) => {
    expect(openSession(local, server, 2000)).toEqual(expected);
  });
});

describe("two versions of the island", () => {
  it("asks which to keep before entering and records the answer", () => {
    const onEnter = vi.fn();
    writeBackup("7", { ...defaultDoc("Home"), name: "Device copy" }, 1);
    render(
      <Gate load={{ ...load, doc: defaultDoc("Home") }} userKey="7" deviceOnly={false} session={null} settings={{ ...DEFAULT_SETTINGS }} onSettings={() => {}} onEnter={onEnter} />,
    );
    expect(screen.getByRole("dialog", { name: "Two versions of your island" })).toHaveAttribute("aria-modal", "true");
    expect(screen.queryByRole("button", { name: "Enter" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use this device's version" }));
    expect(readBackup("7")).toMatchObject({ revision: 3, doc: { name: "Device copy" } });
    fireEvent.click(screen.getByRole("button", { name: "Enter" }));
    expect(onEnter).toHaveBeenCalled();
  });
});

describe("the page", () => {
  it("is hidden from search and closes with the World switch", () => {
    expect(metadata).toMatchObject({ title: "Sylf World", robots: { index: false } });
    expect(() => WorldPage()).not.toThrow();
    mocks.enabled = false;
    expect(() => WorldPage()).toThrow("not found");
  });
});
