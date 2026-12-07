import React from "react";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  user: null as { id: number; level: number; hunterRank: string } | null,
  pathname: "/",
  levelUpOverlayMounts: 0,
  systemFabMounts: 0,
  systemOverlayMounts: 0,
  timerSyncMounts: 0,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/app/components/AuthProvider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/components/AuthProvider")>();
  return {
    ...actual,
    useAuth: () => ({
      user: mocks.user,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshStats: vi.fn(),
      mutateUser: vi.fn(),
    }),
  };
});

vi.mock("@/app/components/LevelUpOverlay", () => ({
  default: function MockLevelUpOverlay() {
    mocks.levelUpOverlayMounts += 1;
    return <div data-testid="mock-level-up-overlay" />;
  },
}));

vi.mock("@/app/components/system/SystemFab", () => ({
  default: function MockSystemFab() {
    mocks.systemFabMounts += 1;
    return <button data-testid="mock-system-fab">Ask Sylvie</button>;
  },
}));

vi.mock("@/app/components/system/SystemOverlay", () => ({
  default: function MockSystemOverlay() {
    mocks.systemOverlayMounts += 1;
    return <div data-testid="mock-system-overlay" />;
  },
}));

vi.mock("@/app/components/TimerSyncWorker", () => ({
  default: function MockTimerSyncWorker() {
    mocks.timerSyncMounts += 1;
    return <div data-testid="mock-timer-sync-worker" />;
  },
}));

vi.mock("@/app/components/AcousticsContext", () => ({
  AcousticsProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/app/components/CustomAudioContext", () => ({
  CustomAudioProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/app/hooks/useHeartbeat", () => ({
  useHeartbeat: vi.fn(),
}));

import { SystemAIProvider } from "@/app/components/system/SystemAIProvider";
import { LevelUpProvider } from "@/app/components/LevelUpProvider";
import { GlobalSystemWrapper } from "@/app/components/GlobalSystemWrapper";

function readSource(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

describe("Phase 6: Bundle Splitting & Eager Import Hygiene", () => {
  beforeEach(() => {
    mocks.user = null;
    mocks.pathname = "/";
    mocks.levelUpOverlayMounts = 0;
    mocks.systemFabMounts = 0;
    mocks.systemOverlayMounts = 0;
    mocks.timerSyncMounts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({}) } as Response))
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("SystemAIProvider fires 0 /api/ai-usage requests when unauthenticated (/ or user === null)", () => {
    mocks.user = null;
    mocks.pathname = "/";

    render(
      <SystemAIProvider>
        <div data-testid="public-child">Public</div>
      </SystemAIProvider>
    );

    expect(screen.getByTestId("public-child")).toBeInTheDocument();
    const fetchCalls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(fetchCalls.filter((u) => u.includes("/api/ai-usage"))).toHaveLength(0);
    expect(mocks.systemFabMounts).toBe(0);
    expect(mocks.systemOverlayMounts).toBe(0);
  });

  it("SystemAIProvider also fires 0 /api/ai-usage requests on /login when user === null", () => {
    mocks.user = null;
    mocks.pathname = "/login";

    render(
      <SystemAIProvider>
        <div>Login</div>
      </SystemAIProvider>
    );

    const fetchCalls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(fetchCalls.filter((u) => u.includes("/api/ai-usage"))).toHaveLength(0);
  });

  it("LevelUpProvider does not mount LevelUpOverlay when pending === null", () => {
    mocks.user = { id: 1, level: 5, hunterRank: "E" };

    render(
      <LevelUpProvider>
        <div data-testid="child">Content</div>
      </LevelUpProvider>
    );

    expect(screen.getByTestId("child")).toBeInTheDocument();
    expect(screen.queryByTestId("mock-level-up-overlay")).toBeNull();
    expect(mocks.levelUpOverlayMounts).toBe(0);
  });

  it("GlobalSystemWrapper does not mount TimerSyncWorker when unauthenticated or on public routes", () => {
    mocks.user = null;
    mocks.pathname = "/";
    const { rerender } = render(
      <GlobalSystemWrapper>
        <div>Landing</div>
      </GlobalSystemWrapper>
    );
    expect(mocks.timerSyncMounts).toBe(0);

    mocks.user = { id: 42, level: 3, hunterRank: "E" };
    mocks.pathname = "/login";
    rerender(
      <GlobalSystemWrapper>
        <div>Login</div>
      </GlobalSystemWrapper>
    );
    expect(mocks.timerSyncMounts).toBe(0);
  });

  it("globals.css removes katex.min.css and render-blocking Google Fonts @import", () => {
    const globalsCss = readSource("app/globals.css");
    expect(globalsCss).not.toContain("katex.min.css");
    expect(globalsCss).not.toMatch(/@import\s+url\(['"]?https:\/\/fonts\.googleapis\.com/i);

    const markdownRenderer = readSource("app/components/MarkdownRenderer.tsx");
    expect(markdownRenderer).toContain("katex/dist/katex.min.css");

    const layoutTsx = readSource("app/layout.tsx");
    // Aloft bundles its fonts (public/fonts/aloft), so the document makes no font request to a third party at all.
    expect(layoutTsx).not.toContain("fonts.googleapis.com");
    expect(layoutTsx).not.toContain("fonts.gstatic.com");
    expect(layoutTsx).toContain("aloftFontFaceCss");
  });

  it("AuthProvider has no static @/lib/notes/session import and dynamically imports prepareNotesLogout", () => {
    const authProvider = readSource("app/components/AuthProvider.tsx");
    expect(authProvider).not.toMatch(/^import\s+.*from\s+["']@\/lib\/notes\/session["']/m);
    expect(authProvider).toContain('await import("@/lib/notes/session")');
    expect(authProvider).toContain("prepareNotesLogout");
  });

  it("next.config.ts optimizes framer-motion alongside lucide-react and SidebarWrapper uses bg-bg-overlay", () => {
    const nextConfig = readSource("next.config.ts");
    expect(nextConfig).toContain('"lucide-react"');
    expect(nextConfig).toContain('"framer-motion"');

    const sidebarWrapper = readSource("app/components/SidebarWrapper.tsx");
    expect(sidebarWrapper).toContain("bg-bg-overlay");
    expect(sidebarWrapper).not.toContain("bg-black/70");
  });
});
