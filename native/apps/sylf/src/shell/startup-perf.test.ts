import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flushLoadedNotes, registerNotesFlusher } from "./notes/flush-hook";
import { scheduleIdlePrefetch, scheduleIdlePrefetchQueue } from "./prefetch";
import { createSpaceStageState, finishLeavingSpace, transitionSpaceStage } from "./space-stage-state";

const SRC_ROOT = join(import.meta.dirname, "..");

function readSource(relativePath: string): string {
  return readFileSync(join(SRC_ROOT, relativePath), "utf8");
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function staticImports(source: string): string[] {
  const code = stripComments(source).replace(/^\s*(import|export)\s+type\b.*$/gm, "");
  return [
    ...code.matchAll(
      /(?:^|\n)\s*(?:import|export)\b[^"'`;(]*?from\s*["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']/g,
    ),
  ].map((match) => match[1] || match[2]);
}

describe("Phase 6 cold-boot bundle & render guards", () => {
  it("App.tsx does not statically import @sylf/shared/parity or ./shell/notes/library", () => {
    const src = readSource("App.tsx");
    const imports = staticImports(src);
    expect(imports).not.toContain("@sylf/shared/parity");
    expect(imports).not.toContain("./shell/notes/library");
    expect(imports).toContain("./shell/notes/flush-hook");
    // Dynamic parity import stays gated behind DEV_TOOLS.
    expect(src).toMatch(/if\s*\(!DEV_TOOLS\)\s*return;/);
    expect(src).toMatch(/import\(\s*["']@sylf\/shared\/parity["']\s*\)/);
  });

  it("shell/focus/scenes/catalog.ts does not statically import bundled JPEG photos", () => {
    const imports = staticImports(readSource("shell/focus/scenes/catalog.ts"));
    expect(imports.some((spec) => /\.jpe?g$/i.test(spec))).toBe(false);
  });

  it("HomeSpace.tsx lazy-loads non-default destinations while keeping TodayDestination eager", () => {
    const src = readSource("spaces/home/HomeSpace.tsx");
    const imports = staticImports(src);
    expect(imports).toContain("./destinations/today/TodayDestination");
    expect(imports).not.toContain("./destinations/PlanDestination");
    expect(imports).not.toContain("./destinations/FocusDestination");
    expect(imports).not.toContain("./destinations/CircleDestination");
    expect(imports).not.toContain("./destinations/ProgressDestination");
    expect(src).toMatch(/import\(\s*["']\.\/destinations\/PlanDestination["']\s*\)/);
    expect(src).toMatch(/import\(\s*["']\.\/destinations\/FocusDestination["']\s*\)/);
    expect(src).toMatch(/import\(\s*["']\.\/destinations\/CircleDestination["']\s*\)/);
    expect(src).toMatch(/import\(\s*["']\.\/destinations\/ProgressDestination["']\s*\)/);
  });

  it("TodayBriefing.tsx lazy-loads RichText", () => {
    const src = readSource("spaces/home/destinations/today/TodayBriefing.tsx");
    const imports = staticImports(src);
    expect(imports.some((spec) => spec.includes("RichText"))).toBe(false);
    expect(src).toMatch(/import\(\s*["']\.\.\/\.\.\/\.\.\/\.\.\/shell\/rich-text\/RichText["']\s*\)/);
  });

  it("FocusDestination and FocusEnvironment isolate 1 Hz useSessionReadout into leaf components", () => {
    const focusDest = stripComments(readSource("spaces/home/destinations/FocusDestination.tsx"));
    const destRootBody = focusDest.slice(focusDest.indexOf("export function FocusDestination()"));
    expect(destRootBody).not.toMatch(/\buseSessionReadout\s*\(/);

    const focusEnv = stripComments(readSource("shell/focus/FocusEnvironment.tsx"));
    const envInnerStart = focusEnv.indexOf("function FocusEnvironmentInner()");
    const envInnerEnd = focusEnv.indexOf("export default function FocusEnvironment()");
    expect(envInnerStart).toBeGreaterThan(-1);
    expect(envInnerEnd).toBeGreaterThan(envInnerStart);
    expect(focusEnv.slice(envInnerStart, envInnerEnd)).not.toMatch(/\buseSessionReadout\s*\(/);
  });

  it("ResourcesTool.tsx virtualizes library items with FlatList", () => {
    const src = stripComments(readSource("spaces/workspace/tools/ResourcesTool.tsx"));
    expect(src).toMatch(/<FlatList\b/);
    expect(src).toMatch(/\bkeyExtractor=/);
    expect(src).toMatch(/\binitialNumToRender=/);
  });
});

describe("notes flush-hook", () => {
  afterEach(() => {
    registerNotesFlusher(null);
  });

  it("is a no-op before Notes registers and delegates cleanly once registered", async () => {
    registerNotesFlusher(null);
    await expect(flushLoadedNotes()).resolves.toBeUndefined();

    const flusher = vi.fn(async () => undefined);
    registerNotesFlusher(flusher);
    await flushLoadedNotes();
    expect(flusher).toHaveBeenCalledTimes(1);

    const failing = vi.fn(async () => {
      throw new Error("disk busy");
    });
    registerNotesFlusher(failing);
    await expect(flushLoadedNotes()).resolves.toBeUndefined();
    expect(failing).toHaveBeenCalledTimes(1);

    registerNotesFlusher(null);
    await flushLoadedNotes();
    expect(failing).toHaveBeenCalledTimes(1);
  });
});

describe("idle prefetch scheduler", () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(globalThis, "requestIdleCallback");
    Reflect.deleteProperty(globalThis, "cancelIdleCallback");
  });

  it("never fires synchronously, runs after delay, and cancels cleanly on unmount", () => {
    vi.useFakeTimers();
    const task = vi.fn();
    const cancel = scheduleIdlePrefetch(task, 800);

    expect(task).not.toHaveBeenCalled();
    vi.advanceTimersByTime(799);
    expect(task).not.toHaveBeenCalled();

    cancel();
    vi.advanceTimersByTime(5_000);
    expect(task).not.toHaveBeenCalled();

    const task2 = vi.fn();
    scheduleIdlePrefetch(task2, 800);
    vi.advanceTimersByTime(800);
    expect(task2).toHaveBeenCalledTimes(1);
  });

  it("uses requestIdleCallback when available and cancels queued idle callbacks cleanly", () => {
    vi.useFakeTimers();
    let pendingCb: (() => void) | null = null;
    const cancelIdle = vi.fn(() => {
      pendingCb = null;
    });
    (globalThis as Record<string, unknown>).requestIdleCallback = vi.fn((cb: () => void) => {
      pendingCb = cb;
      return 77;
    });
    (globalThis as Record<string, unknown>).cancelIdleCallback = cancelIdle;

    const task = vi.fn();
    const cancel = scheduleIdlePrefetch(task, 800);
    vi.advanceTimersByTime(800);
    expect(task).not.toHaveBeenCalled();
    expect(pendingCb).not.toBeNull();

    cancel();
    expect(cancelIdle).toHaveBeenCalledWith(77);
    expect(task).not.toHaveBeenCalled();
  });

  it("runs queued prefetch tasks sequentially and stops when cancelled mid-queue", async () => {
    vi.useFakeTimers();
    const order: string[] = [];
    const cancel = scheduleIdlePrefetchQueue(
      [
        () => { order.push("plan"); },
        () => { order.push("workspace"); },
      ],
      800,
      400,
    );

    expect(order).toEqual([]);
    vi.advanceTimersByTime(800);
    expect(order).toEqual(["plan"]);

    cancel();
    vi.advanceTimersByTime(1_000);
    expect(order).toEqual(["plan"]);

    const order2: string[] = [];
    scheduleIdlePrefetchQueue(
      [
        async () => { order2.push("plan"); },
        () => { order2.push("workspace"); },
      ],
      800,
      400,
    );
    vi.advanceTimersByTime(800);
    await Promise.resolve();
    expect(order2).toEqual(["plan"]);
    vi.advanceTimersByTime(400);
    expect(order2).toEqual(["plan", "workspace"]);
  });
});

describe("SpaceStage keep-alive mounting", () => {
  it("keeps every visited Space mounted across switches without duplication", () => {
    let state = createSpaceStageState("home");
    expect(state).toEqual({ current: "home", leaving: null, visited: ["home"], direction: 0 });

    state = transitionSpaceStage(state, "workspace", 1);
    expect(state).toEqual({ current: "workspace", leaving: "home", visited: ["home", "workspace"], direction: 1 });

    // Finishing the fade hides "home" without removing it from visited.
    state = finishLeavingSpace(state, "home");
    expect(state).toEqual({ current: "workspace", leaving: null, visited: ["home", "workspace"], direction: 1 });

    // Switching to World mounts World while keeping Home and Workspace alive.
    state = transitionSpaceStage(state, "world", 1);
    expect(state.visited).toEqual(["home", "workspace", "world"]);
    expect(state.leaving).toBe("workspace");

    // Stale timer for "home" cannot clear "workspace" as leaving.
    state = finishLeavingSpace(state, "home");
    expect(state.leaving).toBe("workspace");

    // Returning to Home preserves all 3 visited Spaces in order without duplicates.
    state = transitionSpaceStage(state, "home", -1);
    expect(state.current).toBe("home");
    expect(state.leaving).toBe("world");
    expect(state.visited).toEqual(["home", "workspace", "world"]);
  });

  it("SpaceStage.tsx renders all visited Spaces and pauses hidden World animations", () => {
    const stageSrc = readSource("shell/SpaceStage.tsx");
    expect(stageSrc).toMatch(/stage\.visited\.map\(/);
    expect(stageSrc).toMatch(/display:\s*["']none["']/);
    expect(stageSrc).toMatch(/importantForAccessibility=/);

    const worldSrc = readSource("spaces/world/WorldSpace.tsx");
    expect(worldSrc).toMatch(/drift=\{activeSpace === "world" && saved\.drift !== false\}/);
  });

  it("unmounts World on native leave when unmount option is supplied while keeping Home and Workspace mounted", () => {
    let state = createSpaceStageState("home");
    state = transitionSpaceStage(state, "workspace", 1);
    state = finishLeavingSpace(state, "home", { unmount: ["world"] });
    expect(state.visited).toEqual(["home", "workspace"]);

    state = transitionSpaceStage(state, "world", 1);
    state = finishLeavingSpace(state, "workspace", { unmount: ["world"] });
    expect(state.visited).toEqual(["home", "workspace", "world"]);

    state = transitionSpaceStage(state, "home", -1);
    state = finishLeavingSpace(state, "world", { unmount: ["world"] });
    expect(state.current).toBe("home");
    expect(state.leaving).toBeNull();
    expect(state.visited).toEqual(["home", "workspace"]);
  });
});

describe("Tablet CPU, GPU, RAM & background-process guards", () => {
  it("useDestinationSeen gates on activeSpace === 'home', destination match, and foreground state", () => {
    const src = readSource("spaces/home/circle/useSeen.ts");
    expect(src).toMatch(/useSpaces\(\)/);
    expect(src).toMatch(/activeSpace === "home"/);
    expect(src).toMatch(/AppState\.addEventListener/);
  });

  it("HomeSpace uses display: 'none' off-screen on native and restricts idle prefetch to web", () => {
    const src = readSource("spaces/home/HomeSpace.tsx");
    expect(src).toMatch(/default:\s*\{\s*display:\s*["']none["']\s*\}/);
    expect(src).toMatch(/if\s*\(Platform\.OS !== "web"\)\s*return undefined;/);

    const switcherSrc = readSource("shell/SpacesSwitcher.tsx");
    expect(switcherSrc).toMatch(/Platform\.OS === "web"\)\s*preloadSpaces\(\)/);
  });

  it("WorkspaceSpace suspends tool lifecycles and pauses Sylvie connectors when hidden", () => {
    const src = readSource("spaces/workspace/WorkspaceSpace.tsx");
    expect(src).toMatch(/activeSpace === "workspace"/);
    expect(src).toMatch(/spaceActive \? planLifecycles\(state, seen\) : \{\}/);
    expect(src).toMatch(/<SylvieLayer[^>]*active=\{spaceActive\}/);
  });

  it("BuiltinScenes renders zero full-screen react-native-svg bitmaps and cleans up animations", () => {
    const src = stripComments(readSource("shell/focus/scenes/BuiltinScenes.tsx"));
    expect(staticImports(src)).not.toContain("react-native-svg");
    expect(src).not.toMatch(/<Svg\b/);
    expect(src).toMatch(/cancelAnimation\(/);
    expect(src).toMatch(/AppState\.addEventListener/);
    expect(src).toMatch(/Platform\.OS === "web"/);
  });

  it("usePlanner and useStudio pause background/hidden polling and refetching via useDestinationSeen('plan')", () => {
    const plannerSrc = readSource("spaces/home/plan/usePlanner.ts");
    expect(plannerSrc).toMatch(/useDestinationSeen\("plan"\)/);
    expect(plannerSrc).toMatch(/shouldPollPlanner\(/);

    const studioSrc = readSource("spaces/home/plan/studio/useStudio.ts");
    expect(studioSrc).toMatch(/useDestinationSeen\("plan"\)/);
    expect(studioSrc).not.toMatch(/status === "active"\)\s*resource\?\.refresh\(\)/);
  });

  it("release Android APK build omits EXPO_PUBLIC_SYLF_DEV_TOOLS while build:android:dev enables it", () => {
    const pkg = JSON.parse(readFileSync(join(SRC_ROOT, "../package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts["build:android"]).not.toContain("EXPO_PUBLIC_SYLF_DEV_TOOLS");
    expect(pkg.scripts["build:android:dev"]).toContain("EXPO_PUBLIC_SYLF_DEV_TOOLS=1");
  });

  it("SylfPdf.kt caps max render width at 1600 px to bound temporary bitmap RAM", () => {
    const pdfKt = readFileSync(
      join(SRC_ROOT, "../../../packages/native-platform/android/src/main/java/expo/modules/sylfnativeplatform/SylfPdf.kt"),
      "utf8",
    );
    expect(pdfKt).toMatch(/coerceIn\(64,\s*1600\)/);
  });
});
