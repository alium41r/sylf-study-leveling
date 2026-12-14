import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SpacesSwitcher } from "@/app/components/spaces/SpacesSwitcher";
import { AloftProvider } from "@/app/components/aloft/AloftProvider";
import { resetAloftStoreForTests, getAloftStore } from "@/app/components/aloft/runtime";
import BackgroundCurriculumControl from "@/app/components/planner/quick-plan/BackgroundCurriculumControl";
import { backdropVariants, cornerToastVariants, modalDialogVariants } from "@/lib/motion";
import { DEFAULT_PREFERENCE } from "@/lib/aloft";
import { ALOFT_STORAGE_KEY } from "@/lib/aloft/boot";
import * as lensDom from "@/app/components/aloft/lens-dom";

const ROOT = process.cwd();

describe("Clickability & Aloft design-system regressions", () => {
  beforeEach(() => {
    localStorage.clear();
    resetAloftStoreForTests();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.documentElement.removeAttribute("style");
    document.documentElement.classList.remove("aloft-switching");
  });

  it("SpacesSwitcher keeps closed wrappers pointer-events-none while corner button remains interactive", () => {
    const onOpenChange = vi.fn();
    const { container, rerender } = render(
      <SpacesSwitcher
        current="home"
        hrefFor={(space) => (space === "home" ? "/dashboard" : `/${space}`)}
        open={false}
        onOpenChange={onOpenChange}
      />
    );

    const outer = container.querySelector("[data-spaces-switcher]") as HTMLElement;
    expect(outer).toBeTruthy();
    expect(outer.className).toContain("pointer-events-none");

    const cornerBtn = screen.getByTestId("spaces-icon");
    expect(cornerBtn.className).toContain("pointer-events-auto");
    expect(cornerBtn.className).not.toContain("active:scale-95");

    // Corner button's immediate 44x44 group wrapper is pointer-events-auto; outer row + outer containers are pointer-events-none
    const iconGroup = cornerBtn.parentElement as HTMLElement;
    expect(iconGroup.className).toContain("pointer-events-auto");
    const flexRow = iconGroup.parentElement as HTMLElement;
    expect(flexRow.className).toContain("pointer-events-none");
    expect(flexRow.parentElement?.className).toContain("pointer-events-none");

    const bar = document.getElementById("sylf-spaces-bar") as HTMLElement;
    expect(bar.style.pointerEvents).toBe("none");
    expect(screen.queryByTestId("spaces-outside")).toBeNull();

    // Opening restores pointer-events-auto on the bar and outside-click shield
    rerender(
      <SpacesSwitcher
        current="home"
        hrefFor={(space) => (space === "home" ? "/dashboard" : `/${space}`)}
        open={true}
        onOpenChange={onOpenChange}
      />
    );
    expect(bar.style.pointerEvents).toBe("auto");
    expect(screen.getByTestId("spaces-outside").className).toContain("pointer-events-auto");
  });

  it("LiquidGlass never squashes scaleY below 1 on pointerdown, swells on pointerup, and excludes aria-hidden backdrops", () => {
    localStorage.setItem(
      ALOFT_STORAGE_KEY,
      JSON.stringify({ ...DEFAULT_PREFERENCE, themeId: "liquid", mode: "dark" })
    );
    resetAloftStoreForTests();

    const calls: { el: Element; frames: Array<{ scale: string }>; cancelled: boolean }[] = [];
    Element.prototype.animate = vi.fn(function (this: Element, frames: Keyframe[]) {
      const rec = { el: this, frames: frames as Array<{ scale: string }>, cancelled: false };
      calls.push(rec);
      return {
        cancel: () => {
          rec.cancelled = true;
        },
        onfinish: null,
        oncancel: null,
      } as unknown as Animation;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 120,
      bottom: 40,
      width: 120,
      height: 40,
      toJSON: () => ({}),
    } as DOMRect);

    render(
      <AloftProvider>
        <button type="button">Action</button>
        <button type="button" aria-hidden="true">Backdrop</button>
      </AloftProvider>
    );

    const btn = screen.getByRole("button", { name: "Action" });
    const backdrop = screen.getByText("Backdrop");

    // Backdrop [aria-hidden="true"] is excluded completely
    fireEvent.pointerDown(backdrop, { button: 0 });
    fireEvent.pointerUp(backdrop);
    expect(calls).toHaveLength(0);

    // Real button stays static on pointerdown (no hitbox shrink before mouseup)
    fireEvent.pointerDown(btn, { button: 0 });
    expect(calls).toHaveLength(0);

    // On pointerup, release animation never scales < 1
    fireEvent.pointerUp(btn);
    expect(calls).toHaveLength(1);
    for (const frame of calls[0].frames) {
      const [sx, sy] = frame.scale.split(" ").map(Number);
      expect(sx).toBeGreaterThanOrEqual(1);
      expect(sy).toBeGreaterThanOrEqual(1);
    }

    // Rapid second release cancels the previous active animation on the same element
    fireEvent.pointerDown(btn, { button: 0 });
    fireEvent.pointerUp(btn);
    expect(calls[0].cancelled).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("LiquidGlass MutationObserver cleans up tracked surfaces and lens references on node removal", async () => {
    localStorage.setItem(
      ALOFT_STORAGE_KEY,
      JSON.stringify({ ...DEFAULT_PREFERENCE, themeId: "liquid", mode: "dark" })
    );
    resetAloftStoreForTests();

    const releaseSpy = vi.fn();
    vi.spyOn(lensDom, "lensSupported").mockReturnValue(true);
    vi.spyOn(lensDom, "lensFor").mockReturnValue({
      key: "120x40r16|test",
      backdropFilter: "url(#aloft-lens-1)",
      backgroundColor: "transparent",
      backgroundImage: "none",
    });
    vi.spyOn(lensDom, "retain").mockReturnValue(releaseSpy);

    const unobserveSpy = vi.fn();
    const disconnectSpy = vi.fn();
    class MockResizeObserver {
      observe = vi.fn();
      unobserve = unobserveSpy;
      disconnect = disconnectSpy;
    }
    vi.stubGlobal("ResizeObserver", MockResizeObserver);

    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 120 });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 40 });

    const { rerender, unmount } = render(
      <AloftProvider>
        <div className="liquid-glass-floating" data-testid="glass-card">Card</div>
      </AloftProvider>
    );

    const card = screen.getByTestId("glass-card");
    await waitFor(() => {
      expect(card.style.getPropertyValue("backdrop-filter")).toContain("aloft-lens-1");
    });

    // Unmount the glass element via React (different tag so React removes the div) while AloftProvider stays mounted
    rerender(
      <AloftProvider>
        <span />
      </AloftProvider>
    );
    await waitFor(() => {
      expect(unobserveSpy).toHaveBeenCalledWith(card);
      expect(releaseSpy).toHaveBeenCalled();
    });

    unmount();
    vi.unstubAllGlobals();
  });

  it("AloftProvider removes aloft-switching on cleanup and updates theme-color meta tags", async () => {
    const metaLight = document.createElement("meta");
    metaLight.name = "theme-color";
    metaLight.media = "(prefers-color-scheme: light)";
    metaLight.content = "#ffffff";
    document.head.appendChild(metaLight);

    const { unmount } = render(
      <AloftProvider>
        <div>Shell</div>
      </AloftProvider>
    );

    // Trigger a theme switch so aloft-switching is added
    act(() => {
      getAloftStore().selectTheme("cozy");
    });
    await waitFor(() => {
      expect(document.documentElement.classList.contains("aloft-switching")).toBe(true);
    });
    expect(metaLight.getAttribute("content")).not.toBe("#ffffff");

    // Unmounting before the 320ms timer finishes must clean up aloft-switching immediately
    unmount();
    expect(document.documentElement.classList.contains("aloft-switching")).toBe(false);
    metaLight.remove();
  });

  it("globals.css keeps :active non-geometric, .settings-overlay non-blocking when closed, and scopes --aloft-label-case", () => {
    const css = readFileSync(join(ROOT, "app/globals.css"), "utf8");

    expect(css).not.toContain("scale: var(--aloft-press-scale");
    expect(css).not.toContain("translate: 0 var(--aloft-press-depth");

    // .settings-overlay must be pointer-events: none when closed and pointer-events: auto when open
    const overlayStart = css.indexOf(".settings-overlay {");
    const overlayEnd = css.indexOf("}", overlayStart);
    expect(css.slice(overlayStart, overlayEnd)).toContain("pointer-events: none;");

    const openStart = css.indexOf(".settings-overlay.settings-open {");
    const openEnd = css.indexOf("}", openStart);
    expect(css.slice(openStart, openEnd)).toContain("pointer-events: auto;");

    // --aloft-label-case must be scoped to .aloft-label / [data-aloft-label], not global button/[role="tab"]/th
    const labelIdx = css.indexOf("text-transform: var(--aloft-label-case");
    const labelBlockStart = css.lastIndexOf("\n", css.lastIndexOf("{", labelIdx) - 1);
    const selector = css.slice(Math.max(0, labelBlockStart - 80), css.indexOf("{", labelBlockStart));
    expect(selector).toContain(".aloft-label");
    expect(selector).not.toMatch(/\bbutton\b/);
    expect(selector).not.toContain('[role="tab"]');
  });

  it("motion variants set pointerEvents none on exiting backdrops, dialogs, and corner toasts", () => {
    expect((backdropVariants.closed as Record<string, unknown>).pointerEvents).toBe("none");
    expect((backdropVariants.exit as Record<string, unknown>).pointerEvents).toBe("none");
    expect((backdropVariants.animate as Record<string, unknown>).pointerEvents).toBe("auto");
    expect((modalDialogVariants.exit as Record<string, unknown>).pointerEvents).toBe("none");
    expect((cornerToastVariants.exit as Record<string, unknown>).pointerEvents).toBe("none");
  });

  it("QuickPlan blur commits pass background option so sibling buttons are never disabled mid-click", () => {
    const quickPlanSrc = readFileSync(join(ROOT, "app/components/planner/quick-plan/QuickPlan.tsx"), "utf8");
    const intakeSrc = readFileSync(join(ROOT, "app/components/planner/quick-plan/useIntake.ts"), "utf8");
    expect(quickPlanSrc).toContain('{ background: true }');
    expect(intakeSrc).toContain('if (!isBackground) startBusy()');
    expect(intakeSrc).toContain('act({ action: "setBackgroundCurriculum", ...input }, { background: true })');
  });

  it("BackgroundCurriculumControl clears both label and subjects on Remove background", () => {
    const onSave = vi.fn();
    render(
      <BackgroundCurriculumControl
        background={{ label: "IB Diploma", level: "IB", board: "IB", subjects: ["Physics"] }}
        comparisonAvailable={false}
        comparisonReason={null}
        hasComparison={false}
        comparisonStale={false}
        busy={false}
        onSave={onSave}
        onCompare={() => undefined}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove background" }));
    expect(onSave).toHaveBeenCalledWith({ label: null, level: null, board: null, subjects: [] });
    expect(screen.getByLabelText("Qualification or programme")).toHaveValue("");
    expect(screen.getByLabelText("Subjects")).toHaveValue("");
  });
});
